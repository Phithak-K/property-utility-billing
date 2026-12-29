package db

import (
	"context"

	"github.com/google/uuid"
	"github.com/shopspring/decimal"
)

const listRoomsSQL = `
SELECT id, room_number, floor, area_sqm, base_rent, common_fee_per_sqm, status, tenant_name, tenant_phone, updated_at
FROM rooms
ORDER BY floor ASC, room_number ASC
`

func (q *Queries) ListRooms(ctx context.Context) ([]Room, error) {
	rows, err := q.db.Query(ctx, listRoomsSQL)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]Room, 0)
	for rows.Next() {
		var r Room
		if err := rows.Scan(
			&r.ID, &r.RoomNumber, &r.Floor, &r.AreaSqm, &r.BaseRent,
			&r.CommonFeePerSqm, &r.Status, &r.TenantName, &r.TenantPhone, &r.UpdatedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, r)
	}
	return items, rows.Err()
}

const listOccupiedRoomsSQL = `
SELECT id, room_number, floor, area_sqm, base_rent, common_fee_per_sqm, status, tenant_name, tenant_phone, updated_at
FROM rooms
WHERE status = 'OCCUPIED'
ORDER BY floor ASC, room_number ASC
`

func (q *Queries) ListOccupiedRooms(ctx context.Context) ([]Room, error) {
	rows, err := q.db.Query(ctx, listOccupiedRoomsSQL)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]Room, 0)
	for rows.Next() {
		var r Room
		if err := rows.Scan(
			&r.ID, &r.RoomNumber, &r.Floor, &r.AreaSqm, &r.BaseRent,
			&r.CommonFeePerSqm, &r.Status, &r.TenantName, &r.TenantPhone, &r.UpdatedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, r)
	}
	return items, rows.Err()
}

const getRoomByIDSQL = `
SELECT id, room_number, floor, area_sqm, base_rent, common_fee_per_sqm, status, tenant_name, tenant_phone, updated_at
FROM rooms
WHERE id = $1
`

func (q *Queries) GetRoomByID(ctx context.Context, id uuid.UUID) (Room, error) {
	var r Room
	err := q.db.QueryRow(ctx, getRoomByIDSQL, id).Scan(
		&r.ID, &r.RoomNumber, &r.Floor, &r.AreaSqm, &r.BaseRent,
		&r.CommonFeePerSqm, &r.Status, &r.TenantName, &r.TenantPhone, &r.UpdatedAt,
	)
	return r, err
}

type CreateRoomParams struct {
	RoomNumber      string
	Floor           int32
	AreaSqm         decimal.Decimal
	BaseRent        decimal.Decimal
	CommonFeePerSqm decimal.Decimal
	Status          string
	TenantName      string
	TenantPhone     string
}

const createRoomSQL = `
INSERT INTO rooms (
    room_number, floor, area_sqm, base_rent, common_fee_per_sqm, status, tenant_name, tenant_phone
) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8
)
ON CONFLICT (room_number) DO NOTHING
RETURNING id, room_number, floor, area_sqm, base_rent, common_fee_per_sqm, status, tenant_name, tenant_phone, updated_at
`

func (q *Queries) CreateRoom(ctx context.Context, arg CreateRoomParams) (Room, error) {
	var r Room
	err := q.db.QueryRow(ctx, createRoomSQL,
		arg.RoomNumber, arg.Floor, arg.AreaSqm, arg.BaseRent,
		arg.CommonFeePerSqm, arg.Status, arg.TenantName, arg.TenantPhone,
	).Scan(
		&r.ID, &r.RoomNumber, &r.Floor, &r.AreaSqm, &r.BaseRent,
		&r.CommonFeePerSqm, &r.Status, &r.TenantName, &r.TenantPhone, &r.UpdatedAt,
	)
	return r, err
}

type UpdateRoomStatusParams struct {
	ID          uuid.UUID
	Status      string
	TenantName  string
	TenantPhone string
}

const updateRoomStatusSQL = `
UPDATE rooms
SET status = $2, tenant_name = $3, tenant_phone = $4, updated_at = NOW()
WHERE id = $1
RETURNING id, room_number, floor, area_sqm, base_rent, common_fee_per_sqm, status, tenant_name, tenant_phone, updated_at
`

func (q *Queries) UpdateRoomStatus(ctx context.Context, arg UpdateRoomStatusParams) (Room, error) {
	var r Room
	err := q.db.QueryRow(ctx, updateRoomStatusSQL, arg.ID, arg.Status, arg.TenantName, arg.TenantPhone).Scan(
		&r.ID, &r.RoomNumber, &r.Floor, &r.AreaSqm, &r.BaseRent,
		&r.CommonFeePerSqm, &r.Status, &r.TenantName, &r.TenantPhone, &r.UpdatedAt,
	)
	return r, err
}
