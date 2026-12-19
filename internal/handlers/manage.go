package handlers

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/iwnmname/Kuda/internal/db"
)

// Mutations include authorization in the write itself. Do not distinguish
// inaccessible records from missing ones.
func changed(w http.ResponseWriter, n int64, err error) {
	if err != nil {
		databaseError(w, err)
		return
	}
	if n == 0 {
		sendJSON(w, 404, "Запись недоступна. Обновите страницу.")
		return
	}
	sendJSON(w, 200, true)
}

func resourceID(r *http.Request) int64 {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id < 1 {
		return 0
	}
	return id
}

func (a *api) members(w http.ResponseWriter, r *http.Request, u db.CurrentAccountRow, id int64) {
	rows, err := a.queries.Members(r.Context(), db.MembersParams{CircleID: id, Viewer: u.ID})
	if err != nil {
		databaseError(w, err)
		return
	}
	sendJSON(w, 200, rows)
}

func (a *api) revoke(w http.ResponseWriter, r *http.Request, u db.CurrentAccountRow, id int64) {
	n, err := a.queries.RevokeInvite(r.Context(), db.RevokeInviteParams{ID: id, Viewer: u.ID})
	changed(w, n, err)
}

func (a *api) removeMember(w http.ResponseWriter, r *http.Request, u db.CurrentAccountRow, id int64) {
	n, err := a.queries.RemoveMember(r.Context(), db.RemoveMemberParams{CircleID: id, Viewer: u.ID, Member: resourceID(r)})
	changed(w, n, err)
}

func (a *api) editCollection(w http.ResponseWriter, r *http.Request, u db.CurrentAccountRow, id int64) {
	var in struct{ Name, Kind string }
	if !readJSON(w, r, &in) {
		return
	}
	name := strings.TrimSpace(in.Name)
	if !validPlaceText(name, 80) || (in.Kind != "public" && in.Kind != "private") {
		sendJSON(w, 400, "Проверьте название и доступ к подборке.")
		return
	}
	n, err := a.queries.UpdateCollection(r.Context(), db.UpdateCollectionParams{ID: id, Viewer: u.ID, Name: name, Kind: in.Kind})
	changed(w, n, err)
}

func (a *api) deleteCollection(w http.ResponseWriter, r *http.Request, u db.CurrentAccountRow, id int64) {
	n, err := a.queries.DeleteCollection(r.Context(), db.DeleteCollectionParams{ID: id, Viewer: u.ID})
	changed(w, n, err)
}

func (a *api) editPlace(w http.ResponseWriter, r *http.Request, u db.CurrentAccountRow) {
	var in struct{ Comment string }
	if !readJSON(w, r, &in) {
		return
	}
	comment := strings.TrimSpace(in.Comment)
	if !validPlaceText(comment, 220) {
		sendJSON(w, 400, "Введите комментарий от 1 до 220 символов.")
		return
	}
	n, err := a.queries.EditPlace(r.Context(), db.EditPlaceParams{ID: resourceID(r), Viewer: u.ID, Comment: comment})
	changed(w, n, err)
}

func (a *api) deletePlace(w http.ResponseWriter, r *http.Request, u db.CurrentAccountRow) {
	n, err := a.queries.DeletePlace(r.Context(), db.DeletePlaceParams{ID: resourceID(r), Viewer: u.ID})
	changed(w, n, err)
}
