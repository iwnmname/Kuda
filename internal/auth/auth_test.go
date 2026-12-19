package auth

import (
	"strings"
	"testing"

	"golang.org/x/crypto/bcrypt"
)

func TestPasswords(t *testing.T) {
	const password = "тестовый пароль"
	hash, err := HashPassword(password)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(hash, "$argon2id$") {
		t.Fatal("expected Argon2id")
	}
	legacy, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.MinCost)
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name, password, hash string
		valid, upgrade       bool
	}{
		{"current", password, hash, true, false},
		{"current mismatch", "wrong", hash, false, false},
		{"legacy", password, string(legacy), true, true},
		{"legacy mismatch", "wrong", string(legacy), false, false},
		{"missing", password, "", false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			valid, upgrade := VerifyPassword(tc.password, tc.hash)
			if valid != tc.valid || upgrade != tc.upgrade {
				t.Fatalf("valid=%v upgrade=%v", valid, upgrade)
			}
		})
	}
}
