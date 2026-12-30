package db

import (
	"time"

	"github.com/google/uuid"
	"github.com/shopspring/decimal"
)

type Room struct {
	ID              uuid.UUID       `json:"id"`
	RoomNumber      string          `json:"room_number"`
	Floor           int32           `json:"floor"`
	AreaSqm         decimal.Decimal `json:"area_sqm"`
	BaseRent        decimal.Decimal `json:"base_rent"`
	CommonFeePerSqm decimal.Decimal `json:"common_fee_per_sqm"`
	Status          string          `json:"status"`
	TenantName      string          `json:"tenant_name"`
	TenantPhone     string          `json:"tenant_phone"`
	UpdatedAt       time.Time       `json:"updated_at"`
}

type UtilityTariff struct {
	ID            uuid.UUID `json:"id"`
	UtilityType   string    `json:"utility_type"`
	CalcMode      string    `json:"calc_mode"`
	RateConfig    []byte    `json:"rate_config"`
	EffectiveFrom time.Time `json:"effective_from"`
	IsActive      bool      `json:"is_active"`
	CreatedAt     time.Time `json:"created_at"`
}

type MeterReading struct {
	ID            uuid.UUID       `json:"id"`
	RoomID        uuid.UUID       `json:"room_id"`
	BillingPeriod string          `json:"billing_period"`
	UtilityType   string          `json:"utility_type"`
	PrevReading   decimal.Decimal `json:"prev_reading"`
	CurrReading   decimal.Decimal `json:"curr_reading"`
	UsageUnits    decimal.Decimal `json:"usage_units"`
	IsAnomaly     bool            `json:"is_anomaly"`
	AnomalyNote   string          `json:"anomaly_note"`
	RecordedBy    string          `json:"recorded_by"`
	CreatedAt     time.Time       `json:"created_at"`
}

type MeterReadingWithRoom struct {
	ID            uuid.UUID       `json:"id"`
	RoomID        uuid.UUID       `json:"room_id"`
	RoomNumber    string          `json:"room_number"`
	Floor         int32           `json:"floor"`
	TenantName    string          `json:"tenant_name"`
	BillingPeriod string          `json:"billing_period"`
	UtilityType   string          `json:"utility_type"`
	PrevReading   decimal.Decimal `json:"prev_reading"`
	CurrReading   decimal.Decimal `json:"curr_reading"`
	UsageUnits    decimal.Decimal `json:"usage_units"`
	IsAnomaly     bool            `json:"is_anomaly"`
	AnomalyNote   string          `json:"anomaly_note"`
	RecordedBy    string          `json:"recorded_by"`
	CreatedAt     time.Time       `json:"created_at"`
}

type Invoice struct {
	ID               uuid.UUID       `json:"id"`
	InvoiceCode      string          `json:"invoice_code"`
	RoomID           uuid.UUID       `json:"room_id"`
	BillingPeriod    string          `json:"billing_period"`
	RentAmount       decimal.Decimal `json:"rent_amount"`
	CommonFeeAmount  decimal.Decimal `json:"common_fee_amount"`
	WaterAmount      decimal.Decimal `json:"water_amount"`
	ElectricAmount   decimal.Decimal `json:"electric_amount"`
	LateFeeAmount    decimal.Decimal `json:"late_fee_amount"`
	TotalAmount      decimal.Decimal `json:"total_amount"`
	Status           string          `json:"status"`
	IdempotencyKey   string          `json:"idempotency_key"`
	DueDate          time.Time       `json:"due_date"`
	PaidAt           *time.Time      `json:"paid_at"`
	PaymentSlipData  string          `json:"-"`
	SlipSubmittedAt  *time.Time      `json:"slip_submitted_at"`
	SlipRejectReason string          `json:"slip_reject_reason"`
	CreatedAt        time.Time       `json:"created_at"`
}

type InvoiceWithRoom struct {
	ID               uuid.UUID       `json:"id"`
	InvoiceCode      string          `json:"invoice_code"`
	RoomID           uuid.UUID       `json:"room_id"`
	RoomNumber       string          `json:"room_number"`
	Floor            int32           `json:"floor"`
	TenantName       string          `json:"tenant_name"`
	BillingPeriod    string          `json:"billing_period"`
	RentAmount       decimal.Decimal `json:"rent_amount"`
	CommonFeeAmount  decimal.Decimal `json:"common_fee_amount"`
	WaterAmount      decimal.Decimal `json:"water_amount"`
	ElectricAmount   decimal.Decimal `json:"electric_amount"`
	LateFeeAmount    decimal.Decimal `json:"late_fee_amount"`
	TotalAmount      decimal.Decimal `json:"total_amount"`
	Status           string          `json:"status"`
	IdempotencyKey   string          `json:"idempotency_key"`
	DueDate          time.Time       `json:"due_date"`
	PaidAt           *time.Time      `json:"paid_at"`
	PaymentSlipData  string          `json:"-"`
	SlipSubmittedAt  *time.Time      `json:"slip_submitted_at"`
	SlipRejectReason string          `json:"slip_reject_reason"`
	CreatedAt        time.Time       `json:"created_at"`
}

type AuditLog struct {
	ID         uuid.UUID `json:"id"`
	EntityType string    `json:"entity_type"`
	EntityID   uuid.UUID `json:"entity_id"`
	Action     string    `json:"action"`
	Actor      string    `json:"actor"`
	BeforeData []byte    `json:"before_data"`
	AfterData  []byte    `json:"after_data"`
	CreatedAt  time.Time `json:"created_at"`
}
