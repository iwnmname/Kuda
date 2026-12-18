package main

import (
	"database/sql"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"
)

type circle struct {
	ID         int64  `json:"id"`
	Name       string `json:"name"`
	Invite     string `json:"invite"`
	InvitePath string `json:"invitePath"`
}

func (c *circle) scan(row interface{ Scan(...any) error }) error {
	if err := row.Scan(&c.ID, &c.Name, &c.Invite); err != nil {
		return err
	}

	c.InvitePath = "/#invite=" + c.Invite
	return nil
}

const invitedCircle = `SELECT id,name,invite_token FROM circles
	WHERE invite_token=$1 AND EXISTS (SELECT 1 FROM circle_members WHERE circle_id=circles.id)`

func registerCircles(mux *http.ServeMux, db *sql.DB) {
	mux.HandleFunc("GET /api/circles", withAccount(db, func(w http.ResponseWriter, r *http.Request, a account) {
		rows, err := db.QueryContext(r.Context(), `SELECT c.id,c.name,c.invite_token FROM circles c JOIN circle_members m ON c.id=m.circle_id WHERE m.account_id=$1 ORDER BY c.id DESC`, a.ID)
		if err != nil {
			databaseError(w, err)
			return
		}
		defer rows.Close()
		out := []circle{}
		for rows.Next() {
			var c circle
			if err := c.scan(rows); err != nil {
				databaseError(w, err)
				return
			}
			out = append(out, c)
		}
		if err := rows.Err(); err != nil {
			databaseError(w, err)
			return
		}
		sendJSON(w, 200, out)
	}))
	mux.HandleFunc("POST /api/circles", withAccount(db, func(w http.ResponseWriter, r *http.Request, a account) {
		var in struct{ Name string }
		if !readJSON(w, r, &in) {
			return
		}
		in.Name = strings.TrimSpace(in.Name)
		if in.Name == "" || utf8.RuneCountInString(in.Name) > 80 || strings.ContainsRune(in.Name, 0) {
			sendJSON(w, 400, "Введите название круга до 80 символов.")
			return
		}
		var c circle
		err := c.scan(db.QueryRowContext(r.Context(), `WITH created AS (
			INSERT INTO circles(name) VALUES ($1) RETURNING id,name,invite_token
		), member AS (
			INSERT INTO circle_members(account_id,circle_id) SELECT $2,id FROM created
		) SELECT id,name,invite_token FROM created`, in.Name, a.ID))
		if err != nil {
			databaseError(w, err)
			return
		}
		sendJSON(w, 201, c)
	}))
	mux.HandleFunc("GET /api/invitations/{token}", withAccount(db, func(w http.ResponseWriter, r *http.Request, _ account) {
		token := r.PathValue("token")
		if !requestIDPattern.MatchString(token) {
			sendJSON(w, 404, "Приглашение недействительно.")
			return
		}
		var invite struct {
			Name string `json:"name"`
		}
		err := db.QueryRowContext(r.Context(), "SELECT name FROM ("+invitedCircle+") AS invited", token).Scan(&invite.Name)
		if errors.Is(err, sql.ErrNoRows) {
			sendJSON(w, 404, "Приглашение недействительно.")
			return
		}
		if err != nil {
			databaseError(w, err)
			return
		}
		sendJSON(w, 200, invite)
	}))
	mux.HandleFunc("POST /api/join", withAccount(db, func(w http.ResponseWriter, r *http.Request, a account) {
		var in struct{ Token string }
		if !readJSON(w, r, &in) {
			return
		}
		if !requestIDPattern.MatchString(in.Token) {
			sendJSON(w, 404, "Приглашение недействительно.")
			return
		}
		var c circle
		err := c.scan(db.QueryRowContext(r.Context(), `WITH invited AS (`+invitedCircle+`), member AS (
			INSERT INTO circle_members(account_id,circle_id) SELECT $2,id FROM invited ON CONFLICT DO NOTHING
		) SELECT id,name,invite_token FROM invited`, in.Token, a.ID))
		if errors.Is(err, sql.ErrNoRows) {
			sendJSON(w, 404, "Приглашение недействительно.")
			return
		}
		if err != nil {
			databaseError(w, err)
			return
		}
		sendJSON(w, 200, c)
	}))
}

func withCircle(db *sql.DB, next func(http.ResponseWriter, *http.Request, account, int64)) http.HandlerFunc {
	return withAccount(db, func(w http.ResponseWriter, r *http.Request, a account) {
		id, err := strconv.ParseInt(r.PathValue("circle"), 10, 64)
		var member bool
		if err == nil {
			err = db.QueryRowContext(r.Context(), "SELECT EXISTS(SELECT 1 FROM circle_members WHERE account_id=$1 AND circle_id=$2)", a.ID, id).Scan(&member)
			if err != nil {
				databaseError(w, err)
				return
			}
		}
		if !member {
			sendJSON(w, 404, "Круг не найден.")
			return
		}
		next(w, r, a, id)
	})
}
