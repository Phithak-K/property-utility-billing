package service

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"time"

	"github.com/dorm-billing-engine/api/internal/db"
	"github.com/dorm-billing-engine/api/internal/domain"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shopspring/decimal"
)

// SeedInitialData populates 12 rooms across 3 floors, default water & electric tariffs,
// and 2 months of realistic historical meter readings & invoices if the database is empty.
func SeedInitialData(ctx context.Context, pool *pgxpool.Pool) error {
	q := db.New(pool)

	existingRooms, err := q.ListRooms(ctx)
	if err != nil {
		return fmt.Errorf("check existing rooms: %w", err)
	}
	if len(existingRooms) > 0 {
		return nil
	}

	log.Println("[seed] Empty database detected — seeding 12 rooms, tariffs, and 2 months of billing history...")

	// 1. Seed active utility tariffs
	waterCfg, _ := json.Marshal(domain.TariffConfig{
		UnitRate:      "18.00",
		MinimumCharge: "100.00",
	})
	if _, err := q.CreateTariff(ctx, db.CreateTariffParams{
		UtilityType:   domain.UtilityWater,
		CalcMode:      domain.CalcModeFlat,
		RateConfig:    waterCfg,
		EffectiveFrom: time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC),
		IsActive:      true,
	}); err != nil {
		return fmt.Errorf("seed water tariff: %w", err)
	}

	tier1 := "150"
	tier2 := "400"
	electricCfg, _ := json.Marshal(domain.TariffConfig{
		MinimumCharge: "0.00",
		Tiers: []domain.Tier{
			{UpTo: &tier1, Rate: "7.00"},
			{UpTo: &tier2, Rate: "8.00"},
			{UpTo: nil, Rate: "9.00"},
		},
	})
	if _, err := q.CreateTariff(ctx, db.CreateTariffParams{
		UtilityType:   domain.UtilityElectric,
		CalcMode:      domain.CalcModeTiered,
		RateConfig:    electricCfg,
		EffectiveFrom: time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC),
		IsActive:      true,
	}); err != nil {
		return fmt.Errorf("seed electric tariff: %w", err)
	}

	// 2. Seed 12 rooms across 3 floors
	roomSeeds := []db.CreateRoomParams{
		{RoomNumber: "101", Floor: 1, AreaSqm: decimal.RequireFromString("24.00"), BaseRent: decimal.RequireFromString("4500.00"), CommonFeePerSqm: decimal.RequireFromString("15.00"), Status: "OCCUPIED", TenantName: "สมชาย ใจดี", TenantPhone: "081-234-5601"},
		{RoomNumber: "102", Floor: 1, AreaSqm: decimal.RequireFromString("24.00"), BaseRent: decimal.RequireFromString("4500.00"), CommonFeePerSqm: decimal.RequireFromString("15.00"), Status: "OCCUPIED", TenantName: "สุภาวดี รักเรียน", TenantPhone: "081-234-5602"},
		{RoomNumber: "103", Floor: 1, AreaSqm: decimal.RequireFromString("28.00"), BaseRent: decimal.RequireFromString("5200.00"), CommonFeePerSqm: decimal.RequireFromString("15.00"), Status: "OCCUPIED", TenantName: "กิตติพงษ์ วัฒนา", TenantPhone: "081-234-5603"},
		{RoomNumber: "104", Floor: 1, AreaSqm: decimal.RequireFromString("28.00"), BaseRent: decimal.RequireFromString("5200.00"), CommonFeePerSqm: decimal.RequireFromString("15.00"), Status: "VACANT", TenantName: "", TenantPhone: ""},

		{RoomNumber: "201", Floor: 2, AreaSqm: decimal.RequireFromString("26.00"), BaseRent: decimal.RequireFromString("4900.00"), CommonFeePerSqm: decimal.RequireFromString("15.00"), Status: "OCCUPIED", TenantName: "พิมพ์ชนก ศรีสุข", TenantPhone: "089-441-2201"},
		{RoomNumber: "202", Floor: 2, AreaSqm: decimal.RequireFromString("26.00"), BaseRent: decimal.RequireFromString("4900.00"), CommonFeePerSqm: decimal.RequireFromString("15.00"), Status: "OCCUPIED", TenantName: "ธนากร เจริญกิจ", TenantPhone: "089-441-2202"},
		{RoomNumber: "203", Floor: 2, AreaSqm: decimal.RequireFromString("32.00"), BaseRent: decimal.RequireFromString("6000.00"), CommonFeePerSqm: decimal.RequireFromString("15.00"), Status: "OCCUPIED", TenantName: "นภัสสร อินทร์แก้ว", TenantPhone: "089-441-2203"},
		{RoomNumber: "204", Floor: 2, AreaSqm: decimal.RequireFromString("32.00"), BaseRent: decimal.RequireFromString("6000.00"), CommonFeePerSqm: decimal.RequireFromString("15.00"), Status: "MAINTENANCE", TenantName: "", TenantPhone: ""},

		{RoomNumber: "301", Floor: 3, AreaSqm: decimal.RequireFromString("30.00"), BaseRent: decimal.RequireFromString("5800.00"), CommonFeePerSqm: decimal.RequireFromString("18.00"), Status: "OCCUPIED", TenantName: "วรพจน์ บุญมี", TenantPhone: "092-778-3301"},
		{RoomNumber: "302", Floor: 3, AreaSqm: decimal.RequireFromString("30.00"), BaseRent: decimal.RequireFromString("5800.00"), CommonFeePerSqm: decimal.RequireFromString("18.00"), Status: "OCCUPIED", TenantName: "ชลธิชา ปัญญา", TenantPhone: "092-778-3302"},
		{RoomNumber: "303", Floor: 3, AreaSqm: decimal.RequireFromString("36.00"), BaseRent: decimal.RequireFromString("7200.00"), CommonFeePerSqm: decimal.RequireFromString("18.00"), Status: "OCCUPIED", TenantName: "ณัฐวุฒิ มั่นคง", TenantPhone: "092-778-3303"},
		{RoomNumber: "304", Floor: 3, AreaSqm: decimal.RequireFromString("36.00"), BaseRent: decimal.RequireFromString("7200.00"), CommonFeePerSqm: decimal.RequireFromString("18.00"), Status: "VACANT", TenantName: "", TenantPhone: ""},
	}

	var occupiedRooms []db.Room
	for _, rs := range roomSeeds {
		r, err := q.CreateRoom(ctx, rs)
		if err != nil {
			return fmt.Errorf("seed room %s: %w", rs.RoomNumber, err)
		}
		if r.Status == "OCCUPIED" {
			occupiedRooms = append(occupiedRooms, r)
		}
	}

	// 3. Seed 2 months of meter readings (last month & current month)
	now := time.Now()
	currPeriod := now.Format("2006-01")
	prevPeriod := now.AddDate(0, -1, 0).Format("2006-01")

	meterSvc := NewMeterService(pool)
	for idx, r := range occupiedRooms {
		baseWater := decimal.NewFromInt(int64(100 + idx*12))
		prevWaterUsage := decimal.NewFromInt(int64(6 + (idx % 4)))
		currWaterUsage := decimal.NewFromInt(int64(7 + (idx % 3)))

		baseElec := decimal.NewFromInt(int64(1200 + idx*85))
		prevElecUsage := decimal.NewFromInt(int64(120 + (idx%4)*25))
		currElecUsage := decimal.NewFromInt(int64(130 + (idx%3)*25))

		// Inject one realistic >200% anomaly on Room 202 electric meter for dashboard alerting
		if r.RoomNumber == "202" {
			currElecUsage = prevElecUsage.Mul(decimal.NewFromInt(3)).Add(decimal.NewFromInt(20))
		}

		// Previous month readings
		if _, err := meterSvc.RecordMeterReading(ctx, RecordMeterInput{
			RoomID:        r.ID,
			BillingPeriod: prevPeriod,
			UtilityType:   domain.UtilityWater,
			PrevReading:   baseWater,
			CurrReading:   baseWater.Add(prevWaterUsage),
			RecordedBy:    "seed-bot",
		}); err != nil {
			return fmt.Errorf("seed prev water %s: %w", r.RoomNumber, err)
		}
		if _, err := meterSvc.RecordMeterReading(ctx, RecordMeterInput{
			RoomID:        r.ID,
			BillingPeriod: prevPeriod,
			UtilityType:   domain.UtilityElectric,
			PrevReading:   baseElec,
			CurrReading:   baseElec.Add(prevElecUsage),
			RecordedBy:    "seed-bot",
		}); err != nil {
			return fmt.Errorf("seed prev electric %s: %w", r.RoomNumber, err)
		}

		// Current month readings
		prevWaterEnd := baseWater.Add(prevWaterUsage)
		if _, err := meterSvc.RecordMeterReading(ctx, RecordMeterInput{
			RoomID:        r.ID,
			BillingPeriod: currPeriod,
			UtilityType:   domain.UtilityWater,
			PrevReading:   prevWaterEnd,
			CurrReading:   prevWaterEnd.Add(currWaterUsage),
			RecordedBy:    "seed-bot",
		}); err != nil {
			return fmt.Errorf("seed curr water %s: %w", r.RoomNumber, err)
		}
		prevElecEnd := baseElec.Add(prevElecUsage)
		if _, err := meterSvc.RecordMeterReading(ctx, RecordMeterInput{
			RoomID:        r.ID,
			BillingPeriod: currPeriod,
			UtilityType:   domain.UtilityElectric,
			PrevReading:   prevElecEnd,
			CurrReading:   prevElecEnd.Add(currElecUsage),
			RecordedBy:    "seed-bot",
		}); err != nil {
			return fmt.Errorf("seed curr electric %s: %w", r.RoomNumber, err)
		}
	}

	// 4. Generate invoices for both months via the real idempotent BillingService
	billingSvc := NewBillingService(NewPgBillingStore(pool), 4)
	if _, err := billingSvc.GenerateMonthlyInvoices(ctx, prevPeriod, "seed-bot"); err != nil {
		return fmt.Errorf("seed prev invoices: %w", err)
	}
	if _, err := billingSvc.GenerateMonthlyInvoices(ctx, currPeriod, "seed-bot"); err != nil {
		return fmt.Errorf("seed curr invoices: %w", err)
	}

	// Mark all previous month invoices as PAID, and half of current month as PAID
	prevInvoices, err := q.ListInvoices(ctx, prevPeriod)
	if err == nil {
		for _, inv := range prevInvoices {
			_, _ = MarkInvoicePaid(ctx, pool, inv.ID, "seed-bot")
		}
	}
	currInvoices, err := q.ListInvoices(ctx, currPeriod)
	if err == nil {
		for i, inv := range currInvoices {
			if i%2 == 0 {
				_, _ = MarkInvoicePaid(ctx, pool, inv.ID, "seed-bot")
			}
		}
	}

	log.Printf("[seed] Seeded %d rooms and invoices for %s and %s", len(roomSeeds), prevPeriod, currPeriod)
	return nil
}
