package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/iwnmname/Kuda/db/migrations"
	"github.com/iwnmname/Kuda/internal/handlers"
	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		return err
	}
	defer pool.Close()
	if len(os.Args) == 2 && os.Args[1] == "migrate" {
		return migrations.Up(ctx, pool)
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = "3000"
	}
	handler, cleanup := handlers.New(pool)
	defer cleanup()
	server := &http.Server{Addr: ":" + port, Handler: handler, ReadHeaderTimeout: 5 * time.Second}
	return server.ListenAndServe()
}
