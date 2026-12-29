package handler

import (
	"context"
	"net/http"
	"time"

	"github.com/dorm-billing-engine/api/internal/scheduler"
)

type HealthResponse struct {
	Status        string           `json:"status"`
	Database      string           `json:"database"`
	UptimeSeconds int64            `json:"uptime_seconds"`
	UptimeHuman   string           `json:"uptime_human"`
	Cron          scheduler.Status `json:"cron"`
	Timestamp     time.Time        `json:"timestamp"`
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()

	dbStatus := "ok"
	overall := "ok"
	httpStatus := http.StatusOK

	if err := s.pool.Ping(ctx); err != nil {
		dbStatus = "unreachable"
		overall = "degraded"
		httpStatus = http.StatusServiceUnavailable
	}

	uptime := time.Since(s.startedAt).Round(time.Second)
	writeJSON(w, httpStatus, HealthResponse{
		Status:        overall,
		Database:      dbStatus,
		UptimeSeconds: int64(uptime.Seconds()),
		UptimeHuman:   uptime.String(),
		Cron:          s.scheduler.Status(),
		Timestamp:     time.Now().UTC(),
	})
}
