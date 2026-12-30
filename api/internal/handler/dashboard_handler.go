package handler

import (
	"net/http"
	"time"

	"github.com/dorm-billing-engine/api/internal/db"
	"github.com/dorm-billing-engine/api/internal/domain"
	"github.com/shopspring/decimal"
)

type MonthlyComparisonPoint struct {
	Period       string       `json:"period"`
	TotalBilled  domain.Money `json:"total_billed"`
	TotalPaid    domain.Money `json:"total_paid"`
	UnpaidAmount domain.Money `json:"unpaid_amount"`
}

type AnomalyAlert struct {
	RoomNumber  string       `json:"room_number"`
	UtilityType string       `json:"utility_type"`
	UsageUnits  domain.Money `json:"usage_units"`
	Note        string       `json:"note"`
}

type DashboardSummaryResponse struct {
	CurrentPeriod        string                   `json:"current_period"`
	PreviousPeriod       string                   `json:"previous_period"`
	RevenueThisMonth     domain.Money             `json:"revenue_this_month"`
	RevenueLastMonth     domain.Money             `json:"revenue_last_month"`
	UnpaidBalance        domain.Money             `json:"unpaid_balance"`
	TotalRooms           int                      `json:"total_rooms"`
	OccupiedRooms        int                      `json:"occupied_rooms"`
	VacantRooms          int                      `json:"vacant_rooms"`
	MaintenanceRooms     int                      `json:"maintenance_rooms"`
	OccupancyRatePercent string                   `json:"occupancy_rate_percent"`
	AnomalyCount         int                      `json:"anomaly_count"`
	Anomalies            []AnomalyAlert           `json:"anomalies"`
	Comparison           []MonthlyComparisonPoint `json:"comparison"`
}

func (s *Server) handleDashboardSummary(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	q := db.New(s.pool)

	now := time.Now()
	currPeriod := r.URL.Query().Get("period")
	if currPeriod == "" {
		currPeriod = now.Format("2006-01")
	}
	parsedCurr, err := time.Parse("2006-01", currPeriod)
	if err != nil {
		writeError(w, http.StatusBadRequest, "period must be YYYY-MM")
		return
	}
	prevPeriod := parsedCurr.AddDate(0, -1, 0).Format("2006-01")

	rooms, err := q.ListRooms(ctx)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load rooms")
		return
	}

	var occupied, vacant, maintenance int
	for _, rm := range rooms {
		switch rm.Status {
		case "OCCUPIED":
			occupied++
		case "VACANT":
			vacant++
		case "MAINTENANCE":
			maintenance++
		}
	}

	occRate := decimal.Zero
	if len(rooms) > 0 {
		occRate = decimal.NewFromInt(int64(occupied)).
			Div(decimal.NewFromInt(int64(len(rooms)))).
			Mul(decimal.NewFromInt(100)).
			Round(1)
	}

	currInvoices, err := q.ListInvoices(ctx, currPeriod)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load current invoices")
		return
	}
	prevInvoices, err := q.ListInvoices(ctx, prevPeriod)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load previous invoices")
		return
	}

	summarize := func(list []db.InvoiceWithRoom) (billed, paid, unpaid decimal.Decimal) {
		for _, inv := range list {
			if inv.Status == "VOID" {
				continue
			}
			billed = billed.Add(inv.TotalAmount)
			if inv.Status == "PAID" {
				paid = paid.Add(inv.TotalAmount)
			} else {
				unpaid = unpaid.Add(inv.TotalAmount)
			}
		}
		return billed, paid, unpaid
	}

	currBilled, currPaid, currUnpaid := summarize(currInvoices)
	prevBilled, prevPaid, prevUnpaid := summarize(prevInvoices)

	// Overall unpaid balance across all periods
	allInvoices, err := q.ListInvoices(ctx, "")
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load all invoices")
		return
	}
	totalUnpaid := decimal.Zero
	for _, inv := range allInvoices {
		if inv.Status == "UNPAID" || inv.Status == "OVERDUE" || inv.Status == "PENDING_VERIFY" {
			totalUnpaid = totalUnpaid.Add(inv.TotalAmount)
		}
	}

	meters, err := q.ListMeterReadingsByPeriod(ctx, currPeriod)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load meter anomalies")
		return
	}

	anomalies := make([]AnomalyAlert, 0)
	for _, m := range meters {
		if m.IsAnomaly {
			anomalies = append(anomalies, AnomalyAlert{
				RoomNumber:  m.RoomNumber,
				UtilityType: m.UtilityType,
				UsageUnits:  domain.NewMoney(m.UsageUnits),
				Note:        m.AnomalyNote,
			})
		}
	}

	writeJSON(w, http.StatusOK, DashboardSummaryResponse{
		CurrentPeriod:        currPeriod,
		PreviousPeriod:       prevPeriod,
		RevenueThisMonth:     domain.NewMoney(currBilled),
		RevenueLastMonth:     domain.NewMoney(prevBilled),
		UnpaidBalance:        domain.NewMoney(totalUnpaid),
		TotalRooms:           len(rooms),
		OccupiedRooms:        occupied,
		VacantRooms:          vacant,
		MaintenanceRooms:     maintenance,
		OccupancyRatePercent: occRate.StringFixed(1),
		AnomalyCount:         len(anomalies),
		Anomalies:            anomalies,
		Comparison: []MonthlyComparisonPoint{
			{
				Period:       prevPeriod,
				TotalBilled:  domain.NewMoney(prevBilled),
				TotalPaid:    domain.NewMoney(prevPaid),
				UnpaidAmount: domain.NewMoney(prevUnpaid),
			},
			{
				Period:       currPeriod,
				TotalBilled:  domain.NewMoney(currBilled),
				TotalPaid:    domain.NewMoney(currPaid),
				UnpaidAmount: domain.NewMoney(currUnpaid),
			},
		},
	})
}
