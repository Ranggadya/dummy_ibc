//go:build import_users

package main

import (
	"context"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/xuri/excelize/v2"
)

func main() {
	// 1) Konfigurasi
	excelPath := os.Getenv("EXCEL_PATH")
	if excelPath == "" {
		excelPath = "../data/User Login.xlsx"
	}
	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		dbURL = "postgres://ibc:ibc123@127.0.0.1:5432/ibc_center?sslmode=disable"
	}
	sheet := os.Getenv("SHEET_NAME")
	if sheet == "" {
		sheet = "User Account"
	}

	log.Printf("Excel: %s | Sheet: %s", excelPath, sheet)
	log.Printf("DB: %s", dbURL)

	// 2) Excel & ambil all rows
	f, err := excelize.OpenFile(excelPath)
	if err != nil {
		log.Fatalf("open excel: %v", err)
	}
	defer func() { _ = f.Close() }()

	rows, err := f.GetRows(sheet)
	if err != nil {
		log.Fatalf("get rows: %v", err)
	}
	if len(rows) == 0 {
		log.Fatal("sheet kosong")
	}

	// 3) Deteksi header nya
	aliases := map[string][]string{
		"nama":     {"nama", "full name", "full_name", "name"},
		"username": {"username", "user name", "user_name"},
		"password": {"password", "pass", "kata sandi", "kata_sandi"},
		"area":     {"area", "department", "dept", "bagian"},
	}
	lower := func(s string) string { return strings.ToLower(strings.TrimSpace(s)) }

	findCols := func(row []string) (map[string]int, bool) {
		tmp := map[string]int{}
		for j, h := range row {
			k := lower(h)
			if k != "" {
				tmp[k] = j
			}
		}
		out := map[string]int{}
		for canon, alts := range aliases {
			found := false
			for _, a := range alts {
				if idx, ok := tmp[a]; ok {
					out[canon] = idx
					found = true
					break
				}
			}
			if !found {
				return nil, false
			}
		}
		return out, true
	}

	headerRow := -1
	colIdx := map[string]int{}
	for i := 0; i < len(rows); i++ {
		if ci, ok := findCols(rows[i]); ok {
			headerRow = i
			colIdx = ci
			break
		}
	}
	if headerRow < 0 {
		if len(rows) > 0 {
			log.Printf("Header baris pertama terdeteksi: %+v", rows[0])
		}
		log.Fatalf("header tidak ditemukan. Pastikan ada kolom yang ekuivalen: Nama/Full Name, Username, Password, Area")
	}
	log.Printf("Header OK di baris index=%d (Excel row=%d), colIdx=%v",
		headerRow, headerRow+1, colIdx)

	get := func(row []string, canon string) string {
		i, ok := colIdx[canon]
		if !ok || i >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[i])
	}

	// 4) Koneksi DB
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		log.Fatalf("db pool: %v", err)
	}
	defer pool.Close()

	const sqlUpsert = `
INSERT INTO users (username, full_name, password_hash, role, area)
VALUES ($1, $2, crypt($3, gen_salt('bf', 10)), $4, $5)
ON CONFLICT (username) DO UPDATE
  SET full_name = EXCLUDED.full_name,
      password_hash = EXCLUDED.password_hash,
      role = EXCLUDED.role,
      area = EXCLUDED.area;`

	mapRole := func(area string) string {
		a := lower(area)
		switch {
		case strings.Contains(a, "manager"):
			return "manager"
		case a == "developer":
			return "developer"
		default:
			return "operator"
		}
	}
	success, skipped := 0, 0
	for r := headerRow + 1; r < len(rows); r++ {
		row := rows[r]
		empty := true
		for _, v := range row {
			if strings.TrimSpace(v) != "" {
				empty = false
				break
			}
		}
		if empty {
			continue
		}

		username := get(row, "username")
		name := get(row, "nama")
		password := get(row, "password")
		area := get(row, "area")

		username = strings.TrimSpace(username)
		password = strings.TrimSpace(password)

		if username == "" || password == "" {
			log.Printf("SKIP row=%d: username/password kosong. data=%v", r+1, row)
			skipped++
			continue
		}

		role := mapRole(area)

		ctxRow, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		_, err := pool.Exec(ctxRow, sqlUpsert, username, name, password, role, area)
		cancel()
		if err != nil {
			log.Printf("SKIP row=%d user=%s: %v", r+1, username, err)
			skipped++
			continue
		}
		success++
	}

	log.Printf("Selesai. sukses=%d, skip=%d, total=%d", success, skipped, len(rows)-(headerRow+1))
	fmt.Println("Done.")
}
