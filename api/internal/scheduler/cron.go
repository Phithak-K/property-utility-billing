package scheduler

import (
	"context"
	"log/slog"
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

		slog.Info("running scheduled monthly billing", "period", period)
		res, err := s.billing.GenerateMonthlyInvoices(ctx, period, "cron-scheduler")
		now := time.Now().UTC()

		s.mu.Lock()
		s.lastRunAt = &now
		s.mu.Unlock()

		if err != nil {
			slog.Error("scheduled billing run failed", "period", period, "err", err)
			return
		}
		slog.Info("scheduled billing run completed",
			"period", period,
			"created", res.CreatedCount,
			"skipped", res.SkippedCount,
			"missing_meters", res.MissingMetersCount,
			"failed", res.FailedCount,
			"total_billed", res.TotalBilled.String(),
		)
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
				slog.Error("scheduled overdue check failed", "err", err)
				return
			}
			if res.UpdatedCount > 0 {
				slog.Info("marked invoices overdue",
					"updated_count", res.UpdatedCount,
					"total_late_fees", res.TotalLateFees.String(),
				)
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
