package auth

import (
	"net/http"
	"os"
	"time"

	"github.com/alexedwards/argon2id"
	"github.com/alexedwards/scs/pgxstore"
	"github.com/alexedwards/scs/v2"
	"github.com/jackc/pgx/v5/pgxpool"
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
	sessions.Cookie.Secure = os.Getenv("COOKIE_SECURE") == "true"
	sessions.Cookie.SameSite = http.SameSiteLaxMode
	return sessions, store.StopCleanup
}

func HashPassword(password string) (string, error) {
	return argon2id.CreateHash(password, &argon2id.Params{
		Memory: 19 * 1024, Iterations: 2, Parallelism: 1, SaltLength: 16, KeyLength: 32,
	})
}

func VerifyPassword(password, hash string) bool {
	ok, err := argon2id.ComparePasswordAndHash(password, hash)
	return err == nil && ok
}
