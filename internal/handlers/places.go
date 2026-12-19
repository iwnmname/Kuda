package handlers

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/iwnmname/Kuda/internal/db"
	"github.com/jackc/pgx/v5"
)

var branchPattern = regexp.MustCompile("^[0-9]{1,32}$")

type placeInput struct {
	coordinates
	Category string `json:"category"`
	BranchID string `json:"branchId"`
	Name     string `json:"name"`
	Address  string `json:"address"`
	Comment  string `json:"comment"`
}

func validPlaceText(value string, limit int) bool {
	return value != "" && utf8.RuneCountInString(value) <= limit && !strings.ContainsRune(value, 0)
}

func (a *api) listPlaces(w http.ResponseWriter, r *http.Request, user db.CurrentAccountRow, id int64) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	places, err := a.queries.ListPlaces(ctx, db.ListPlacesParams{Viewer: user.ID, Scope: "circle", Target: id})
	if err != nil {
		databaseError(w, err)
		return
	}
	sendJSON(w, http.StatusOK, places)
}

func (a *api) createPlace(w http.ResponseWriter, r *http.Request, user db.CurrentAccountRow, id int64) {
	key := r.Header.Get("Idempotency-Key")
	if !requestIDPattern.MatchString(key) {
		sendJSON(w, http.StatusBadRequest, "Некорректный идентификатор отправки.")
		return
	}
	var input placeInput
	if !readJSON(w, r, &input) {
		return
	}
	input.Name = strings.TrimSpace(input.Name)
	input.Address = strings.TrimSpace(input.Address)
	input.Comment = strings.TrimSpace(input.Comment)
	input.Category = strings.TrimSpace(input.Category)
	if input.Category == "" {
		input.Category = "Другое"
	}
	switch {
	case !validPlaceText(input.Category, 32) || (input.BranchID != "" && (input.Latitude == nil || !branchPattern.MatchString(input.BranchID))):
		sendJSON(w, 400, "Проверьте категорию и филиал.")
		return
	case !input.coordinates.valid():
		sendJSON(w, http.StatusBadRequest, "Проверьте координаты места.")
		return
	case !validPlaceText(input.Name, 60):
		sendJSON(w, http.StatusBadRequest, "Введите название заведения от 1 до 60 символов.")
		return
	case !validPlaceText(input.Address, 80):
		sendJSON(w, http.StatusBadRequest, "Укажите район или адрес от 1 до 80 символов.")
		return
	case !validPlaceText(input.Comment, 220):
		sendJSON(w, http.StatusBadRequest, "Напишите комментарий от 1 до 220 символов.")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	p, err := a.queries.CreatePlace(ctx, db.CreatePlaceParams{
		CircleID: id, RequestID: key, Name: input.Name, Address: input.Address,
		Category: input.Category, BranchID: input.BranchID, AuthorID: user.ID, Comment: input.Comment, AuthorName: user.Name, Latitude: input.Latitude, Longitude: input.Longitude,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		sendJSON(w, http.StatusConflict, "Не удалось добавить место. Обновите список круга.")
		return
	}
	if err != nil {
		databaseError(w, err)
		return
	}
	rows, err := a.queries.ListPlaces(ctx, db.ListPlacesParams{Viewer: user.ID, Scope: "created", Target: p})
	if err != nil {
		databaseError(w, err)
		return
	}
	if len(rows) == 0 {
		sendJSON(w, 404, "Место недоступно.")
		return
	}
	sendJSON(w, http.StatusCreated, rows[0])
}
