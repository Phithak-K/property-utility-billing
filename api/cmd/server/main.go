package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/dorm-billing-engine/api/internal/config"
	"github.com/dorm-billing-engine/api/internal/db"
	"github.com/dorm-billing-engine/api/internal/handler"
	"github.com/dorm-billing-engine/api/internal/scheduler"
	"github.com/dorm-billing-engine/api/internal/service"
	pgxdecimal "github.com/jackc/pgx-shopspring-decimal"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelInfo,
	}))
	slog.SetDefault(logger)

	cfg := config.Load()

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	poolCfg, err := pgxpool.ParseConfig(cfg.DatabaseURL)
	if err != nil {
		slog.Error("failed to parse DATABASE_URL", "err", err)
		os.Exit(1)
	}
	poolCfg.AfterConnect = func(_ context.Context, conn *pgx.Conn) error {
		pgxdecimal.Register(conn.TypeMap())
		return nil
	}

	pool, err := connectWithRetry(ctx, poolCfg, 10)
	if err != nil {
		slog.Error("failed to connect to PostgreSQL", "err", err)
		os.Exit(1)
	}
	defer pool.Close()

	if err := db.RunMigrations(ctx, pool); err != nil {
		slog.Error("failed to run migrations", "err", err)
		os.Exit(1)
	}

	if cfg.AutoSeed {
		if err := service.SeedInitialData(ctx, pool); err != nil {
			slog.Warn("seed initial data failed", "err", err)
		}
	}

	billingSvc := service.NewBillingService(service.NewPgBillingStore(pool), cfg.BillingWorkers)
	meterSvc := service.NewMeterService(pool)
	overdueSvc := service.NewOverdueService(pool, cfg.LateFeeAmount)
	notifier := service.NewLINENotifier(cfg.LineChannelToken, cfg.LineDefaultTargetID, cfg.PublicPortalURL)

	sched := scheduler.NewBillingScheduler(cfg.BillingCron, cfg.OverdueCron, billingSvc, overdueSvc)
	if err := sched.Start(); err != nil {
		slog.Error("failed to start billing cron scheduler", "err", err)
		os.Exit(1)
	}
	defer sched.Stop()

	srv := handler.NewServer(pool, cfg, billingSvc, meterSvc, overdueSvc, notifier, sched)
	httpServer := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           srv.Router(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		slog.Info("dorm-billing-engine API started",
			"port", cfg.Port,
			"billing_cron", cfg.BillingCron,
			"overdue_cron", cfg.OverdueCron,
			"workers", cfg.BillingWorkers,
		)
		if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			slog.Error("http server terminated unexpectedly", "err", err)
			os.Exit(1)
		}
	}()

	<-ctx.Done()
	slog.Info("shutting down API server gracefully")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := httpServer.Shutdown(shutdownCtx); err != nil {
		slog.Error("graceful shutdown failed", "err", err)
	}
}

func connectWithRetry(ctx context.Context, poolCfg *pgxpool.Config, maxAttempts int) (*pgxpool.Pool, error) {
	var lastErr error
	for attempt := 1; attempt <= maxAttempts; attempt++ {
		pool, err := pgxpool.NewWithConfig(ctx, poolCfg)
		if err == nil {
			pingCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
			err = pool.Ping(pingCtx)
			cancel()
			if err == nil {
				slog.Info("connected to PostgreSQL", "attempt", attempt)
				return pool, nil
			}
			pool.Close()
		}
		lastErr = err
		slog.Warn("waiting for PostgreSQL", "attempt", attempt, "max_attempts", maxAttempts, "err", err)
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(2 * time.Second):
		}
	}
	return nil, lastErr
}
