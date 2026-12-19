package handlers

import (
	"errors"
	"net/http"
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/iwnmname/Kuda/internal/auth"
	"github.com/iwnmname/Kuda/internal/db"
	"github.com/jackc/pgx/v5"
)

type accountHandler func(http.ResponseWriter, *http.Request, db.CurrentAccountRow)

func (a *api) withAccount(next accountHandler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		id := a.sessions.GetInt64(ctx, "accountID")
		if id == 0 {
			sendJSON(w, 401, "Войдите в аккаунт.")
			return
		}
		user, err := a.queries.CurrentAccount(ctx, id)
		if errors.Is(err, pgx.ErrNoRows) {
			sendJSON(w, 401, "Войдите в аккаунт.")
			return
		}
		if err != nil {
			databaseError(w, err)
			return
		}
		next(w, r, user)
	}
}

var loginPattern = regexp.MustCompile("^[a-z0-9_]{3,32}$")

func (a *api) authenticate(signup bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		var in struct{ Login, Name, Password string }
		if !readJSON(w, r, &in) {
			return
		}
		in.Login = strings.ToLower(strings.TrimSpace(in.Login))
		in.Name = strings.TrimSpace(in.Name)
		if !loginPattern.MatchString(in.Login) || in.Password == "" {
			sendJSON(w, 400, "Проверьте логин и пароль.")
			return
		}

		var user db.CurrentAccountRow
		if signup {
			if in.Name == "" || strings.ContainsRune(in.Name, 0) || utf8.RuneCountInString(in.Name) > 60 || utf8.RuneCountInString(in.Password) < 8 {
				sendJSON(w, 400, "Введите имя и пароль от 8 символов.")
				return
			}
			hash, err := auth.HashPassword(in.Password)
			if err != nil {
				databaseError(w, err)
				return
			}
			created, err := a.queries.CreateAccount(ctx, db.CreateAccountParams{
				Login: in.Login, DisplayName: in.Name, PasswordHash: hash,
			})
			if errors.Is(err, pgx.ErrNoRows) {
				sendJSON(w, 409, "Этот логин уже занят.")
				return
			}
			if err != nil {
				databaseError(w, err)
				return
			}
			user = db.CurrentAccountRow(created)
		} else {
			stored, err := a.queries.AccountByLogin(ctx, in.Login)
			if err != nil && !errors.Is(err, pgx.ErrNoRows) {
				databaseError(w, err)
				return
			}
			if errors.Is(err, pgx.ErrNoRows) || !auth.VerifyPassword(in.Password, stored.PasswordHash) {
				sendJSON(w, 401, "Неверный логин или пароль.")
				return
			}
			user = db.CurrentAccountRow{ID: stored.ID, Name: stored.Name, Bio: stored.Bio, Avatar: stored.Avatar}
		}

		if err := a.sessions.RenewToken(ctx); err != nil {
			databaseError(w, err)
			return
		}
		a.sessions.Put(ctx, "accountID", user.ID)
		sendJSON(w, 200, user)
	}
}

func (a *api) logout(w http.ResponseWriter, r *http.Request) {
	if err := a.sessions.Destroy(r.Context()); err != nil {
		databaseError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
