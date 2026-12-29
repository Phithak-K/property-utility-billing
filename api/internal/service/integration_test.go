package service

import (
	"context"
	"encoding/json"
	"os"
	"testing"
	"time"

	"github.com/dorm-billing-engine/api/internal/db"
	"github.com/dorm-billing-engine/api/internal/domain"
	pgxdecimal "github.com/jackc/pgx-shopspring-decimal"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shopspring/decimal"
)

// TestPostgresIntegration_ConstraintsIdempotencyAndOverdue runs against a real PostgreSQL 16
// instance when INTEGRATION_DATABASE_URL is provided (enabled in GitHub Actions CI).
func TestPostgresIntegration_ConstraintsIdempotencyAndOverdue(t *testing.T) {
	dsn := os.Getenv("INTEGRATION_DATABASE_URL")
	if dsn == "" {
		t.Skip("skipping PostgreSQL integration test (INTEGRATION_DATABASE_URL not set)")
	}

	ctx := context.Background()
	poolCfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatalf("parse dsn: %v", err)
	}
	poolCfg.AfterConnect = func(_ context.Context, conn *pgx.Conn) error {
		pgxdecimal.Register(conn.TypeMap())
		return nil
	}

	pool, err := pgxpool.NewWithConfig(ctx, poolCfg)
	if err != nil {
		t.Fatalf("connect pg: %v", err)
	}
	defer pool.Close()

	// Clean slate for repeatable runs
	_, _ = pool.Exec(ctx, `DROP SCHEMA public CASCADE; CREATE SCHEMA public;`)

	// 1. Run embedded SQL migrations (000001..000003)
	if err := db.RunMigrations(ctx, pool); err != nil {
		t.Fatalf("RunMigrations failed: %v", err)
	}

	q := db.New(pool)

	// 2. Seed tariffs + 1 occupied room
	waterCfg, _ := json.Marshal(domain.TariffConfig{UnitRate: "18.00", MinimumCharge: "100.00"})
	if _, err := q.CreateTariff(ctx, db.CreateTariffParams{
		UtilityType:   domain.UtilityWater,
		CalcMode:      domain.CalcModeFlat,
		RateConfig:    waterCfg,
		EffectiveFrom: time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC),
		IsActive:      true,
	}); err != nil {
		t.Fatalf("create water tariff: %v", err)
	}
	t1 := "150"
	elecCfg, _ := json.Marshal(domain.TariffConfig{
		Tiers: []domain.Tier{
			{UpTo: &t1, Rate: "7.00"},
			{UpTo: nil, Rate: "8.00"},
		},
	})
	if _, err := q.CreateTariff(ctx, db.CreateTariffParams{
		UtilityType:   domain.UtilityElectric,
		CalcMode:      domain.CalcModeTiered,
		RateConfig:    elecCfg,
		EffectiveFrom: time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC),
		IsActive:      true,
	}); err != nil {
		t.Fatalf("create electric tariff: %v", err)
	}

	room, err := q.CreateRoom(ctx, db.CreateRoomParams{
		RoomNumber:      "901",
		Floor:           9,
		AreaSqm:         decimal.RequireFromString("25.00"),
		BaseRent:        decimal.RequireFromString("5000.00"),
		CommonFeePerSqm: decimal.RequireFromString("20.00"), // 500.00
		Status:          "OCCUPIED",
		TenantName:      "Integration Test Tenant",
		TenantPhone:     "089-000-0901",
	})
	if err != nil {
		t.Fatalf("create room: %v", err)
	}

	// 3. Verify PostgreSQL CHECK constraint rejects meter rollback directly at DB level
	_, err = pool.Exec(ctx, `
		INSERT INTO meter_readings (room_id, billing_period, utility_type, prev_reading, curr_reading, usage_units, recorded_by)
		VALUES ($1, '2026-01', 'ELECTRIC', 500.00, 450.00, 0.00, 'test')
	`, room.ID)
	if err == nil {
		t.Fatalf("expected PostgreSQL CHECK constraint to reject curr_reading < prev_reading")
	}

	// 4. Record valid readings and run idempotent BillingService TWICE
	meterSvc := NewMeterService(pool)
	if _, err := meterSvc.RecordMeterReading(ctx, RecordMeterInput{
		RoomID:        room.ID,
		BillingPeriod: "2026-01",
		UtilityType:   domain.UtilityWater,
		PrevReading:   decimal.RequireFromString("100.00"),
		CurrReading:   decimal.RequireFromString("110.00"), // 10 * 18 = 180.00
		RecordedBy:    "it-test",
	}); err != nil {
		t.Fatalf("record water meter: %v", err)
	}
	if _, err := meterSvc.RecordMeterReading(ctx, RecordMeterInput{
		RoomID:        room.ID,
		BillingPeriod: "2026-01",
		UtilityType:   domain.UtilityElectric,
		PrevReading:   decimal.RequireFromString("1000.00"),
		CurrReading:   decimal.RequireFromString("1200.00"), // 150*7 + 50*8 = 1450.00
		RecordedBy:    "it-test",
	}); err != nil {
		t.Fatalf("record electric meter: %v", err)
	}

	billingSvc := NewBillingService(NewPgBillingStore(pool), 2)
	run1, err := billingSvc.GenerateMonthlyInvoices(ctx, "2026-01", "it-test")
	if err != nil {
		t.Fatalf("billing run 1 failed: %v", err)
	}
	// 5000 + 500 + 180 + 1450 = 7130.00
	if run1.CreatedCount != 1 || run1.SkippedCount != 0 || run1.TotalBilled.String() != "7130.00" {
		t.Fatalf("unexpected run 1 result: %+v", run1)
	}

	run2, err := billingSvc.GenerateMonthlyInvoices(ctx, "2026-01", "it-test-retry")
	if err != nil {
		t.Fatalf("billing run 2 failed: %v", err)
	}
	if run2.CreatedCount != 0 || run2.SkippedCount != 1 {
		t.Fatalf("expected 0 duplicates on run 2, got %+v", run2)
	}

	// 5. Verify OverdueService marks expired invoice OVERDUE + adds exact 150.00 late fee
	overdueSvc := NewOverdueService(pool, "150.00")
	// Due date for 2026-01 is 2026-02-05 -> checking on 2026-02-10 must mark it OVERDUE
	ovRes, err := overdueSvc.ProcessOverdueInvoices(ctx, time.Date(2026, 2, 10, 0, 0, 0, 0, time.UTC), "it-overdue")
	if err != nil {
		t.Fatalf("ProcessOverdueInvoices failed: %v", err)
	}
	if ovRes.UpdatedCount != 1 || ovRes.TotalLateFees.String() != "150.00" {
		t.Fatalf("unexpected overdue result: %+v", ovRes)
	}

	invoices, err := q.ListInvoices(ctx, "2026-01")
	if err != nil || len(invoices) != 1 {
		t.Fatalf("expected 1 invoice, got %d (err=%v)", len(invoices), err)
	}
	if invoices[0].Status != "OVERDUE" || invoices[0].TotalAmount.StringFixed(2) != "7280.00" {
		t.Fatalf("expected OVERDUE with total 7280.00, got status=%s total=%s", invoices[0].Status, invoices[0].TotalAmount.StringFixed(2))
	}
}
