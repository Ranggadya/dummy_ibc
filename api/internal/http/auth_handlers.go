package http

import (
	"context"
	"log"
	"os"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"


	"ibc_center/api/internal/auth"
	"ibc_center/api/internal/repo"
)
type AuthHandler struct {
	users *repo.UserRepo
	db    *pgxpool.Pool
}

func NewAuthHandler(users *repo.UserRepo, db *pgxpool.Pool) *AuthHandler {
	return &AuthHandler{users: users, db: db}
}

type loginReq struct {
	Username   string `json:"username"`
	Password   string `json:"password"`
	RememberMe bool   `json:"rememberMe"`
}

// POST /api/v1/auth/login
func (h *AuthHandler) Login(c *fiber.Ctx) error {
	var req loginReq
	if err := c.BodyParser(&req); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "invalid body")
	}

	ctx, cancel := context.WithTimeout(c.Context(), 2*time.Second)
	defer cancel()

	u, err := h.users.FindByUsernameAndPassword(ctx, req.Username, req.Password)
	if err != nil {
		if err == pgx.ErrNoRows {
			// AUDIT: LOGIN_FAILED (invalid credentials)
			_ = logAudit(ctx, h.db,
				AuditActor{UserID: "", Username: req.Username, Role: ""},
				c,
				"AUTH", "LOGIN_FAILED", req.Username, "MANUAL",
				nil,
				fiber.Map{"result": "failed"},
				"invalid credentials",
			)
			return fiber.NewError(fiber.StatusUnauthorized, "invalid credentials")
		}
		return fiber.NewError(fiber.StatusInternalServerError, err.Error())
	}

	if !u.IsActive {
		// AUDIT: LOGIN_FAILED (inactive)
		_ = logAudit(ctx, h.db,
			AuditActor{UserID: u.ID, Username: u.Username, Role: u.Role},
			c,
			"AUTH", "LOGIN_FAILED", u.Username, "MANUAL",
			nil,
			fiber.Map{"result": "failed"},
			"account not allowed",
		)
		return fiber.NewError(fiber.StatusForbidden, "account not allowed")
	}

	if err := h.users.UpdateLastLogin(ctx, u.ID); err != nil {
		log.Println("[auth] UpdateLastLogin error:", err)
	}

	// AUDIT: LOGIN_SUCCESS
	_ = logAudit(ctx, h.db,
		AuditActor{UserID: u.ID, Username: u.Username, Role: u.Role},
		c,
		"AUTH", "LOGIN_SUCCESS", u.Username, "MANUAL",
		nil,
		fiber.Map{"result": "success"},
		"",
	)

	access, aexp, err := auth.NewAccessToken(u.ID, u.Username, u.Role)
	if err != nil {
		return fiber.NewError(fiber.StatusInternalServerError, "token error")
	}
	refresh, rexp, err := auth.NewRefreshToken(u.ID)
	if err != nil {
		return fiber.NewError(fiber.StatusInternalServerError, "token error")
	}

	c.Cookie(&fiber.Cookie{
		Name:     "ibc_refresh",
		Value:    refresh,
		Expires:  rexp,
		HTTPOnly: true,
		SameSite: "Lax",
		Secure:   false,
		Path:     "/",
	})

	return c.JSON(fiber.Map{
		"access_token": access,
		"expires_at":   aexp,
		"user": fiber.Map{
			"id":       u.ID,
			"username": u.Username,
			"fullName": u.FullName,
			"role":     u.Role,
		},
	})
}

// POST /api/v1/auth/refresh
func (h *AuthHandler) Refresh(c *fiber.Ctx) error {
	tokenStr := c.Cookies("ibc_refresh")
	if tokenStr == "" {
		return fiber.NewError(fiber.StatusUnauthorized, "no refresh")
	}

	claims := &jwt.RegisteredClaims{}
	token, err := jwt.ParseWithClaims(tokenStr, claims, func(t *jwt.Token) (any, error) {
		return []byte(os.Getenv("JWT_SECRET")), nil
	})
	if err != nil || !token.Valid {
		return fiber.NewError(fiber.StatusUnauthorized, "invalid refresh")
	}

	ctx, cancel := context.WithTimeout(c.Context(), 2*time.Second)
	defer cancel()
	u, err := h.users.FindByID(ctx, claims.Subject)
	if err != nil {
		return fiber.NewError(fiber.StatusUnauthorized, "user not found")
	}

	if !u.IsActive {
		return fiber.NewError(fiber.StatusForbidden, "account not allowed")
	}

	access, aexp, err := auth.NewAccessToken(u.ID, u.Username, u.Role)
	if err != nil {
		return fiber.NewError(fiber.StatusInternalServerError, "token error")
	}
	return c.JSON(fiber.Map{"access_token": access, "expires_at": aexp})
}

// POST /api/v1/auth/logout
func (h *AuthHandler) Logout(c *fiber.Ctx) error {
	c.Cookie(&fiber.Cookie{
		Name:     "ibc_refresh",
		Value:    "",
		Path:     "/",
		HTTPOnly: true,
		SameSite: "Lax",
		Secure:   false,
		Expires:  time.Unix(0, 0),
		MaxAge:   -1,
	})
	return c.SendStatus(fiber.StatusNoContent)
}

// GET /api/v1/auth/me
func (h *AuthHandler) Me(c *fiber.Ctx) error {
	claims := c.Locals("claims").(*auth.Claims)
	return c.JSON(fiber.Map{"user": fiber.Map{
		"id":       claims.UserID,
		"username": claims.Username,
		"role":     claims.Role,
	}})
}
