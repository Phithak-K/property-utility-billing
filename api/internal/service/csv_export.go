package service

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"strings"

	"github.com/dorm-billing-engine/api/internal/db"
)

const utf8BOM = "\xEF\xBB\xBF"

// SanitizeCSVCell defends against CSV/Excel formula injection (DDE/CSV Injection)
// by prefixing a single quote when a cell starts with =, +, -, @, tab, or CR.
func SanitizeCSVCell(val string) string {
	if val == "" {
		return val
	}
	first := val[0]
	if first == '=' || first == '+' || first == '-' || first == '@' || first == '\t' || first == '\r' {
		return "'" + val
	}
	trimmed := strings.TrimLeft(val, " ")
	if len(trimmed) > 0 {
		tf := trimmed[0]
		if tf == '=' || tf == '+' || tf == '-' || tf == '@' {
			return "'" + val
		}
	}
	return val
}

// ExportInvoicesCSV renders invoices into a UTF-8 BOM CSV byte slice compatible with Thai Excel.
func ExportInvoicesCSV(invoices []db.InvoiceWithRoom) ([]byte, error) {
	var buf bytes.Buffer
	buf.WriteString(utf8BOM)

	w := csv.NewWriter(&buf)
	header := []string{
		"Invoice Code",
		"Billing Period",
		"Room",
		"Floor",
		"Tenant Name",
		"Rent (THB)",
		"Common Fee (THB)",
		"Water (THB)",
		"Electric (THB)",
		"Late Fee (THB)",
		"Total (THB)",
		"Status",
		"Due Date",
		"Paid At",
	}
	if err := w.Write(header); err != nil {
		return nil, err
	}

	for _, inv := range invoices {
		paidAt := ""
		if inv.PaidAt != nil {
			paidAt = inv.PaidAt.Format("2006-01-02 15:04:05")
		}
		row := []string{
			SanitizeCSVCell(inv.InvoiceCode),
			SanitizeCSVCell(inv.BillingPeriod),
			SanitizeCSVCell(inv.RoomNumber),
			fmt.Sprintf("%d", inv.Floor),
			SanitizeCSVCell(inv.TenantName),
			inv.RentAmount.StringFixed(2),
			inv.CommonFeeAmount.StringFixed(2),
			inv.WaterAmount.StringFixed(2),
			inv.ElectricAmount.StringFixed(2),
			inv.LateFeeAmount.StringFixed(2),
			inv.TotalAmount.StringFixed(2),
			SanitizeCSVCell(inv.Status),
			inv.DueDate.Format("2006-01-02"),
			paidAt,
		}
		if err := w.Write(row); err != nil {
			return nil, err
		}
	}

	w.Flush()
	if err := w.Error(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
