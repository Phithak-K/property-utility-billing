package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/dorm-billing-engine/api/internal/db"
	"github.com/dorm-billing-engine/api/internal/domain"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shopspring/decimal"
)

type TariffDTO struct {
	ID            uuid.UUID           `json:"id"`
	UtilityType   string              `json:"utility_type"`
	CalcMode      string              `json:"calc_mode"`
	RateConfig    domain.TariffConfig `json:"rate_config"`
	EffectiveFrom string              `json:"effective_from"`
	IsActive      bool                `json:"is_active"`
	CreatedAt     time.Time           `json:"created_at"`
}

func toTariffDTO(t db.UtilityTariff) TariffDTO {
	var cfg domain.TariffConfig
	_ = json.Unmarshal(t.RateConfig, &cfg)
	return TariffDTO{
		ID:            t.ID,
		UtilityType:   t.UtilityType,
		CalcMode:      t.CalcMode,
		RateConfig:    cfg,
		EffectiveFrom: t.EffectiveFrom.Format("2006-01-02"),
		IsActive:      t.IsActive,
		CreatedAt:     t.CreatedAt,
	}
}

func (s *Server) handleListActiveTariffs(w http.ResponseWriter, r *http.Request) {
	q := db.New(s.pool)
	list, err := q.ListActiveTariffs(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load active tariffs")
		return
	}
	out := make([]TariffDTO, 0, len(list))
	for _, t := range list {
		out = append(out, toTariffDTO(t))
	}
	writeJSON(w, http.StatusOK, map[string]any{"tariffs": out})
}

type UpdateTariffRequest struct {
	UtilityType   string              `json:"utility_type"`
	CalcMode      string              `json:"calc_mode"`
	RateConfig    domain.TariffConfig `json:"rate_config"`
	EffectiveFrom string              `json:"effective_from"`
}

func (s *Server) handleUpdateTariff(w http.ResponseWriter, r *http.Request) {
	var req UpdateTariffRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}

	ut := strings.ToUpper(strings.TrimSpace(req.UtilityType))
	if ut != domain.UtilityWater && ut != domain.UtilityElectric {
		writeError(w, http.StatusBadRequest, "utility_type must be WATER or ELECTRIC")
		return
	}
	mode := strings.ToUpper(strings.TrimSpace(req.CalcMode))
	if mode != domain.CalcModeFlat && mode != domain.CalcModeTiered {
		writeError(w, http.StatusBadRequest, "calc_mode must be FLAT or TIERED")
		return
	}

	cfgBytes, err := json.Marshal(req.RateConfig)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid rate_config")
		return
	}

	// Dry-run calculation with sample usage to validate exact decimal syntax and tier bounds
	if _, err := domain.CalculateUtilityCharge(decimal.NewFromInt(250), mode, cfgBytes); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	effDate := time.Now().UTC()
	if strings.TrimSpace(req.EffectiveFrom) != "" {
		parsed, err := time.Parse("2006-01-02", strings.TrimSpace(req.EffectiveFrom))
		if err != nil {
			writeError(w, http.StatusBadRequest, "effective_from must be YYYY-MM-DD")
			return
		}
		effDate = parsed
	}

	actor := "owner"
	if claims, ok := claimsFromContext(r.Context()); ok && claims.Sub != "" {
		actor = claims.Sub
	}

	ctx := r.Context()
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to begin transaction")
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := db.New(tx)

	var beforeJSON []byte
	if prev, err := qtx.GetActiveTariff(ctx, ut); err == nil {
		beforeJSON, _ = json.Marshal(toTariffDTO(prev))
	} else if !errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusInternalServerError, "failed to fetch previous tariff")
		return
	}

	if err := qtx.DeactivateTariffsByType(ctx, ut); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to deactivate previous tariff")
		return
	}

	created, err := qtx.CreateTariff(ctx, db.CreateTariffParams{
		UtilityType:   ut,
		CalcMode:      mode,
		RateConfig:    cfgBytes,
		EffectiveFrom: effDate,
		IsActive:      true,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save new tariff")
		return
	}

	dto := toTariffDTO(created)
	afterJSON, _ := json.Marshal(dto)
	if _, err := qtx.InsertAuditLog(ctx, db.InsertAuditLogParams{
		EntityType: "UTILITY_TARIFF",
		EntityID:   created.ID,
		Action:     "TARIFF_UPDATED",
		Actor:      actor,
		BeforeData: beforeJSON,
		AfterData:  afterJSON,
	}); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to write audit log")
		return
	}

	if err := tx.Commit(ctx); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to commit tariff update")
		return
	}

	writeJSON(w, http.StatusOK, dto)
}
