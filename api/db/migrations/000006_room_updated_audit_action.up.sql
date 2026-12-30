-- Allow ROOM_UPDATED in immutable audit_logs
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
    'SLIP_REJECTED',
    'ROOM_UPDATED'
));
