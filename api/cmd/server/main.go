package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gofiber/fiber/v2"

	"ibc_center/api/internal/config"
	mydb "ibc_center/api/internal/db"
	myhttp "ibc_center/api/internal/http"
)

func main() {
	cfg := config.Load()
	log.Println("DB URL in use:", cfg.DatabaseURL)

	ctx := context.Background()
	pool, err := mydb.NewPool(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("db pool error: %v", err)
	}
	defer pool.Close()

	app := myhttp.NewServer(pool)

	app.Get("/", func(c *fiber.Ctx) error {
		return c.SendString("Welcome to IBC Center API")
	})

	const port = "8000"

	go func(app *fiber.App) {
		log.Printf("IBC Center API running on :%s", port)
		if err := app.Listen(":" + port); err != nil {
			log.Fatalf("server error: %v", err)
		}
	}(app)

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	log.Println("Shutting down...")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := app.Shutdown(); err != nil {
		log.Printf("shutdown error: %v", err)
	}
	<-shutdownCtx.Done()
}
