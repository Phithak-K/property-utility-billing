package scheduler

import (
	"context"
	"log"
	"sync"
	"time"

	"github.com/dorm-billing-engine/api/internal/service"
	"github.com/robfig/cron/v3"
)

type BillingScheduler struct {
	cron      *cron.Cron
	spec      string
	entryID   cron.EntryID
	billing   *service.BillingService
	mu        sync.RWMutex
	running   bool
	lastRunAt *time.Time
}

type Status struct {
	Active    bool       `json:"active"`
	Schedule  string     `json:"schedule"`
	NextRunAt *time.Time `json:"next_run_at,omitempty"`
	LastRunAt *time.Time `json:"last_run_at,omitempty"`
}

func NewBillingScheduler(spec string, billing *service.BillingService) *BillingScheduler {
	return &BillingScheduler{
		cron:    cron.New(),
		spec:    spec,
		billing: billing,
	}
}

func (s *BillingScheduler) Start() error {
	s.mu.Lock()
	defer s.mu.Unlock()

	entryID, err := s.cron.AddFunc(s.spec, func() {
		period := time.Now().Format("2006-01")
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
		defer cancel()

		log.Printf("[cron] Running scheduled monthly billing for period %s", period)
		res, err := s.billing.GenerateMonthlyInvoices(ctx, period, "cron-scheduler")
		now := time.Now().UTC()

		s.mu.Lock()
		s.lastRunAt = &now
		s.mu.Unlock()

		if err != nil {
			log.Printf("[cron] Billing run failed for %s: %v", period, err)
			return
		}
		log.Printf("[cron] Billing run completed for %s: created=%d skipped=%d failed=%d total=%s",
			period, res.CreatedCount, res.SkippedCount, res.FailedCount, res.TotalBilled.String())
	})
	if err != nil {
		return err
	}

	s.entryID = entryID
	s.cron.Start()
	s.running = true
	return nil
}

func (s *BillingScheduler) Stop() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.running {
		ctx := s.cron.Stop()
		<-ctx.Done()
		s.running = false
	}
}

func (s *BillingScheduler) Status() Status {
	s.mu.RLock()
	defer s.mu.RUnlock()

	st := Status{
		Active:    s.running,
		Schedule:  s.spec,
		LastRunAt: s.lastRunAt,
	}
	if s.running {
		entry := s.cron.Entry(s.entryID)
		if !entry.Next.IsZero() {
			next := entry.Next.UTC()
			st.NextRunAt = &next
		}
	}
	return st
}
