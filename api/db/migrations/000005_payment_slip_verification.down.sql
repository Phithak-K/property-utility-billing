ALTER TABLE invoices DROP COLUMN IF EXISTS slip_reject_reason;
ALTER TABLE invoices DROP COLUMN IF EXISTS slip_submitted_at;
ALTER TABLE invoices DROP COLUMN IF EXISTS payment_slip_data;

ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_status_check;
ALTER TABLE invoices ADD CONSTRAINT invoices_status_check CHECK (status IN (
    'UNPAID',
    'PAID',
    'OVERDUE',
    'VOID'
));
