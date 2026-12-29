package db

import (
	"context"

	"github.com/google/uuid"
)

type InsertAuditLogParams struct {
	EntityType string
	EntityID   uuid.UUID
	Action     string
	Actor      string
	BeforeData []byte
	AfterData  []byte
}

const insertAuditLogSQL = `
INSERT INTO audit_logs (
    entity_type, entity_id, action, actor, before_data, after_data
) VALUES (
    $1, $2, $3, $4, $5, $6
)
RETURNING id, entity_type, entity_id, action, actor, before_data, after_data, created_at
`

func (q *Queries) InsertAuditLog(ctx context.Context, arg InsertAuditLogParams) (AuditLog, error) {
	var a AuditLog
	err := q.db.QueryRow(ctx, insertAuditLogSQL,
		arg.EntityType, arg.EntityID, arg.Action, arg.Actor, arg.BeforeData, arg.AfterData,
	).Scan(
		&a.ID, &a.EntityType, &a.EntityID, &a.Action, &a.Actor, &a.BeforeData, &a.AfterData, &a.CreatedAt,
	)
	return a, err
}

const listAuditLogsSQL = `
SELECT id, entity_type, entity_id, action, actor, before_data, after_data, created_at
FROM audit_logs
ORDER BY created_at DESC
LIMIT $1
`

func (q *Queries) ListAuditLogs(ctx context.Context, limit int32) ([]AuditLog, error) {
	rows, err := q.db.Query(ctx, listAuditLogsSQL, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]AuditLog, 0)
	for rows.Next() {
		var a AuditLog
		if err := rows.Scan(
			&a.ID, &a.EntityType, &a.EntityID, &a.Action, &a.Actor, &a.BeforeData, &a.AfterData, &a.CreatedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, a)
	}
	return items, rows.Err()
}
