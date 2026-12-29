package handler

import (
	"encoding/json"
	"net/http"
	"strconv"
	"time"

	"github.com/dorm-billing-engine/api/internal/db"
	"github.com/google/uuid"
)

type AuditLogDTO struct {
	ID         uuid.UUID       `json:"id"`
	EntityType string          `json:"entity_type"`
	EntityID   uuid.UUID       `json:"entity_id"`
	Action     string          `json:"action"`
	Actor      string          `json:"actor"`
	BeforeData json.RawMessage `json:"before_data"`
	AfterData  json.RawMessage `json:"after_data"`
	CreatedAt  time.Time       `json:"created_at"`
}

func (s *Server) handleListAuditLogs(w http.ResponseWriter, r *http.Request) {
	limit := int32(100)
	if raw := r.URL.Query().Get("limit"); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n > 0 && n <= 500 {
			limit = int32(n)
		}
	}

	q := db.New(s.pool)
	logs, err := q.ListAuditLogs(r.Context(), limit)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load audit logs")
		return
	}

	out := make([]AuditLogDTO, 0, len(logs))
	for _, l := range logs {
		var before json.RawMessage
		if len(l.BeforeData) > 0 {
			before = json.RawMessage(l.BeforeData)
		}
		var after json.RawMessage
		if len(l.AfterData) > 0 {
			after = json.RawMessage(l.AfterData)
		}
		out = append(out, AuditLogDTO{
			ID:         l.ID,
			EntityType: l.EntityType,
			EntityID:   l.EntityID,
			Action:     l.Action,
			Actor:      l.Actor,
			BeforeData: before,
			AfterData:  after,
			CreatedAt:  l.CreatedAt,
		})
	}

	writeJSON(w, http.StatusOK, map[string]any{"logs": out})
}
