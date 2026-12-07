package http

import (
	"context"
	"fmt"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/cors"
	"github.com/jackc/pgx/v5/pgxpool"

	"ibc_center/api/internal/repo"
)

func NewServer(db *pgxpool.Pool) *fiber.App {
	app := fiber.New()

	app.Use(cors.New(cors.Config{
		AllowOrigins:     "http://10.127.6.16:5173, http://localhost:5173, http://127.0.0.1:5173",
		AllowHeaders:     "Content-Type, Authorization, Accept",
		AllowMethods:     "GET,POST,PUT,PATCH,DELETE,OPTIONS",
		AllowCredentials: true,
	}))

	//  check HEALTH
	app.Get("/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"status": "ok", "time": time.Now()})
	})
	app.Get("/healthz", func(c *fiber.Ctx) error {
		return c.SendString("ok")
	})

	api := app.Group("/api/v1")

	api.Get("/dbtime", func(c *fiber.Ctx) error {
		ctx, cancel := context.WithTimeout(c.Context(), 2*time.Second)
		defer cancel()

		var now time.Time
		if err := db.QueryRow(ctx, "SELECT NOW()").Scan(&now); err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		return c.JSON(fiber.Map{"db_time": now})
	})

	// ========== REPOS & HANDLERS ==========
	users := repo.NewUserRepo(db)
	products := repo.NewProductRepo(db)
	allocations := repo.NewAllocationRepo(db)

	ah := NewAuthHandler(users, db)
	auh := NewAdminUserHandler(users, db)
	ath := NewAuditHandler(db)
	ph := NewProductHandler(products, db)
	alh := NewAllocationHandler(allocations, db)

	// ========== AUTH ==========
	api.Post("/auth/login", ah.Login)
	api.Post("/auth/refresh", ah.Refresh)
	api.Post("/auth/logout", ah.Logout)
	api.Get("/auth/me", JWTAuth(), ah.Me)

	// ========== ADMIN USER (PROTECTED) ==========
	admin := api.Group("/admin", JWTAuth(), requireAdmin)
	admin.Get("/users", auh.ListUsers)
	admin.Post("/users", auh.CreateUser)
	admin.Patch("/users/:id/status", auh.UpdateStatus)

	// ========== MASTER PRODUCTS ==========
	api.Get("/products", JWTAuth(), ph.List)
	api.Get("/products/:id", JWTAuth(), ph.Get)
	api.Post("/admin/products", JWTAuth(), requireEditor, ph.Create)
	api.Put("/admin/products/:id", JWTAuth(), requireEditor, ph.Update)
	api.Delete("/admin/products/:id", JWTAuth(), requireEditor, ph.Delete)

	// ========== IBC ==========
	hub := NewHub()
	ibcAPI := &IBCAPI{DB: db}

	// SSE (public) - kalau mau pakai JWT juga, bisa beri JWTAuth(users) di sini
	api.Get("/stream/ibc", hub.Stream)

	api.Post("/ibc/test-publish", func(c *fiber.Ctx) error {
		hub.PublishJSON(fiber.Map{
			"kind": "test",
			"ts":   time.Now().Format(time.RFC3339),
			"by":   "manual",
		})
		return c.JSON(fiber.Map{"ok": true})
	})

	// heartbeat ke SSE
	go func() {
		ticker := time.NewTicker(5 * time.Second)
		defer ticker.Stop()
		for range ticker.C {
			hub.PublishJSON(fiber.Map{
				"kind": "heartbeat",
				"ts":   time.Now().Format(time.RFC3339),
			})
		}
	}()

	ibcg := api.Group("/ibc", JWTAuth())

	ibcg.Get("/usage", ibcAPI.Usage)
	ibcg.Get("/cleaning", ibcAPI.Cleaning)
	ibcg.Get("/export", ibcAPI.Export)
	api.Get("/ibc/ibc-total", ibcAPI.GetIBCTotalFromManufacture)

	// IBC Allocation (Supervisor)
	ibcg.Post("/allocate", requireEditor, alh.Allocate)
	ibcg.Post("/unallocate", requireEditor, alh.Unallocate)
	ibcg.Get("/allocations", alh.List)
	ibcg.Get("/allocations/:ibc_no", alh.GetActive)

	ibcg.Post("/record-swab", requireEditor, ibcAPI.RecordSwab)
	ibcg.Post("/record-unavailable", requireEditor, ibcAPI.RecordUnavailable)

	ibcg.Get("/swab-history", ibcAPI.ListSwabHistory)
	ibcg.Patch("/swab-history/:id", requireEditor, ibcAPI.UpdateSwabHistory)
	ibcg.Delete("/swab-history/:id", requireEditor, ibcAPI.DeleteSwabHistory)

	ibcg.Get("/unavail-history", ibcAPI.ListUnavailHistory)
	ibcg.Patch("/unavail-history/:id", requireEditor, ibcAPI.UpdateUnavailHistory)
	ibcg.Delete("/unavail-history/:id", requireEditor, ibcAPI.DeleteUnavailHistory)

	ibcg.Get("/dashboard", ibcAPI.Dashboard)
	admin.Get("/audit-trail/export", ath.ExportAuditTrail)
	admin.Get("/audit-trail", ath.ListAuditTrail)
	admin.Get("/audit-trail/:id", ath.GetAuditTrailDetail)

	// contoh endpoint secure ping (butuh JWT)
	api.Get("/secure/ping", JWTAuth(), func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"pong": true})
	})

	// DEBUG: print semua route
	fmt.Println("=== ROUTES ===")
	for _, r := range app.GetRoutes() {
		fmt.Println(r.Method, r.Path)
	}

	app.Use(func(c *fiber.Ctx) error {
		fmt.Println("404 HIT:", c.Method(), c.Path())
		return c.Status(404).SendString("CUSTOM 404: " + c.Method() + " " + c.Path())
	})

	return app
}
