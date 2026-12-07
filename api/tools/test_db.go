//go:build test_db

package tools

import (
	"context"
	"fmt"
	"log"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	dbURL := "postgres://ibc:ibc123@127.0.0.1:5432/ibc_center?sslmode=disable"
	pool, err := pgxpool.New(context.Background(), dbURL)
	if err != nil {
		log.Fatal(err)
	}
	defer pool.Close()

	var now time.Time
	if err := pool.QueryRow(context.Background(), "SELECT now()").Scan(&now); err != nil {
		log.Fatal(err)
	}
	fmt.Println("Connected OK, time:", now.UTC().Format(time.RFC3339))
}
