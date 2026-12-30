package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/dorm-billing-engine/api/internal/db"
	"github.com/dorm-billing-engine/api/internal/domain"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shopspring/decimal"
)

var (
	ErrMeterRollback        = errors.New("current reading cannot be less than previous reading")
	ErrNegativeReading      = errors.New("meter reading cannot be negative")
	ErrInvalidUtilityType   = errors.New("utility_type must be WATER or ELECTRIC")
	ErrMeterLockedByInvoice = errors.New("ไม่สามารถแก้ไขเลขมิเตอร์ได้ เนื่องจากออกใบแจ้งหนี้รอบนี้แล้ว กรุณายกเลิก (Void) บิลก่อนแก้ไข")
)

type MeterValidationResult struct {
	UsageUnits  decimal.Decimal
	IsAnomaly   bool
	AnomalyNote string
}

// ValidateMeterReading enforces non-decreasing meter readings (curr >= prev)
// and flags an anomaly if usage jumps >200% compared to the previous month's usage.
func ValidateMeterReading(prevReading, currReading decimal.Decimal, prevMonthUsage *decimal.Decimal) (MeterValidationResult, error) {
	if prevReading.IsNegative() || currReading.IsNegative() {
		return MeterValidationResult{}, ErrNegativeReading
	}
	if currReading.LessThan(prevReading) {
		return MeterValidationResult{}, fmt.Errorf("%w: curr=%s < prev=%s", ErrMeterRollback, currReading.StringFixed(2), prevReading.StringFixed(2))
	}

	usage := currReading.Sub(prevReading).Round(2)
	res := MeterValidationResult{
		UsageUnits: usage,
	}

	if prevMonthUsage != nil && prevMonthUsage.IsPositive() {
		// Flag anomaly if current usage is more than 200% of previous month's usage (usage > prev * 2)
		threshold := prevMonthUsage.Mul(decimal.NewFromInt(2))
		if usage.GreaterThan(threshold) {
			pct := usage.Div(*prevMonthUsage).Mul(decimal.NewFromInt(100)).Round(0)
			res.IsAnomaly = true
			res.AnomalyNote = fmt.Sprintf("Usage is %s%% of previous month (%s -> %s units)", pct.String(), prevMonthUsage.StringFixed(2), usage.StringFixed(2))
		}
	}

	return res, nil
}

type RecordMeterInput struct {
	RoomID        uuid.UUID
	BillingPeriod string
	UtilityType   string
	PrevReading   decimal.Decimal
	CurrReading   decimal.Decimal
	RecordedBy    string
}

type MeterService struct {
	pool *pgxpool.Pool
}

func NewMeterService(pool *pgxpool.Pool) *MeterService {
	return &MeterService{pool: pool}
}

func (s *MeterService) RecordMeterReading(ctx context.Context, in RecordMeterInput) (db.MeterReading, error) {
	if err := ValidateBillingPeriod(in.BillingPeriod); err != nil {
		return db.MeterReading{}, err
	}
	utilityType := strings.ToUpper(strings.TrimSpace(in.UtilityType))
	if utilityType != domain.UtilityWater && utilityType != domain.UtilityElectric {
		return db.MeterReading{}, ErrInvalidUtilityType
	}
	actor := strings.TrimSpace(in.RecordedBy)
	if actor == "" {
		actor = "staff"
	}

	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return db.MeterReading{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := db.New(tx)

	// Real-world rule: lock meter edits once a non-VOID invoice exists for this room+period
	var hasActiveInvoice bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM invoices
			WHERE room_id = $1 AND billing_period = $2 AND status <> 'VOID'
		)
	`, in.RoomID, in.BillingPeriod).Scan(&hasActiveInvoice); err != nil {
		return db.MeterReading{}, err
	}
	if hasActiveInvoice {
		return db.MeterReading{}, ErrMeterLockedByInvoice
	}

	// Look up previous period usage for anomaly comparison
	var prevMonthUsage *decimal.Decimal
	if prevRec, err := qtx.GetLatestMeterReadingBefore(ctx, db.GetLatestMeterReadingBeforeParams{
		RoomID:        in.RoomID,
		UtilityType:   utilityType,
		BillingPeriod: in.BillingPeriod,
	}); err == nil {
		u := prevRec.UsageUnits
		prevMonthUsage = &u
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return db.MeterReading{}, err
	}

	validation, err := ValidateMeterReading(in.PrevReading, in.CurrReading, prevMonthUsage)
	if err != nil {
		return db.MeterReading{}, err
	}

	// Check if updating an existing reading for audit trail
	var beforeJSON []byte
	action := "METER_RECORDED"
	if existing, err := qtx.GetMeterReading(ctx, db.GetMeterReadingParams{
		RoomID:        in.RoomID,
		BillingPeriod: in.BillingPeriod,
		UtilityType:   utilityType,
	}); err == nil {
		action = "METER_UPDATED"
		beforeJSON, _ = json.Marshal(existing)
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return db.MeterReading{}, err
	}

	saved, err := qtx.UpsertMeterReading(ctx, db.UpsertMeterReadingParams{
		RoomID:        in.RoomID,
		BillingPeriod: in.BillingPeriod,
		UtilityType:   utilityType,
		PrevReading:   in.PrevReading.Round(2),
		CurrReading:   in.CurrReading.Round(2),
		UsageUnits:    validation.UsageUnits,
		IsAnomaly:     validation.IsAnomaly,
		AnomalyNote:   validation.AnomalyNote,
		RecordedBy:    actor,
	})
	if err != nil {
		return db.MeterReading{}, err
	}

	afterJSON, _ := json.Marshal(saved)
	if _, err := qtx.InsertAuditLog(ctx, db.InsertAuditLogParams{
		EntityType: "METER_READING",
		EntityID:   saved.ID,
		Action:     action,
		Actor:      actor,
		BeforeData: beforeJSON,
		AfterData:  afterJSON,
	}); err != nil {
		return db.MeterReading{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return db.MeterReading{}, err
	}
	return saved, nil
}
