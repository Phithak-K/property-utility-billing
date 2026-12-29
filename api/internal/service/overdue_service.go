package service

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/dorm-billing-engine/api/internal/db"
	"github.com/dorm-billing-engine/api/internal/domain"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shopspring/decimal"
)

type OverdueRunResult struct {
	CheckedDate     string       `json:"checked_date"`
	UpdatedCount    int          `json:"updated_count"`
	LateFeePerBill  domain.Money `json:"late_fee_per_bill"`
	TotalLateFees   domain.Money `json:"total_late_fees"`
}

type OverdueService struct {
	pool    *pgxpool.Pool
	lateFee decimal.Decimal
}

func NewOverdueService(pool *pgxpool.Pool, lateFeeStr string) *OverdueService {
	fee, err := decimal.NewFromString(strings.TrimSpace(lateFeeStr))
	if err != nil || fee.IsNegative() {
		fee = decimal.RequireFromString("100.00")
	}
	return &OverdueService{
		pool:    pool,
		lateFee: fee.Round(2),
	}
}

// ProcessOverdueInvoices transitions all UNPAID invoices whose due_date < asOfDate
// to OVERDUE, adds the configured late fee using shopspring/decimal, and writes
// an immutable INVOICE_OVERDUE audit log inside a single PostgreSQL transaction.
func (s *OverdueService) ProcessOverdueInvoices(ctx context.Context, asOfDate time.Time, actor string) (OverdueRunResult, error) {
	if strings.TrimSpace(actor) == "" {
		actor = "overdue-cron"
	}
	asOf := time.Date(asOfDate.Year(), asOfDate.Month(), asOfDate.Day(), 0, 0, 0, 0, time.UTC)

	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return OverdueRunResult{}, fmt.Errorf("begin overdue tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx, `
		SELECT id, invoice_code, room_id, billing_period, rent_amount, common_fee_amount,
		       water_amount, electric_amount, late_fee_amount, total_amount, status,
		       idempotency_key, due_date, paid_at, created_at
		FROM invoices
		WHERE status = 'UNPAID' AND due_date < $1
		FOR UPDATE
	`, asOf)
	if err != nil {
		return OverdueRunResult{}, fmt.Errorf("query overdue candidates: %w", err)
	}

	var candidates []db.Invoice
	for rows.Next() {
		var inv db.Invoice
		if err := rows.Scan(
			&inv.ID, &inv.InvoiceCode, &inv.RoomID, &inv.BillingPeriod,
			&inv.RentAmount, &inv.CommonFeeAmount, &inv.WaterAmount,
			&inv.ElectricAmount, &inv.LateFeeAmount, &inv.TotalAmount,
			&inv.Status, &inv.IdempotencyKey, &inv.DueDate, &inv.PaidAt, &inv.CreatedAt,
		); err != nil {
			rows.Close()
			return OverdueRunResult{}, fmt.Errorf("scan overdue invoice: %w", err)
		}
		candidates = append(candidates, inv)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return OverdueRunResult{}, err
	}

	qtx := db.New(tx)
	totalFees := decimal.Zero

	for _, before := range candidates {
		newLateFee := before.LateFeeAmount.Add(s.lateFee).Round(2)
		newTotal := before.TotalAmount.Add(s.lateFee).Round(2)

		var updated db.Invoice
		err := tx.QueryRow(ctx, `
			UPDATE invoices
			SET status = 'OVERDUE',
			    late_fee_amount = $2,
			    total_amount = $3
			WHERE id = $1
			RETURNING id, invoice_code, room_id, billing_period, rent_amount, common_fee_amount,
			          water_amount, electric_amount, late_fee_amount, total_amount, status,
			          idempotency_key, due_date, paid_at, created_at
		`, before.ID, newLateFee, newTotal).Scan(
			&updated.ID, &updated.InvoiceCode, &updated.RoomID, &updated.BillingPeriod,
			&updated.RentAmount, &updated.CommonFeeAmount, &updated.WaterAmount,
			&updated.ElectricAmount, &updated.LateFeeAmount, &updated.TotalAmount,
			&updated.Status, &updated.IdempotencyKey, &updated.DueDate, &updated.PaidAt, &updated.CreatedAt,
		)
		if err != nil {
			return OverdueRunResult{}, fmt.Errorf("update overdue invoice %s: %w", before.InvoiceCode, err)
		}

		beforeJSON, _ := json.Marshal(before)
		afterJSON, _ := json.Marshal(updated)
		if _, err := qtx.InsertAuditLog(ctx, db.InsertAuditLogParams{
			EntityType: "INVOICE",
			EntityID:   updated.ID,
			Action:     "INVOICE_OVERDUE",
			Actor:      actor,
			BeforeData: beforeJSON,
			AfterData:  afterJSON,
		}); err != nil {
			return OverdueRunResult{}, fmt.Errorf("insert overdue audit log: %w", err)
		}

		totalFees = totalFees.Add(s.lateFee)
	}

	if err := tx.Commit(ctx); err != nil {
		return OverdueRunResult{}, fmt.Errorf("commit overdue tx: %w", err)
	}

	return OverdueRunResult{
		CheckedDate:    asOf.Format("2006-01-02"),
		UpdatedCount:   len(candidates),
		LateFeePerBill: domain.NewMoney(s.lateFee),
		TotalLateFees:  domain.NewMoney(totalFees),
	}, nil
}
