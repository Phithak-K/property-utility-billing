DROP INDEX IF EXISTS uq_invoices_active_idempotency_key;
ALTER TABLE invoices ADD CONSTRAINT invoices_idempotency_key_key UNIQUE (idempotency_key);
