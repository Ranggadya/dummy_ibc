package http

import (
	"context"
	"log"
	"strings"
	"time"

	"ibc_center/api/internal/repo"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5/pgxpool"
)

type AdminUserHandler struct {
	Users *repo.UserRepo
	DB    *pgxpool.Pool
}

func NewAdminUserHandler(users *repo.UserRepo, db *pgxpool.Pool) *AdminUserHandler {
	return &AdminUserHandler{Users: users, DB: db}
}

// Request body u/ create user
type createUserRequest struct {
	Username  string `json:"username"`
	Password  string `json:"password"`
	FullName  string `json:"full_name"`
	Email     string `json:"email"`
	UserGroup string `json:"user_group"`
	GroupName string `json:"group_name"`
	Area      string `json:"area"`
}

// GET /api/v1/admin/users
func (h *AdminUserHandler) ListUsers(c *fiber.Ctx) error {
	ctx, cancel := context.WithTimeout(c.Context(), 3*time.Second)
	defer cancel()

	users, err := h.Users.ListUsers(ctx)
	if err != nil {
		log.Println("[admin] ListUsers error:", err)
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	items := make([]fiber.Map, 0, len(users))
	for _, u := range users {
		items = append(items, fiber.Map{
			"id":         u.ID,
			"username":   u.Username,
			"full_name":  u.FullName,
			"email":      u.Email,
			"user_group": u.UserGroup,
			"area":       u.Area,
			"role":       u.Role,
			"last_login": u.LastLogin,
			"is_active":  u.IsActive,
		})
	}

	return c.JSON(fiber.Map{"items": items})
}

// POST /api/v1/admin/users
func (h *AdminUserHandler) CreateUser(c *fiber.Ctx) error {
	var req createUserRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid body: " + err.Error()})
	}
	if req.UserGroup == "" && req.GroupName != "" {
		req.UserGroup = req.GroupName
	}

	req.Username = strings.TrimSpace(req.Username)
	req.FullName = strings.TrimSpace(req.FullName)
	req.UserGroup = strings.TrimSpace(req.UserGroup)
	req.Area = strings.TrimSpace(req.Area)
	req.Email = strings.TrimSpace(req.Email)

	// Validasi
	if req.Username == "" {
		return c.Status(400).JSON(fiber.Map{"error": "username is required"})
	}
	if len(req.Password) < 8 {
		return c.Status(400).JSON(fiber.Map{"error": "password min 8 chars"})
	}
	if req.UserGroup == "" {
		return c.Status(400).JSON(fiber.Map{"error": "user_group (department) is required"})
	}
	if req.Area == "" {
		return c.Status(400).JSON(fiber.Map{"error": "area is required"})
	}

	createdBy := "admin-ui"

	ctx, cancel := context.WithTimeout(c.Context(), 3*time.Second)
	defer cancel()

	u, err := h.Users.CreateUser(
		ctx,
		req.Username,
		req.FullName,
		req.Password,
		req.UserGroup,
		req.Area,
		req.Email,
		createdBy,
	)
	if err != nil {
		log.Println("[admin] CreateUser error:", err)
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	// AUDIT: CREATE_USER
	actor := actorFromClaims(c)
	_ = logAudit(ctx, h.DB, actor, c,
		"USER", "CREATE_USER", u.Username, "MANUAL",
		nil,
		fiber.Map{
			"id":         u.ID,
			"username":   u.Username,
			"full_name":  u.FullName,
			"email":      u.Email,
			"user_group": u.UserGroup,
			"area":       u.Area,
			"role":       u.Role,
			"is_active":  u.IsActive,
		},
		"created via admin UI",
	)

	return c.Status(201).JSON(fiber.Map{
		"id":         u.ID,
		"username":   u.Username,
		"full_name":  u.FullName,
		"email":      u.Email,
		"user_group": u.UserGroup,
		"area":       u.Area,
		"role":       u.Role,
		"is_active":  u.IsActive,
		"created_at": u.CreatedAt,
	})
}

type updateStatusRequest struct {
	IsActive bool `json:"is_active"`
}

// PATCH /api/v1/admin/users/:id/status
func (h *AdminUserHandler) UpdateStatus(c *fiber.Ctx) error {
	id := c.Params("id")
	if id == "" {
		return c.Status(400).JSON(fiber.Map{"error": "missing id"})
	}

	var req updateStatusRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid body: " + err.Error()})
	}

	ctx, cancel := context.WithTimeout(c.Context(), 3*time.Second)
	defer cancel()

	actor := actorFromClaims(c)

	// before state (accurate)
	var beforeIsActive bool
	_ = h.DB.QueryRow(ctx, `SELECT is_active FROM users WHERE id = $1`, id).Scan(&beforeIsActive)

	if err := h.Users.SetActive(ctx, id, req.IsActive); err != nil {
		log.Println("[admin] UpdateStatus error:", err)
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	action := "DISABLE_USER"
	if req.IsActive {
		action = "ENABLE_USER"
	}

	// AUDIT: ENABLE/DISABLE user
	_ = logAudit(ctx, h.DB, actor, c,
		"USER", action, id, "MANUAL",
		fiber.Map{"is_active": beforeIsActive},
		fiber.Map{"is_active": req.IsActive},
		"status updated via admin UI",
	)

	return c.JSON(fiber.Map{"ok": true})
}
