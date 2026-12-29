package config

import (
	"os"
	"strconv"
	"strings"
)

type Config struct {
	Port                string
	DatabaseURL         string
	CORSOrigins         []string
	BillingCron         string
	OverdueCron         string
	LateFeeAmount       string
	BillingWorkers      int
	AutoSeed            bool
	JWTSecret           string
	OwnerUsername       string
	OwnerPassword       string
	OwnerPasswordHash   string
	CookieSecure        bool
	LineChannelToken    string
	LineDefaultTargetID string
	PublicPortalURL     string
}

func Load() Config {
	originsRaw := getEnv("CORS_ORIGINS", "http://localhost:3002,http://127.0.0.1:3002")
	var origins []string
	for _, o := range strings.Split(originsRaw, ",") {
		trimmed := strings.TrimSpace(o)
		if trimmed != "" {
			origins = append(origins, trimmed)
		}
	}

	workers, err := strconv.Atoi(getEnv("BILLING_WORKERS", "4"))
	if err != nil || workers < 1 {
		workers = 4
	}

	autoSeed := strings.EqualFold(getEnv("AUTO_SEED", "true"), "true")

	return Config{
		Port:                getEnv("PORT", "8080"),
		DatabaseURL:         getEnv("DATABASE_URL", "postgres://dorm_user:dorm_secret@localhost:5435/dorm_billing?sslmode=disable"),
		CORSOrigins:         origins,
		BillingCron:         getEnv("BILLING_CRON", "0 1 1 * *"), // 01:00 on 1st of every month
		OverdueCron:         getEnv("OVERDUE_CRON", "5 0 * * *"), // 00:05 daily overdue check
		LateFeeAmount:       getEnv("LATE_FEE_AMOUNT", "100.00"),
		BillingWorkers:      workers,
		AutoSeed:            autoSeed,
		JWTSecret:           getEnv("JWT_SECRET", "dorm-billing-dev-secret-change-in-prod"),
		OwnerUsername:       getEnv("OWNER_USERNAME", "admin"),
		OwnerPassword:       getEnv("OWNER_PASSWORD", "admin1234"),
		OwnerPasswordHash:   getEnv("OWNER_PASSWORD_HASH", ""),
		CookieSecure:        strings.EqualFold(getEnv("COOKIE_SECURE", "false"), "true"),
		LineChannelToken:    getEnv("LINE_CHANNEL_ACCESS_TOKEN", ""),
		LineDefaultTargetID: getEnv("LINE_DEFAULT_TARGET_ID", ""),
		PublicPortalURL:     getEnv("PUBLIC_PORTAL_URL", "http://localhost:3002/tenant"),
	}
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
