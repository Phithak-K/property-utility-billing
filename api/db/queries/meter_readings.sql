-- name: ListMeterReadingsByPeriod :many
SELECT
    m.id, m.room_id, r.room_number, r.floor, r.tenant_name,
    m.billing_period, m.utility_type,
    m.prev_reading, m.curr_reading, m.usage_units,
    m.is_anomaly, m.anomaly_note, m.recorded_by, m.created_at
FROM meter_readings m
JOIN rooms r ON r.id = m.room_id
WHERE m.billing_period = $1
ORDER BY r.floor ASC, r.room_number ASC, m.utility_type ASC;

-- name: GetMeterReading :one
SELECT id, room_id, billing_period, utility_type, prev_reading, curr_reading, usage_units, is_anomaly, anomaly_note, recorded_by, created_at
FROM meter_readings
WHERE room_id = $1 AND billing_period = $2 AND utility_type = $3;

-- name: GetLatestMeterReadingBefore :one
SELECT id, room_id, billing_period, utility_type, prev_reading, curr_reading, usage_units, is_anomaly, anomaly_note, recorded_by, created_at
FROM meter_readings
WHERE room_id = $1 AND utility_type = $2 AND billing_period < $3
ORDER BY billing_period DESC
LIMIT 1;

-- name: UpsertMeterReading :one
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
RETURNING id, room_id, billing_period, utility_type, prev_reading, curr_reading, usage_units, is_anomaly, anomaly_note, recorded_by, created_at;

-- name: CountAnomaliesByPeriod :one
SELECT COUNT(*) FROM meter_readings
WHERE billing_period = $1 AND is_anomaly = TRUE;
