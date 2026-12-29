package auth

import (
	"errors"
	"testing"
	"time"
)

func TestTokenManager_SignAndVerify(t *testing.T) {
	tm := NewTokenManager("unit-test-secret")

	tok, err := tm.Sign(Claims{
		Sub:         "admin",
		Role:        RoleOwner,
		DisplayName: "Property Owner",
	}, time.Hour)
	if err != nil {
		t.Fatalf("sign failed: %v", err)
	}

	got, err := tm.Verify(tok)
	if err != nil {
		t.Fatalf("verify failed: %v", err)
	}
	if got.Role != RoleOwner || got.Sub != "admin" {
		t.Fatalf("unexpected claims: %+v", got)
	}

	// Tampered token must fail
	if _, err := tm.Verify(tok + "x"); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("expected ErrInvalidToken for tampered token, got %v", err)
	}

	// Expired token must fail
	expTok, err := tm.Sign(Claims{Sub: "101", Role: RoleTenant}, -time.Second)
	if err != nil {
		t.Fatalf("sign expired failed: %v", err)
	}
	if _, err := tm.Verify(expTok); !errors.Is(err, ErrExpiredToken) {
		t.Fatalf("expected ErrExpiredToken, got %v", err)
	}
}
