package handlers

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/iwnmname/Kuda/internal/db"
	"github.com/jackc/pgx/v5"
)

type placeInput struct {
	Name    string `json:"name"`
	Address string `json:"address"`
	Comment string `json:"comment"`
}

func (a *api) listPlaces(w http.ResponseWriter, r *http.Request, _ db.CurrentAccountRow, id int64) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	places, err := a.queries.ListPlaces(ctx, id)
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
	for field, max := range map[*string]int{&input.Name: 60, &input.Address: 80, &input.Comment: 220} {
		*field = strings.TrimSpace(*field)
		if *field == "" || utf8.RuneCountInString(*field) > max || strings.ContainsRune(*field, 0) {
			sendJSON(w, http.StatusBadRequest, "Проверьте заполнение и длину полей.")
			return
		}
	}

	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	p, err := a.queries.CreatePlace(ctx, db.CreatePlaceParams{
		CircleID: id, RequestID: key, Name: input.Name, Address: input.Address,
		Comment: input.Comment, AuthorName: user.Name,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		sendJSON(w, http.StatusConflict, "Не удалось добавить место. Обновите список круга.")
		return
	}
	if err != nil {
		databaseError(w, err)
		return
	}
	sendJSON(w, http.StatusCreated, p)
}
