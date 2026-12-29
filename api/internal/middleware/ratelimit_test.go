package appmw

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestIPRateLimiter_EnforcesLimitAndIsolatesIPs(t *testing.T) {
	rl := NewIPRateLimiter(3, time.Minute)
	handler := rl.Middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	// 3 requests from IP A should pass
	for i := 0; i < 3; i++ {
		req := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
		req.RemoteAddr = "203.0.113.10:54321"
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("attempt %d: got %d, want 200", i+1, rec.Code)
		}
	}

	// 4th request from IP A must be rate-limited (429 + Retry-After)
	reqBlocked := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
	reqBlocked.RemoteAddr = "203.0.113.10:54322"
	recBlocked := httptest.NewRecorder()
	handler.ServeHTTP(recBlocked, reqBlocked)
	if recBlocked.Code != http.StatusTooManyRequests {
		t.Fatalf("4th attempt: got %d, want 429", recBlocked.Code)
	}
	if recBlocked.Header().Get("Retry-After") == "" {
		t.Fatalf("expected Retry-After header on 429 response")
	}

	// Request from IP B must still be allowed
	reqOther := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
	reqOther.RemoteAddr = "198.51.100.7:12345"
	recOther := httptest.NewRecorder()
	handler.ServeHTTP(recOther, reqOther)
	if recOther.Code != http.StatusOK {
		t.Fatalf("other IP: got %d, want 200", recOther.Code)
	}
}
