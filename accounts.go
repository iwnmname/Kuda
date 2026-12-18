package main

import (
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"golang.org/x/crypto/bcrypt"
)

type account struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

type accountHandler func(http.ResponseWriter, *http.Request, account)

func withAccount(db *sql.DB, next accountHandler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		cookie, err := r.Cookie("kuda_session")
		if err == nil {
			hash := sha256.Sum256([]byte(cookie.Value))
			var a account
			err = db.QueryRowContext(r.Context(), `SELECT a.id, a.display_name FROM sessions s JOIN accounts a ON a.id=s.account_id
				WHERE token_hash=$1 AND expires_at>now()`, hash[:]).Scan(&a.ID, &a.Name)
			if err == nil {
				next(w, r, a)
				return
			}
			if !errors.Is(err, sql.ErrNoRows) {
				databaseError(w, err)
				return
			}
		}
		sendJSON(w, 401, "Войдите в аккаунт.")
	}
}

func readJSON(w http.ResponseWriter, r *http.Request, value any) bool {
	typ, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if typ != "application/json" {
		sendJSON(w, 415, "Ожидается JSON.")
		return false
	}
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192))
	d.DisallowUnknownFields()
	if d.Decode(value) != nil || d.Decode(new(any)) != io.EOF {
		sendJSON(w, 400, "Проверьте данные формы.")
		return false
	}
	return true
}

var loginPattern = regexp.MustCompile("^[a-z0-9_]{3,32}$")

func registerAccounts(mux *http.ServeMux, db *sql.DB) {
	mux.HandleFunc("GET /api/me", withAccount(db, func(w http.ResponseWriter, r *http.Request, a account) { sendJSON(w, 200, a) }))
	authenticate := func(signup bool) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			var in struct{ Login, Name, Password string }
			if !readJSON(w, r, &in) {
				return
			}
			in.Login = strings.ToLower(strings.TrimSpace(in.Login))
			in.Name = strings.TrimSpace(in.Name)
			if !loginPattern.MatchString(in.Login) || len(in.Password) > 72 || len(in.Password) == 0 {
				sendJSON(w, 400, "Проверьте логин и пароль.")
				return
			}
			var a account
			var hash []byte
			if signup {
				if in.Name == "" || utf8.RuneCountInString(in.Name) > 60 || utf8.RuneCountInString(in.Password) < 8 {
					sendJSON(w, 400, "Введите имя и пароль от 8 символов (до 72 байт).")
					return
				}
				var err error
				hash, err = bcrypt.GenerateFromPassword([]byte(in.Password), bcrypt.DefaultCost)
				if err != nil {
					databaseError(w, err)
					return
				}
			} else {
				err := db.QueryRowContext(r.Context(), "SELECT id,display_name,password_hash FROM accounts WHERE login=$1", in.Login).Scan(&a.ID, &a.Name, &hash)
				if err != nil && !errors.Is(err, sql.ErrNoRows) {
					databaseError(w, err)
					return
				}
				if err != nil || bcrypt.CompareHashAndPassword(hash, []byte(in.Password)) != nil {
					sendJSON(w, 401, "Неверный логин или пароль.")
					return
				}
			}
			tx, err := db.BeginTx(r.Context(), nil)
			if err != nil {
				databaseError(w, err)
				return
			}
			defer tx.Rollback()
			if signup {
				err = tx.QueryRowContext(r.Context(), `INSERT INTO accounts(login,display_name,password_hash) VALUES ($1,$2,$3)
					ON CONFLICT (login) DO NOTHING RETURNING id,display_name`, in.Login, in.Name, string(hash)).Scan(&a.ID, &a.Name)
				if errors.Is(err, sql.ErrNoRows) {
					sendJSON(w, 409, "Этот логин уже занят.")
					return
				}
				if err != nil {
					databaseError(w, err)
					return
				}
			}
			var random [32]byte
			rand.Read(random[:])
			token := hex.EncodeToString(random[:])
			digest := sha256.Sum256([]byte(token))
			expires := time.Now().Add(7 * 24 * time.Hour)
			_, err = tx.ExecContext(r.Context(), "INSERT INTO sessions(token_hash,account_id,expires_at) VALUES ($1,$2,$3)", digest[:], a.ID, expires)
			if err != nil {
				databaseError(w, err)
				return
			}
			if err = tx.Commit(); err != nil {
				databaseError(w, err)
				return
			}
			http.SetCookie(w, &http.Cookie{Name: "kuda_session", Value: token, Path: "/", HttpOnly: true, SameSite: http.SameSiteLaxMode, Secure: r.TLS != nil, Expires: expires})
			sendJSON(w, 200, a)
		}
	}
	mux.HandleFunc("POST /api/signup", authenticate(true))
	mux.HandleFunc("POST /api/login", authenticate(false))
	mux.HandleFunc("POST /api/logout", func(w http.ResponseWriter, r *http.Request) {
		if c, err := r.Cookie("kuda_session"); err == nil {
			hash := sha256.Sum256([]byte(c.Value))
			if _, err = db.ExecContext(r.Context(), "DELETE FROM sessions WHERE token_hash=$1", hash[:]); err != nil {
				databaseError(w, err)
				return
			}
		}
		http.SetCookie(w, &http.Cookie{Name: "kuda_session", Path: "/", HttpOnly: true, MaxAge: -1})
		w.WriteHeader(204)
	})
}
