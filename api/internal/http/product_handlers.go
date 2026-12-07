package http

import (
	"context"
	"strconv"
	"strings"
	"time"

	"ibc_center/api/internal/model"
	"ibc_center/api/internal/repo"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5/pgxpool"
)

type ProductHandler struct {
	Repo *repo.ProductRepo
	DB   *pgxpool.Pool
}

func NewProductHandler(r *repo.ProductRepo, db *pgxpool.Pool) *ProductHandler {
	return &ProductHandler{Repo: r, DB: db}
}

// List handles GET /api/v1/products
func (h *ProductHandler) List(c *fiber.Ctx) error {
	ctx, cancel := context.WithTimeout(c.Context(), 3*time.Second)
	defer cancel()

	onlyActive := c.Query("all") != "true"
	items, err := h.Repo.ListProducts(ctx, onlyActive)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	return c.JSON(fiber.Map{"items": items})
}

// Get handles GET /api/v1/products/:id
func (h *ProductHandler) Get(c *fiber.Ctx) error {
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid id parameter"})
	}

	ctx, cancel := context.WithTimeout(c.Context(), 3*time.Second)
	defer cancel()

	prod, err := h.Repo.GetByID(ctx, id)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "Produk tidak ditemukan"})
	}
	return c.JSON(fiber.Map{"data": prod})
}

// Create handles POST /api/v1/admin/products
func (h *ProductHandler) Create(c *fiber.Ctx) error {
	var req struct {
		BulkCode          string  `json:"bulk_code"`
		MinorCode         *string `json:"minor_code"`
		ProductName       string  `json:"product_name"`
		IsCampaign        bool    `json:"is_campaign"`
		CampaignHoldHours int     `json:"campaign_hold_hours"`
		BadgeColor        string  `json:"badge_color"`
		Description       *string `json:"description"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Format request tidak valid: " + err.Error()})
	}

	req.BulkCode = strings.ToUpper(strings.TrimSpace(req.BulkCode))
	req.ProductName = strings.TrimSpace(req.ProductName)
	if req.BulkCode == "" {
		return c.Status(400).JSON(fiber.Map{"error": "Kode Ruah (bulk_code) wajib diisi"})
	}
	if req.ProductName == "" {
		return c.Status(400).JSON(fiber.Map{"error": "Nama Produk wajib diisi"})
	}
	if req.IsCampaign && req.CampaignHoldHours <= 0 {
		req.CampaignHoldHours = 120 // default 5 hari
	}
	if req.BadgeColor == "" {
		req.BadgeColor = "#62bcc8"
	}

	ctx, cancel := context.WithTimeout(c.Context(), 3*time.Second)
	defer cancel()

	actor := actorFromClaims(c)
	actorName := actor.Username
	if actorName == "" {
		actorName = "system"
	}

	prod := &model.MasterProduct{
		BulkCode:          req.BulkCode,
		MinorCode:         req.MinorCode,
		ProductName:       req.ProductName,
		IsCampaign:        req.IsCampaign,
		CampaignHoldHours: req.CampaignHoldHours,
		BadgeColor:        req.BadgeColor,
		Description:       req.Description,
	}

	result, err := h.Repo.Create(ctx, prod, actorName)
	if err != nil {
		if strings.Contains(err.Error(), "duplicate key") || strings.Contains(err.Error(), "uq_master_products_bulk") {
			return c.Status(400).JSON(fiber.Map{"error": "Kode Ruah sudah terdaftar dalam sistem"})
		}
		return c.Status(500).JSON(fiber.Map{"error": "Gagal menyimpan produk: " + err.Error()})
	}

	// AUDIT TRAIL
	_ = logAudit(ctx, h.DB, actor, c,
		"MASTER_PRODUCT", "CREATE_PRODUCT", result.BulkCode, "MANUAL",
		nil,
		fiber.Map{
			"id":                  result.ID,
			"bulk_code":           result.BulkCode,
			"minor_code":          result.MinorCode,
			"product_name":        result.ProductName,
			"is_campaign":         result.IsCampaign,
			"campaign_hold_hours": result.CampaignHoldHours,
			"badge_color":         result.BadgeColor,
		},
		"Penambahan master data produk baru",
	)

	return c.Status(201).JSON(fiber.Map{"ok": true, "data": result})
}

// Update handles PUT /api/v1/admin/products/:id
func (h *ProductHandler) Update(c *fiber.Ctx) error {
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid id parameter"})
	}

	ctx, cancel := context.WithTimeout(c.Context(), 3*time.Second)
	defer cancel()

	before, err := h.Repo.GetByID(ctx, id)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "Produk tidak ditemukan"})
	}

	var req struct {
		BulkCode          string  `json:"bulk_code"`
		MinorCode         *string `json:"minor_code"`
		ProductName       string  `json:"product_name"`
		IsCampaign        bool    `json:"is_campaign"`
		CampaignHoldHours int     `json:"campaign_hold_hours"`
		BadgeColor        string  `json:"badge_color"`
		Description       *string `json:"description"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body: " + err.Error()})
	}

	req.BulkCode = strings.ToUpper(strings.TrimSpace(req.BulkCode))
	req.ProductName = strings.TrimSpace(req.ProductName)
	if req.BulkCode == "" {
		return c.Status(400).JSON(fiber.Map{"error": "Kode Ruah (bulk_code) wajib diisi"})
	}
	if req.ProductName == "" {
		return c.Status(400).JSON(fiber.Map{"error": "Nama Produk wajib diisi"})
	}

	actor := actorFromClaims(c)
	actorName := actor.Username
	if actorName == "" {
		actorName = "system"
	}

	updated := &model.MasterProduct{
		ID:                id,
		BulkCode:          req.BulkCode,
		MinorCode:         req.MinorCode,
		ProductName:       req.ProductName,
		IsCampaign:        req.IsCampaign,
		CampaignHoldHours: req.CampaignHoldHours,
		BadgeColor:        req.BadgeColor,
		Description:       req.Description,
	}

	if err := h.Repo.Update(ctx, updated, actorName); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Gagal update produk: " + err.Error()})
	}

	// AUDIT TRAIL
	_ = logAudit(ctx, h.DB, actor, c,
		"MASTER_PRODUCT", "UPDATE_PRODUCT", updated.BulkCode, "MANUAL",
		fiber.Map{
			"bulk_code":           before.BulkCode,
			"minor_code":          before.MinorCode,
			"product_name":        before.ProductName,
			"is_campaign":         before.IsCampaign,
			"campaign_hold_hours": before.CampaignHoldHours,
			"badge_color":         before.BadgeColor,
		},
		fiber.Map{
			"bulk_code":           updated.BulkCode,
			"minor_code":          updated.MinorCode,
			"product_name":        updated.ProductName,
			"is_campaign":         updated.IsCampaign,
			"campaign_hold_hours": updated.CampaignHoldHours,
			"badge_color":         updated.BadgeColor,
		},
		"Pembaruan parameter master produk",
	)

	return c.JSON(fiber.Map{"ok": true, "data": updated})
}

// Delete handles DELETE /api/v1/admin/products/:id (Soft delete / Discontinue)
func (h *ProductHandler) Delete(c *fiber.Ctx) error {
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid id parameter"})
	}

	ctx, cancel := context.WithTimeout(c.Context(), 3*time.Second)
	defer cancel()

	before, err := h.Repo.GetByID(ctx, id)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "Produk tidak ditemukan"})
	}

	actor := actorFromClaims(c)
	actorName := actor.Username
	if actorName == "" {
		actorName = "system"
	}

	// Toggle status: if already active, discontinue (false); if discontinued, reactivate (true)
	newStatus := !before.IsActive
	if err := h.Repo.SetStatus(ctx, id, newStatus, actorName); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Gagal mengubah status produk: " + err.Error()})
	}

	actionName := "DISCONTINUE_PRODUCT"
	reason := "Penonaktifan produk (Discontinue)"
	if newStatus {
		actionName = "REACTIVATE_PRODUCT"
		reason = "Pengaktifan kembali produk"
	}

	_ = logAudit(ctx, h.DB, actor, c,
		"MASTER_PRODUCT", actionName, before.BulkCode, "MANUAL",
		fiber.Map{"is_active": before.IsActive},
		fiber.Map{"is_active": newStatus},
		reason,
	)

	return c.JSON(fiber.Map{
		"ok":        true,
		"is_active": newStatus,
		"message":   "Status produk berhasil diperbarui",
	})
}
