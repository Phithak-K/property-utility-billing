package handler

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/dorm-billing-engine/api/internal/db"
	"github.com/dorm-billing-engine/api/internal/domain"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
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
	Status      string `json:"status"`
	TenantName  string `json:"tenant_name"`
	TenantPhone string `json:"tenant_phone"`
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

	q := db.New(s.pool)
	updated, err := q.UpdateRoomStatus(r.Context(), db.UpdateRoomStatusParams{
		ID:          id,
		Status:      status,
		TenantName:  strings.TrimSpace(req.TenantName),
		TenantPhone: strings.TrimSpace(req.TenantPhone),
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update room")
		return
	}

	writeJSON(w, http.StatusOK, toRoomDTO(updated))
}
