package handler

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/dorm-billing-engine/api/internal/auth"
	"github.com/dorm-billing-engine/api/internal/db"
	"github.com/dorm-billing-engine/api/internal/domain"
	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
)

const sessionCookieName = "dorm_session"

type claimsCtxKey struct{}

func claimsFromContext(ctx context.Context) (auth.Claims, bool) {
	c, ok := ctx.Value(claimsCtxKey{}).(auth.Claims)
	return c, ok
}

func (s *Server) requireRole(allowedRole string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			token := extractSessionToken(r)
			if token == "" {
				writeError(w, http.StatusUnauthorized, "authentication required")
				return
			}
			claims, err := s.tokens.Verify(token)
			if err != nil {
				writeError(w, http.StatusUnauthorized, "invalid or expired session")
				return
			}
			if claims.Role != allowedRole {
				writeError(w, http.StatusForbidden, "insufficient permissions for this resource")
				return
			}
			ctx := context.WithValue(r.Context(), claimsCtxKey{}, claims)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func extractSessionToken(r *http.Request) string {
	// 1. Primary: HttpOnly cookie (immune to XSS token theft & works on CSV downloads)
	if c, err := r.Cookie(sessionCookieName); err == nil && strings.TrimSpace(c.Value) != "" {
		return strings.TrimSpace(c.Value)
	}
	// 2. Fallback: Authorization Bearer header (for non-browser API/CLI clients)
	hdr := strings.TrimSpace(r.Header.Get("Authorization"))
	if strings.HasPrefix(strings.ToLower(hdr), "bearer ") {
		return strings.TrimSpace(hdr[7:])
	}
	return ""
}

func (s *Server) setSessionCookie(w http.ResponseWriter, token string) {
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookieName,
		Value:    token,
		Path:     "/",
		MaxAge:   int((24 * time.Hour).Seconds()),
		HttpOnly: true,
		Secure:   s.cfg.CookieSecure,
		SameSite: http.SameSiteLaxMode,
	})
}

func (s *Server) clearSessionCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookieName,
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   s.cfg.CookieSecure,
		SameSite: http.SameSiteLaxMode,
	})
}

func (s *Server) handleLogout(w http.ResponseWriter, _ *http.Request) {
	s.clearSessionCookie(w)
	writeJSON(w, http.StatusOK, map[string]string{"status": "logged_out"})
}

type OwnerLoginRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

type TenantLoginRequest struct {
	RoomNumber string `json:"room_number"`
	Phone      string `json:"phone"`
}

type AuthUserDTO struct {
	Role        string `json:"role"`
	DisplayName string `json:"display_name"`
	RoomID      string `json:"room_id,omitempty"`
	RoomNumber  string `json:"room_number,omitempty"`
}

type AuthResponse struct {
	User AuthUserDTO `json:"user"`
}

func (s *Server) handleOwnerLogin(w http.ResponseWriter, r *http.Request) {
	var req OwnerLoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}

	userOK := subtle.ConstantTimeCompare([]byte(strings.TrimSpace(req.Username)), []byte(s.cfg.OwnerUsername)) == 1
	passErr := bcrypt.CompareHashAndPassword(s.ownerPasswordHash, []byte(req.Password))
	if !userOK || passErr != nil {
		writeError(w, http.StatusUnauthorized, "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง")
		return
	}

	claims := auth.Claims{
		Sub:         s.cfg.OwnerUsername,
		Role:        auth.RoleOwner,
		DisplayName: "ผู้ดูแลระบบ (Owner)",
	}
	tok, err := s.tokens.Sign(claims, 24*time.Hour)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create session token")
		return
	}

	s.setSessionCookie(w, tok)
	writeJSON(w, http.StatusOK, AuthResponse{
		User: AuthUserDTO{
			Role:        claims.Role,
			DisplayName: claims.DisplayName,
		},
	})
}

func normalizeDigits(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func (s *Server) handleTenantLogin(w http.ResponseWriter, r *http.Request) {
	var req TenantLoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}

	roomNum := strings.TrimSpace(req.RoomNumber)
	phoneDigits := normalizeDigits(req.Phone)
	if roomNum == "" || len(phoneDigits) < 4 {
		writeError(w, http.StatusBadRequest, "กรุณากรอกเลขห้องและเบอร์โทรศัพท์ที่ลงทะเบียนไว้")
		return
	}

	q := db.New(s.pool)
	rooms, err := q.ListOccupiedRooms(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to verify tenant")
		return
	}

	var matched *db.Room
	for i := range rooms {
		if strings.EqualFold(rooms[i].RoomNumber, roomNum) {
			storedDigits := normalizeDigits(rooms[i].TenantPhone)
			if storedDigits != "" && (storedDigits == phoneDigits || (len(phoneDigits) == 4 && strings.HasSuffix(storedDigits, phoneDigits))) {
				matched = &rooms[i]
				break
			}
		}
	}

	if matched == nil {
		writeError(w, http.StatusUnauthorized, "ไม่พบข้อมูลผู้เช่าสำหรับเลขห้องและเบอร์โทรศัพท์นี้")
		return
	}

	claims := auth.Claims{
		Sub:         matched.ID.String(),
		Role:        auth.RoleTenant,
		DisplayName: matched.TenantName,
		RoomID:      matched.ID.String(),
		RoomNumber:  matched.RoomNumber,
	}
	tok, err := s.tokens.Sign(claims, 24*time.Hour)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create session token")
		return
	}

	s.setSessionCookie(w, tok)
	writeJSON(w, http.StatusOK, AuthResponse{
		User: AuthUserDTO{
			Role:        claims.Role,
			DisplayName: claims.DisplayName,
			RoomID:      claims.RoomID,
			RoomNumber:  claims.RoomNumber,
		},
	})
}

func (s *Server) handleAuthMe(w http.ResponseWriter, r *http.Request) {
	token := extractSessionToken(r)
	if token == "" {
		writeError(w, http.StatusUnauthorized, "authentication required")
		return
	}
	claims, err := s.tokens.Verify(token)
	if err != nil {
		writeError(w, http.StatusUnauthorized, "invalid or expired session")
		return
	}
	writeJSON(w, http.StatusOK, AuthUserDTO{
		Role:        claims.Role,
		DisplayName: claims.DisplayName,
		RoomID:      claims.RoomID,
		RoomNumber:  claims.RoomNumber,
	})
}

// PublicRoomDTO intentionally omits all tenant PII (tenant_name, tenant_phone).
type PublicRoomDTO struct {
	ID             uuid.UUID    `json:"id"`
	RoomNumber     string       `json:"room_number"`
	Floor          int32        `json:"floor"`
	AreaSqm        domain.Money `json:"area_sqm"`
	BaseRent       domain.Money `json:"base_rent"`
	CommonFeeTotal domain.Money `json:"common_fee_total"`
	Status         string       `json:"status"`
}

func (s *Server) handlePublicRooms(w http.ResponseWriter, r *http.Request) {
	q := db.New(s.pool)
	rooms, err := q.ListRooms(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list rooms")
		return
	}
	out := make([]PublicRoomDTO, 0, len(rooms))
	for _, rm := range rooms {
		out = append(out, PublicRoomDTO{
			ID:             rm.ID,
			RoomNumber:     rm.RoomNumber,
			Floor:          rm.Floor,
			AreaSqm:        domain.NewMoney(rm.AreaSqm),
			BaseRent:       domain.NewMoney(rm.BaseRent),
			CommonFeeTotal: domain.NewMoney(domain.CalculateCommonFee(rm.AreaSqm, rm.CommonFeePerSqm)),
			Status:         rm.Status,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{"rooms": out})
}

// handleTenantMe returns ONLY the authenticated tenant's own room and own invoices.
func (s *Server) handleTenantMe(w http.ResponseWriter, r *http.Request) {
	claims, ok := claimsFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "authentication required")
		return
	}
	roomID, err := uuid.Parse(claims.RoomID)
	if err != nil {
		writeError(w, http.StatusUnauthorized, "invalid room claim")
		return
	}

	q := db.New(s.pool)
	rm, err := q.GetRoomByID(r.Context(), roomID)
	if err != nil {
		writeError(w, http.StatusNotFound, "room not found")
		return
	}

	// Real-world rule: immediately revoke access if room is no longer OCCUPIED by this tenant
	if rm.Status != "OCCUPIED" || !strings.EqualFold(strings.TrimSpace(rm.TenantName), strings.TrimSpace(claims.DisplayName)) {
		s.clearSessionCookie(w)
		writeError(w, http.StatusUnauthorized, "สิทธิ์การเข้าถึงห้องพักนี้สิ้นสุดลงแล้ว กรุณาเข้าสู่ระบบใหม่")
		return
	}

	allInvoices, err := q.ListInvoices(r.Context(), "")
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load invoices")
		return
	}

	myInvoices := make([]InvoiceDTO, 0)
	for _, inv := range allInvoices {
		if inv.RoomID == roomID && inv.Status != "VOID" {
			myInvoices = append(myInvoices, toInvoiceDTO(inv))
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"room":     toRoomDTO(rm),
		"invoices": myInvoices,
	})
}
