package auth

import (
	"net/http"
	"strings"
	"time"

	"github.com/alexedwards/argon2id"
	"github.com/alexedwards/scs/pgxstore"
	"github.com/alexedwards/scs/v2"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
)

func NewSessions(pool *pgxpool.Pool) (*scs.SessionManager, func()) {
	store := pgxstore.NewWithConfig(pool, pgxstore.Config{
		TableName: "web_sessions", CleanUpInterval: 5 * time.Minute,
	})
	sessions := scs.New()
	sessions.Store = store
	sessions.HashTokenInStore = true
	sessions.Lifetime = 7 * 24 * time.Hour
	sessions.Cookie.Name = "kuda_session"
	sessions.Cookie.HttpOnly = true
	sessions.Cookie.SameSite = http.SameSiteLaxMode
	return sessions, store.StopCleanup
}

func HashPassword(password string) (string, error) {
	return argon2id.CreateHash(password, &argon2id.Params{
		Memory: 19 * 1024, Iterations: 2, Parallelism: 1, SaltLength: 16, KeyLength: 32,
	})
}

func VerifyPassword(password, hash string) (valid, upgrade bool) {
	if strings.HasPrefix(hash, "$2") {
		ok := len(password) <= 72 && bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) == nil
		return ok, ok
	}
	ok, err := argon2id.ComparePasswordAndHash(password, hash)
	return err == nil && ok, false
}
