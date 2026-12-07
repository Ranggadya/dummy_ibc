package http

import (
	"context"
	"strings"
	"time"

	"ibc_center/api/internal/repo"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5/pgxpool"
)

type AllocationHandler struct {
	Repo *repo.AllocationRepo
	DB   *pgxpool.Pool
}

func NewAllocationHandler(r *repo.AllocationRepo, db *pgxpool.Pool) *AllocationHandler {
	return &AllocationHandler{Repo: r, DB: db}
}

// Allocate handles POST /api/v1/ibc/allocate
func (h *AllocationHandler) Allocate(c *fiber.Ctx) error {
	var req struct {
		IBCNo       string  `json:"ibc_no"`
		ProductCode string  `json:"product_code"`
		BatchNo     *string `json:"batch_no"`
		Notes       *string `json:"notes"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Format request tidak valid: " + err.Error()})
	}

	req.IBCNo = strings.TrimSpace(req.IBCNo)
	req.ProductCode = strings.ToUpper(strings.TrimSpace(req.ProductCode))
	if req.IBCNo == "" {
		return c.Status(400).JSON(fiber.Map{"error": "Nomor IBC wajib diisi"})
	}
	if req.ProductCode == "" {
		return c.Status(400).JSON(fiber.Map{"error": "Target Kode Produk wajib diisi"})
	}

	ctx, cancel := context.WithTimeout(c.Context(), 3*time.Second)
	defer cancel()

	actor := actorFromClaims(c)
	actorName := actor.Username
	if actorName == "" {
		actorName = "supervisor"
	}

	alloc, err := h.Repo.Assign(ctx, req.IBCNo, req.ProductCode, req.BatchNo, req.Notes, actorName)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Gagal mengalokasikan tangki: " + err.Error()})
	}

	// AUDIT TRAIL
	_ = logAudit(ctx, h.DB, actor, c,
		"IBC_USAGE", "ASSIGN_ALLOCATION", req.IBCNo, "MANUAL",
		nil,
		fiber.Map{
			"ibc_no":              alloc.IBCNo,
			"target_product_code": alloc.TargetProductCode,
			"target_batch_no":     alloc.TargetBatchNo,
			"notes":               alloc.Notes,
			"assigned_by":         alloc.AssignedBy,
		},
		"Supervisor menetapkan rencana alokasi produk untuk tangki",
	)

	return c.JSON(fiber.Map{"ok": true, "data": alloc})
}

// Unallocate handles POST /api/v1/ibc/unallocate
func (h *AllocationHandler) Unallocate(c *fiber.Ctx) error {
	var req struct {
		IBCNo  string `json:"ibc_no"`
		Reason string `json:"reason"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Format request tidak valid: " + err.Error()})
	}

	req.IBCNo = strings.TrimSpace(req.IBCNo)
	req.Reason = strings.TrimSpace(req.Reason)
	if req.IBCNo == "" {
		return c.Status(400).JSON(fiber.Map{"error": "Nomor IBC wajib diisi"})
	}
	if req.Reason == "" {
		return c.Status(400).JSON(fiber.Map{"error": "Alasan pembatalan alokasi wajib diisi"})
	}

	ctx, cancel := context.WithTimeout(c.Context(), 3*time.Second)
	defer cancel()

	actor := actorFromClaims(c)
	actorName := actor.Username
	if actorName == "" {
		actorName = "supervisor"
	}

	if err := h.Repo.Unassign(ctx, req.IBCNo, req.Reason, actorName); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Gagal membatalkan alokasi: " + err.Error()})
	}

	// AUDIT TRAIL
	_ = logAudit(ctx, h.DB, actor, c,
		"IBC_USAGE", "CANCEL_ALLOCATION", req.IBCNo, "MANUAL",
		fiber.Map{"status": "ALLOCATED"},
		fiber.Map{"status": "CANCELLED", "cancellation_reason": req.Reason},
		req.Reason,
	)

	return c.JSON(fiber.Map{"ok": true, "message": "Alokasi tangki berhasil dibatalkan"})
}

// List handles GET /api/v1/ibc/allocations
func (h *AllocationHandler) List(c *fiber.Ctx) error {
	ctx, cancel := context.WithTimeout(c.Context(), 3*time.Second)
	defer cancel()

	status := strings.TrimSpace(c.Query("status"))
	items, err := h.Repo.ListAllocations(ctx, status, 100)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	return c.JSON(fiber.Map{"items": items})
}

// GetActive handles GET /api/v1/ibc/allocations/:ibc_no
func (h *AllocationHandler) GetActive(c *fiber.Ctx) error {
	ibcNo := strings.TrimSpace(c.Params("ibc_no"))
	if ibcNo == "" {
		return c.Status(400).JSON(fiber.Map{"error": "ibc_no parameter required"})
	}

	ctx, cancel := context.WithTimeout(c.Context(), 3*time.Second)
	defer cancel()

	alloc, err := h.Repo.GetActiveByIBC(ctx, ibcNo)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "Tidak ada alokasi aktif untuk tangki ini"})
	}
	return c.JSON(fiber.Map{"data": alloc})
}
