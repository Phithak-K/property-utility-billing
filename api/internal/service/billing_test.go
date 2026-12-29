package service

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/dorm-billing-engine/api/internal/db"
	"github.com/dorm-billing-engine/api/internal/domain"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shopspring/decimal"
)

func TestTieredUtilityCalculation_DecimalPrecision(t *testing.T) {
	t1 := "150"
	t2 := "400"
	cfgBytes, err := json.Marshal(domain.TariffConfig{
		MinimumCharge: "50.00",
		Tiers: []domain.Tier{
			{UpTo: &t1, Rate: "7.00"},
			{UpTo: &t2, Rate: "8.00"},
			{UpTo: nil, Rate: "9.00"},
		},
	})
	if err != nil {
		t.Fatalf("marshal tariff: %v", err)
	}

	tests := []struct {
		name     string
		usage    string
		expected string
	}{
		{
			name:     "below minimum charge applies floor",
			usage:    "5.00", // 5 * 7 = 35 < 50 -> 50.00
			expected: "50.00",
		},
		{
			name:     "within first tier",
			usage:    "100.50", // 100.50 * 7.00 = 703.50
			expected: "703.50",
		},
		{
			name:     "across first and second tiers",
			usage:    "250.00", // 150*7 (1050) + 100*8 (800) = 1850.00
			expected: "1850.00",
		},
		{
			name:     "across all three tiers with fractional units",
			usage:    "450.25", // 150*7 (1050) + 250*8 (2000) + 50.25*9 (452.25) = 3502.25
			expected: "3502.25",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			usage := decimal.RequireFromString(tc.usage)
			got, err := domain.CalculateUtilityCharge(usage, domain.CalcModeTiered, cfgBytes)
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if got.StringFixed(2) != tc.expected {
				t.Fatalf("got %s, want %s", got.StringFixed(2), tc.expected)
			}
		})
	}
}

func TestValidateMeterReading_RollbackRejectedAndAnomalyFlagged(t *testing.T) {
	// 1. Rollback must be rejected
	_, err := ValidateMeterReading(
		decimal.RequireFromString("500.00"),
		decimal.RequireFromString("499.99"),
		nil,
	)
	if !errors.Is(err, ErrMeterRollback) {
		t.Fatalf("expected ErrMeterRollback, got %v", err)
	}

	// 2. Normal reading (<= 200% of prev month) is valid and not an anomaly
	prevUsage := decimal.RequireFromString("100.00")
	res, err := ValidateMeterReading(
		decimal.RequireFromString("500.00"),
		decimal.RequireFromString("650.00"),
		&prevUsage,
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if res.UsageUnits.StringFixed(2) != "150.00" {
		t.Fatalf("got usage %s, want 150.00", res.UsageUnits.StringFixed(2))
	}
	if res.IsAnomaly {
		t.Fatalf("expected IsAnomaly=false for 150%% of prev month")
	}

	// 3. Spike > 200% of prev month must be flagged
	spike, err := ValidateMeterReading(
		decimal.RequireFromString("500.00"),
		decimal.RequireFromString("750.00"),
		&prevUsage,
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !spike.IsAnomaly {
		t.Fatalf("expected IsAnomaly=true for 250%% spike")
	}
	if spike.AnomalyNote == "" {
		t.Fatalf("expected non-empty anomaly note")
	}
}

// inMemoryBillingStore simulates PostgreSQL UNIQUE(idempotency_key) behavior for unit testing.
type inMemoryBillingStore struct {
	mu       sync.Mutex
	rooms    []db.Room
	tariffs  map[string]db.UtilityTariff
	readings map[string]db.MeterReading
	invoices map[string]db.Invoice
}

func (m *inMemoryBillingStore) ListOccupiedRooms(_ context.Context) ([]db.Room, error) {
	return m.rooms, nil
}

func (m *inMemoryBillingStore) GetActiveTariff(_ context.Context, utilityType string) (db.UtilityTariff, error) {
	t, ok := m.tariffs[utilityType]
	if !ok {
		return db.UtilityTariff{}, pgx.ErrNoRows
	}
	return t, nil
}

func (m *inMemoryBillingStore) GetMeterReading(_ context.Context, arg db.GetMeterReadingParams) (db.MeterReading, error) {
	key := arg.RoomID.String() + ":" + arg.BillingPeriod + ":" + arg.UtilityType
	r, ok := m.readings[key]
	if !ok {
		return db.MeterReading{}, pgx.ErrNoRows
	}
	return r, nil
}

func (m *inMemoryBillingStore) CreateInvoiceWithAudit(_ context.Context, params db.CreateInvoiceIdempotentParams, _ string) (db.Invoice, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	if _, exists := m.invoices[params.IdempotencyKey]; exists {
		return db.Invoice{}, false, nil
	}

	inv := db.Invoice{
		ID:              uuid.New(),
		InvoiceCode:     params.InvoiceCode,
		RoomID:          params.RoomID,
		BillingPeriod:   params.BillingPeriod,
		RentAmount:      params.RentAmount,
		CommonFeeAmount: params.CommonFeeAmount,
		WaterAmount:     params.WaterAmount,
		ElectricAmount:  params.ElectricAmount,
		LateFeeAmount:   params.LateFeeAmount,
		TotalAmount:     params.TotalAmount,
		Status:          "UNPAID",
		IdempotencyKey:  params.IdempotencyKey,
		DueDate:         params.DueDate,
		CreatedAt:       time.Now(),
	}
	m.invoices[params.IdempotencyKey] = inv
	return inv, true, nil
}

func TestIdempotentInvoiceGeneration_RunningTwiceCreatesZeroDuplicates(t *testing.T) {
	room1 := db.Room{
		ID:              uuid.New(),
		RoomNumber:      "101",
		Floor:           1,
		AreaSqm:         decimal.RequireFromString("25.00"),
		BaseRent:        decimal.RequireFromString("4500.00"),
		CommonFeePerSqm: decimal.RequireFromString("15.00"), // 375.00
		Status:          "OCCUPIED",
	}
	room2 := db.Room{
		ID:              uuid.New(),
		RoomNumber:      "102",
		Floor:           1,
		AreaSqm:         decimal.RequireFromString("30.00"),
		BaseRent:        decimal.RequireFromString("5500.00"),
		CommonFeePerSqm: decimal.RequireFromString("15.00"), // 450.00
		Status:          "OCCUPIED",
	}

	waterCfg, _ := json.Marshal(domain.TariffConfig{UnitRate: "18.00", MinimumCharge: "100.00"})
	t1 := "100"
	elecCfg, _ := json.Marshal(domain.TariffConfig{
		Tiers: []domain.Tier{
			{UpTo: &t1, Rate: "7.00"},
			{UpTo: nil, Rate: "8.00"},
		},
	})

	period := "2026-12"
	store := &inMemoryBillingStore{
		rooms: []db.Room{room1, room2},
		tariffs: map[string]db.UtilityTariff{
			domain.UtilityWater:    {UtilityType: domain.UtilityWater, CalcMode: domain.CalcModeFlat, RateConfig: waterCfg},
			domain.UtilityElectric: {UtilityType: domain.UtilityElectric, CalcMode: domain.CalcModeTiered, RateConfig: elecCfg},
		},
		readings: map[string]db.MeterReading{
			room1.ID.String() + ":" + period + ":WATER":    {UsageUnits: decimal.RequireFromString("10.00")},  // 180.00
			room1.ID.String() + ":" + period + ":ELECTRIC": {UsageUnits: decimal.RequireFromString("120.00")}, // 100*7 + 20*8 = 860.00
			room2.ID.String() + ":" + period + ":WATER":    {UsageUnits: decimal.RequireFromString("4.00")},   // min 100.00
			room2.ID.String() + ":" + period + ":ELECTRIC": {UsageUnits: decimal.RequireFromString("80.00")},  // 560.00
		},
		invoices: make(map[string]db.Invoice),
	}

	svc := NewBillingService(store, 4)

	// First run: creates 2 invoices
	res1, err := svc.GenerateMonthlyInvoices(context.Background(), period, "test-cron")
	if err != nil {
		t.Fatalf("first run failed: %v", err)
	}
	if res1.CreatedCount != 2 || res1.SkippedCount != 0 || res1.FailedCount != 0 {
		t.Fatalf("first run unexpected counts: %+v", res1)
	}
	// Room1: 4500 + 375 + 180 + 860 = 5915.00
	// Room2: 5500 + 450 + 100 + 560 = 6610.00
	// Total: 12525.00
	if res1.TotalBilled.String() != "12525.00" {
		t.Fatalf("got total billed %s, want 12525.00", res1.TotalBilled.String())
	}

	// Second run: MUST create 0 duplicates and skip both
	res2, err := svc.GenerateMonthlyInvoices(context.Background(), period, "test-manual-retry")
	if err != nil {
		t.Fatalf("second run failed: %v", err)
	}
	if res2.CreatedCount != 0 || res2.SkippedCount != 2 || res2.FailedCount != 0 {
		t.Fatalf("second run should skip all duplicates, got: %+v", res2)
	}
	if len(store.invoices) != 2 {
		t.Fatalf("expected 2 total stored invoices, got %d", len(store.invoices))
	}
}

func TestCSVExport_BOMAndFormulaInjectionSanitization(t *testing.T) {
	invoices := []db.InvoiceWithRoom{
		{
			InvoiceCode:     "INV-202612-101",
			BillingPeriod:   "2026-12",
			RoomNumber:      "101",
			Floor:           1,
			TenantName:      "=CMD|' /C calc'!A0",
			RentAmount:      decimal.RequireFromString("4500.00"),
			CommonFeeAmount: decimal.RequireFromString("360.00"),
			WaterAmount:     decimal.RequireFromString("180.00"),
			ElectricAmount:  decimal.RequireFromString("910.00"),
			LateFeeAmount:   decimal.Zero,
			TotalAmount:     decimal.RequireFromString("5950.00"),
			Status:          "UNPAID",
			DueDate:         time.Date(2027, 1, 5, 0, 0, 0, 0, time.UTC),
		},
	}

	data, err := ExportInvoicesCSV(invoices)
	if err != nil {
		t.Fatalf("export failed: %v", err)
	}

	content := string(data)
	if !strings.HasPrefix(content, utf8BOM) {
		t.Fatalf("expected UTF-8 BOM prefix for Thai Excel compatibility")
	}
	if !strings.Contains(content, "'=CMD|") {
		t.Fatalf("expected formula-injection cell to be prefixed with single quote, got: %s", content)
	}
}
