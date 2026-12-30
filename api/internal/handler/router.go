package handler

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"os"
	"time"

	"github.com/dorm-billing-engine/api/internal/auth"
	"github.com/dorm-billing-engine/api/internal/config"
	appmw "github.com/dorm-billing-engine/api/internal/middleware"
	"github.com/dorm-billing-engine/api/internal/scheduler"
	"github.com/dorm-billing-engine/api/internal/service"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
)

type Server struct {
	pool              *pgxpool.Pool
	cfg               config.Config
	billing           *service.BillingService
	meter             *service.MeterService
	overdue           *service.OverdueService
	notifier          *service.LINENotifier
	scheduler         *scheduler.BillingScheduler
	tokens            *auth.TokenManager
	ownerPasswordHash []byte
	authLimiter       *appmw.IPRateLimiter
	startedAt         time.Time
}

func NewServer(
	pool *pgxpool.Pool,
	cfg config.Config,
	billing *service.BillingService,
	meter *service.MeterService,
	overdue *service.OverdueService,
	notifier *service.LINENotifier,
	sched *scheduler.BillingScheduler,
) *Server {
	var passHash []byte
	if cfg.OwnerPasswordHash != "" {
		passHash = []byte(cfg.OwnerPasswordHash)
	} else {
		hashed, err := bcrypt.GenerateFromPassword([]byte(cfg.OwnerPassword), bcrypt.DefaultCost)
		if err != nil {
			slog.Error("bcrypt hash owner password failed", "err", err)
			os.Exit(1)
		}
		passHash = hashed
	}

	return &Server{
		pool:              pool,
		cfg:               cfg,
		billing:           billing,
		meter:             meter,
		overdue:           overdue,
		notifier:          notifier,
		scheduler:         sched,
		tokens:            auth.NewTokenManager(cfg.JWTSecret),
		ownerPasswordHash: passHash,
		authLimiter:       appmw.NewIPRateLimiter(10, time.Minute),
		startedAt:         time.Now().UTC(),
	}
}

func (s *Server) Router() http.Handler {
	r := chi.NewRouter()

	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(structuredRequestLogger)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Timeout(30 * time.Second))
	r.Use(securityHeadersMiddleware)
	r.Use(corsMiddleware(s.cfg.CORSOrigins))

	r.Route("/api", func(r chi.Router) {
		// Public endpoints (no PII)
		r.Get("/health", s.handleHealth)
		r.Get("/public/rooms", s.handlePublicRooms)
		r.Get("/public/tariffs", s.handleListActiveTariffs)

		// Authentication endpoints (rate-limited: 10 req/min per IP)
		r.Group(func(r chi.Router) {
			r.Use(s.authLimiter.Middleware)
			r.Post("/auth/login", s.handleOwnerLogin)
			r.Post("/auth/tenant-login", s.handleTenantLogin)
		})
		r.Post("/auth/logout", s.handleLogout)
		r.Get("/auth/me", s.handleAuthMe)

		// Tenant-only endpoints (strictly scoped to authenticated tenant's own room)
		r.Group(func(r chi.Router) {
			r.Use(s.requireRole(auth.RoleTenant))
			r.Get("/tenant/me", s.handleTenantMe)
			r.Post("/tenant/invoices/{id}/slip", s.handleTenantSubmitSlip)
		})

		// Owner-only endpoints (strictly blocked for unauthenticated & TENANT tokens)
		r.Group(func(r chi.Router) {
			r.Use(s.requireRole(auth.RoleOwner))

			r.Get("/dashboard/summary", s.handleDashboardSummary)

			r.Get("/rooms", s.handleListRooms)
			r.Patch("/rooms/{id}", s.handleUpdateRoom)

			r.Get("/tariffs", s.handleListActiveTariffs)
			r.Post("/tariffs", s.handleUpdateTariff)

			r.Get("/meters", s.handleListMeters)
			r.Post("/meters", s.handleRecordMeter)

			r.Get("/invoices", s.handleListInvoices)
			r.Post("/invoices/generate", s.handleGenerateInvoices)
			r.Post("/invoices/process-overdue", s.handleProcessOverdue)
			r.Get("/invoices/export", s.handleExportInvoicesCSV)
			r.Post("/invoices/{id}/pay", s.handlePayInvoice)
			r.Post("/invoices/{id}/void", s.handleVoidInvoice)
			r.Post("/invoices/{id}/reject-slip", s.handleRejectInvoiceSlip)
			r.Post("/invoices/{id}/notify", s.handleNotifyInvoice)

			r.Get("/audit-logs", s.handleListAuditLogs)
		})
	})

	return r
}

func structuredRequestLogger(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		ww := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		next.ServeHTTP(ww, r)
		slog.Info("http_request",
			"method", r.Method,
			"path", r.URL.Path,
			"status", ww.Status(),
			"bytes", ww.BytesWritten(),
			"duration_ms", time.Since(start).Milliseconds(),
			"request_id", middleware.GetReqID(r.Context()),
			"remote_ip", r.RemoteAddr,
		)
	})
}

func securityHeadersMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		next.ServeHTTP(w, r)
	})
}

func corsMiddleware(allowedOrigins []string) func(http.Handler) http.Handler {
	allowMap := make(map[string]bool, len(allowedOrigins))
	for _, o := range allowedOrigins {
		allowMap[o] = true
	}

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			origin := r.Header.Get("Origin")
			if origin != "" && allowMap[origin] {
				w.Header().Set("Access-Control-Allow-Origin", origin)
				w.Header().Set("Access-Control-Allow-Credentials", "true")
				w.Header().Set("Vary", "Origin")
				w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
				w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Actor")
				w.Header().Set("Access-Control-Expose-Headers", "Content-Disposition")
			}

			if r.Method == http.MethodOptions {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}
