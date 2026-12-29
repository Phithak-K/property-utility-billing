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
	cron           *cron.Cron
	billingSpec    string
	overdueSpec    string
	billingEntryID cron.EntryID
	overdueEntryID cron.EntryID
	billing        *service.BillingService
	overdue        *service.OverdueService
	mu             sync.RWMutex
	running        bool
	lastRunAt      *time.Time
}

type Status struct {
	Active          bool       `json:"active"`
	Schedule        string     `json:"schedule"`
	OverdueSchedule string     `json:"overdue_schedule"`
	NextRunAt       *time.Time `json:"next_run_at,omitempty"`
	LastRunAt       *time.Time `json:"last_run_at,omitempty"`
}

func NewBillingScheduler(billingSpec, overdueSpec string, billing *service.BillingService, overdue *service.OverdueService) *BillingScheduler {
	return &BillingScheduler{
		cron:        cron.New(),
		billingSpec: billingSpec,
		overdueSpec: overdueSpec,
		billing:     billing,
		overdue:     overdue,
	}
}

func (s *BillingScheduler) Start() error {
	s.mu.Lock()
	defer s.mu.Unlock()

	entryID, err := s.cron.AddFunc(s.billingSpec, func() {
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
	s.billingEntryID = entryID

	if s.overdue != nil && s.overdueSpec != "" {
		overdueID, err := s.cron.AddFunc(s.overdueSpec, func() {
			ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
			defer cancel()

			res, err := s.overdue.ProcessOverdueInvoices(ctx, time.Now().UTC(), "overdue-cron")
			if err != nil {
				log.Printf("[cron] Overdue check failed: %v", err)
				return
			}
			if res.UpdatedCount > 0 {
				log.Printf("[cron] Marked %d invoices OVERDUE (total late fees: %s)", res.UpdatedCount, res.TotalLateFees.String())
			}
		})
		if err != nil {
			return err
		}
		s.overdueEntryID = overdueID
	}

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
		Active:          s.running,
		Schedule:        s.billingSpec,
		OverdueSchedule: s.overdueSpec,
		LastRunAt:       s.lastRunAt,
	}
	if s.running {
		entry := s.cron.Entry(s.billingEntryID)
		if !entry.Next.IsZero() {
			next := entry.Next.UTC()
			st.NextRunAt = &next
		}
	}
	return st
}
