package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/dorm-billing-engine/api/internal/db"
	"github.com/dorm-billing-engine/api/internal/domain"
	"github.com/dorm-billing-engine/api/internal/service"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shopspring/decimal"
)

type MeterRowDTO struct {
	ID            *uuid.UUID   `json:"id,omitempty"`
	RoomID        uuid.UUID    `json:"room_id"`
	RoomNumber    string       `json:"room_number"`
	Floor         int32        `json:"floor"`
	TenantName    string       `json:"tenant_name"`
	BillingPeriod string       `json:"billing_period"`
	UtilityType   string       `json:"utility_type"`
	PrevReading   domain.Money `json:"prev_reading"`
	CurrReading   domain.Money `json:"curr_reading"`
	UsageUnits    domain.Money `json:"usage_units"`
	Recorded      bool         `json:"recorded"`
	IsAnomaly     bool         `json:"is_anomaly"`
	AnomalyNote   string       `json:"anomaly_note"`
	RecordedBy    string       `json:"recorded_by"`
	UpdatedAt     *time.Time   `json:"updated_at,omitempty"`
}

func (s *Server) handleListMeters(w http.ResponseWriter, r *http.Request) {
	period := r.URL.Query().Get("period")
	if period == "" {
		period = time.Now().Format("2006-01")
	}
	if err := service.ValidateBillingPeriod(period); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	ctx := r.Context()
	q := db.New(s.pool)

	rooms, err := q.ListOccupiedRooms(ctx)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load occupied rooms")
		return
	}

	existing, err := q.ListMeterReadingsByPeriod(ctx, period)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load meter readings")
		return
	}

	existingMap := make(map[string]db.MeterReadingWithRoom, len(existing))
	for _, m := range existing {
		existingMap[m.RoomID.String()+":"+m.UtilityType] = m
	}

	rows := make([]MeterRowDTO, 0, len(rooms)*2)
	for _, rm := range rooms {
		for _, ut := range []string{domain.UtilityElectric, domain.UtilityWater} {
			key := rm.ID.String() + ":" + ut
			if rec, ok := existingMap[key]; ok {
				id := rec.ID
				ts := rec.CreatedAt
				rows = append(rows, MeterRowDTO{
					ID:            &id,
					RoomID:        rm.ID,
					RoomNumber:    rm.RoomNumber,
					Floor:         rm.Floor,
					TenantName:    rm.TenantName,
					BillingPeriod: period,
					UtilityType:   ut,
					PrevReading:   domain.NewMoney(rec.PrevReading),
					CurrReading:   domain.NewMoney(rec.CurrReading),
					UsageUnits:    domain.NewMoney(rec.UsageUnits),
					Recorded:      true,
					IsAnomaly:     rec.IsAnomaly,
					AnomalyNote:   rec.AnomalyNote,
					RecordedBy:    rec.RecordedBy,
					UpdatedAt:     &ts,
				})
				continue
			}

			// Not recorded yet for this period: prefill prev_reading from last recorded period
			prevVal := decimal.Zero
			if prevRec, err := q.GetLatestMeterReadingBefore(ctx, db.GetLatestMeterReadingBeforeParams{
				RoomID:        rm.ID,
				UtilityType:   ut,
				BillingPeriod: period,
			}); err == nil {
				prevVal = prevRec.CurrReading
			} else if !errors.Is(err, pgx.ErrNoRows) {
				writeError(w, http.StatusInternalServerError, "failed to load previous meter reading")
				return
			}

			rows = append(rows, MeterRowDTO{
				RoomID:        rm.ID,
				RoomNumber:    rm.RoomNumber,
				Floor:         rm.Floor,
				TenantName:    rm.TenantName,
				BillingPeriod: period,
				UtilityType:   ut,
				PrevReading:   domain.NewMoney(prevVal),
				CurrReading:   domain.NewMoney(prevVal),
				UsageUnits:    domain.NewMoney(decimal.Zero),
				Recorded:      false,
			})
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"billing_period": period,
		"readings":       rows,
	})
}

type RecordMeterRequest struct {
	RoomID        uuid.UUID    `json:"room_id"`
	BillingPeriod string       `json:"billing_period"`
	UtilityType   string       `json:"utility_type"`
	PrevReading   domain.Money `json:"prev_reading"`
	CurrReading   domain.Money `json:"curr_reading"`
	RecordedBy    string       `json:"recorded_by"`
}

func (s *Server) handleRecordMeter(w http.ResponseWriter, r *http.Request) {
	var req RecordMeterRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	if req.RoomID == uuid.Nil {
		writeError(w, http.StatusBadRequest, "room_id is required")
		return
	}

	saved, err := s.meter.RecordMeterReading(r.Context(), service.RecordMeterInput{
		RoomID:        req.RoomID,
		BillingPeriod: req.BillingPeriod,
		UtilityType:   req.UtilityType,
		PrevReading:   req.PrevReading.Decimal,
		CurrReading:   req.CurrReading.Decimal,
		RecordedBy:    req.RecordedBy,
	})
	if err != nil {
		if errors.Is(err, service.ErrMeterLockedByInvoice) {
			writeError(w, http.StatusConflict, err.Error())
			return
		}
		if errors.Is(err, service.ErrMeterRollback) ||
			errors.Is(err, service.ErrNegativeReading) ||
			errors.Is(err, service.ErrInvalidUtilityType) ||
			errors.Is(err, service.ErrInvalidBillingPeriod) {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to record meter reading")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"id":             saved.ID,
		"room_id":        saved.RoomID,
		"billing_period": saved.BillingPeriod,
		"utility_type":   saved.UtilityType,
		"prev_reading":   domain.NewMoney(saved.PrevReading),
		"curr_reading":   domain.NewMoney(saved.CurrReading),
		"usage_units":    domain.NewMoney(saved.UsageUnits),
		"is_anomaly":     saved.IsAnomaly,
		"anomaly_note":   saved.AnomalyNote,
		"recorded_by":    saved.RecordedBy,
		"created_at":     saved.CreatedAt,
	})
}
