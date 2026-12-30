-- Replace full UNIQUE(idempotency_key) with a Partial Unique Index on active invoices
-- so that VOIDed invoices can be re-generated cleanly while preserving strict idempotency.
ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_idempotency_key_key;

CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_active_idempotency_key
    ON invoices(idempotency_key)
    WHERE status <> 'VOID';
