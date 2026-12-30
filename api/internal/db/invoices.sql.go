package db

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/shopspring/decimal"
)

const listInvoicesSQL = `
SELECT
    i.id, i.invoice_code, i.room_id, r.room_number, r.floor, r.tenant_name,
    i.billing_period, i.rent_amount, i.common_fee_amount, i.water_amount,
    i.electric_amount, i.late_fee_amount, i.total_amount, i.status,
    i.idempotency_key, i.due_date, i.paid_at,
    i.payment_slip_data, i.slip_submitted_at, i.slip_reject_reason, i.created_at
FROM invoices i
JOIN rooms r ON r.id = i.room_id
WHERE ($1::text = '' OR i.billing_period = $1)
ORDER BY i.billing_period DESC, r.floor ASC, r.room_number ASC
`

func (q *Queries) ListInvoices(ctx context.Context, billingPeriod string) ([]InvoiceWithRoom, error) {
	rows, err := q.db.Query(ctx, listInvoicesSQL, billingPeriod)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]InvoiceWithRoom, 0)
	for rows.Next() {
		var inv InvoiceWithRoom
		if err := rows.Scan(
			&inv.ID, &inv.InvoiceCode, &inv.RoomID, &inv.RoomNumber, &inv.Floor, &inv.TenantName,
			&inv.BillingPeriod, &inv.RentAmount, &inv.CommonFeeAmount, &inv.WaterAmount,
			&inv.ElectricAmount, &inv.LateFeeAmount, &inv.TotalAmount, &inv.Status,
			&inv.IdempotencyKey, &inv.DueDate, &inv.PaidAt,
			&inv.PaymentSlipData, &inv.SlipSubmittedAt, &inv.SlipRejectReason, &inv.CreatedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, inv)
	}
	return items, rows.Err()
}

const getInvoiceByIDSQL = `
SELECT
    id, invoice_code, room_id, billing_period, rent_amount, common_fee_amount,
    water_amount, electric_amount, late_fee_amount, total_amount, status,
    idempotency_key, due_date, paid_at,
    payment_slip_data, slip_submitted_at, slip_reject_reason, created_at
FROM invoices
WHERE id = $1
`

func (q *Queries) GetInvoiceByID(ctx context.Context, id uuid.UUID) (Invoice, error) {
	var inv Invoice
	err := q.db.QueryRow(ctx, getInvoiceByIDSQL, id).Scan(
		&inv.ID, &inv.InvoiceCode, &inv.RoomID, &inv.BillingPeriod, &inv.RentAmount, &inv.CommonFeeAmount,
		&inv.WaterAmount, &inv.ElectricAmount, &inv.LateFeeAmount, &inv.TotalAmount, &inv.Status,
		&inv.IdempotencyKey, &inv.DueDate, &inv.PaidAt,
		&inv.PaymentSlipData, &inv.SlipSubmittedAt, &inv.SlipRejectReason, &inv.CreatedAt,
	)
	return inv, err
}

type CreateInvoiceIdempotentParams struct {
	InvoiceCode     string
	RoomID          uuid.UUID
	BillingPeriod   string
	RentAmount      decimal.Decimal
	CommonFeeAmount decimal.Decimal
	WaterAmount     decimal.Decimal
	ElectricAmount  decimal.Decimal
	LateFeeAmount   decimal.Decimal
	TotalAmount     decimal.Decimal
	IdempotencyKey  string
	DueDate         time.Time
}

const createInvoiceIdempotentSQL = `
INSERT INTO invoices (
    invoice_code, room_id, billing_period, rent_amount, common_fee_amount,
    water_amount, electric_amount, late_fee_amount, total_amount, status,
    idempotency_key, due_date
) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8, $9, 'UNPAID', $10, $11
)
ON CONFLICT (idempotency_key) WHERE status <> 'VOID' DO NOTHING
RETURNING id, invoice_code, room_id, billing_period, rent_amount, common_fee_amount,
    water_amount, electric_amount, late_fee_amount, total_amount, status,
    idempotency_key, due_date, paid_at,
    payment_slip_data, slip_submitted_at, slip_reject_reason, created_at
`

func (q *Queries) CreateInvoiceIdempotent(ctx context.Context, arg CreateInvoiceIdempotentParams) (Invoice, error) {
	var inv Invoice
	err := q.db.QueryRow(ctx, createInvoiceIdempotentSQL,
		arg.InvoiceCode, arg.RoomID, arg.BillingPeriod,
		arg.RentAmount, arg.CommonFeeAmount, arg.WaterAmount,
		arg.ElectricAmount, arg.LateFeeAmount, arg.TotalAmount,
		arg.IdempotencyKey, arg.DueDate,
	).Scan(
		&inv.ID, &inv.InvoiceCode, &inv.RoomID, &inv.BillingPeriod, &inv.RentAmount, &inv.CommonFeeAmount,
		&inv.WaterAmount, &inv.ElectricAmount, &inv.LateFeeAmount, &inv.TotalAmount, &inv.Status,
		&inv.IdempotencyKey, &inv.DueDate, &inv.PaidAt,
		&inv.PaymentSlipData, &inv.SlipSubmittedAt, &inv.SlipRejectReason, &inv.CreatedAt,
	)
	return inv, err
}

const markInvoicePaidSQL = `
UPDATE invoices
SET status = 'PAID', paid_at = NOW(), slip_reject_reason = ''
WHERE id = $1 AND status IN ('UNPAID', 'OVERDUE', 'PENDING_VERIFY')
RETURNING id, invoice_code, room_id, billing_period, rent_amount, common_fee_amount,
    water_amount, electric_amount, late_fee_amount, total_amount, status,
    idempotency_key, due_date, paid_at,
    payment_slip_data, slip_submitted_at, slip_reject_reason, created_at
`

func (q *Queries) MarkInvoicePaid(ctx context.Context, id uuid.UUID) (Invoice, error) {
	var inv Invoice
	err := q.db.QueryRow(ctx, markInvoicePaidSQL, id).Scan(
		&inv.ID, &inv.InvoiceCode, &inv.RoomID, &inv.BillingPeriod, &inv.RentAmount, &inv.CommonFeeAmount,
		&inv.WaterAmount, &inv.ElectricAmount, &inv.LateFeeAmount, &inv.TotalAmount, &inv.Status,
		&inv.IdempotencyKey, &inv.DueDate, &inv.PaidAt,
		&inv.PaymentSlipData, &inv.SlipSubmittedAt, &inv.SlipRejectReason, &inv.CreatedAt,
	)
	return inv, err
}

const voidInvoiceSQL = `
UPDATE invoices
SET status = 'VOID'
WHERE id = $1 AND status IN ('UNPAID', 'OVERDUE')
RETURNING id, invoice_code, room_id, billing_period, rent_amount, common_fee_amount,
    water_amount, electric_amount, late_fee_amount, total_amount, status,
    idempotency_key, due_date, paid_at,
    payment_slip_data, slip_submitted_at, slip_reject_reason, created_at
`

func (q *Queries) VoidInvoice(ctx context.Context, id uuid.UUID) (Invoice, error) {
	var inv Invoice
	err := q.db.QueryRow(ctx, voidInvoiceSQL, id).Scan(
		&inv.ID, &inv.InvoiceCode, &inv.RoomID, &inv.BillingPeriod, &inv.RentAmount, &inv.CommonFeeAmount,
		&inv.WaterAmount, &inv.ElectricAmount, &inv.LateFeeAmount, &inv.TotalAmount, &inv.Status,
		&inv.IdempotencyKey, &inv.DueDate, &inv.PaidAt,
		&inv.PaymentSlipData, &inv.SlipSubmittedAt, &inv.SlipRejectReason, &inv.CreatedAt,
	)
	return inv, err
}
