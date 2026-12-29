-- name: InsertAuditLog :one
INSERT INTO audit_logs (
    entity_type, entity_id, action, actor, before_data, after_data
) VALUES (
    $1, $2, $3, $4, $5, $6
)
RETURNING id, entity_type, entity_id, action, actor, before_data, after_data, created_at;

-- name: ListAuditLogs :many
SELECT id, entity_type, entity_id, action, actor, before_data, after_data, created_at
FROM audit_logs
ORDER BY created_at DESC
LIMIT $1;
