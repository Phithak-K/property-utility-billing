-- Dormitory & Apartment Recurring Billing System (dorm-billing-engine)
-- Initial Schema Migration

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Rooms
CREATE TABLE IF NOT EXISTS rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_number VARCHAR(20) NOT NULL UNIQUE,
    floor INT NOT NULL CHECK (floor >= 1),
    area_sqm NUMERIC(8,2) NOT NULL CHECK (area_sqm > 0),
    base_rent NUMERIC(12,2) NOT NULL CHECK (base_rent >= 0),
    common_fee_per_sqm NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (common_fee_per_sqm >= 0),
    status VARCHAR(20) NOT NULL DEFAULT 'VACANT' CHECK (status IN ('VACANT', 'OCCUPIED', 'MAINTENANCE')),
    tenant_name VARCHAR(150) NOT NULL DEFAULT '',
    tenant_phone VARCHAR(30) NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rooms_status ON rooms(status);
CREATE INDEX IF NOT EXISTS idx_rooms_floor ON rooms(floor);

-- 2. Utility Tariffs
CREATE TABLE IF NOT EXISTS utility_tariffs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    utility_type VARCHAR(20) NOT NULL CHECK (utility_type IN ('WATER', 'ELECTRIC')),
    calc_mode VARCHAR(20) NOT NULL CHECK (calc_mode IN ('FLAT', 'TIERED')),
    rate_config JSONB NOT NULL,
    effective_from DATE NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_utility_tariffs_active ON utility_tariffs(utility_type, is_active, effective_from DESC);

-- 3. Meter Readings
CREATE TABLE IF NOT EXISTS meter_readings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
    billing_period CHAR(7) NOT NULL CHECK (billing_period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
    utility_type VARCHAR(20) NOT NULL CHECK (utility_type IN ('WATER', 'ELECTRIC')),
    prev_reading NUMERIC(12,2) NOT NULL CHECK (prev_reading >= 0),
    curr_reading NUMERIC(12,2) NOT NULL CHECK (curr_reading >= 0),
    usage_units NUMERIC(12,2) NOT NULL CHECK (usage_units >= 0),
    is_anomaly BOOLEAN NOT NULL DEFAULT FALSE,
    anomaly_note TEXT NOT NULL DEFAULT '',
    recorded_by VARCHAR(100) NOT NULL DEFAULT 'system',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_meter_reading_non_decreasing CHECK (curr_reading >= prev_reading),
    CONSTRAINT uq_meter_reading_room_period_type UNIQUE (room_id, billing_period, utility_type)
);

CREATE INDEX IF NOT EXISTS idx_meter_readings_period ON meter_readings(billing_period);
CREATE INDEX IF NOT EXISTS idx_meter_readings_room_type ON meter_readings(room_id, utility_type, billing_period DESC);

-- 4. Invoices
CREATE TABLE IF NOT EXISTS invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_code VARCHAR(40) NOT NULL UNIQUE,
    room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
    billing_period CHAR(7) NOT NULL CHECK (billing_period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
    rent_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    common_fee_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    water_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    electric_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    late_fee_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    total_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    status VARCHAR(20) NOT NULL DEFAULT 'UNPAID' CHECK (status IN ('UNPAID', 'PAID', 'OVERDUE', 'VOID')),
    idempotency_key VARCHAR(80) NOT NULL UNIQUE,
    due_date DATE NOT NULL,
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoices_period ON invoices(billing_period);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);
CREATE INDEX IF NOT EXISTS idx_invoices_room ON invoices(room_id);

-- 5. Audit Logs (Immutable append-only ledger)
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type VARCHAR(50) NOT NULL,
    entity_id UUID NOT NULL,
    action VARCHAR(40) NOT NULL CHECK (action IN (
        'METER_RECORDED',
        'METER_UPDATED',
        'INVOICE_GENERATED',
        'INVOICE_PAID',
        'INVOICE_VOIDED'
    )),
    actor VARCHAR(100) NOT NULL DEFAULT 'system',
    before_data JSONB,
    after_data JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
