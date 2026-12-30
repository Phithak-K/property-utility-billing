package handler

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/dorm-billing-engine/api/internal/db"
	"github.com/dorm-billing-engine/api/internal/domain"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shopspring/decimal"
)

type RoomDTO struct {
	ID              uuid.UUID    `json:"id"`
	RoomNumber      string       `json:"room_number"`
	Floor           int32        `json:"floor"`
	AreaSqm         domain.Money `json:"area_sqm"`
	BaseRent        domain.Money `json:"base_rent"`
	CommonFeePerSqm domain.Money `json:"common_fee_per_sqm"`
	CommonFeeTotal  domain.Money `json:"common_fee_total"`
	Status          string       `json:"status"`
	TenantName      string       `json:"tenant_name"`
	TenantPhone     string       `json:"tenant_phone"`
	UpdatedAt       time.Time    `json:"updated_at"`
}

func toRoomDTO(r db.Room) RoomDTO {
	return RoomDTO{
		ID:              r.ID,
		RoomNumber:      r.RoomNumber,
		Floor:           r.Floor,
		AreaSqm:         domain.NewMoney(r.AreaSqm),
		BaseRent:        domain.NewMoney(r.BaseRent),
		CommonFeePerSqm: domain.NewMoney(r.CommonFeePerSqm),
		CommonFeeTotal:  domain.NewMoney(domain.CalculateCommonFee(r.AreaSqm, r.CommonFeePerSqm)),
		Status:          r.Status,
		TenantName:      r.TenantName,
		TenantPhone:     r.TenantPhone,
		UpdatedAt:       r.UpdatedAt,
	}
}

func (s *Server) handleListRooms(w http.ResponseWriter, r *http.Request) {
	q := db.New(s.pool)
	rooms, err := q.ListRooms(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list rooms")
		return
	}

	out := make([]RoomDTO, 0, len(rooms))
	for _, rm := range rooms {
		out = append(out, toRoomDTO(rm))
	}
	writeJSON(w, http.StatusOK, map[string]any{"rooms": out})
}

type UpdateRoomRequest struct {
	Status        string `json:"status"`
	TenantName    string `json:"tenant_name"`
	TenantPhone   string `json:"tenant_phone"`
	ForceCheckout bool   `json:"force_checkout"`
}

func (s *Server) handleUpdateRoom(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid room id")
		return
	}

	var req UpdateRoomRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}

	status := strings.ToUpper(strings.TrimSpace(req.Status))
	if status != "VACANT" && status != "OCCUPIED" && status != "MAINTENANCE" {
		writeError(w, http.StatusBadRequest, "status must be VACANT, OCCUPIED, or MAINTENANCE")
		return
	}

	actor := "owner"
	if claims, ok := claimsFromContext(r.Context()); ok && claims.Sub != "" {
		actor = claims.Sub
	}

	ctx := r.Context()
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to begin room update transaction")
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := db.New(tx)
	before, err := qtx.GetRoomByID(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, http.StatusNotFound, "room not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to load room")
		return
	}

	// Check-out Guard: warn before vacating an OCCUPIED room that still has unpaid/overdue/pending bills
	if before.Status == "OCCUPIED" && status != "OCCUPIED" && !req.ForceCheckout {
		var unpaidCount int
		var unpaidTotal decimal.Decimal
		if err := tx.QueryRow(ctx, `
			SELECT COUNT(*), COALESCE(SUM(total_amount), 0)
			FROM invoices
			WHERE room_id = $1 AND status IN ('UNPAID', 'OVERDUE', 'PENDING_VERIFY')
		`, id).Scan(&unpaidCount, &unpaidTotal); err != nil {
			writeError(w, http.StatusInternalServerError, "failed to check unpaid invoices")
			return
		}
		if unpaidCount > 0 {
			writeJSON(w, http.StatusConflict, map[string]any{
				"error": fmt.Sprintf(
					"ห้อง %s ยังมีใบแจ้งหนี้ค้างชำระ %d รายการ (ยอดรวม ฿%s) กรุณายืนยันการย้ายออกหรือชำระบิลก่อน",
					before.RoomNumber, unpaidCount, unpaidTotal.StringFixed(2),
				),
				"unpaid_count":   unpaidCount,
				"unpaid_total":   domain.NewMoney(unpaidTotal),
				"requires_force": true,
			})
			return
		}
	}

	updated, err := qtx.UpdateRoomStatus(ctx, db.UpdateRoomStatusParams{
		ID:          id,
		Status:      status,
		TenantName:  strings.TrimSpace(req.TenantName),
		TenantPhone: strings.TrimSpace(req.TenantPhone),
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update room")
		return
	}

	beforeJSON, _ := json.Marshal(toRoomDTO(before))
	afterJSON, _ := json.Marshal(toRoomDTO(updated))
	if _, err := qtx.InsertAuditLog(ctx, db.InsertAuditLogParams{
		EntityType: "ROOM",
		EntityID:   updated.ID,
		Action:     "ROOM_UPDATED",
		Actor:      actor,
		BeforeData: beforeJSON,
		AfterData:  afterJSON,
	}); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to write room audit log")
		return
	}

	if err := tx.Commit(ctx); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to commit room update")
		return
	}

	writeJSON(w, http.StatusOK, toRoomDTO(updated))
}
