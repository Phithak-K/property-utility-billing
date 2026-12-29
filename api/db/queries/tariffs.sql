-- name: GetActiveTariff :one
SELECT id, utility_type, calc_mode, rate_config, effective_from, is_active, created_at
FROM utility_tariffs
WHERE utility_type = $1 AND is_active = TRUE
ORDER BY effective_from DESC
LIMIT 1;

-- name: ListActiveTariffs :many
SELECT id, utility_type, calc_mode, rate_config, effective_from, is_active, created_at
FROM utility_tariffs
WHERE is_active = TRUE
ORDER BY utility_type ASC, effective_from DESC;

-- name: CreateTariff :one
INSERT INTO utility_tariffs (
    utility_type, calc_mode, rate_config, effective_from, is_active
) VALUES (
    $1, $2, $3, $4, $5
)
RETURNING id, utility_type, calc_mode, rate_config, effective_from, is_active, created_at;

-- name: DeactivateTariffsByType :exec
UPDATE utility_tariffs
SET is_active = FALSE
WHERE utility_type = $1 AND is_active = TRUE;
