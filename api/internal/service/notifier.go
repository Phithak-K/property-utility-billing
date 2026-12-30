package service

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/dorm-billing-engine/api/internal/db"
)

type NotificationResult struct {
	Channel   string `json:"channel"`
	Delivered bool   `json:"delivered"`
	Message   string `json:"message"`
}

// LINENotifier sends Thai monthly bill reminders via LINE Messaging API v2
// when LINE_CHANNEL_ACCESS_TOKEN and LINE_DEFAULT_TARGET_ID are configured,
// or returns a formatted dry-run preview when running locally without credentials.
type LINENotifier struct {
	channelToken string
	targetID     string
	portalURL    string
	client       *http.Client
}

func NewLINENotifier(channelToken, targetID, portalURL string) *LINENotifier {
	return &LINENotifier{
		channelToken: strings.TrimSpace(channelToken),
		targetID:     strings.TrimSpace(targetID),
		portalURL:    strings.TrimSpace(portalURL),
		client:       &http.Client{Timeout: 8 * time.Second},
	}
}

func (n *LINENotifier) NotifyInvoice(ctx context.Context, inv db.InvoiceWithRoom) (NotificationResult, error) {
	msg := fmt.Sprintf(
		"แจ้งใบแจ้งหนี้ประจำเดือน %s\nห้อง %s (%s)\nเลขที่บิล: %s\nยอดชำระสุทธิ: ฿%s\nครบกำหนด: %s\nดูบิลและสแกนจ่าย PromptPay: %s",
		inv.BillingPeriod,
		inv.RoomNumber,
		inv.TenantName,
		inv.InvoiceCode,
		inv.TotalAmount.StringFixed(2),
		inv.DueDate.Format("2006-01-02"),
		n.portalURL,
	)

	if n.channelToken == "" || n.targetID == "" {
		slog.Info("line notification dry-run",
			"invoice_code", inv.InvoiceCode,
			"room", inv.RoomNumber,
			"amount", inv.TotalAmount.StringFixed(2),
		)
		return NotificationResult{
			Channel:   "LINE_DRY_RUN",
			Delivered: false,
			Message:   msg,
		}, nil
	}

	payload := map[string]any{
		"to": n.targetID,
		"messages": []map[string]string{
			{"type": "text", "text": msg},
		},
	}
	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return NotificationResult{}, err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.line.me/v2/bot/message/push", bytes.NewReader(bodyBytes))
	if err != nil {
		return NotificationResult{}, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+n.channelToken)

	resp, err := n.client.Do(req)
	if err != nil {
		return NotificationResult{}, fmt.Errorf("line push request failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 {
		return NotificationResult{}, fmt.Errorf("line api returned HTTP %d", resp.StatusCode)
	}

	return NotificationResult{
		Channel:   "LINE_MESSAGING_API",
		Delivered: true,
		Message:   msg,
	}, nil
}
