-- Add PENDING_VERIFY status and payment slip fields to invoices
ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_status_check;
ALTER TABLE invoices ADD CONSTRAINT invoices_status_check CHECK (status IN (
    'UNPAID',
    'PENDING_VERIFY',
    'PAID',
    'OVERDUE',
    'VOID'
));

ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_slip_data TEXT NOT NULL DEFAULT '';
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS slip_submitted_at TIMESTAMPTZ;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS slip_reject_reason TEXT NOT NULL DEFAULT '';

-- Allow SLIP_SUBMITTED and SLIP_REJECTED in immutable audit_logs
ALTER TABLE audit_logs DROP CONSTRAINT IF EXISTS audit_logs_action_check;
ALTER TABLE audit_logs ADD CONSTRAINT audit_logs_action_check CHECK (action IN (
    'METER_RECORDED',
    'METER_UPDATED',
    'INVOICE_GENERATED',
    'INVOICE_PAID',
    'INVOICE_VOIDED',
    'TARIFF_UPDATED',
    'INVOICE_OVERDUE',
    'SLIP_SUBMITTED',
    'SLIP_REJECTED'
));
