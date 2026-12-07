package http

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"strconv"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5/pgxpool"
)

// AuditHandler provides read-only access to audit_trail (admin only).
type AuditHandler struct {
	DB *pgxpool.Pool
}

func NewAuditHandler(db *pgxpool.Pool) *AuditHandler {
	return &AuditHandler{DB: db}
}

type AuditTrailListItem struct {
	ID            int64     `json:"id"`
	OccurredAt    time.Time `json:"occurred_at"`
	Module        string    `json:"module"`
	Action        string    `json:"action"`
	EntityKey     *string   `json:"entity_key"`
	ActorUsername *string   `json:"actor_username"`
	Source        string    `json:"source"`
	IPAddress     *string   `json:"ip_address"`
}

type AuditTrailDetail struct {
	ID            int64     `json:"id"`
	OccurredAt    time.Time `json:"occurred_at"`
	ActorUserID   *string   `json:"actor_user_id"`
	ActorUsername *string   `json:"actor_username"`
	Module        string    `json:"module"`
	EntityKey     *string   `json:"entity_key"`
	Action        string    `json:"action"`
	Source        string    `json:"source"`
	BeforeValue   any       `json:"before_value"`
	AfterValue    any       `json:"after_value"`
	Reason        *string   `json:"reason"`
	IPAddress     *string   `json:"ip_address"`
	UserAgent     *string   `json:"user_agent"`
}

// GET /api/v1/admin/audit-trail
func (h *AuditHandler) ListAuditTrail(c *fiber.Ctx) error {
	limit := 50
	if s := strings.TrimSpace(c.Query("limit")); s != "" {
		if n, err := strconv.Atoi(s); err == nil && n > 0 {
			limit = n
		}
	}
	if limit > 200 {
		limit = 200
	}

	var beforeID *int64
	if s := strings.TrimSpace(c.Query("before_id")); s != "" {
		if n, err := strconv.ParseInt(s, 10, 64); err == nil && n > 0 {
			beforeID = &n
		} else {
			return fiber.NewError(400, "invalid before_id")
		}
	}

	module := strings.TrimSpace(c.Query("module"))
	action := strings.TrimSpace(c.Query("action"))
	actor := strings.TrimSpace(c.Query("actor"))
	entityKey := strings.TrimSpace(c.Query("entity_key"))
	q := strings.TrimSpace(c.Query("q"))

	dateFrom, err := parseAuditTime(c.Query("date_from"))
	if err != nil {
		return fiber.NewError(400, "invalid date_from (use YYYY-MM-DD or RFC3339)")
	}
	dateTo, err := parseAuditTimeEndOfDay(c.Query("date_to"))
	if err != nil {
		return fiber.NewError(400, "invalid date_to (use YYYY-MM-DD or RFC3339)")
	}

	clauses := make([]string, 0, 12)
	args := make([]any, 0, 12)
	argN := 1

	base := `
SELECT
  id,
  occurred_at,
  module,
  action,
  entity_key,
  actor_username,
  source,
  ip_address::text
FROM audit_trail
`

	// cursor
	if beforeID != nil {
		clauses = append(clauses, "id < $"+itoa(argN))
		args = append(args, *beforeID)
		argN++
	}

	// filters
	if module != "" {
		clauses = append(clauses, "LOWER(module) = LOWER($"+itoa(argN)+")")
		args = append(args, module)
		argN++
	}
	if action != "" {
		clauses = append(clauses, "LOWER(action) = LOWER($"+itoa(argN)+")")
		args = append(args, action)
		argN++
	}
	if actor != "" {
		clauses = append(clauses, "COALESCE(actor_username,'') ILIKE $"+itoa(argN))
		args = append(args, "%"+actor+"%")
		argN++
	}
	if entityKey != "" {
		clauses = append(clauses, "COALESCE(entity_key,'') ILIKE $"+itoa(argN))
		args = append(args, "%"+entityKey+"%")
		argN++
	}
	if dateFrom != nil {
		clauses = append(clauses, "occurred_at >= $"+itoa(argN))
		args = append(args, *dateFrom)
		argN++
	}
	if dateTo != nil {
		clauses = append(clauses, "occurred_at <= $"+itoa(argN))
		args = append(args, *dateTo)
		argN++
	}
	if q != "" {
		clauses = append(clauses, `(
  module ILIKE $`+itoa(argN)+` OR
  action ILIKE $`+itoa(argN)+` OR
  COALESCE(entity_key,'') ILIKE $`+itoa(argN)+` OR
  COALESCE(actor_username,'') ILIKE $`+itoa(argN)+`
)`)
		args = append(args, "%"+q+"%")
		argN++
	}

	sql := base
	if len(clauses) > 0 {
		sql += "WHERE " + strings.Join(clauses, " AND ") + "\n"
	}
	sql += "ORDER BY id DESC\n"
	sql += "LIMIT $" + itoa(argN)
	args = append(args, limit)

	ctx, cancel := context.WithTimeout(c.Context(), 3*time.Second)
	defer cancel()

	rows, err := h.DB.Query(ctx, sql, args...)
	if err != nil {
		return fiber.NewError(500, err.Error())
	}
	defer rows.Close()

	items := make([]AuditTrailListItem, 0, limit)
	var nextBeforeID *int64

	for rows.Next() {
		var it AuditTrailListItem
		var ipText *string

		if err := rows.Scan(
			&it.ID,
			&it.OccurredAt,
			&it.Module,
			&it.Action,
			&it.EntityKey,
			&it.ActorUsername,
			&it.Source,
			&ipText,
		); err != nil {
			return fiber.NewError(500, err.Error())
		}

		if ipText != nil {
			it.IPAddress = ipText
		}

		items = append(items, it)
		lastID := it.ID
		nextBeforeID = &lastID
	}
	if err := rows.Err(); err != nil {
		return fiber.NewError(500, err.Error())
	}

	// If fewer than limit results, no next cursor.
	var nextCursor any = nil
	if len(items) == limit && nextBeforeID != nil {
		nextCursor = *nextBeforeID
	}

	return c.JSON(fiber.Map{
		"items":      items,
		"nextCursor": nextCursor, // use as before_id for next page
		"limit":      limit,
	})
}

// GET /api/v1/admin/audit-trail/:id
func (h *AuditHandler) GetAuditTrailDetail(c *fiber.Ctx) error {
	idStr := c.Params("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || id <= 0 {
		return fiber.NewError(400, "invalid id")
	}

	ctx, cancel := context.WithTimeout(c.Context(), 3*time.Second)
	defer cancel()

	var d AuditTrailDetail
	var actorUserID *string
	var ipText *string

	// since query casts jsonb to text, scan into string
	var beforeText, afterText string

	err = h.DB.QueryRow(ctx, `
SELECT
  id,
  occurred_at,
  actor_user_id::text,
  actor_username,
  module,
  entity_key,
  action,
  source,
  COALESCE(before_value, '{}'::jsonb)::text,
  COALESCE(after_value, '{}'::jsonb)::text,
  reason,
  ip_address::text,
  user_agent
FROM audit_trail
WHERE id = $1
`, id).Scan(
		&d.ID,
		&d.OccurredAt,
		&actorUserID,
		&d.ActorUsername,
		&d.Module,
		&d.EntityKey,
		&d.Action,
		&d.Source,
		&beforeText,
		&afterText,
		&d.Reason,
		&ipText,
		&d.UserAgent,
	)
	if err != nil {
		return fiber.NewError(404, "audit trail not found")
	}

	d.ActorUserID = actorUserID
	if ipText != nil {
		d.IPAddress = ipText
	}

	d.BeforeValue = parseJSONTextToAny(beforeText)
	d.AfterValue = parseJSONTextToAny(afterText)

	return c.JSON(fiber.Map{"item": d})
}

func (h *AuditHandler) ExportAuditTrail(c *fiber.Ctx) error {
	ctx := context.Background()

	module := strings.TrimSpace(c.Query("module"))
	action := strings.TrimSpace(c.Query("action"))
	actor := strings.TrimSpace(c.Query("actor"))
	dateFrom, _ := parseAuditTime(c.Query("date_from"))
	dateTo, _ := parseAuditTimeEndOfDay(c.Query("date_to"))

	clauses := make([]string, 0, 6)
	args := make([]any, 0, 6)
	argN := 1

	if module != "" {
		clauses = append(clauses, "module = $"+itoa(argN))
		args = append(args, module)
		argN++
	}
	if action != "" {
		clauses = append(clauses, "action = $"+itoa(argN))
		args = append(args, action)
		argN++
	}
	if actor != "" {
		clauses = append(clauses, "LOWER(actor_username) = LOWER($"+itoa(argN)+")")
		args = append(args, actor)
		argN++
	}
	if dateFrom != nil {
		clauses = append(clauses, "occurred_at >= $"+itoa(argN))
		args = append(args, *dateFrom)
		argN++
	}
	if dateTo != nil {
		clauses = append(clauses, "occurred_at <= $"+itoa(argN))
		args = append(args, *dateTo)
		argN++
	}

	q := `SELECT id, occurred_at, module, action, 
		  entity_key, actor_username, source, ip_address::text
		  FROM audit_trail`

	if len(clauses) > 0 {
		q += " WHERE " + strings.Join(clauses, " AND ")
	}
	q += " ORDER BY id DESC LIMIT 10000"

	rows, err := h.DB.Query(ctx, q, args...)
	if err != nil {
		log.Printf("[ERROR] ExportAuditTrail query failed: %v", err)
		return fiber.NewError(500, "Internal server error")
	}

	c.Set("Content-Type", "text/csv; charset=utf-8")
	c.Set("Content-Disposition", `attachment; filename="audit_trail_export.csv"`)

	c.Context().SetBodyStreamWriter(func(w *bufio.Writer) {
		defer rows.Close()
		w.WriteString("id,occurred_at,module,action,entity_key,actor_username,source,ip_address\n")

		for rows.Next() {
			var id int64
			var occurredAt time.Time
			var mod, act, source string
			var entityKey, actorUsername, ipAddr *string

			if err := rows.Scan(&id, &occurredAt, &mod, &act, &entityKey, &actorUsername, &source, &ipAddr); err != nil {
				continue
			}
			fmt.Fprintf(w, "%d,%s,%s,%s,%s,%s,%s,%s\n",
				id, occurredAt.Format(time.RFC3339),
				csvEsc(mod), csvEsc(act),
				csvEsc(ptrStr(entityKey)), csvEsc(ptrStr(actorUsername)),
				csvEsc(source), csvEsc(ptrStr(ipAddr)))
		}
		w.Flush()
	})

	return nil
}

func ptrStr(s *string) string {
	if s == nil {
		return " "
	}
	return *s
}

func csvEsc(s string) string {
	if strings.ContainsAny(s, ",\"\n") {
		return `"` + strings.ReplaceAll(s, `"`, `""`) + `"`
	}
	return s
}

// ---------- helpers ----------

func parseAuditTime(s string) (*time.Time, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil, nil
	}
	// YYYY-MM-DD
	if t, err := time.Parse("2006-01-02", s); err == nil {
		tt := t.UTC()
		return &tt, nil
	}
	// RFC3339
	if t, err := time.Parse(time.RFC3339, s); err == nil {
		tt := t.UTC()
		return &tt, nil
	}
	return nil, fiber.NewError(400, "invalid time")
}

func parseAuditTimeEndOfDay(s string) (*time.Time, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil, nil
	}
	if t, err := time.Parse("2006-01-02", s); err == nil {
		endOfDay := t.UTC().Add(24*time.Hour - time.Millisecond)
		return &endOfDay, nil
	}
	if t, err := time.Parse(time.RFC3339, s); err == nil {
		tt := t.UTC()
		return &tt, nil
	}
	return nil, fiber.NewError(400, "invalid time")
}

func parseJSONTextToAny(s string) any {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil
	}
	var v any
	if err := json.Unmarshal([]byte(s), &v); err == nil {
		return v
	}
	return s // fallback if not valid JSON
}

func itoa(n int) string {
	return strconv.Itoa(n)
}
