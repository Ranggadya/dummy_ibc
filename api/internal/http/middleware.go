package http

import (
	"fmt"
	"log"
	"os"
	"strings"

	"ibc_center/api/internal/auth"

	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
)

func JWTAuth() fiber.Handler {
	secret := []byte(os.Getenv("JWT_SECRET"))
	log.Printf("[auth] JWT_SECRET len=%d\n", len(secret))

	return func(c *fiber.Ctx) error {

		// Public paths
		path := c.Path()
		if path == "/health" || path == "/healthz" {
			return c.Next()
		}
		if strings.HasPrefix(path, "/api/v1/auth/login") ||
			strings.HasPrefix(path, "/api/v1/auth/refresh") {
			return c.Next()
		}
		if path == "/api/v1/ibc/ibc-total" {
			return c.Next()
		}
		if path == "/api/v1/ibc/dashboard" {
			return c.Next()
		}

		// Authorization header
		h := c.Get("Authorization")
		if !strings.HasPrefix(h, "Bearer ") {
			log.Println("[auth] missing bearer")
			return fiber.NewError(fiber.StatusUnauthorized, "missing bearer")
		}

		tokenStr := strings.TrimPrefix(h, "Bearer ")

		// Parse JWT
		tok, err := jwt.ParseWithClaims(tokenStr, &auth.Claims{}, func(t *jwt.Token) (any, error) {
			if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
				return nil, fmt.Errorf("unexpected alg: %v", t.Header["alg"])
			}
			return secret, nil
		})
		if err != nil {
			log.Printf("[auth] parse error: %v\n", err)
			return fiber.NewError(fiber.StatusUnauthorized, "invalid token")
		}
		if !tok.Valid {
			log.Println("[auth] token not valid")
			return fiber.NewError(fiber.StatusUnauthorized, "invalid token")
		}

		claims := tok.Claims.(*auth.Claims)
		c.Locals("claims", claims)

		return c.Next()
	}
}
