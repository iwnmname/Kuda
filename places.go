package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

var requestIDPattern = regexp.MustCompile("^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")

type placeInput struct {
	Name    string `json:"name"`
	Address string `json:"address"`
	Comment string `json:"comment"`
}

type place struct {
	placeInput
	Author   string  `json:"author"`
	ID       int64   `json:"id"`
	Category string  `json:"category"`
	X        float64 `json:"x"`
	Y        float64 `json:"y"`
}

const placeColumns = "id, name, address, comment, author_name, category, map_x, map_y"

func readPlace(row interface{ Scan(...any) error }) (place, error) {
	var p place
	err := row.Scan(&p.ID, &p.Name, &p.Address, &p.Comment, &p.Author, &p.Category, &p.X, &p.Y)
	return p, err
}

func sendJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(value)
}

func databaseError(w http.ResponseWriter, err error) {
	log.Printf("places: %v", err)
	sendJSON(w, http.StatusServiceUnavailable, "Сервис временно недоступен. Попробуйте ещё раз.")
}

func registerPlaces(mux *http.ServeMux, db *sql.DB) {
	mux.HandleFunc("GET /api/circles/{circle}/places", withCircle(db, func(w http.ResponseWriter, r *http.Request, a account, id int64) {
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()
		rows, err := db.QueryContext(ctx, "SELECT "+placeColumns+` FROM recommendations
			WHERE circle_id = $1
			ORDER BY id DESC`, id)
		if err != nil {
			databaseError(w, err)
			return
		}
		defer rows.Close()
		places := []place{}
		for rows.Next() {
			p, err := readPlace(rows)
			if err != nil {
				databaseError(w, err)
				return
			}
			places = append(places, p)
		}
		if err := rows.Err(); err != nil {
			databaseError(w, err)
			return
		}
		sendJSON(w, http.StatusOK, places)
	}))

	mux.HandleFunc("POST /api/circles/{circle}/places", withCircle(db, func(w http.ResponseWriter, r *http.Request, a account, id int64) {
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
		p, err := readPlace(db.QueryRowContext(ctx, `INSERT INTO recommendations AS rec
			(circle_id, request_id, name, address, comment, author_name, map_x, map_y)
			VALUES ($1, $2, $3, $4, $5, $6, 12 + floor(random()*77), 18 + floor(random()*69))
			ON CONFLICT (circle_id, request_id) DO UPDATE SET request_id = EXCLUDED.request_id
			WHERE (rec.name, rec.address, rec.comment, rec.author_name) =
			      (EXCLUDED.name, EXCLUDED.address, EXCLUDED.comment, EXCLUDED.author_name)
			RETURNING `+placeColumns, id, key, input.Name, input.Address, input.Comment, a.Name))
		if errors.Is(err, sql.ErrNoRows) {
			sendJSON(w, http.StatusConflict, "Не удалось добавить место. Обновите список круга.")
			return
		}
		if err != nil {
			databaseError(w, err)
			return
		}
		sendJSON(w, http.StatusCreated, p)
	}))
}
