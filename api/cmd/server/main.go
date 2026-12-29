package main

import (
	"context"
	"log"
	"net/http"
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
	cfg := config.Load()

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	poolCfg, err := pgxpool.ParseConfig(cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("parse DATABASE_URL: %v", err)
	}
	poolCfg.AfterConnect = func(_ context.Context, conn *pgx.Conn) error {
		pgxdecimal.Register(conn.TypeMap())
		return nil
	}

	pool, err := connectWithRetry(ctx, poolCfg, 10)
	if err != nil {
		log.Fatalf("connect database: %v", err)
	}
	defer pool.Close()

	if err := db.RunMigrations(ctx, pool); err != nil {
		log.Fatalf("run migrations: %v", err)
	}

	if cfg.AutoSeed {
		if err := service.SeedInitialData(ctx, pool); err != nil {
			log.Printf("[warn] seed initial data: %v", err)
		}
	}

	billingSvc := service.NewBillingService(service.NewPgBillingStore(pool), cfg.BillingWorkers)
	meterSvc := service.NewMeterService(pool)
	overdueSvc := service.NewOverdueService(pool, cfg.LateFeeAmount)
	notifier := service.NewLINENotifier(cfg.LineChannelToken, cfg.LineDefaultTargetID, cfg.PublicPortalURL)

	sched := scheduler.NewBillingScheduler(cfg.BillingCron, cfg.OverdueCron, billingSvc, overdueSvc)
	if err := sched.Start(); err != nil {
		log.Fatalf("start billing cron scheduler: %v", err)
	}
	defer sched.Stop()

	srv := handler.NewServer(pool, cfg, billingSvc, meterSvc, overdueSvc, notifier, sched)
	httpServer := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           srv.Router(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		log.Printf("dorm-billing-engine API listening on :%s (cron: %s)", cfg.Port, cfg.BillingCron)
		if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("http server error: %v", err)
		}
	}()

	<-ctx.Done()
	log.Println("Shutting down API server gracefully...")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := httpServer.Shutdown(shutdownCtx); err != nil {
		log.Printf("graceful shutdown error: %v", err)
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
				return pool, nil
			}
			pool.Close()
		}
		lastErr = err
		log.Printf("Waiting for PostgreSQL (attempt %d/%d): %v", attempt, maxAttempts, err)
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(2 * time.Second):
		}
	}
	return nil, lastErr
}
