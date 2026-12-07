package http

import (
	"bufio"
	"encoding/json"

	"github.com/gofiber/fiber/v2"
)

type Hub struct{ listeners map[chan []byte]struct{} }

func NewHub() *Hub { return &Hub{listeners: map[chan []byte]struct{}{}} }

func (h *Hub) PublishJSON(v any) {
	b, _ := json.Marshal(v)
	for ch := range h.listeners {
		select {
		case ch <- b:
		default:
		}
	}
}

func (h *Hub) Stream(c *fiber.Ctx) error {
	c.Set("Content-Type", "text/event-stream")
	c.Set("Cache-Control", "no-cache")
	c.Set("Connection", "keep-alive")
	c.Set("X-Accel-Buffering", "no")

	// daftar listenernya
	ch := make(chan []byte, 16)
	if h.listeners == nil {
		h.listeners = map[chan []byte]struct{}{}
	}
	h.listeners[ch] = struct{}{}
	defer func() {
		delete(h.listeners, ch)
		close(ch)
	}()

	ctx := c.Context()
	done := ctx.Done()

	ctx.SetBodyStreamWriter(func(w *bufio.Writer) {
		for {
			select {
			case <-done:
				return
			case b, ok := <-ch:
				if !ok {
					return
				}
				w.WriteString("data: ")
				w.Write(b)
				w.WriteString("\n\n")
				w.Flush()
			}
		}
	})

	return nil
}
