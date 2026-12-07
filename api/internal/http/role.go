package http

import (
	"ibc_center/api/internal/auth"

	"github.com/gofiber/fiber/v2"
)

func mustClaims(c *fiber.Ctx) (*auth.Claims, error) {
	v := c.Locals("claims")
	if v == nil {
		return nil, fiber.NewError(fiber.StatusUnauthorized, "unauthorized")
	}
	claims, ok := v.(*auth.Claims)
	if !ok || claims == nil {
		return nil, fiber.NewError(fiber.StatusUnauthorized, "unauthorized")
	}
	return claims, nil
}

// Cm administrator bs access di ui nya
func requireAdmin(c *fiber.Ctx) error {
	claims, err := mustClaims(c)
	if err != nil {
		return err
	}
	if claims.Role != "administrator" {
		return fiber.NewError(fiber.StatusForbidden, "admin only")
	}
	return c.Next()
}

// Operator + Administrator bs edit monitor.
// all_users gabisa edit
func requireEditor(c *fiber.Ctx) error {
	claims, err := mustClaims(c)
	if err != nil {
		return err
	}

	switch claims.Role {
	case "administrator", "operator":
		return c.Next()
	default:
		return fiber.NewError(fiber.StatusForbidden, "no edit permission")
	}
}
