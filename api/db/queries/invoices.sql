-- name: ListInvoices :many
SELECT
    i.id, i.invoice_code, i.room_id, r.room_number, r.floor, r.tenant_name,
    i.billing_period, i.rent_amount, i.common_fee_amount, i.water_amount,
    i.electric_amount, i.late_fee_amount, i.total_amount, i.status,
    i.idempotency_key, i.due_date, i.paid_at, i.created_at
FROM invoices i
JOIN rooms r ON r.id = i.room_id
WHERE ($1::text = '' OR i.billing_period = $1)
ORDER BY i.billing_period DESC, r.floor ASC, r.room_number ASC;

-- name: GetInvoiceByID :one
SELECT
    id, invoice_code, room_id, billing_period, rent_amount, common_fee_amount,
    water_amount, electric_amount, late_fee_amount, total_amount, status,
    idempotency_key, due_date, paid_at, created_at
FROM invoices
WHERE id = $1;

-- name: CreateInvoiceIdempotent :one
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
    idempotency_key, due_date, paid_at, created_at;

-- name: MarkInvoicePaid :one
UPDATE invoices
SET status = 'PAID', paid_at = NOW()
WHERE id = $1 AND status IN ('UNPAID', 'OVERDUE')
RETURNING id, invoice_code, room_id, billing_period, rent_amount, common_fee_amount,
    water_amount, electric_amount, late_fee_amount, total_amount, status,
    idempotency_key, due_date, paid_at, created_at;

-- name: VoidInvoice :one
UPDATE invoices
SET status = 'VOID'
WHERE id = $1 AND status IN ('UNPAID', 'OVERDUE')
RETURNING id, invoice_code, room_id, billing_period, rent_amount, common_fee_amount,
    water_amount, electric_amount, late_fee_amount, total_amount, status,
    idempotency_key, due_date, paid_at, created_at;
