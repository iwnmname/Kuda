package handlers

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/iwnmname/Kuda/internal/db"
	"github.com/jackc/pgx/v5"
)

type circle struct {
	db.ListCirclesRow
	InvitePath string `json:"invitePath"`
}

func withInvite(row db.ListCirclesRow) circle {
	out := circle{ListCirclesRow: row}
	if row.Invite != "" {
		out.InvitePath = "/#invite=" + row.Invite
	}
	return out
}

func (a *api) listCircles(w http.ResponseWriter, r *http.Request, user db.CurrentAccountRow) {
	rows, err := a.queries.ListCircles(r.Context(), user.ID)
	if err != nil {
		databaseError(w, err)
		return
	}
	out := make([]circle, len(rows))
	for i, row := range rows {
		out[i] = withInvite(row)
	}
	sendJSON(w, 200, out)
}

func (a *api) createCircle(w http.ResponseWriter, r *http.Request, user db.CurrentAccountRow) {
	var in struct{ Name, Kind string }
	if !readJSON(w, r, &in) {
		return
	}
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" || utf8.RuneCountInString(in.Name) > 80 || strings.ContainsRune(in.Name, 0) {
		sendJSON(w, 400, "Введите название круга до 80 символов.")
		return
	}
	if in.Kind == "" {
		in.Kind = "circle"
	}
	if in.Kind != "circle" && in.Kind != "private" {
		sendJSON(w, 400, "Выберите тип подборки.")
		return
	}
	row, err := a.queries.CreateCircle(r.Context(), db.CreateCircleParams{Name: in.Name, AccountID: user.ID, Kind: in.Kind})
	if err != nil {
		databaseError(w, err)
		return
	}
	sendJSON(w, 201, withInvite(db.ListCirclesRow(row)))
}

func (a *api) invitation(w http.ResponseWriter, r *http.Request, _ db.CurrentAccountRow) {
	token := chi.URLParam(r, "token")
	if !requestIDPattern.MatchString(token) {
		sendJSON(w, 404, "Приглашение недействительно.")
		return
	}
	name, err := a.queries.InvitationName(r.Context(), token)
	if errors.Is(err, pgx.ErrNoRows) {
		sendJSON(w, 404, "Приглашение недействительно.")
		return
	}
	if err != nil {
		databaseError(w, err)
		return
	}
	sendJSON(w, 200, map[string]string{"name": name})
}

func (a *api) join(w http.ResponseWriter, r *http.Request, user db.CurrentAccountRow) {
	var in struct{ Token string }
	if !readJSON(w, r, &in) {
		return
	}
	if !requestIDPattern.MatchString(in.Token) {
		sendJSON(w, 404, "Приглашение недействительно.")
		return
	}
	row, err := a.queries.JoinCircle(r.Context(), db.JoinCircleParams{Token: in.Token, AccountID: user.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		sendJSON(w, 404, "Приглашение недействительно.")
		return
	}
	if err != nil {
		databaseError(w, err)
		return
	}
	sendJSON(w, 200, withInvite(db.ListCirclesRow(row)))
}

func (a *api) withCircle(next func(http.ResponseWriter, *http.Request, db.CurrentAccountRow, int64)) http.HandlerFunc {
	return a.withAccount(func(w http.ResponseWriter, r *http.Request, user db.CurrentAccountRow) {
		id, err := strconv.ParseInt(chi.URLParam(r, "circle"), 10, 64)
		var member bool
		if err == nil {
			member, err = a.queries.IsMember(r.Context(), db.IsMemberParams{AccountID: user.ID, CircleID: id})
			if err != nil {
				databaseError(w, err)
				return
			}
		}
		if !member {
			sendJSON(w, 404, "Круг не найден.")
			return
		}
		next(w, r, user, id)
	})
}
