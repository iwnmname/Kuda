package handlers

import (
	"bytes"
	"encoding/base64"
	"errors"
	"image/jpeg"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/iwnmname/Kuda/internal/db"
	"github.com/jackc/pgx/v5"
)

// Accept a short glyph or a small square JPEG. Re-encode uploaded thumbnails
// so metadata and arbitrary trailing bytes never reach other readers.
func avatar(value string) (string, bool) {
	if utf8.RuneCountInString(value) <= 3 && !strings.ContainsRune(value, 0) {
		return value, true
	}
	const prefix = "data:image/jpeg;base64,"
	if !strings.HasPrefix(value, prefix) {
		return "", false
	}
	b, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(value, prefix))
	if err != nil {
		return "", false
	}
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(b))
	if err != nil || cfg.Width > 96 || cfg.Height != cfg.Width {
		return "", false
	}
	img, err := jpeg.Decode(bytes.NewReader(b))
	if err != nil {
		return "", false
	}
	var buf bytes.Buffer
	if jpeg.Encode(&buf, img, &jpeg.Options{Quality: 75}) != nil {
		return "", false
	}
	result := prefix + base64.StdEncoding.EncodeToString(buf.Bytes())
	return result, len(result) <= 6000
}

func (a *api) updateProfile(w http.ResponseWriter, r *http.Request, u db.CurrentAccountRow) {
	var in struct{ Name, Bio, Avatar string }
	if !readJSON(w, r, &in) {
		return
	}
	name, bio := strings.TrimSpace(in.Name), strings.TrimSpace(in.Bio)
	picture, ok := avatar(in.Avatar)
	if !validPlaceText(name, 60) || (bio != "" && !validPlaceText(bio, 200)) || !ok {
		sendJSON(w, 400, "Проверьте имя, описание и аватар.")
		return
	}
	err := a.queries.UpdateProfile(r.Context(), db.UpdateProfileParams{ID: u.ID, DisplayName: name, Bio: bio, Avatar: picture})
	changed(w, 1, err)
}

func (a *api) authors(w http.ResponseWriter, r *http.Request, u db.CurrentAccountRow) {
	rows, err := a.queries.ListAuthors(r.Context(), u.ID)
	if err != nil {
		databaseError(w, err)
		return
	}
	sendJSON(w, 200, rows)
}

func (a *api) publicAuthor(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id := resourceID(r)
	author, err := a.queries.PublicAuthor(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		sendJSON(w, 404, "У автора нет открытых подборок.")
		return
	}
	if err != nil {
		databaseError(w, err)
		return
	}
	collections, err := a.queries.PublicCollections(ctx, id)
	if err != nil {
		databaseError(w, err)
		return
	}
	places, err := a.queries.ListPlaces(ctx, db.ListPlacesParams{Scope: "public", Target: id, Viewer: a.sessions.GetInt64(ctx, "accountID")})
	if err != nil {
		databaseError(w, err)
		return
	}
	sendJSON(w, 200, map[string]any{"author": author, "collections": collections, "places": places})
}

func (a *api) library(w http.ResponseWriter, r *http.Request, u db.CurrentAccountRow) {
	scope := chi.URLParam(r, "scope")
	switch scope {
	case "mine", "saved", "feed", "map":
	default:
		sendJSON(w, 404, "Список не найден.")
		return
	}
	places, err := a.queries.ListPlaces(r.Context(), db.ListPlacesParams{Scope: scope, Viewer: u.ID})
	if err != nil {
		databaseError(w, err)
		return
	}
	sendJSON(w, 200, places)
}

func (a *api) setFollowing(w http.ResponseWriter, r *http.Request, u db.CurrentAccountRow) {
	var in struct{ Following *bool }
	if !readJSON(w, r, &in) {
		return
	}
	if in.Following == nil {
		sendJSON(w, 400, "Укажите действие.")
		return
	}
	id := resourceID(r)
	if *in.Following {
		n, err := a.queries.Follow(r.Context(), db.FollowParams{Viewer: u.ID, Author: id})
		changed(w, n, err)
		return
	}
	err := a.queries.Unfollow(r.Context(), db.UnfollowParams{AccountID: u.ID, AuthorID: id})
	changed(w, 1, err)
}

func (a *api) setSaved(w http.ResponseWriter, r *http.Request, u db.CurrentAccountRow) {
	var in struct{ Saved *bool }
	if !readJSON(w, r, &in) {
		return
	}
	if in.Saved == nil {
		sendJSON(w, 400, "Укажите действие.")
		return
	}
	id := resourceID(r)
	if *in.Saved {
		n, err := a.queries.SavePlace(r.Context(), db.SavePlaceParams{Viewer: u.ID, Place: id})
		changed(w, n, err)
		return
	}
	err := a.queries.UnsavePlace(r.Context(), db.UnsavePlaceParams{AccountID: u.ID, PlaceID: id})
	changed(w, 1, err)
}
