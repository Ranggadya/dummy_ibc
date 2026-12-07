package ibc

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type Publisher interface{ PublishJSON(any) }

func WatchLoop(ctx context.Context, db *pgxpool.Pool, dir string, poll time.Duration, pub Publisher) error {
	last := int64(0)
	if dir == "" {
		return nil
	}

	for {
		select {
		case <-ctx.Done():
			return ctx.Err()

		case <-time.After(poll):
			ents, _ := os.ReadDir(dir)

			var newest string
			var newestFi os.FileInfo
			var mtime int64

			for _, e := range ents {
				if e.IsDir() {
					continue
				}
				name := strings.ToLower(e.Name())
				if !(strings.HasSuffix(name, ".xlsx") || strings.HasSuffix(name, ".csv")) {
					continue
				}

				full := filepath.Join(dir, e.Name())
				fi, _ := os.Stat(full)
				if fi == nil {
					continue
				}

				if fi.ModTime().UnixNano() > mtime {
					mtime = fi.ModTime().UnixNano()
					newest = full
					newestFi = fi
				}
			}

			// hanya proses kalau ada file terbaru & mtime berubah
			if newest != "" && mtime != last {
				last = mtime

				rows, err := ParseAny(newest)
				if err != nil || len(rows) == 0 {
					continue
				}

				// IMPORTANT: bikin UpdatedAt konsisten untuk semua row batch ini
				// supaya Clean Hold Time bisa “seragam” (mengikuti patokan batch).
				batchTime := time.Now()
				if newestFi != nil {
					batchTime = newestFi.ModTime()
				}
				for i := range rows {
					rows[i].UpdatedAt = batchTime
				}

				_ = UpsertMany(ctx, db, rows)

				if pub != nil {
					pub.PublishJSON(map[string]any{
						"type": "ibc_update",
						"file": filepath.Base(newest),
					})
				}
			}
		}
	}
}
