package http

import (
	"context"
	"encoding/json"
	"net"
	"strings"

	"ibc_center/api/internal/auth"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5/pgxpool"
)

type AuditActor struct {
	UserID   string
	Username string
	Role     string
}

func actorFromClaims(c *fiber.Ctx) AuditActor {
	cl, _ := c.Locals("claims").(*auth.Claims)
	if cl == nil {
		return AuditActor{}
	}
	return AuditActor{
		UserID:   cl.UserID,
		Username: cl.Username,
		Role:     cl.Role,
	}
}

func requestIP(c *fiber.Ctx) *net.IP {
	ipStr := strings.TrimSpace(c.IP())
	ip := net.ParseIP(ipStr)
	if ip == nil {
		return nil
	}
	return &ip
}

func logAudit(
	ctx context.Context,
	db *pgxpool.Pool,
	actor AuditActor,
	c *fiber.Ctx,
	module, action, entityKey, source string,
	before any,
	after any,
	reason string,
) error {
	var b1, b2 []byte
	var err error

	if before != nil {
		b1, err = json.Marshal(before)
		if err != nil {
			return err
		}
	}
	if after != nil {
		b2, err = json.Marshal(after)
		if err != nil {
			return err
		}
	}

	ip := requestIP(c)
	ua := c.Get("User-Agent")

	_, err = db.Exec(ctx, `
	  INSERT INTO audit_trail
	    (actor_user_id, actor_username, module, entity_key, action, source,
	     before_value, after_value, reason, ip_address, user_agent)
	  VALUES
	    (NULLIF($1,'')::uuid, NULLIF($2,''), $3, $4, $5, $6,
	     $7::jsonb, $8::jsonb, NULLIF($9,''), $10, NULLIF($11,''));
	`,
		actor.UserID,
		actor.Username,
		module,
		entityKey,
		action,
		source,
		nullIfEmptyJSON(string(b1)),
		nullIfEmptyJSON(string(b2)),
		reason,
		ip,
		ua,
	)
	return err
}

// jsonb param: kalau empty string, set NULL agar tidak error cast
func nullIfEmptyJSON(s string) any {
	if strings.TrimSpace(s) == "" {
		return nil
	}
	return s
}
