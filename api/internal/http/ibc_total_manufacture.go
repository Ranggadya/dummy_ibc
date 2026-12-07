package http

import (
	"io"
	"net/http"
	"time"

	"github.com/gofiber/fiber/v2"
)

func (api *IBCAPI) GetIBCTotalFromManufacture(c *fiber.Ctx) error {
	client := &http.Client{Timeout: 8 * time.Second}

	manufactureURL := "http://10.127.15.131:22000/api/r/dashboard/manufacture"

	resp, err := client.Get(manufactureURL)
	if err != nil {
		return c.Status(fiber.StatusBadGateway).JSON(fiber.Map{
			"error":  "request to manufacture failed",
			"detail": err.Error(),
			"url":    manufactureURL,
		})
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)

	return c.Status(fiber.StatusOK).JSON(fiber.Map{
		"url":                manufactureURL,
		"manufacture_status": resp.Status,
		"manufacture_body":   string(body),
	})
}
