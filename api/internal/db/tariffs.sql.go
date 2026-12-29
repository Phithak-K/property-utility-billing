package db

import (
	"context"
	"time"
)

const getActiveTariffSQL = `
SELECT id, utility_type, calc_mode, rate_config, effective_from, is_active, created_at
FROM utility_tariffs
WHERE utility_type = $1 AND is_active = TRUE
ORDER BY effective_from DESC
LIMIT 1
`

func (q *Queries) GetActiveTariff(ctx context.Context, utilityType string) (UtilityTariff, error) {
	var t UtilityTariff
	err := q.db.QueryRow(ctx, getActiveTariffSQL, utilityType).Scan(
		&t.ID, &t.UtilityType, &t.CalcMode, &t.RateConfig, &t.EffectiveFrom, &t.IsActive, &t.CreatedAt,
	)
	return t, err
}

const listActiveTariffsSQL = `
SELECT id, utility_type, calc_mode, rate_config, effective_from, is_active, created_at
FROM utility_tariffs
WHERE is_active = TRUE
ORDER BY utility_type ASC, effective_from DESC
`

func (q *Queries) ListActiveTariffs(ctx context.Context) ([]UtilityTariff, error) {
	rows, err := q.db.Query(ctx, listActiveTariffsSQL)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]UtilityTariff, 0)
	for rows.Next() {
		var t UtilityTariff
		if err := rows.Scan(
			&t.ID, &t.UtilityType, &t.CalcMode, &t.RateConfig, &t.EffectiveFrom, &t.IsActive, &t.CreatedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, t)
	}
	return items, rows.Err()
}

type CreateTariffParams struct {
	UtilityType   string
	CalcMode      string
	RateConfig    []byte
	EffectiveFrom time.Time
	IsActive      bool
}

const createTariffSQL = `
INSERT INTO utility_tariffs (
    utility_type, calc_mode, rate_config, effective_from, is_active
) VALUES (
    $1, $2, $3, $4, $5
)
RETURNING id, utility_type, calc_mode, rate_config, effective_from, is_active, created_at
`

func (q *Queries) CreateTariff(ctx context.Context, arg CreateTariffParams) (UtilityTariff, error) {
	var t UtilityTariff
	err := q.db.QueryRow(ctx, createTariffSQL,
		arg.UtilityType, arg.CalcMode, arg.RateConfig, arg.EffectiveFrom, arg.IsActive,
	).Scan(
		&t.ID, &t.UtilityType, &t.CalcMode, &t.RateConfig, &t.EffectiveFrom, &t.IsActive, &t.CreatedAt,
	)
	return t, err
}

const deactivateTariffsByTypeSQL = `
UPDATE utility_tariffs
SET is_active = FALSE
WHERE utility_type = $1 AND is_active = TRUE
`

func (q *Queries) DeactivateTariffsByType(ctx context.Context, utilityType string) error {
	_, err := q.db.Exec(ctx, deactivateTariffsByTypeSQL, utilityType)
	return err
}
