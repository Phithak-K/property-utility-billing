package domain

import (
	"encoding/json"
	"errors"
	"fmt"

	"github.com/shopspring/decimal"
)

const (
	UtilityWater    = "WATER"
	UtilityElectric = "ELECTRIC"

	CalcModeFlat   = "FLAT"
	CalcModeTiered = "TIERED"
)

// Tier defines a single progressive rate bracket.
// Example: UpTo = "50" means this tier covers up to 50 cumulative units.
// If UpTo is nil/empty, this tier covers all remaining units above the previous tier.
type Tier struct {
	UpTo *string `json:"up_to,omitempty"`
	Rate string  `json:"rate"`
}

// TariffConfig represents the JSONB rate_config stored in utility_tariffs.
// All numeric rates are stored as exact strings to prevent float precision drift.
type TariffConfig struct {
	UnitRate      string `json:"unit_rate,omitempty"`
	MinimumCharge string `json:"minimum_charge,omitempty"`
	Tiers         []Tier `json:"tiers,omitempty"`
}

// CalculateUtilityCharge computes the exact utility charge using shopspring/decimal.
// It supports both FLAT and progressive TIERED calculation modes and enforces minimum charge.
func CalculateUtilityCharge(usage decimal.Decimal, calcMode string, rateConfigJSON []byte) (decimal.Decimal, error) {
	if usage.IsNegative() {
		return decimal.Zero, errors.New("usage cannot be negative")
	}

	var cfg TariffConfig
	if err := json.Unmarshal(rateConfigJSON, &cfg); err != nil {
		return decimal.Zero, fmt.Errorf("invalid rate_config JSON: %w", err)
	}

	var total decimal.Decimal

	switch calcMode {
	case CalcModeFlat:
		rate, err := decimal.NewFromString(cfg.UnitRate)
		if err != nil {
			return decimal.Zero, fmt.Errorf("invalid flat unit_rate %q: %w", cfg.UnitRate, err)
		}
		total = usage.Mul(rate)

	case CalcModeTiered:
		if len(cfg.Tiers) == 0 {
			return decimal.Zero, errors.New("tiered tariff must define at least one tier")
		}
		remaining := usage
		prevLimit := decimal.Zero

		for i, tier := range cfg.Tiers {
			if !remaining.IsPositive() {
				break
			}
			rate, err := decimal.NewFromString(tier.Rate)
			if err != nil {
				return decimal.Zero, fmt.Errorf("invalid rate in tier %d: %w", i, err)
			}

			var tierUnits decimal.Decimal
			if tier.UpTo == nil || *tier.UpTo == "" {
				tierUnits = remaining
			} else {
				limit, err := decimal.NewFromString(*tier.UpTo)
				if err != nil {
					return decimal.Zero, fmt.Errorf("invalid up_to in tier %d: %w", i, err)
				}
				if limit.LessThanOrEqual(prevLimit) {
					return decimal.Zero, fmt.Errorf("tier %d up_to (%s) must be greater than previous limit (%s)", i, limit, prevLimit)
				}
				bandCapacity := limit.Sub(prevLimit)
				if remaining.LessThanOrEqual(bandCapacity) {
					tierUnits = remaining
				} else {
					tierUnits = bandCapacity
				}
				prevLimit = limit
			}

			total = total.Add(tierUnits.Mul(rate))
			remaining = remaining.Sub(tierUnits)
		}

		if remaining.IsPositive() {
			return decimal.Zero, errors.New("tiered tariff does not cover full usage (missing unbounded final tier)")
		}

	default:
		return decimal.Zero, fmt.Errorf("unsupported calc_mode %q", calcMode)
	}

	if cfg.MinimumCharge != "" {
		minCharge, err := decimal.NewFromString(cfg.MinimumCharge)
		if err != nil {
			return decimal.Zero, fmt.Errorf("invalid minimum_charge %q: %w", cfg.MinimumCharge, err)
		}
		if total.LessThan(minCharge) {
			total = minCharge
		}
	}

	return total.Round(2), nil
}

// CalculateCommonFee computes area_sqm * common_fee_per_sqm rounded to 2 decimal places.
func CalculateCommonFee(areaSqm, feePerSqm decimal.Decimal) decimal.Decimal {
	return areaSqm.Mul(feePerSqm).Round(2)
}
