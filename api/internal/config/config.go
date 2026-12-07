package config

import (
	"log"
	"os"

	"github.com/joho/godotenv"
)

type Config struct {
	Port        string
	DatabaseURL string
	JWTSecret   string
	BRBaseURL   string
	BRToken     string
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if v != "" {
			return v
		}
	}
	return ""
}

func Load() Config {
	_ = godotenv.Load("../.env")
	_ = godotenv.Load(".env")

	cfg := Config{
		Port: firstNonEmpty(os.Getenv("PORT"), os.Getenv("APP_PORT"), "8000"),

		DatabaseURL: firstNonEmpty(os.Getenv("DATABASE_URL"), os.Getenv("DB_DSN")),

		JWTSecret: firstNonEmpty(os.Getenv("JWT_SECRET"), "dev_secret"),

		BRBaseURL: os.Getenv("BATCH_REPORTER_BASEURL"),
		BRToken:   os.Getenv("BATCH_REPORTER_TOKEN"),
	}

	if cfg.DatabaseURL == "" {
		log.Fatal("env DATABASE_URL or DB_DSN wajib di set")
	}

	return cfg
}
