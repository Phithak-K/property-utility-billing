package handler

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/dorm-billing-engine/api/internal/db"
	"github.com/dorm-billing-engine/api/internal/domain"
	"github.com/dorm-billing-engine/api/internal/service"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type InvoiceDTO struct {
	ID               uuid.UUID    `json:"id"`
	InvoiceCode      string       `json:"invoice_code"`
	RoomID           uuid.UUID    `json:"room_id"`
	RoomNumber       string       `json:"room_number"`
	Floor            int32        `json:"floor"`
	TenantName       string       `json:"tenant_name"`
	BillingPeriod    string       `json:"billing_period"`
	RentAmount       domain.Money `json:"rent_amount"`
	CommonFeeAmount  domain.Money `json:"common_fee_amount"`
	WaterAmount      domain.Money `json:"water_amount"`
	ElectricAmount   domain.Money `json:"electric_amount"`
	LateFeeAmount    domain.Money `json:"late_fee_amount"`
	TotalAmount      domain.Money `json:"total_amount"`
	Status           string       `json:"status"`
	IdempotencyKey   string       `json:"idempotency_key"`
	DueDate          string       `json:"due_date"`
	PaidAt           *time.Time   `json:"paid_at"`
	PaymentSlipData  string       `json:"payment_slip_data,omitempty"`
	SlipSubmittedAt  *time.Time   `json:"slip_submitted_at,omitempty"`
	SlipRejectReason string       `json:"slip_reject_reason,omitempty"`
	CreatedAt        time.Time    `json:"created_at"`
}

func toInvoiceDTO(inv db.InvoiceWithRoom) InvoiceDTO {
	return InvoiceDTO{
		ID:               inv.ID,
		InvoiceCode:      inv.InvoiceCode,
		RoomID:           inv.RoomID,
		RoomNumber:       inv.RoomNumber,
		Floor:            inv.Floor,
		TenantName:       inv.TenantName,
		BillingPeriod:    inv.BillingPeriod,
		RentAmount:       domain.NewMoney(inv.RentAmount),
		CommonFeeAmount:  domain.NewMoney(inv.CommonFeeAmount),
		WaterAmount:      domain.NewMoney(inv.WaterAmount),
		ElectricAmount:   domain.NewMoney(inv.ElectricAmount),
		LateFeeAmount:    domain.NewMoney(inv.LateFeeAmount),
		TotalAmount:      domain.NewMoney(inv.TotalAmount),
		Status:           inv.Status,
		IdempotencyKey:   inv.IdempotencyKey,
		DueDate:          inv.DueDate.Format("2006-01-02"),
		PaidAt:           inv.PaidAt,
		PaymentSlipData:  inv.PaymentSlipData,
		SlipSubmittedAt:  inv.SlipSubmittedAt,
		SlipRejectReason: inv.SlipRejectReason,
		CreatedAt:        inv.CreatedAt,
	}
}

func (s *Server) handleListInvoices(w http.ResponseWriter, r *http.Request) {
	period := r.URL.Query().Get("period")
	if period != "" {
		if err := service.ValidateBillingPeriod(period); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
	}

	q := db.New(s.pool)
	list, err := q.ListInvoices(r.Context(), period)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list invoices")
		return
	}

	out := make([]InvoiceDTO, 0, len(list))
	for _, inv := range list {
		out = append(out, toInvoiceDTO(inv))
	}
	writeJSON(w, http.StatusOK, map[string]any{"invoices": out})
}

type GenerateInvoicesRequest struct {
	BillingPeriod string `json:"billing_period"`
	Actor         string `json:"actor"`
}

func (s *Server) handleGenerateInvoices(w http.ResponseWriter, r *http.Request) {
	var req GenerateInvoicesRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	if req.BillingPeriod == "" {
		req.BillingPeriod = time.Now().Format("2006-01")
	}
	if req.Actor == "" {
		req.Actor = "manual-trigger"
	}

	result, err := s.billing.GenerateMonthlyInvoices(r.Context(), req.BillingPeriod, req.Actor)
	if err != nil {
		if errors.Is(err, service.ErrInvalidBillingPeriod) {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, result)
}

func (s *Server) handlePayInvoice(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid invoice id")
		return
	}
	actor := r.Header.Get("X-Actor")
	updated, err := service.MarkInvoicePaid(r.Context(), s.pool, id, actor)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, http.StatusConflict, "invoice cannot be marked as paid (not found or already paid/void)")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to mark invoice paid")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id":      updated.ID,
		"status":  updated.Status,
		"paid_at": updated.PaidAt,
	})
}

func (s *Server) handleVoidInvoice(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid invoice id")
		return
	}
	actor := r.Header.Get("X-Actor")
	updated, err := service.VoidInvoice(r.Context(), s.pool, id, actor)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, http.StatusConflict, "ไม่สามารถยกเลิกบิลได้ (บิลที่ชำระเงินแล้วหรือยกเลิกไปแล้วไม่สามารถ Void ได้)")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to void invoice")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id":     updated.ID,
		"status": updated.Status,
	})
}

func (s *Server) handleExportInvoicesCSV(w http.ResponseWriter, r *http.Request) {
	period := r.URL.Query().Get("period")
	if period != "" {
		if err := service.ValidateBillingPeriod(period); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
	}

	q := db.New(s.pool)
	list, err := q.ListInvoices(r.Context(), period)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load invoices for export")
		return
	}

	csvBytes, err := service.ExportInvoicesCSV(list)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to generate CSV")
		return
	}

	filename := "invoices-all.csv"
	if period != "" {
		filename = fmt.Sprintf("invoices-%s.csv", period)
	}

	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", filename))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(csvBytes)
}

func (s *Server) handleProcessOverdue(w http.ResponseWriter, r *http.Request) {
	actor := "owner-manual"
	if claims, ok := claimsFromContext(r.Context()); ok && claims.Sub != "" {
		actor = claims.Sub
	}
	res, err := s.overdue.ProcessOverdueInvoices(r.Context(), time.Now().UTC(), actor)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handleNotifyInvoice(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid invoice id")
		return
	}

	q := db.New(s.pool)
	all, err := q.ListInvoices(r.Context(), "")
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load invoice")
		return
	}

	var target *db.InvoiceWithRoom
	for i := range all {
		if all[i].ID == id {
			target = &all[i]
			break
		}
	}
	if target == nil {
		writeError(w, http.StatusNotFound, "invoice not found")
		return
	}

	res, err := s.notifier.NotifyInvoice(r.Context(), *target)
	if err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, res)
}

type SubmitSlipRequest struct {
	SlipDataURL string `json:"slip_data_url"`
}

func (s *Server) handleTenantSubmitSlip(w http.ResponseWriter, r *http.Request) {
	claims, ok := claimsFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "authentication required")
		return
	}
	roomID, err := uuid.Parse(claims.RoomID)
	if err != nil {
		writeError(w, http.StatusUnauthorized, "invalid room session")
		return
	}
	invoiceID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid invoice id")
		return
	}

	// Cap request body to 3MB to protect server memory
	r.Body = http.MaxBytesReader(w, r.Body, 3*1024*1024)
	var req SubmitSlipRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "ไม่สามารถอ่านไฟล์รูปสลิปได้ (ขนาดอาจเกิน 2MB)")
		return
	}

	actor := "tenant:" + claims.RoomNumber
	updated, err := service.SubmitPaymentSlip(r.Context(), s.pool, invoiceID, roomID, req.SlipDataURL, actor)
	if err != nil {
		if errors.Is(err, service.ErrInvalidSlipImage) {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if errors.Is(err, service.ErrSlipNotAllowed) || errors.Is(err, pgx.ErrNoRows) {
			writeError(w, http.StatusConflict, "ไม่สามารถแนบสลิปสำหรับใบแจ้งหนี้นี้ได้")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to submit payment slip")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"id":                updated.ID,
		"status":            updated.Status,
		"slip_submitted_at": updated.SlipSubmittedAt,
	})
}

type RejectSlipRequest struct {
	Reason string `json:"reason"`
}

func (s *Server) handleRejectInvoiceSlip(w http.ResponseWriter, r *http.Request) {
	invoiceID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid invoice id")
		return
	}
	var req RejectSlipRequest
	_ = json.NewDecoder(r.Body).Decode(&req)

	actor := "owner"
	if claims, ok := claimsFromContext(r.Context()); ok && claims.Sub != "" {
		actor = claims.Sub
	}

	updated, err := service.RejectPaymentSlip(r.Context(), s.pool, invoiceID, req.Reason, actor)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, http.StatusConflict, "ใบแจ้งหนี้นี้ไม่ได้อยู่ในสถานะรอตรวจสอบสลิป")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to reject payment slip")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"id":                 updated.ID,
		"status":             updated.Status,
		"slip_reject_reason": updated.SlipRejectReason,
	})
}
