package handlers

import (
	"context"
	"encoding/json"
	"io"
	"log"
	"mime"
	"net/http"
	"os"
	"regexp"
	"time"

	"github.com/alexedwards/scs/v2"
	"github.com/go-chi/chi/v5"
	"github.com/iwnmname/Kuda/internal/auth"
	"github.com/iwnmname/Kuda/internal/db"
	"github.com/jackc/pgx/v5/pgxpool"
)

type api struct {
	mapKey        string
	searchKey     string
	browserSearch bool
	queries       *db.Queries
	sessions      *scs.SessionManager
}

func New(pool *pgxpool.Pool) (http.Handler, func()) {
	sessions, cleanup := auth.NewSessions(pool)
	sessions.ErrorFunc = func(w http.ResponseWriter, r *http.Request, err error) { databaseError(w, err) }
	a := &api{
		queries:       db.New(pool),
		sessions:      sessions,
		mapKey:        os.Getenv("TWOGIS_MAP_KEY"),
		searchKey:     os.Getenv("TWOGIS_SEARCH_KEY"),
		browserSearch: os.Getenv("TWOGIS_BROWSER_SEARCH") == "true",
	}
	router := chi.NewRouter()
	router.Use(http.NewCrossOriginProtection().Handler)
	router.Route("/api", func(r chi.Router) {
		r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
			ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
			defer cancel()
			if err := pool.Ping(ctx); err != nil {
				sendJSON(w, 503, map[string]string{"status": "error", "database": "unavailable"})
				return
			}
			sendJSON(w, 200, map[string]string{"status": "ok", "database": "ok"})
		})
		r.Group(func(r chi.Router) {
			r.Use(sessions.LoadAndSave)
			r.Post("/signup", a.authenticate(true))
			r.Post("/login", a.authenticate(false))
			r.Post("/logout", a.logout)
			r.Get("/me", a.withAccount(func(w http.ResponseWriter, r *http.Request, user db.CurrentAccountRow) {
				sendJSON(w, 200, user)
			}))
			r.Post("/me", a.withAccount(a.updateProfile))
			r.Get("/authors", a.withAccount(a.authors))
			r.Get("/authors/{id}", a.publicAuthor)
			r.Post("/authors/{id}/follow", a.withAccount(a.setFollowing))
			r.Get("/library/{scope}", a.withAccount(a.library))
			r.Post("/places/{id}/save", a.withAccount(a.setSaved))
			r.Post("/places/{id}/edit", a.withAccount(a.editPlace))
			r.Post("/places/{id}/delete", a.withAccount(a.deletePlace))
			r.Get("/circles/{circle}/members", a.withCircle(a.members))
			r.Post("/circles/{circle}/revoke", a.withCircle(a.revoke))
			r.Post("/circles/{circle}/remove/{id}", a.withCircle(a.removeMember))
			r.Post("/circles/{circle}/edit", a.withCircle(a.editCollection))
			r.Post("/circles/{circle}/delete", a.withCircle(a.deleteCollection))
			r.Get("/2gis", a.withAccount(a.mapConfig))
			r.Post("/2gis/suggest", a.withAccount(a.suggest))
			r.Get("/circles", a.withAccount(a.listCircles))
			r.Post("/circles", a.withAccount(a.createCircle))
			r.Get("/invitations/{token}", a.withAccount(a.invitation))
			r.Post("/join", a.withAccount(a.join))
			r.Get("/circles/{circle}/places", a.withCircle(a.listPlaces))
			r.Post("/circles/{circle}/places", a.withCircle(a.createPlace))
		})
	})
	return router, cleanup
}

var requestIDPattern = regexp.MustCompile("^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")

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

func sendJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(value)
}

func databaseError(w http.ResponseWriter, err error) {
	log.Printf("api: %v", err)
	sendJSON(w, http.StatusServiceUnavailable, "Сервис временно недоступен. Попробуйте ещё раз.")
}
