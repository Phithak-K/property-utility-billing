-- name: ListRooms :many
SELECT id, room_number, floor, area_sqm, base_rent, common_fee_per_sqm, status, tenant_name, tenant_phone, updated_at
FROM rooms
ORDER BY floor ASC, room_number ASC;

-- name: ListOccupiedRooms :many
SELECT id, room_number, floor, area_sqm, base_rent, common_fee_per_sqm, status, tenant_name, tenant_phone, updated_at
FROM rooms
WHERE status = 'OCCUPIED'
ORDER BY floor ASC, room_number ASC;

-- name: GetRoomByID :one
SELECT id, room_number, floor, area_sqm, base_rent, common_fee_per_sqm, status, tenant_name, tenant_phone, updated_at
FROM rooms
WHERE id = $1;

-- name: CreateRoom :one
INSERT INTO rooms (
    room_number, floor, area_sqm, base_rent, common_fee_per_sqm, status, tenant_name, tenant_phone
) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8
)
ON CONFLICT (room_number) DO NOTHING
RETURNING id, room_number, floor, area_sqm, base_rent, common_fee_per_sqm, status, tenant_name, tenant_phone, updated_at;

-- name: UpdateRoomStatus :one
UPDATE rooms
SET status = $2,
    tenant_name = $3,
    tenant_phone = $4,
    updated_at = NOW()
WHERE id = $1
RETURNING id, room_number, floor, area_sqm, base_rent, common_fee_per_sqm, status, tenant_name, tenant_phone, updated_at;
