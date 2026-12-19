package auth

import (
	"strings"
	"testing"
)

func TestPasswords(t *testing.T) {
	password := strings.Repeat("я", 40) + "1"
	hash, err := HashPassword(password)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(hash, "$argon2id$") {
		t.Fatal("expected Argon2id")
	}
	if !VerifyPassword(password, hash) {
		t.Error("correct password rejected")
	}
	if VerifyPassword(strings.Repeat("я", 40)+"2", hash) {
		t.Error("accepted a password with a different suffix")
	}
	if VerifyPassword(password, "") {
		t.Error("accepted a missing hash")
	}
}
