package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/dorm-billing-engine/api/internal/db"
	"github.com/dorm-billing-engine/api/internal/domain"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shopspring/decimal"
)

var billingPeriodRegex = regexp.MustCompile(`^\d{4}-(0[1-9]|1[0-2])$`)

var (
	ErrInvalidBillingPeriod = errors.New("billing_period must be in YYYY-MM format")
	ErrAlreadyExists        = errors.New("invoice already exists for idempotency key")
	ErrInvalidSlipImage     = errors.New("รองรับเฉพาะไฟล์รูปภาพ JPG, PNG หรือ WebP ขนาดไม่เกิน 2MB")
	ErrSlipNotAllowed       = errors.New("ไม่สามารถแนบสลิปสำหรับใบแจ้งหนี้นี้ได้")
)

const maxSlipPayloadBytes = 2 * 1024 * 1024 // 2 MB base64 cap

// BillingStore abstracts persistence for the BillingService so unit tests
// can verify idempotency and worker pool execution without a live database.
type BillingStore interface {
	ListOccupiedRooms(ctx context.Context) ([]db.Room, error)
	GetActiveTariff(ctx context.Context, utilityType string) (db.UtilityTariff, error)
	GetMeterReading(ctx context.Context, arg db.GetMeterReadingParams) (db.MeterReading, error)
	CreateInvoiceWithAudit(ctx context.Context, params db.CreateInvoiceIdempotentParams, actor string) (db.Invoice, bool, error)
}

// PgBillingStore implements BillingStore using pgxpool and real transactions.
type PgBillingStore struct {
	pool *pgxpool.Pool
	q    *db.Queries
}

func NewPgBillingStore(pool *pgxpool.Pool) *PgBillingStore {
	return &PgBillingStore{
		pool: pool,
		q:    db.New(pool),
	}
}

func (s *PgBillingStore) ListOccupiedRooms(ctx context.Context) ([]db.Room, error) {
	return s.q.ListOccupiedRooms(ctx)
}

func (s *PgBillingStore) GetActiveTariff(ctx context.Context, utilityType string) (db.UtilityTariff, error) {
	return s.q.GetActiveTariff(ctx, utilityType)
}

func (s *PgBillingStore) GetMeterReading(ctx context.Context, arg db.GetMeterReadingParams) (db.MeterReading, error) {
	return s.q.GetMeterReading(ctx, arg)
}

// CreateInvoiceWithAudit inserts an invoice using ON CONFLICT (idempotency_key) DO NOTHING
// and appends an immutable audit log inside a single PostgreSQL transaction.
// Returns (invoice, created=true, nil) when inserted, or (zero, created=false, nil) if already existed.
func (s *PgBillingStore) CreateInvoiceWithAudit(ctx context.Context, params db.CreateInvoiceIdempotentParams, actor string) (db.Invoice, bool, error) {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return db.Invoice{}, false, fmt.Errorf("begin tx: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	// If previous VOIDed invoice(s) exist for this room+period, suffix the invoice code (-R2, -R3, ...)
	var priorCount int
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM invoices WHERE room_id = $1 AND billing_period = $2`, params.RoomID, params.BillingPeriod).Scan(&priorCount); err != nil {
		return db.Invoice{}, false, fmt.Errorf("count prior invoices: %w", err)
	}
	if priorCount > 0 {
		params.InvoiceCode = fmt.Sprintf("%s-R%d", params.InvoiceCode, priorCount+1)
	}

	qtx := s.q.WithTx(tx)
	inv, err := qtx.CreateInvoiceIdempotent(ctx, params)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			// ON CONFLICT (idempotency_key) DO NOTHING triggered — idempotent skip.
			return db.Invoice{}, false, nil
		}
		return db.Invoice{}, false, fmt.Errorf("insert invoice: %w", err)
	}

	afterJSON, _ := json.Marshal(inv)
	if _, err := qtx.InsertAuditLog(ctx, db.InsertAuditLogParams{
		EntityType: "INVOICE",
		EntityID:   inv.ID,
		Action:     "INVOICE_GENERATED",
		Actor:      actor,
		BeforeData: nil,
		AfterData:  afterJSON,
	}); err != nil {
		return db.Invoice{}, false, fmt.Errorf("insert invoice audit log: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return db.Invoice{}, false, fmt.Errorf("commit tx: %w", err)
	}
	return inv, true, nil
}

type BillingRunResult struct {
	BillingPeriod      string       `json:"billing_period"`
	TotalRooms         int          `json:"total_rooms"`
	CreatedCount       int          `json:"created_count"`
	SkippedCount       int          `json:"skipped_count"`
	MissingMetersCount int          `json:"missing_meters_count"`
	MissingMeterRooms  []string     `json:"missing_meter_rooms,omitempty"`
	FailedCount        int          `json:"failed_count"`
	TotalBilled        domain.Money `json:"total_billed"`
	Errors             []string     `json:"errors,omitempty"`
}

type BillingService struct {
	store   BillingStore
	workers int
}

func NewBillingService(store BillingStore, workers int) *BillingService {
	if workers < 1 {
		workers = 4
	}
	return &BillingService{
		store:   store,
		workers: workers,
	}
}

func ValidateBillingPeriod(period string) error {
	if !billingPeriodRegex.MatchString(period) {
		return ErrInvalidBillingPeriod
	}
	return nil
}

// GenerateMonthlyInvoices generates invoices for all OCCUPIED rooms for the given billing_period
// using a bounded Goroutine worker pool. Safe to invoke multiple times (idempotent via room_id:billing_period).
func (s *BillingService) GenerateMonthlyInvoices(ctx context.Context, billingPeriod string, actor string) (BillingRunResult, error) {
	if err := ValidateBillingPeriod(billingPeriod); err != nil {
		return BillingRunResult{}, err
	}
	if strings.TrimSpace(actor) == "" {
		actor = "system"
	}

	rooms, err := s.store.ListOccupiedRooms(ctx)
	if err != nil {
		return BillingRunResult{}, fmt.Errorf("list occupied rooms: %w", err)
	}

	waterTariff, err := s.store.GetActiveTariff(ctx, domain.UtilityWater)
	if err != nil {
		return BillingRunResult{}, fmt.Errorf("load active water tariff: %w", err)
	}
	electricTariff, err := s.store.GetActiveTariff(ctx, domain.UtilityElectric)
	if err != nil {
		return BillingRunResult{}, fmt.Errorf("load active electric tariff: %w", err)
	}

	dueDate, err := computeDueDate(billingPeriod)
	if err != nil {
		return BillingRunResult{}, err
	}

	type jobResult struct {
		created      bool
		missingMeter string
		amount       decimal.Decimal
		err          error
	}

	jobs := make(chan db.Room, len(rooms))
	results := make(chan jobResult, len(rooms))

	workerCount := s.workers
	if len(rooms) < workerCount {
		workerCount = len(rooms)
	}
	if workerCount == 0 {
		return BillingRunResult{
			BillingPeriod: billingPeriod,
			TotalBilled:   domain.NewMoney(decimal.Zero),
		}, nil
	}

	var wg sync.WaitGroup
	for i := 0; i < workerCount; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for room := range jobs {
				inv, created, missingNote, err := s.processRoom(ctx, room, billingPeriod, dueDate, waterTariff, electricTariff, actor)
				results <- jobResult{
					created:      created,
					missingMeter: missingNote,
					amount:       inv.TotalAmount,
					err:          err,
				}
			}
		}()
	}

	for _, room := range rooms {
		jobs <- room
	}
	close(jobs)

	go func() {
		wg.Wait()
		close(results)
	}()

	summary := BillingRunResult{
		BillingPeriod: billingPeriod,
		TotalRooms:    len(rooms),
	}
	totalBilled := decimal.Zero

	for res := range results {
		if res.err != nil {
			summary.FailedCount++
			summary.Errors = append(summary.Errors, res.err.Error())
			continue
		}
		if res.missingMeter != "" {
			summary.MissingMetersCount++
			summary.MissingMeterRooms = append(summary.MissingMeterRooms, res.missingMeter)
			continue
		}
		if res.created {
			summary.CreatedCount++
			totalBilled = totalBilled.Add(res.amount)
		} else {
			summary.SkippedCount++
		}
	}

	summary.TotalBilled = domain.NewMoney(totalBilled)
	return summary, nil
}

func (s *BillingService) processRoom(
	ctx context.Context,
	room db.Room,
	billingPeriod string,
	dueDate time.Time,
	waterTariff db.UtilityTariff,
	electricTariff db.UtilityTariff,
	actor string,
) (db.Invoice, bool, string, error) {
	var missing []string

	var waterUsage decimal.Decimal
	if mr, err := s.store.GetMeterReading(ctx, db.GetMeterReadingParams{
		RoomID:        room.ID,
		BillingPeriod: billingPeriod,
		UtilityType:   domain.UtilityWater,
	}); err == nil {
		waterUsage = mr.UsageUnits
	} else if errors.Is(err, pgx.ErrNoRows) {
		missing = append(missing, "น้ำ")
	} else {
		return db.Invoice{}, false, "", fmt.Errorf("room %s water reading: %w", room.RoomNumber, err)
	}

	var electricUsage decimal.Decimal
	if mr, err := s.store.GetMeterReading(ctx, db.GetMeterReadingParams{
		RoomID:        room.ID,
		BillingPeriod: billingPeriod,
		UtilityType:   domain.UtilityElectric,
	}); err == nil {
		electricUsage = mr.UsageUnits
	} else if errors.Is(err, pgx.ErrNoRows) {
		missing = append(missing, "ไฟ")
	} else {
		return db.Invoice{}, false, "", fmt.Errorf("room %s electric reading: %w", room.RoomNumber, err)
	}

	// Real-world rule: never bill a room with missing meter readings (prevents ฿0 electric invoices)
	if len(missing) > 0 {
		return db.Invoice{}, false, fmt.Sprintf("ห้อง %s (ยังไม่จดมิเตอร์%s)", room.RoomNumber, strings.Join(missing, "+")), nil
	}

	waterAmount, err := domain.CalculateUtilityCharge(waterUsage, waterTariff.CalcMode, waterTariff.RateConfig)
	if err != nil {
		return db.Invoice{}, false, "", fmt.Errorf("room %s water charge: %w", room.RoomNumber, err)
	}

	electricAmount, err := domain.CalculateUtilityCharge(electricUsage, electricTariff.CalcMode, electricTariff.RateConfig)
	if err != nil {
		return db.Invoice{}, false, "", fmt.Errorf("room %s electric charge: %w", room.RoomNumber, err)
	}

	rentAmount := room.BaseRent.Round(2)
	commonFeeAmount := domain.CalculateCommonFee(room.AreaSqm, room.CommonFeePerSqm)
	lateFeeAmount := decimal.Zero
	totalAmount := rentAmount.Add(commonFeeAmount).Add(waterAmount).Add(electricAmount).Add(lateFeeAmount).Round(2)

	compactPeriod := strings.ReplaceAll(billingPeriod, "-", "")
	invoiceCode := fmt.Sprintf("INV-%s-%s", compactPeriod, room.RoomNumber)
	idempotencyKey := fmt.Sprintf("%s:%s", room.ID.String(), billingPeriod)

	params := db.CreateInvoiceIdempotentParams{
		InvoiceCode:     invoiceCode,
		RoomID:          room.ID,
		BillingPeriod:   billingPeriod,
		RentAmount:      rentAmount,
		CommonFeeAmount: commonFeeAmount,
		WaterAmount:     waterAmount,
		ElectricAmount:  electricAmount,
		LateFeeAmount:   lateFeeAmount,
		TotalAmount:     totalAmount,
		IdempotencyKey:  idempotencyKey,
		DueDate:         dueDate,
	}

	inv, created, err := s.store.CreateInvoiceWithAudit(ctx, params, actor)
	return inv, created, "", err
}

func computeDueDate(billingPeriod string) (time.Time, error) {
	t, err := time.Parse("2006-01", billingPeriod)
	if err != nil {
		return time.Time{}, ErrInvalidBillingPeriod
	}
	// Due on the 5th of the following month
	nextMonth := t.AddDate(0, 1, 0)
	return time.Date(nextMonth.Year(), nextMonth.Month(), 5, 0, 0, 0, 0, time.UTC), nil
}

// MarkInvoicePaid transitions an UNPAID/OVERDUE invoice to PAID and appends an audit log atomically.
func MarkInvoicePaid(ctx context.Context, pool *pgxpool.Pool, invoiceID uuid.UUID, actor string) (db.Invoice, error) {
	if strings.TrimSpace(actor) == "" {
		actor = "admin"
	}
	tx, err := pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return db.Invoice{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := db.New(tx)
	before, err := qtx.GetInvoiceByID(ctx, invoiceID)
	if err != nil {
		return db.Invoice{}, err
	}
	updated, err := qtx.MarkInvoicePaid(ctx, invoiceID)
	if err != nil {
		return db.Invoice{}, err
	}

	beforeJSON, _ := json.Marshal(before)
	afterJSON, _ := json.Marshal(updated)
	if _, err := qtx.InsertAuditLog(ctx, db.InsertAuditLogParams{
		EntityType: "INVOICE",
		EntityID:   updated.ID,
		Action:     "INVOICE_PAID",
		Actor:      actor,
		BeforeData: beforeJSON,
		AfterData:  afterJSON,
	}); err != nil {
		return db.Invoice{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return db.Invoice{}, err
	}
	return updated, nil
}

// VoidInvoice transitions an invoice to VOID and appends an audit log atomically.
func VoidInvoice(ctx context.Context, pool *pgxpool.Pool, invoiceID uuid.UUID, actor string) (db.Invoice, error) {
	if strings.TrimSpace(actor) == "" {
		actor = "admin"
	}
	tx, err := pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return db.Invoice{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := db.New(tx)
	before, err := qtx.GetInvoiceByID(ctx, invoiceID)
	if err != nil {
		return db.Invoice{}, err
	}
	updated, err := qtx.VoidInvoice(ctx, invoiceID)
	if err != nil {
		return db.Invoice{}, err
	}

	beforeJSON, _ := json.Marshal(before)
	afterJSON, _ := json.Marshal(updated)
	if _, err := qtx.InsertAuditLog(ctx, db.InsertAuditLogParams{
		EntityType: "INVOICE",
		EntityID:   updated.ID,
		Action:     "INVOICE_VOIDED",
		Actor:      actor,
		BeforeData: beforeJSON,
		AfterData:  afterJSON,
	}); err != nil {
		return db.Invoice{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return db.Invoice{}, err
	}
	return updated, nil
}

func isValidSlipDataURL(s string) bool {
	if len(s) == 0 || len(s) > maxSlipPayloadBytes {
		return false
	}
	return strings.HasPrefix(s, "data:image/jpeg;base64,") ||
		strings.HasPrefix(s, "data:image/png;base64,") ||
		strings.HasPrefix(s, "data:image/webp;base64,")
}

// SubmitPaymentSlip allows an authenticated tenant to attach a payment slip to their own UNPAID/OVERDUE invoice.
func SubmitPaymentSlip(ctx context.Context, pool *pgxpool.Pool, invoiceID, tenantRoomID uuid.UUID, slipDataURL, actor string) (db.Invoice, error) {
	slip := strings.TrimSpace(slipDataURL)
	if !isValidSlipDataURL(slip) {
		return db.Invoice{}, ErrInvalidSlipImage
	}
	if strings.TrimSpace(actor) == "" {
		actor = "tenant"
	}

	tx, err := pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return db.Invoice{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := db.New(tx)
	before, err := qtx.GetInvoiceByID(ctx, invoiceID)
	if err != nil {
		return db.Invoice{}, err
	}
	// Prevent IDOR: tenant may only submit a slip for their own room's invoice
	if before.RoomID != tenantRoomID {
		return db.Invoice{}, ErrSlipNotAllowed
	}
	if before.Status != "UNPAID" && before.Status != "OVERDUE" {
		return db.Invoice{}, ErrSlipNotAllowed
	}

	var updated db.Invoice
	err = tx.QueryRow(ctx, `
		UPDATE invoices
		SET status = 'PENDING_VERIFY',
		    payment_slip_data = $2,
		    slip_submitted_at = NOW(),
		    slip_reject_reason = ''
		WHERE id = $1 AND room_id = $3 AND status IN ('UNPAID', 'OVERDUE')
		RETURNING id, invoice_code, room_id, billing_period, rent_amount, common_fee_amount,
		          water_amount, electric_amount, late_fee_amount, total_amount, status,
		          idempotency_key, due_date, paid_at,
		          payment_slip_data, slip_submitted_at, slip_reject_reason, created_at
	`, invoiceID, slip, tenantRoomID).Scan(
		&updated.ID, &updated.InvoiceCode, &updated.RoomID, &updated.BillingPeriod,
		&updated.RentAmount, &updated.CommonFeeAmount, &updated.WaterAmount,
		&updated.ElectricAmount, &updated.LateFeeAmount, &updated.TotalAmount,
		&updated.Status, &updated.IdempotencyKey, &updated.DueDate, &updated.PaidAt,
		&updated.PaymentSlipData, &updated.SlipSubmittedAt, &updated.SlipRejectReason, &updated.CreatedAt,
	)
	if err != nil {
		return db.Invoice{}, err
	}

	beforeJSON, _ := json.Marshal(before)
	afterJSON, _ := json.Marshal(updated)
	if _, err := qtx.InsertAuditLog(ctx, db.InsertAuditLogParams{
		EntityType: "INVOICE",
		EntityID:   updated.ID,
		Action:     "SLIP_SUBMITTED",
		Actor:      actor,
		BeforeData: beforeJSON,
		AfterData:  afterJSON,
	}); err != nil {
		return db.Invoice{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return db.Invoice{}, err
	}
	return updated, nil
}

// RejectPaymentSlip transitions a PENDING_VERIFY invoice back to UNPAID (or OVERDUE if past due_date)
// with a rejection reason and appends a SLIP_REJECTED audit log.
func RejectPaymentSlip(ctx context.Context, pool *pgxpool.Pool, invoiceID uuid.UUID, reason, actor string) (db.Invoice, error) {
	cleanReason := strings.TrimSpace(reason)
	if cleanReason == "" {
		cleanReason = "สลิปไม่ถูกต้องหรือไม่ชัดเจน กรุณาแนบใหม่อีกครั้ง"
	}
	if strings.TrimSpace(actor) == "" {
		actor = "owner"
	}

	tx, err := pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return db.Invoice{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := db.New(tx)
	before, err := qtx.GetInvoiceByID(ctx, invoiceID)
	if err != nil {
		return db.Invoice{}, err
	}
	if before.Status != "PENDING_VERIFY" {
		return db.Invoice{}, pgx.ErrNoRows
	}

	nextStatus := "UNPAID"
	today := time.Now().UTC().Truncate(24 * time.Hour)
	if before.DueDate.Before(today) {
		nextStatus = "OVERDUE"
	}

	var updated db.Invoice
	err = tx.QueryRow(ctx, `
		UPDATE invoices
		SET status = $2,
		    payment_slip_data = '',
		    slip_submitted_at = NULL,
		    slip_reject_reason = $3
		WHERE id = $1 AND status = 'PENDING_VERIFY'
		RETURNING id, invoice_code, room_id, billing_period, rent_amount, common_fee_amount,
		          water_amount, electric_amount, late_fee_amount, total_amount, status,
		          idempotency_key, due_date, paid_at,
		          payment_slip_data, slip_submitted_at, slip_reject_reason, created_at
	`, invoiceID, nextStatus, cleanReason).Scan(
		&updated.ID, &updated.InvoiceCode, &updated.RoomID, &updated.BillingPeriod,
		&updated.RentAmount, &updated.CommonFeeAmount, &updated.WaterAmount,
		&updated.ElectricAmount, &updated.LateFeeAmount, &updated.TotalAmount,
		&updated.Status, &updated.IdempotencyKey, &updated.DueDate, &updated.PaidAt,
		&updated.PaymentSlipData, &updated.SlipSubmittedAt, &updated.SlipRejectReason, &updated.CreatedAt,
	)
	if err != nil {
		return db.Invoice{}, err
	}

	beforeJSON, _ := json.Marshal(before)
	afterJSON, _ := json.Marshal(updated)
	if _, err := qtx.InsertAuditLog(ctx, db.InsertAuditLogParams{
		EntityType: "INVOICE",
		EntityID:   updated.ID,
		Action:     "SLIP_REJECTED",
		Actor:      actor,
		BeforeData: beforeJSON,
		AfterData:  afterJSON,
	}); err != nil {
		return db.Invoice{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return db.Invoice{}, err
	}
	return updated, nil
}
