package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"
)

/* ============ Client & ENV ============ */

type Client struct {
	BaseURL      string
	AuthBaseURL  string
	AccessToken  string
	RefreshToken string
	HTTP         *http.Client
	DB           *pgxpool.Pool
}

func mustEnv(k string) string {
	v := os.Getenv(k)
	if v == "" {
		panic("missing env: " + k)
	}
	return v
}

// NewClient:baca access_token & refresh_token dari tabel integration_tokens, kalo blm ada, fallback ke ENV dan simpan ke DB
func NewClient(ctx context.Context, db *pgxpool.Pool) *Client {
	c := &Client{
		BaseURL:     mustEnv("BATCH_REPORTER_BASEURL"),
		AuthBaseURL: mustEnv("BATCH_REPORTER_AUTH_BASEURL"),
		HTTP:        &http.Client{Timeout: 30 * time.Second},
		DB:          db,
	}
	var dbAccess, dbRefresh string
	err := db.QueryRow(ctx,
		`SELECT access_token, refresh_token FROM integration_tokens WHERE service_name = 'batch_reporter'`,
	).Scan(&dbAccess, &dbRefresh)

	if err == nil {
		log.Println("Loaded access & refresh token from DB")
		c.AccessToken = dbAccess
		c.RefreshToken = dbRefresh
	} else {
		log.Println("No tokens in DB, using .env then saving to DB")

		c.AccessToken = os.Getenv("BATCH_REPORTER_ACCESS_TOKEN")
		c.RefreshToken = os.Getenv("BATCH_REPORTER_REFRESH_TOKEN")

		if c.RefreshToken != "" || c.AccessToken != "" {
			_, err2 := db.Exec(ctx, `
				INSERT INTO integration_tokens (service_name, access_token, refresh_token)
				VALUES ('batch_reporter', $1, $2)
				ON CONFLICT (service_name) DO UPDATE
				SET access_token  = EXCLUDED.access_token,
				    refresh_token = EXCLUDED.refresh_token,
				    updated_at    = NOW()
			`, c.AccessToken, c.RefreshToken)
			if err2 != nil {
				log.Println("WARN: gagal menyimpan token awal ke DB:", err2)
			}
		}
	}

	return c
}

func (c *Client) cookieName() string {
	n := os.Getenv("BATCH_REPORTER_REFRESH_COOKIE")
	if n == "" {
		n = "refresh_token"
	}
	return n
}

func (c *Client) refreshPath() string {
	if p := os.Getenv("BATCH_REPORTER_REFRESH_PATH"); p != "" {
		return p
	}
	return "/api/r/auth"
}

func (c *Client) loginPath() string {
	if p := os.Getenv("BATCH_REPORTER_LOGIN_PATH"); p != "" {
		return p
	}
	return "/login"
}

/* ============ Auth helpers ============ */

func (c *Client) doWithAuth(req *http.Request) (*http.Response, error) {
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Authorization", "Bearer "+c.AccessToken)
	return c.HTTP.Do(req)
}

func (c *Client) login(ctx context.Context) error {
	username := mustEnv("BATCH_REPORTER_USERNAME")
	password := mustEnv("BATCH_REPORTER_PASSWORD")

	loginBody := map[string]string{
		"username": username,
		"password": password,
	}
	b, _ := json.Marshal(loginBody)

	url := strings.TrimRight(c.AuthBaseURL, "/") + c.loginPath()

	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(b))
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Content-Type", "application/json")

	res, err := c.HTTP.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()

	bodyBytes, _ := io.ReadAll(res.Body)
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("login %d: %s", res.StatusCode, string(bodyBytes))
	}

	type loginResp struct {
		Status bool   `json:"status"`
		Error  string `json:"error"`
		Data   struct {
			Token string `json:"token"`
		} `json:"data"`
	}
	var lr loginResp
	if err := json.Unmarshal(bodyBytes, &lr); err != nil {
		return err
	}
	if !lr.Status {
		if lr.Error == "" {
			lr.Error = "login gagal (status=false)"
		}
		return errors.New(lr.Error)
	}
	if lr.Data.Token == "" {
		return errors.New("tidak menemukan field data.token pada respons login")
	}
	var refresh string
	for _, ck := range res.Cookies() {
		if ck.Name == c.cookieName() {
			refresh = ck.Value
			break
		}
	}
	if refresh == "" {
		return errors.New("tidak menemukan cookie refresh_token pada respons login")
	}
	c.AccessToken = lr.Data.Token
	c.RefreshToken = refresh

	log.Println("LOGIN OK (access & refresh token didapat dari login)")

	// simpan ke DB
	if c.DB != nil {
		_, err2 := c.DB.Exec(ctx, `
			INSERT INTO integration_tokens (service_name, access_token, refresh_token)
			VALUES ('batch_reporter', $1, $2)
			ON CONFLICT (service_name) DO UPDATE
			SET access_token  = EXCLUDED.access_token,
			    refresh_token = EXCLUDED.refresh_token,
			    updated_at    = NOW()
		`, c.AccessToken, c.RefreshToken)
		if err2 != nil {
			log.Println("WARN: gagal update token login di DB:", err2)
		}
	}

	return nil
}

func (c *Client) refreshAccessToken(ctx context.Context) error {
	if c.RefreshToken == "" || c.AccessToken == "" {
		return errors.New("access/refresh token kosong, perlu login dulu")
	}

	type refreshResp struct {
		Status bool   `json:"status"`
		Error  string `json:"error"`
		Data   struct {
			AccessToken  string `json:"access_token"`
			RefreshToken string `json:"refresh_token"`
			ExpiresAt    string `json:"expires_at"`
		} `json:"data"`
	}

	url := strings.TrimRight(c.AuthBaseURL, "/") + c.refreshPath()

	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, url, nil)
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Authorization", "Bearer "+c.AccessToken)
	req.Header.Set("Cookie", c.cookieName()+"="+c.RefreshToken)

	res, err := c.HTTP.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()

	bodyBytes, _ := io.ReadAll(res.Body)
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("refresh %d: %s", res.StatusCode, string(bodyBytes))
	}

	var rr refreshResp
	if err := json.Unmarshal(bodyBytes, &rr); err != nil {
		return err
	}

	if !rr.Status {
		if rr.Error == "" {
			rr.Error = "refresh gagal"
		}
		return errors.New(rr.Error)
	}
	if rr.Data.AccessToken == "" {
		return errors.New("tidak menemukan access_token pada respons refresh")
	}
	c.AccessToken = rr.Data.AccessToken
	if rr.Data.RefreshToken != "" {
		c.RefreshToken = rr.Data.RefreshToken
	}

	log.Printf("REFRESH OK (exp=%s)\n", rr.Data.ExpiresAt)
	if c.DB != nil {
		_, err2 := c.DB.Exec(ctx, `
			INSERT INTO integration_tokens (service_name, access_token, refresh_token)
			VALUES ('batch_reporter', $1, $2)
			ON CONFLICT (service_name) DO UPDATE
			SET access_token  = EXCLUDED.access_token,
			    refresh_token = EXCLUDED.refresh_token,
			    updated_at    = NOW()
		`, c.AccessToken, c.RefreshToken)
		if err2 != nil {
			log.Println("WARN: gagal update token di DB:", err2)
		}
	}

	return nil
}

func (c *Client) ensureAuth(ctx context.Context) error {
	if c.AccessToken == "" || c.RefreshToken == "" {
		return c.login(ctx)
	}

	if err := c.refreshAccessToken(ctx); err != nil {
		if isExpiredErr(err) || isUnauthorizedErr(err) {
			log.Println("refresh gagal karena expired/unauthorized → mencoba login ulang…")
			return c.login(ctx)
		}
		return err
	}
	return nil
}

func isUnauthorizedErr(err error) bool {
	if err == nil {
		return false
	}
	s := err.Error()
	return strings.Contains(s, "401") ||
		strings.Contains(strings.ToLower(s), "unauthorized") ||
		strings.Contains(strings.ToLower(s), "forbidden") ||
		strings.Contains(s, "403")
}

func isExpiredErr(err error) bool {
	if err == nil {
		return false
	}
	s := strings.ToLower(err.Error())
	return strings.Contains(s, "token is expired") || strings.Contains(s, "expired")
}

/* ============ Fetch & Upsert ============ */

func (c *Client) fetchIBCTank(page, entries int, sortby, sortbydesc string, searchq *string) (map[string]any, error) {
	u := strings.TrimRight(c.BaseURL, "/") + "/api/r/monitor/ibc-tank"

	body := map[string]any{
		"page":       page,
		"entries":    entries,
		"searchq":    nil,
		"sortby":     sortby,
		"sortbydesc": sortbydesc,
	}
	if searchq != nil {
		body["searchq"] = *searchq
	}
	b, _ := json.Marshal(body)

	req, _ := http.NewRequest(http.MethodPost, u, bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")

	res, err := c.doWithAuth(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()

	if res.StatusCode == http.StatusUnauthorized || res.StatusCode == http.StatusForbidden {
		msg, _ := io.ReadAll(res.Body)
		return nil, fmt.Errorf("unauthorized (%d): %s", res.StatusCode, string(msg))
	}
	if res.StatusCode != http.StatusOK {
		msg, _ := io.ReadAll(res.Body)
		return nil, fmt.Errorf("API %d: %s", res.StatusCode, string(msg))
	}

	var out map[string]any
	if err := json.NewDecoder(res.Body).Decode(&out); err != nil {
		return nil, err
	}
	return out, nil
}

func runOnce(ctx context.Context, pool *pgxpool.Pool, c *Client) error {
	payload, err := c.fetchIBCTank(1, 100, "sorting", "ASC", nil)
	if err != nil {
		return err
	}

	// simpan raw payload sebagai jsonb
	rawPayload, _ := json.Marshal(payload)
	if _, err := pool.Exec(ctx, `INSERT INTO raw_ibc_tank (payload) VALUES ($1::jsonb)`, string(rawPayload)); err != nil {
		log.Println("warn: insert raw failed:", err)
	}

	// ambil array items: data.table.items
	var rows []any
	if d, ok := payload["data"].(map[string]any); ok {
		if t, ok := d["table"].(map[string]any); ok {
			if arr, ok := t["items"].([]any); ok {
				rows = arr
			}
		}
	}
	if len(rows) == 0 {
		return fmt.Errorf("tidak menemukan data.table.items di payload (shape berubah?)")
	}

	for _, it := range rows {
		m, ok := it.(map[string]any)
		if !ok {
			continue
		}

		ibcNo := asString(m, "ibc_no")
		if ibcNo == nil || *ibcNo == "" {
			continue
		}

		itemCode := normalizeItemCode(asString(m, "material_code"))
		status := asString(m, "material_type")
		weight := asFloat(m, "qty")
		batchNo := asString(m, "batch_no")

		// cleaned -> text
		cleanedBool := asBool(m, "cleaned")
		var cleanedText *string
		if cleanedBool != nil {
			txt := "Dirty"
			if *cleanedBool {
				txt = "Clean"
			}
			cleanedText = &txt
		}

		// waktu
		firstFillAt := asTime(m, "start_time")
		expDate := asTime(m, "blending_exp_time")

		updatedAt := asTime(m, "UpdatedAt")
		if updatedAt == nil {
			updatedAt = asTime(m, "blending_end_time")
		}
		if updatedAt == nil || updatedAt.Year() < 2000 {
			t := time.Now()
			updatedAt = &t
		}

		rawRow, _ := json.Marshal(m)

		_, err := pool.Exec(ctx, `
INSERT INTO ibc_usage_current
  (ibc_no, item_code, batch_no, weight_kg, status, cleaned,
   first_fill_at, exp_date, updated_at, raw)
VALUES
  ($1,$2,$3,$4,$5,$6,
   $7,$8,$9,$10)
ON CONFLICT (ibc_no) DO UPDATE SET
  prev_item_code = CASE
    -- 1. Saat tangki selesai dicuci di Moduwash (transisi Dirty -> Clean), riwayat produk direset
    WHEN LOWER(COALESCE(ibc_usage_current.cleaned::text, '')) = 'dirty'
     AND LOWER(COALESCE(EXCLUDED.cleaned::text, ''))          = 'clean'
    THEN NULL

    -- 2. Ada produk lama yang valid, dan terjadi perubahan material atau tangki dikosongkan (Empty)
    WHEN NULLIF(NULLIF(TRIM(ibc_usage_current.item_code), ''), '-') IS NOT NULL
     AND UPPER(EXCLUDED.item_code) IS DISTINCT FROM UPPER(TRIM(ibc_usage_current.item_code))
    THEN TRIM(ibc_usage_current.item_code)

    -- 3. Selain itu (polling 15s rutin pada produk yang sama / tangki standby / pengisian kembali dari kosong),
    --    pertahankan nilai prev_item_code sebelumnya
    ELSE ibc_usage_current.prev_item_code
  END,
  item_code     = EXCLUDED.item_code,
  batch_no      = EXCLUDED.batch_no,
  weight_kg     = EXCLUDED.weight_kg,
  status        = EXCLUDED.status,
  cleaned       = EXCLUDED.cleaned,
  first_fill_at = EXCLUDED.first_fill_at,
  exp_date      = EXCLUDED.exp_date,
  updated_at    = EXCLUDED.updated_at,
  raw           = EXCLUDED.raw;
`,
			ibcNo,
			itemCode,
			batchNo,
			weight,
			status,
			cleanedText,
			firstFillAt,
			expDate,
			updatedAt,
			rawRow,
		)
		if err != nil {
			log.Println("upsert error ibc_no", *ibcNo, ":", err)
		}
	}

	log.Println("sync selesai:", len(rows), "baris diproses")

	if err := syncCleanState(ctx, pool); err != nil {
		log.Printf("[WARN] syncCleanState error: %v\n", err)
	}
	return nil
}

// campaignCodes adalah SSoT daftar produk campaign (ruah dan minor).
var campaignCodes = map[string]bool{
	"PEMA3": true, "XEMA3": true,
	"PEBJ3": true, "XEBJ3": true,
	"PEBJ4": true, "XEBJ4": true,
	"PEGM1": true, "XEGM1": true,
	"PENT1": true, "XENT1": true,
	"PEGA2": true, "XEGA2": true,
	"PEOM1": true, "XEOM1": true,
	"PEBK1": true, "XEBK1": true,
}

var campaignCodesSQL = func() string {
	codes := make([]string, 0, len(campaignCodes))
	for k := range campaignCodes {
		codes = append(codes, "'"+k+"'")
	}
	return strings.Join(codes, ",")
}()

// syncCleanState melakukan sinkronisasi status kebersihan dan masa simpan bersih (Clean Hold Time).
// Dijalankan secara realtime 24/7 di worker (BUG-19) dengan filter 3 lapis untuk produk campaign (BUG-20).
func syncCleanState(ctx context.Context, pool *pgxpool.Pool) error {
	// Auto-migration: pastikan kolom last_seen_item_code tersedia di ibc_clean_state
	_, err := pool.Exec(ctx, `ALTER TABLE ibc_clean_state ADD COLUMN IF NOT EXISTS last_seen_item_code TEXT;`)
	if err != nil {
		log.Println("[WARN] gagal auto-migrate last_seen_item_code:", err)
	}

	q := fmt.Sprintf(`
		INSERT INTO ibc_clean_state
			(ibc_no, last_seen_cleaned, last_seen_status, last_seen_weight, last_seen_item_code, cleaned_at_derived, updated_at)
		SELECT
			u.ibc_no,
			u.cleaned::text,
			LOWER(u.status),
			COALESCE(u.weight_kg, 0),
			NULLIF(TRIM(u.item_code), ''),
			CASE
				WHEN LOWER(u.cleaned::text) = 'clean' THEN now()::timestamptz
				ELSE NULL
			END,
			now()
		FROM ibc_usage_current u
		ON CONFLICT (ibc_no) DO UPDATE
		SET
			cleaned_at_derived = CASE
				-- KASUS 1: Tangki DIRTY, ATAU sedang/sudah dipakai produksi (muatan > 0.05 kg ATAU status proses produksi)
				-- Sesuai URS: pengisian material menggugurkan status clean hold, timestamp WAJIB di-NULL-kan!
				WHEN LOWER(COALESCE(EXCLUDED.last_seen_cleaned,'')) <> 'clean'
				  OR EXCLUDED.last_seen_weight > 0.05
				  OR LOWER(COALESCE(EXCLUDED.last_seen_status, '')) IN ('batched', 'discharging', 'discharged', 'tip_main', 'tip_minor')
				THEN NULL

				-- KASUS 2A: Transisi murni dari Dirty ke Clean (Pencucian Sah)
				WHEN LOWER(COALESCE(ibc_clean_state.last_seen_cleaned, '')) = 'dirty'
				 AND LOWER(EXCLUDED.last_seen_cleaned) = 'clean'
				 AND LOWER(COALESCE(EXCLUDED.last_seen_status, '')) = 'empty'
				 AND EXCLUDED.last_seen_weight <= 0.05
				THEN EXCLUDED.cleaned_at_derived

				-- KASUS 2B: Tangki benar-benar di-reset SCADA (Item Code Kosong/Baru dicuci di penyimpanan)
				WHEN (EXCLUDED.last_seen_item_code IS NULL OR TRIM(EXCLUDED.last_seen_item_code) = '' OR TRIM(EXCLUDED.last_seen_item_code) = '-')
				 AND LOWER(EXCLUDED.last_seen_cleaned) = 'clean'
				 AND LOWER(COALESCE(EXCLUDED.last_seen_status, '')) = 'empty'
				 AND EXCLUDED.last_seen_weight <= 0.05
				 AND (ibc_clean_state.cleaned_at_derived IS NULL OR LOWER(COALESCE(ibc_clean_state.last_seen_cleaned, '')) <> 'clean')
				THEN EXCLUDED.cleaned_at_derived

				-- KASUS 2C: Tangki Non-Campaign yang kembali Empty (SOP Wajib Cuci)
				-- Mengecualikan seluruh produk Campaign agar tidak me-reset Clean Hold Time di sela-sela jeda antar batch
				WHEN (UPPER(EXCLUDED.last_seen_item_code) LIKE 'X%%' OR UPPER(EXCLUDED.last_seen_item_code) LIKE 'P%%')
				 AND UPPER(EXCLUDED.last_seen_item_code) NOT IN (%s)
				 AND LOWER(EXCLUDED.last_seen_cleaned) = 'clean'
				 AND LOWER(COALESCE(EXCLUDED.last_seen_status, '')) = 'empty'
				 AND EXCLUDED.last_seen_weight <= 0.05
				 AND (ibc_clean_state.cleaned_at_derived IS NULL OR LOWER(COALESCE(ibc_clean_state.last_seen_cleaned, '')) <> 'clean')
				THEN EXCLUDED.cleaned_at_derived

				-- KASUS 3: Tangki tetap clean dan terus standby kosong (empty) -> pertahankan timestamp masa simpan
				WHEN LOWER(COALESCE(EXCLUDED.last_seen_cleaned, '')) = 'clean'
				 AND LOWER(COALESCE(EXCLUDED.last_seen_status, '')) = 'empty'
				 AND EXCLUDED.last_seen_weight <= 0.05
				THEN ibc_clean_state.cleaned_at_derived

				-- Selain itu (proses in-use, discharged, dsb.) tidak boleh memiliki clean hold timestamp
				ELSE NULL
			END,

			last_seen_cleaned   = EXCLUDED.last_seen_cleaned,
			last_seen_status    = EXCLUDED.last_seen_status,
			last_seen_weight    = EXCLUDED.last_seen_weight,
			last_seen_item_code = EXCLUDED.last_seen_item_code,
			updated_at          = now();
	`, campaignCodesSQL)

	_, err = pool.Exec(ctx, q)
	return err
}

func normalizeItemCode(s *string) *string {
	if s == nil {
		return nil
	}

	v := strings.TrimSpace(*s)
	if v == "" || v == "-" {
		return nil
	}
	return &v
}

func ensureSchema(ctx context.Context, pool *pgxpool.Pool) error {
	_, err := pool.Exec(ctx, "ALTER TABLE ibc_usage_current ADD COLUMN IF NOT EXISTS prev_item_code TEXT;")
	return err
}

/* Main loop */

func main() {
	_ = godotenv.Load()

	ctx := context.Background()
	dbURL := mustEnv("DATABASE_URL")
	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		log.Fatal(err)
	}
	defer pool.Close()

	if err := ensureSchema(ctx, pool); err != nil {
		log.Fatalf("ensureSchema error: %v", err)
	}

	c := NewClient(ctx, pool)

	if err := c.login(ctx); err != nil {
		log.Fatal("login gagal:", err)
	}

	intervalSec := 15
	if s := os.Getenv("FETCH_INTERVAL_SEC"); s != "" {
		if v, err := strconv.Atoi(s); err == nil && v > 0 {
			intervalSec = v
		}
	}
	ticker := time.NewTicker(time.Duration(intervalSec) * time.Second)
	defer ticker.Stop()

	if err := runOnce(ctx, pool, c); err != nil {
		log.Println("first run error:", err)
	}

	for range ticker.C {
		if err := runOnce(ctx, pool, c); err != nil {
			if isUnauthorizedErr(err) {
				log.Printf("periodic run got 401 → trying refresh/login… (%v)\n", err)
				if rerr := c.ensureAuth(ctx); rerr != nil {
					log.Printf("ensureAuth error: %v\n", rerr)
					continue
				}
				if r2 := runOnce(ctx, pool, c); r2 != nil {
					log.Printf("periodic run error (after ensureAuth): %v\n", r2)
				}
				continue
			}
			log.Println("periodic run error:", err)
		}
	}
}
