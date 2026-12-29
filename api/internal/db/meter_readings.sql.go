package db

import (
	"context"

	"github.com/google/uuid"
	"github.com/shopspring/decimal"
)

const listMeterReadingsByPeriodSQL = `
SELECT
    m.id, m.room_id, r.room_number, r.floor, r.tenant_name,
    m.billing_period, m.utility_type,
    m.prev_reading, m.curr_reading, m.usage_units,
    m.is_anomaly, m.anomaly_note, m.recorded_by, m.created_at
FROM meter_readings m
JOIN rooms r ON r.id = m.room_id
WHERE m.billing_period = $1
ORDER BY r.floor ASC, r.room_number ASC, m.utility_type ASC
`

func (q *Queries) ListMeterReadingsByPeriod(ctx context.Context, billingPeriod string) ([]MeterReadingWithRoom, error) {
	rows, err := q.db.Query(ctx, listMeterReadingsByPeriodSQL, billingPeriod)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]MeterReadingWithRoom, 0)
	for rows.Next() {
		var m MeterReadingWithRoom
		if err := rows.Scan(
			&m.ID, &m.RoomID, &m.RoomNumber, &m.Floor, &m.TenantName,
			&m.BillingPeriod, &m.UtilityType,
			&m.PrevReading, &m.CurrReading, &m.UsageUnits,
			&m.IsAnomaly, &m.AnomalyNote, &m.RecordedBy, &m.CreatedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, m)
	}
	return items, rows.Err()
}

type GetMeterReadingParams struct {
	RoomID        uuid.UUID
	BillingPeriod string
	UtilityType   string
}

const getMeterReadingSQL = `
SELECT id, room_id, billing_period, utility_type, prev_reading, curr_reading, usage_units, is_anomaly, anomaly_note, recorded_by, created_at
FROM meter_readings
WHERE room_id = $1 AND billing_period = $2 AND utility_type = $3
`

func (q *Queries) GetMeterReading(ctx context.Context, arg GetMeterReadingParams) (MeterReading, error) {
	var m MeterReading
	err := q.db.QueryRow(ctx, getMeterReadingSQL, arg.RoomID, arg.BillingPeriod, arg.UtilityType).Scan(
		&m.ID, &m.RoomID, &m.BillingPeriod, &m.UtilityType,
		&m.PrevReading, &m.CurrReading, &m.UsageUnits,
		&m.IsAnomaly, &m.AnomalyNote, &m.RecordedBy, &m.CreatedAt,
	)
	return m, err
}

type GetLatestMeterReadingBeforeParams struct {
	RoomID        uuid.UUID
	UtilityType   string
	BillingPeriod string
}

const getLatestMeterReadingBeforeSQL = `
SELECT id, room_id, billing_period, utility_type, prev_reading, curr_reading, usage_units, is_anomaly, anomaly_note, recorded_by, created_at
FROM meter_readings
WHERE room_id = $1 AND utility_type = $2 AND billing_period < $3
ORDER BY billing_period DESC
LIMIT 1
`

func (q *Queries) GetLatestMeterReadingBefore(ctx context.Context, arg GetLatestMeterReadingBeforeParams) (MeterReading, error) {
	var m MeterReading
	err := q.db.QueryRow(ctx, getLatestMeterReadingBeforeSQL, arg.RoomID, arg.UtilityType, arg.BillingPeriod).Scan(
		&m.ID, &m.RoomID, &m.BillingPeriod, &m.UtilityType,
		&m.PrevReading, &m.CurrReading, &m.UsageUnits,
		&m.IsAnomaly, &m.AnomalyNote, &m.RecordedBy, &m.CreatedAt,
	)
	return m, err
}

type UpsertMeterReadingParams struct {
	RoomID        uuid.UUID
	BillingPeriod string
	UtilityType   string
	PrevReading   decimal.Decimal
	CurrReading   decimal.Decimal
	UsageUnits    decimal.Decimal
	IsAnomaly     bool
	AnomalyNote   string
	RecordedBy    string
}

const upsertMeterReadingSQL = `
INSERT INTO meter_readings (
    room_id, billing_period, utility_type, prev_reading, curr_reading, usage_units, is_anomaly, anomaly_note, recorded_by
) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8, $9
)
ON CONFLICT (room_id, billing_period, utility_type)
DO UPDATE SET
    prev_reading = EXCLUDED.prev_reading,
    curr_reading = EXCLUDED.curr_reading,
    usage_units = EXCLUDED.usage_units,
    is_anomaly = EXCLUDED.is_anomaly,
    anomaly_note = EXCLUDED.anomaly_note,
    recorded_by = EXCLUDED.recorded_by,
    created_at = NOW()
RETURNING id, room_id, billing_period, utility_type, prev_reading, curr_reading, usage_units, is_anomaly, anomaly_note, recorded_by, created_at
`

func (q *Queries) UpsertMeterReading(ctx context.Context, arg UpsertMeterReadingParams) (MeterReading, error) {
	var m MeterReading
	err := q.db.QueryRow(ctx, upsertMeterReadingSQL,
		arg.RoomID, arg.BillingPeriod, arg.UtilityType,
		arg.PrevReading, arg.CurrReading, arg.UsageUnits,
		arg.IsAnomaly, arg.AnomalyNote, arg.RecordedBy,
	).Scan(
		&m.ID, &m.RoomID, &m.BillingPeriod, &m.UtilityType,
		&m.PrevReading, &m.CurrReading, &m.UsageUnits,
		&m.IsAnomaly, &m.AnomalyNote, &m.RecordedBy, &m.CreatedAt,
	)
	return m, err
}

const countAnomaliesByPeriodSQL = `
SELECT COUNT(*) FROM meter_readings
WHERE billing_period = $1 AND is_anomaly = TRUE
`

func (q *Queries) CountAnomaliesByPeriod(ctx context.Context, billingPeriod string) (int64, error) {
	var count int64
	err := q.db.QueryRow(ctx, countAnomaliesByPeriodSQL, billingPeriod).Scan(&count)
	return count, err
}
