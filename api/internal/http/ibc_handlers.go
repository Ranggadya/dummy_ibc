package http

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/xuri/excelize/v2"
)

// ============================================================================
// SINGLE SOURCE OF TRUTH (SSoT) — PACKAGE-LEVEL CONSTANTS
// ============================================================================

// emptyWeightThreshold adalah batas berat (kg) tangki dianggap kosong.
// Digunakan di seluruh backend sebagai pengganti magic number "0.05".
const emptyWeightThreshold = 0.05

// campaignCodes adalah fallback SSoT daftar produk campaign.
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

var (
	campaignMu           sync.RWMutex
	dynamicCampaignCodes = func() map[string]bool {
		m := make(map[string]bool)
		for k, v := range campaignCodes {
			m[k] = v
		}
		return m
	}()
)

// campaignCodesSQL menghasilkan string SQL IN-list dari campaignCodes.
var campaignCodesSQL = func() string {
	codes := make([]string, 0, len(campaignCodes))
	for k := range campaignCodes {
		codes = append(codes, "'"+k+"'")
	}
	return strings.Join(codes, ",")
}()

// refreshCampaignCodes membaca master_products aktif dari database, memperbarui cache memory, dan mengembalikan string SQL IN
func (h *IBCAPI) refreshCampaignCodes(ctx context.Context) string {
	rows, err := h.DB.Query(ctx, `
		SELECT UPPER(bulk_code) FROM master_products WHERE is_campaign = true AND is_active = true
		UNION
		SELECT UPPER(minor_code) FROM master_products WHERE is_campaign = true AND is_active = true AND minor_code IS NOT NULL
	`)
	if err != nil {
		campaignMu.RLock()
		defer campaignMu.RUnlock()
		return campaignCodesSQL
	}
	defer rows.Close()

	newMap := make(map[string]bool)
	var list []string
	for rows.Next() {
		var c string
		if err := rows.Scan(&c); err == nil && c != "" {
			newMap[c] = true
			list = append(list, "'"+c+"'")
		}
	}
	if len(list) > 0 {
		campaignMu.Lock()
		dynamicCampaignCodes = newMap
		campaignMu.Unlock()
		return strings.Join(list, ",")
	}

	campaignMu.RLock()
	defer campaignMu.RUnlock()
	return campaignCodesSQL
}

// inUseStatuses adalah daftar status tangki yang sedang dalam proses produksi.
var inUseStatuses = map[string]bool{
	"discharging": true, "charging": true, "batched": true,
	"tip_main": true, "tip_minor": true, "tip_dumping": true, "in_use": true,
}

type IBCAPI struct{ DB *pgxpool.Pool }

// ============================================================================
// helpers
// ============================================================================

func mustTrim(s string) string { return strings.TrimSpace(s) }

// parse date for Postgres DATE column.
// Accepts:
// - YYYY-MM-DD (preferred)
// - RFC3339 (fallback)
// - MM/DD/YYYY (optional fallback; keep if your FE sometimes sends it)
func parseDateInput(s string) (time.Time, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return time.Time{}, fiber.NewError(400, "swab_date is required")
	}

	if t, err := time.Parse("2006-01-02", s); err == nil {
		return t, nil
	}
	if t, err := time.Parse(time.RFC3339, s); err == nil {
		return t, nil
	}
	// OPTIONAL fallback for "01/15/2026"
	if t, err := time.Parse("01/02/2006", s); err == nil {
		return t, nil
	}

	return time.Time{}, fiber.NewError(400, "invalid swab_date format. Use YYYY-MM-DD")
}

// ============================================================================
// CLEAN STATE (for Clean Hold Time)
// ============================================================================

// ============================================================================
// CLEAN STATE (for Clean Hold Time) - REVISED to match SCADA-ish behavior
// Start counting when (clean == Clean AND weight > 0) after being empty/0.
// Reset when cleaned becomes not Clean (Dirty).
// ============================================================================

func (h *IBCAPI) syncCleanState(ctx context.Context) error {
	// Auto-migration: pastikan kolom last_seen_item_code tersedia di ibc_clean_state
	_, _ = h.DB.Exec(ctx, `ALTER TABLE ibc_clean_state ADD COLUMN IF NOT EXISTS last_seen_item_code TEXT;`)

	cListSQL := h.refreshCampaignCodes(ctx)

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
	`, cListSQL)

	_, err := h.DB.Exec(ctx, q)
	return err
}

// ============================================================================
// IBC USAGE
// ============================================================================

func (h *IBCAPI) Usage(c *fiber.Ctx) error {
	cListSQL := h.refreshCampaignCodes(c.Context())

	q := fmt.Sprintf(`
WITH base AS (
  SELECT
    u.ibc_no,
    NULLIF(u.item_code, '') AS item_code,
    NULLIF(u.batch_no, '') AS batch_no,
    u.weight_kg,
    u.cleaned,
    LOWER(u.status) AS status,
    NULLIF(u.first_fill_at, TIMESTAMPTZ '0001-01-01 00:00:00+00') AS first_fill_at,
    u.exp_date,
    u.updated_at,
    u.allocated_product_code,
    u.allocated_batch_no,
    u.allocated_by,
    u.allocated_at,
    u.allocation_notes,
    COALESCE(mp.badge_color, '#62bcc8') AS allocated_badge_color,
    COALESCE(mp.product_name, '') AS allocated_product_name
  FROM ibc_usage_current u
  LEFT JOIN master_products mp ON (
    (UPPER(mp.bulk_code) = UPPER(u.allocated_product_code) OR UPPER(COALESCE(mp.minor_code, '')) = UPPER(u.allocated_product_code))
    AND mp.is_active = true
  )
  WHERE u.cleaned = 'Clean'
    AND LOWER(u.status) IN ('discharged','empty')
),
usecalc AS (
  SELECT
    b.*,
    /* usage time only for campaign */
    CASE
      WHEN first_fill_at IS NOT NULL AND UPPER(item_code) IN (%s)
      THEN GREATEST(0, EXTRACT(EPOCH FROM (now() - first_fill_at)))::int
      ELSE NULL
    END AS usage_secs,

    /* expired calculated = first_fill + 5 days only for campaign */
    CASE
      WHEN first_fill_at IS NOT NULL AND UPPER(item_code) IN (%s)
      THEN first_fill_at + interval '5 days'
      ELSE NULL
    END AS exp_calculated,

    /* within 5 days only for campaign */
    CASE
      WHEN first_fill_at IS NOT NULL AND UPPER(item_code) IN (%s)
      THEN now() <= (first_fill_at + interval '5 days')
      ELSE false
    END AS within_5_days,

    /* ranking groups */
    CASE 
        WHEN status = 'discharged' AND UPPER(item_code) IN (%s) 
        THEN 1
        WHEN status = 'empty' THEN 2
        ELSE 3 
    END AS grp
  FROM base b
),
ranked AS (
  SELECT u.*,
         CASE WHEN grp = 1 THEN ROW_NUMBER() OVER (ORDER BY exp_calculated ASC NULLS LAST, ibc_no ASC) END AS rank_no
  FROM usecalc u
)
SELECT
  r.ibc_no,
  r.item_code,
  r.batch_no,
  r.weight_kg,
  r.status,
  r.cleaned,
  COALESCE(r.rank_no::text,'-') AS rank_label,
  r.usage_secs,
  r.exp_calculated AS exp_date,
  r.within_5_days,
  r.updated_at,
  a.swab_flag,
  a.avail_flag,
  r.allocated_product_code,
  r.allocated_batch_no,
  r.allocated_by,
  r.allocated_at,
  r.allocation_notes,
  r.allocated_badge_color,
  r.allocated_product_name
FROM ranked r
LEFT JOIN ibc_action_state a ON a.ibc_no = r.ibc_no
ORDER BY r.grp ASC, r.rank_no NULLS LAST, r.ibc_no ASC
LIMIT 300;
`,
		cListSQL, cListSQL, cListSQL, cListSQL,
	)
	rows, err := h.DB.Query(context.Background(), q)
	if err != nil {
		return fiber.NewError(500, err.Error())
	}
	defer rows.Close()

	type Row struct {
		IBCNo     string     `json:"ibc_no"`
		ItemCode  *string    `json:"item_code"`
		BatchNo   *string    `json:"batch_no"`
		Weight    *float64   `json:"weight_kg"`
		Status    string     `json:"status"`
		Cleaned   string     `json:"cleaned"`
		RankLabel string     `json:"rank_label"`
		UsageSecs *int       `json:"usage_secs"`
		ExpDate   *time.Time `json:"exp_date"`
		Within5   bool       `json:"within_5_days"`
		UpdatedAt time.Time  `json:"updated_at"`

		SwabFlag  *string `json:"-"`
		AvailFlag *string `json:"-"`

		ActionSwab   *string `json:"action_swab"`
		ActionAvail  *string `json:"action_avail"`
		Notification string  `json:"notification"`

		// Allocation fields
		AllocatedProductCode *string    `json:"allocated_product_code"`
		AllocatedBatchNo     *string    `json:"allocated_batch_no"`
		AllocatedBy          *string    `json:"allocated_by"`
		AllocatedAt          *time.Time `json:"allocated_at"`
		AllocationNotes      *string    `json:"allocation_notes"`
		AllocatedBadgeColor  string     `json:"allocated_badge_color"`
		AllocatedProductName string     `json:"allocated_product_name"`
	}

	var swabResetIBCs []string
	var completedAllocations []string
	out := make([]Row, 0)
	for rows.Next() {
		var r Row
		if err := rows.Scan(
			&r.IBCNo,
			&r.ItemCode,
			&r.BatchNo,
			&r.Weight,
			&r.Status,
			&r.Cleaned,
			&r.RankLabel,
			&r.UsageSecs,
			&r.ExpDate,
			&r.Within5,
			&r.UpdatedAt,
			&r.SwabFlag,
			&r.AvailFlag,
			&r.AllocatedProductCode,
			&r.AllocatedBatchNo,
			&r.AllocatedBy,
			&r.AllocatedAt,
			&r.AllocationNotes,
			&r.AllocatedBadgeColor,
			&r.AllocatedProductName,
		); err != nil {
			return fiber.NewError(500, err.Error())
		}

		sw, av := deriveAction(r.SwabFlag, r.AvailFlag, r.Weight)
		r.ActionSwab = &sw
		r.ActionAvail = &av
		r.Notification = deriveNotification(r.Cleaned, r.Status, r.Weight, r.ItemCode)

		if r.SwabFlag != nil && strings.ToUpper(*r.SwabFlag) == "Y" {
			w := 0.0
			if r.Weight != nil {
				w = *r.Weight
			}
			if w > emptyWeightThreshold {
				swabResetIBCs = append(swabResetIBCs, r.IBCNo)
			}
		}

		// Auto-complete alokasi jika tangki sudah mulai diisi bahan (w > 0.05 kg)
		if r.AllocatedProductCode != nil && *r.AllocatedProductCode != "" {
			w := 0.0
			if r.Weight != nil {
				w = *r.Weight
			}
			if w > emptyWeightThreshold {
				completedAllocations = append(completedAllocations, r.IBCNo)
			}
		}

		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		return fiber.NewError(500, err.Error())
	}

	if len(swabResetIBCs) > 0 {
		if _, err := h.DB.Exec(context.Background(), `
        UPDATE ibc_action_state
        SET swab_flag = 'N', updated_at = now()
        WHERE ibc_no = ANY($1) AND swab_flag = 'Y'
    `, swabResetIBCs); err != nil {
			log.Printf("[WARN] batch swab reset failed for %v: %v", swabResetIBCs, err)
		}
	}

	if len(completedAllocations) > 0 {
		_, _ = h.DB.Exec(context.Background(), `
			UPDATE ibc_allocations
			SET status = 'completed', completed_at = now()
			WHERE ibc_no = ANY($1) AND status = 'allocated'
		`, completedAllocations)

		_, _ = h.DB.Exec(context.Background(), `
			UPDATE ibc_usage_current
			SET allocated_product_code = NULL,
			    allocated_batch_no = NULL,
			    allocated_by = NULL,
			    allocated_at = NULL,
			    allocation_notes = NULL
			WHERE ibc_no = ANY($1)
		`, completedAllocations)
	}

	return c.JSON(fiber.Map{"items": out})
}

// ============================================================================
// SWAB / UNAVAIL HISTORY (REVISED: swab_date parsing + remark required)
// ============================================================================

type recordSwabRequest struct {
	IBCNo    string  `json:"ibc_no"`
	ItemCode *string `json:"item_code"`
	SwabDate string  `json:"swab_date"`
	Remark   string  `json:"remark"`
}

func (h *IBCAPI) RecordSwab(c *fiber.Ctx) error {
	var req recordSwabRequest
	if err := c.BodyParser(&req); err != nil {
		return fiber.NewError(400, err.Error())
	}

	ibcNo := mustTrim(req.IBCNo)
	if ibcNo == "" {
		return fiber.NewError(400, "ibc_no is required")
	}

	remark := mustTrim(req.Remark)
	if remark == "" {
		return fiber.NewError(400, "remark is required")
	}

	swabDate, err := parseDateInput(req.SwabDate)
	if err != nil {
		return err // already fiber.NewError(400,...)
	}

	ctx := context.Background()
	actor := actorFromClaims(c)

	// before action state (best effort)
	beforeAS := fiber.Map{"swab_flag": nil, "avail_flag": nil}
	{
		var bsw, bav string
		if err := h.DB.QueryRow(ctx, `
		  SELECT swab_flag, avail_flag
		  FROM ibc_action_state
		  WHERE ibc_no = $1
		`, ibcNo).Scan(&bsw, &bav); err == nil {
			beforeAS["swab_flag"] = bsw
			beforeAS["avail_flag"] = bav
		}
	}

	// 1) save history swab (DATE)
	_, err = h.DB.Exec(ctx, `
	  INSERT INTO ibc_swab_history (ibc_no, item_code, swab_date, remark)
	  VALUES ($1, $2, $3::date, $4);
	`, ibcNo, req.ItemCode, swabDate, remark)
	if err != nil {
		return fiber.NewError(500, err.Error())
	}

	// AUDIT: record swab
	_ = logAudit(ctx, h.DB, actor, c,
		"IBC_USAGE", "RECORD_SWAB", ibcNo, "MANUAL",
		nil,
		fiber.Map{
			"ibc_no":    ibcNo,
			"item_code": req.ItemCode,
			"swab_date": swabDate.Format("2006-01-02"),
			"remark":    remark,
		},
		"",
	)

	// 2) Upsert current state: swab_flag = 'Y'
	_, err = h.DB.Exec(ctx, `
	  INSERT INTO ibc_action_state (ibc_no, swab_flag, avail_flag)
	  VALUES ($1, 'Y', 'OK')
	  ON CONFLICT (ibc_no)
	  DO UPDATE SET swab_flag = 'Y', updated_at = now();
	`, ibcNo)
	if err != nil {
		return fiber.NewError(500, err.Error())
	}

	// AUDIT: action set (before -> after)
	_ = logAudit(ctx, h.DB, actor, c,
		"IBC_USAGE", "ACTION_SET", ibcNo, "MANUAL",
		beforeAS,
		fiber.Map{"swab_flag": "Y", "avail_flag": "OK"},
		"Record Swab",
	)

	return c.SendStatus(204)
}

type recordUnavailableRequest struct {
	IBCNo    string  `json:"ibc_no"`
	ItemCode *string `json:"item_code"`
	Status   string  `json:"status"`
	Remark   string  `json:"remark"`
}

type UnavailHistoryRow struct {
	ID        int64     `json:"id"`
	IBCNo     string    `json:"ibc_no"`
	ItemCode  *string   `json:"item_code"`
	Status    string    `json:"status"`
	Remark    string    `json:"remark"`
	CreatedAt time.Time `json:"created_at"`
}

func (h *IBCAPI) ListUnavailHistory(c *fiber.Ctx) error {
	ibcNo := c.Query("ibc_no")
	if ibcNo == "" {
		return fiber.NewError(400, "ibc_no is required")
	}

	rows, err := h.DB.Query(context.Background(), `
	  SELECT id, ibc_no, item_code, status, remark, created_at
	    FROM ibc_unavail_history
	   WHERE ibc_no = $1
	   ORDER BY created_at DESC
	   LIMIT 100;
	`, ibcNo)
	if err != nil {
		return fiber.NewError(500, err.Error())
	}
	defer rows.Close()

	out := make([]UnavailHistoryRow, 0)
	for rows.Next() {
		var r UnavailHistoryRow
		if err := rows.Scan(
			&r.ID,
			&r.IBCNo,
			&r.ItemCode,
			&r.Status,
			&r.Remark,
			&r.CreatedAt,
		); err != nil {
			return fiber.NewError(500, err.Error())
		}
		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		return fiber.NewError(500, err.Error())
	}

	return c.JSON(fiber.Map{"items": out})
}

func (h *IBCAPI) RecordUnavailable(c *fiber.Ctx) error {
	var req recordUnavailableRequest
	if err := c.BodyParser(&req); err != nil {
		return fiber.NewError(400, err.Error())
	}

	ibcNo := mustTrim(req.IBCNo)
	if ibcNo == "" {
		return fiber.NewError(400, "ibc_no is required")
	}

	status := strings.ToUpper(mustTrim(req.Status))
	if status != "NOK" {
		status = "OK"
	}

	remark := mustTrim(req.Remark)
	if remark == "" {
		return fiber.NewError(400, "remark is required")
	}

	ctx := context.Background()
	actor := actorFromClaims(c)

	// before action state (best effort)
	beforeAS := fiber.Map{"swab_flag": nil, "avail_flag": nil}
	{
		var bsw, bav string
		if err := h.DB.QueryRow(ctx, `
		  SELECT swab_flag, avail_flag
		  FROM ibc_action_state
		  WHERE ibc_no = $1
		`, ibcNo).Scan(&bsw, &bav); err == nil {
			beforeAS["swab_flag"] = bsw
			beforeAS["avail_flag"] = bav
		}
	}

	// 1) save history
	_, err := h.DB.Exec(ctx, `
	  INSERT INTO ibc_unavail_history (ibc_no, item_code, status, remark)
	  VALUES ($1, $2, $3, $4)
	`, ibcNo, req.ItemCode, status, remark)
	if err != nil {
		return fiber.NewError(500, err.Error())
	}

	// AUDIT: record unavailable
	_ = logAudit(ctx, h.DB, actor, c,
		"IBC_USAGE", "RECORD_UNAVAILABLE", ibcNo, "MANUAL",
		nil,
		fiber.Map{
			"ibc_no":    ibcNo,
			"item_code": req.ItemCode,
			"status":    status,
			"remark":    remark,
		},
		"",
	)

	// 2) update current action state
	_, err = h.DB.Exec(ctx, `
	  INSERT INTO ibc_action_state (ibc_no, swab_flag, avail_flag)
	  VALUES ($1, 'N', $2)
	  ON CONFLICT (ibc_no)
	  DO UPDATE SET avail_flag = $2, updated_at = now();
	`, ibcNo, status)
	if err != nil {
		return fiber.NewError(500, err.Error())
	}

	// AUDIT: action set (before -> after)
	_ = logAudit(ctx, h.DB, actor, c,
		"IBC_USAGE", "ACTION_SET", ibcNo, "MANUAL",
		beforeAS,
		fiber.Map{"swab_flag": "N", "avail_flag": status},
		"Record Unavailable",
	)

	return c.SendStatus(204)
}

func (h *IBCAPI) UnavailHistory(c *fiber.Ctx) error {
	ibcNo := c.Query("ibc_no")
	if ibcNo == "" {
		return fiber.NewError(400, "ibc_no is required")
	}

	rows, err := h.DB.Query(context.Background(), `
	  SELECT id, ibc_no, item_code, status, COALESCE(remark, ''), created_at
	  FROM ibc_unavail_history
	  WHERE ibc_no = $1
	  ORDER BY created_at DESC, id DESC
	`, ibcNo)
	if err != nil {
		return fiber.NewError(500, err.Error())
	}
	defer rows.Close()

	out := make([]UnavailHistoryRow, 0)
	for rows.Next() {
		var r UnavailHistoryRow
		if err := rows.Scan(
			&r.ID,
			&r.IBCNo,
			&r.ItemCode,
			&r.Status,
			&r.Remark,
			&r.CreatedAt,
		); err != nil {
			return fiber.NewError(500, err.Error())
		}
		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		return fiber.NewError(500, err.Error())
	}

	return c.JSON(fiber.Map{"items": out})
}

type updateUnavailHistoryRequest struct {
	Status string `json:"status"`
	Remark string `json:"remark"`
}

func (h *IBCAPI) UpdateUnavailHistory(c *fiber.Ctx) error {
	idStr := c.Params("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		return fiber.NewError(400, "invalid id")
	}

	var req updateUnavailHistoryRequest
	if err := c.BodyParser(&req); err != nil {
		return fiber.NewError(400, err.Error())
	}

	status := strings.ToUpper(mustTrim(req.Status))
	if status != "NOK" {
		status = "OK"
	}

	remark := mustTrim(req.Remark)
	if remark == "" {
		return fiber.NewError(400, "remark is required")
	}

	ctx := context.Background()
	actor := actorFromClaims(c)

	// before row (accurate)
	var beforeIBCNo, beforeStatus, beforeRemark string
	if err := h.DB.QueryRow(ctx, `
	  SELECT ibc_no, status, COALESCE(remark,'')
	  FROM ibc_unavail_history
	  WHERE id = $1
	`, id).Scan(&beforeIBCNo, &beforeStatus, &beforeRemark); err != nil {
		return fiber.NewError(404, "unavail history not found")
	}

	var ibcNo string
	if err := h.DB.QueryRow(ctx, `
	  UPDATE ibc_unavail_history
	  SET status = $1,
	      remark = $2
	  WHERE id = $3
	  RETURNING ibc_no
	`, status, remark, id).Scan(&ibcNo); err != nil {
		return fiber.NewError(500, err.Error())
	}

	// AUDIT: update unavailable history
	_ = logAudit(ctx, h.DB, actor, c,
		"IBC_USAGE", "UPDATE_UNAVAILABLE_HISTORY", ibcNo, "MANUAL",
		fiber.Map{"status": beforeStatus, "remark": beforeRemark},
		fiber.Map{"status": status, "remark": remark},
		"Edit unavailable history",
	)

	// compute latestStatus
	var latestStatus string
	err = h.DB.QueryRow(ctx, `
	  SELECT status
	  FROM ibc_unavail_history
	  WHERE ibc_no = $1
	  ORDER BY created_at DESC, id DESC
	  LIMIT 1
	`, ibcNo).Scan(&latestStatus)
	if err != nil {
		latestStatus = "OK"
	}
	if latestStatus != "NOK" {
		latestStatus = "OK"
	}

	// before action state (best effort)
	beforeAS := fiber.Map{"swab_flag": nil, "avail_flag": nil}
	{
		var bsw, bav string
		if err := h.DB.QueryRow(ctx, `
		  SELECT swab_flag, avail_flag
		  FROM ibc_action_state
		  WHERE ibc_no = $1
		`, ibcNo).Scan(&bsw, &bav); err == nil {
			beforeAS["swab_flag"] = bsw
			beforeAS["avail_flag"] = bav
		}
	}

	_, err = h.DB.Exec(ctx, `
	  INSERT INTO ibc_action_state (ibc_no, swab_flag, avail_flag)
	  VALUES ($1, 'N', $2)
	  ON CONFLICT (ibc_no)
	  DO UPDATE SET avail_flag = $2, updated_at = now();
	`, ibcNo, latestStatus)
	if err != nil {
		return fiber.NewError(500, err.Error())
	}

	// AUDIT: recompute action state
	_ = logAudit(ctx, h.DB, actor, c,
		"IBC_USAGE", "ACTION_SET", ibcNo, "MANUAL",
		beforeAS,
		fiber.Map{"swab_flag": "N", "avail_flag": latestStatus},
		"Recompute avail_flag after unavail history update",
	)

	return c.SendStatus(204)
}

func (h *IBCAPI) DeleteUnavailHistory(c *fiber.Ctx) error {
	idStr := c.Params("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		return fiber.NewError(400, "invalid id")
	}

	ctx := context.Background()
	actor := actorFromClaims(c)

	// before row (accurate)
	var beforeIBCNo, beforeStatus, beforeRemark string
	if err := h.DB.QueryRow(ctx, `
	  SELECT ibc_no, status, COALESCE(remark,'')
	  FROM ibc_unavail_history
	  WHERE id = $1
	`, id).Scan(&beforeIBCNo, &beforeStatus, &beforeRemark); err != nil {
		return fiber.NewError(404, "unavail history not found")
	}

	var ibcNo string
	if err := h.DB.QueryRow(ctx, `
	  DELETE FROM ibc_unavail_history
	  WHERE id = $1
	  RETURNING ibc_no
	`, id).Scan(&ibcNo); err != nil {
		return fiber.NewError(500, err.Error())
	}

	// AUDIT: delete unavailable history
	_ = logAudit(ctx, h.DB, actor, c,
		"IBC_USAGE", "DELETE_UNAVAILABLE_HISTORY", ibcNo, "MANUAL",
		fiber.Map{"id": id, "status": beforeStatus, "remark": beforeRemark},
		nil,
		"Delete unavailable history",
	)

	// cek history terakhir setelah delete
	var latestStatus string
	err = h.DB.QueryRow(ctx, `
	  SELECT status
	  FROM ibc_unavail_history
	  WHERE ibc_no = $1
	  ORDER BY created_at DESC, id DESC
	  LIMIT 1
	`, ibcNo).Scan(&latestStatus)
	if err != nil {
		latestStatus = "OK"
	}
	if latestStatus != "NOK" {
		latestStatus = "OK"
	}

	// before action state (best effort)
	beforeAS := fiber.Map{"swab_flag": nil, "avail_flag": nil}
	{
		var bsw, bav string
		if err := h.DB.QueryRow(ctx, `
		  SELECT swab_flag, avail_flag
		  FROM ibc_action_state
		  WHERE ibc_no = $1
		`, ibcNo).Scan(&bsw, &bav); err == nil {
			beforeAS["swab_flag"] = bsw
			beforeAS["avail_flag"] = bav
		}
	}

	_, err = h.DB.Exec(ctx, `
	  INSERT INTO ibc_action_state (ibc_no, swab_flag, avail_flag)
	  VALUES ($1, 'N', $2)
	  ON CONFLICT (ibc_no)
	  DO UPDATE SET avail_flag = $2, updated_at = now();
	`, ibcNo, latestStatus)
	if err != nil {
		return fiber.NewError(500, err.Error())
	}

	// AUDIT: recompute action state
	_ = logAudit(ctx, h.DB, actor, c,
		"IBC_USAGE", "ACTION_SET", ibcNo, "MANUAL",
		beforeAS,
		fiber.Map{"swab_flag": "N", "avail_flag": latestStatus},
		"Recompute avail_flag after unavail history delete",
	)

	return c.SendStatus(204)
}

type swabHistoryRow struct {
	ID        int64   `json:"id"`
	IBCNo     string  `json:"ibc_no"`
	ItemCode  *string `json:"item_code"`
	SwabDate  string  `json:"swab_date"`
	Remark    string  `json:"remark"`
	CreatedAt string  `json:"created_at"`
}

func (h *IBCAPI) ListSwabHistory(c *fiber.Ctx) error {
	ibcNo := c.Query("ibc_no")
	if ibcNo == "" {
		return fiber.NewError(400, "ibc_no is required")
	}

	rows, err := h.DB.Query(context.Background(), `
	  SELECT id, ibc_no, item_code, swab_date, remark, created_at
	  FROM ibc_swab_history
	  WHERE ibc_no = $1
	  ORDER BY swab_date DESC, id DESC
	  LIMIT 50;
	`, ibcNo)
	if err != nil {
		return fiber.NewError(500, err.Error())
	}
	defer rows.Close()

	out := make([]swabHistoryRow, 0)
	for rows.Next() {
		var r swabHistoryRow
		var swabDate time.Time
		var createdAt time.Time
		if err := rows.Scan(
			&r.ID,
			&r.IBCNo,
			&r.ItemCode,
			&swabDate,
			&r.Remark,
			&createdAt,
		); err != nil {
			return fiber.NewError(500, err.Error())
		}
		r.SwabDate = swabDate.Format("2006-01-02")
		r.CreatedAt = createdAt.Format(time.RFC3339)
		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		return fiber.NewError(500, err.Error())
	}

	return c.JSON(fiber.Map{"items": out})
}

type updateSwabHistoryRequest struct {
	SwabDate string `json:"swab_date"`
	Remark   string `json:"remark"`
}

func (h *IBCAPI) UpdateSwabHistory(c *fiber.Ctx) error {
	idStr := c.Params("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		return fiber.NewError(400, "invalid id")
	}

	var req updateSwabHistoryRequest
	if err := c.BodyParser(&req); err != nil {
		return fiber.NewError(400, err.Error())
	}

	remark := mustTrim(req.Remark)
	if remark == "" {
		return fiber.NewError(400, "remark is required")
	}

	swabDate, err := parseDateInput(req.SwabDate)
	if err != nil {
		return err
	}

	ctx := context.Background()
	actor := actorFromClaims(c)

	// before row (accurate)
	var ibcNo string
	var beforeSwabDate time.Time
	var beforeRemark string
	if err := h.DB.QueryRow(ctx, `
	  SELECT ibc_no, swab_date, COALESCE(remark,'')
	  FROM ibc_swab_history
	  WHERE id = $1
	`, id).Scan(&ibcNo, &beforeSwabDate, &beforeRemark); err != nil {
		return fiber.NewError(404, "swab history not found")
	}

	_, err = h.DB.Exec(
		ctx,
		`UPDATE ibc_swab_history
         SET swab_date = $1::date,
             remark   = $2
         WHERE id = $3`,
		swabDate,
		remark,
		id,
	)
	if err != nil {
		return fiber.NewError(500, err.Error())
	}

	// AUDIT: update swab history
	_ = logAudit(ctx, h.DB, actor, c,
		"IBC_USAGE", "UPDATE_SWAB_HISTORY", ibcNo, "MANUAL",
		fiber.Map{
			"swab_date": beforeSwabDate.Format("2006-01-02"),
			"remark":    beforeRemark,
		},
		fiber.Map{
			"swab_date": swabDate.Format("2006-01-02"),
			"remark":    remark,
		},
		"Edit swab history",
	)

	return c.SendStatus(204)
}

func (h *IBCAPI) DeleteSwabHistory(c *fiber.Ctx) error {
	idStr := c.Params("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		return fiber.NewError(400, "invalid id")
	}

	ctx := context.Background()
	actor := actorFromClaims(c)

	var ibcNo string
	if err := h.DB.QueryRow(ctx,
		`SELECT ibc_no FROM ibc_swab_history WHERE id = $1`,
		id,
	).Scan(&ibcNo); err != nil {
		return fiber.NewError(404, "swab history not found")
	}

	// before detail (best effort)
	var beforeSwabDate time.Time
	var beforeRemark string
	_ = h.DB.QueryRow(ctx, `
	  SELECT swab_date, COALESCE(remark,'')
	  FROM ibc_swab_history
	  WHERE id = $1
	`, id).Scan(&beforeSwabDate, &beforeRemark)

	_, err = h.DB.Exec(ctx,
		`DELETE FROM ibc_swab_history WHERE id = $1`,
		id,
	)
	if err != nil {
		return fiber.NewError(500, err.Error())
	}

	// AUDIT: delete swab history
	_ = logAudit(ctx, h.DB, actor, c,
		"IBC_USAGE", "DELETE_SWAB_HISTORY", ibcNo, "MANUAL",
		fiber.Map{
			"id":        id,
			"swab_date": beforeSwabDate.Format("2006-01-02"),
			"remark":    beforeRemark,
		},
		nil,
		"Delete swab history",
	)

	// kalau history swab sudah kosong, reset swab_flag jadi N
	var cnt int
	if err := h.DB.QueryRow(ctx,
		`SELECT COUNT(*) FROM ibc_swab_history WHERE ibc_no = $1`,
		ibcNo,
	).Scan(&cnt); err != nil {
		return fiber.NewError(500, err.Error())
	}
	if cnt == 0 {

		// before action state (best effort)
		beforeAS := fiber.Map{"swab_flag": nil, "avail_flag": nil}
		{
			var bsw, bav string
			if err := h.DB.QueryRow(ctx, `
			  SELECT swab_flag, avail_flag
			  FROM ibc_action_state
			  WHERE ibc_no = $1
			`, ibcNo).Scan(&bsw, &bav); err == nil {
				beforeAS["swab_flag"] = bsw
				beforeAS["avail_flag"] = bav
			}
		}

		_, err = h.DB.Exec(ctx, `
		  UPDATE ibc_action_state
		     SET swab_flag = 'N',
		         updated_at = now()
		   WHERE ibc_no = $1;
		`, ibcNo)
		if err != nil {
			return fiber.NewError(500, err.Error())
		}

		// AUDIT: action set reset
		_ = logAudit(ctx, h.DB, actor, c,
			"IBC_USAGE", "ACTION_SET", ibcNo, "MANUAL",
			beforeAS,
			fiber.Map{"swab_flag": "N", "avail_flag": beforeAS["avail_flag"]},
			"Reset swab_flag because swab history empty",
		)
	}

	return c.SendStatus(204)
}

// CLEANING IBC (REVISED)

func (h *IBCAPI) Cleaning(c *fiber.Ctx) error {
	ctx := context.Background()

	// Clean Hold state di-sync secara background 24/7 oleh ibc-center-fetch worker (BUG-19)

	q := `
SELECT
  u.ibc_no,
  NULLIF(u.item_code, '') AS item_code,
  NULLIF(TRIM(u.prev_item_code), '') AS prev_item_code,
  u.weight_kg,
  u.cleaned::text AS cleaned,
  LOWER(u.status) AS status,
  s.cleaned_at_derived AS clean_end_at,

  CASE
    WHEN s.cleaned_at_derived IS NOT NULL
	 AND LOWER(COALESCE(u.cleaned::text, '')) = 'clean'
	 AND LOWER(COALESCE(u.status, '')) = 'empty'
	 AND (u.item_code IS NULL OR TRIM(u.item_code) = '')
	 AND COALESCE(u.weight_kg, 0) <= 0.05
    THEN GREATEST(0, EXTRACT(EPOCH FROM (now() - s.cleaned_at_derived))::bigint)
    ELSE NULL
  END AS clean_hold_secs,

  -- within_14_days: bernilai false jika tangki clean & idle storage telah melewati batas 14 hari
  CASE
	WHEN LOWER(COALESCE(u.cleaned::text, '')) <> 'clean'
	THEN true
    WHEN s.cleaned_at_derived IS NOT NULL
	 AND LOWER(COALESCE(u.status, '')) = 'empty'
	 AND (u.item_code IS NULL OR TRIM(u.item_code) = '')
	 AND COALESCE(u.weight_kg, 0) <= 0.05
    THEN (now() - s.cleaned_at_derived) <= interval '14 days'
    ELSE true
  END AS within_14_days,

  u.updated_at
FROM ibc_usage_current u
LEFT JOIN ibc_clean_state s ON s.ibc_no = u.ibc_no
ORDER BY u.ibc_no
LIMIT 300;
`

	rows, err := h.DB.Query(ctx, q)
	if err != nil {
		return fiber.NewError(500, err.Error())
	}
	defer rows.Close()

	type Row struct {
		IBCNo        string     `json:"ibc_no"`
		ItemCode     *string    `json:"item_code"`
		PrevItemCode *string    `json:"prev_item_code"`
		WeightKg     *float64   `json:"weight_kg"`
		Cleaned      string     `json:"cleaned"`
		Status       string     `json:"status"`
		CleanEnd     *time.Time `json:"clean_end_at"`
		CleanHoldSec *int64     `json:"clean_hold_secs"`
		Within14     bool       `json:"within_14_days"`
		UpdatedAt    time.Time  `json:"updated_at"`
	}

	const fourteenDaysSecs int64 = 14 * 24 * 3600 // 1,209,600 detik
	out := make([]Row, 0, 300)
	var dirtyIBCs []string

	for rows.Next() {
		var r Row
		if err := rows.Scan(
			&r.IBCNo,
			&r.ItemCode,
			&r.PrevItemCode,
			&r.WeightKg,
			&r.Cleaned,
			&r.Status,
			&r.CleanEnd,
			&r.CleanHoldSec,
			&r.Within14,
			&r.UpdatedAt,
		); err != nil {
			log.Printf("[ERROR] Cleaning scan failed: %v", err)
			return fiber.NewError(500, "Internal server error")
		}

		// AUTO-DIRTY RULE
		// Tangki bersih dan kosong yang melebihi masa simpan 14 hari wajib berubah status menjadi Dirty
		if strings.EqualFold(r.Cleaned, "clean") &&
			r.CleanHoldSec != nil && *r.CleanHoldSec > fourteenDaysSecs {
			w := 0.0
			if r.WeightKg != nil {
				w = *r.WeightKg
			}
			if w <= emptyWeightThreshold {
				r.Cleaned = "Dirty"
				r.Within14 = false
				dirtyIBCs = append(dirtyIBCs, r.IBCNo)
			}
		}

		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		log.Printf("[ERROR] Cleaning rows iteration: %v", err)
		return fiber.NewError(500, "Internal server error")
	}

	if len(dirtyIBCs) > 0 {
		if _, err := h.DB.Exec(ctx, `
        UPDATE ibc_clean_state
        SET last_seen_cleaned = 'dirty',
            cleaned_at_derived = NULL,
            updated_at = now()
        WHERE ibc_no = ANY($1)
    `, dirtyIBCs); err != nil {
			log.Printf("[WARN] batch auto-dirty update failed for %v: %v", dirtyIBCs, err)
		}
	}

	return c.JSON(fiber.Map{"items": out})

}

// EXPORT

func (h *IBCAPI) Export(c *fiber.Ctx) error {
	rows, err := h.DB.Query(context.Background(), `
	  SELECT ibc_no, item_code, batch_no, weight_kg, cleaned, status,
	         first_fill_at, exp_date, updated_at
	  FROM ibc_usage_current ORDER BY ibc_no`)
	if err != nil {
		return fiber.NewError(500, err.Error())
	}
	defer rows.Close()

	f := excelize.NewFile()
	sh := "IBC_Usage"
	f.SetSheetName("Sheet1", sh)
	hdr := []string{
		"IBC No", "Item Code", "Batch No",
		"Weight", "Cleaned", "Status",
		"First Fill At", "Expired Date", "Updated At",
	}
	for i, hc := range hdr {
		cell, _ := excelize.CoordinatesToCellName(i+1, 1)
		f.SetCellValue(sh, cell, hc)
	}
	i := 2
	for rows.Next() {
		var a, b, c0 string
		var w *float64
		var cl, st string
		var ff, ex *time.Time
		var up time.Time
		if err := rows.Scan(&a, &b, &c0, &w, &cl, &st, &ff, &ex, &up); err != nil {
			return fiber.NewError(500, err.Error())
		}
		vals := []any{a, b, c0, w, cl, st, ff, ex, up}
		for j, v := range vals {
			cell, _ := excelize.CoordinatesToCellName(j+1, i)
			f.SetCellValue(sh, cell, v)
		}
		i++
	}
	if err := rows.Err(); err != nil {
		return fiber.NewError(500, err.Error())
	}

	c.Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	c.Set("Content-Disposition", "attachment; filename=ibc_usage.xlsx")
	buf, _ := f.WriteToBuffer()
	return c.Send(buf.Bytes())
}

// HELPERS: Notification & Action

func isCampaignCode(code *string) bool {
	if code == nil {
		return false
	}
	c := strings.ToUpper(strings.TrimSpace(*code))
	campaignMu.RLock()
	defer campaignMu.RUnlock()
	return dynamicCampaignCodes[c]
}

func deriveNotification(cleaned, status string, weight *float64, itemCode *string) string {
	w := 0.0
	if weight != nil {
		w = *weight
	}

	clean := strings.EqualFold(cleaned, "clean")
	st := strings.ToLower(strings.TrimSpace(status))

	if w > emptyWeightThreshold || inUseStatuses[st] {
		return "In Use"
	}

	if !clean {
		return "Not OK"
	}

	if st == "discharged" {
		if isCampaignCode(itemCode) {
			return "Ready to Use"
		}
		return "Not OK"
	}

	if st == "empty" {
		return "Available to Use"
	}

	return "Not OK"
}

func deriveAction(swabFlag, availFlag *string, weight *float64) (string, string) {
	sw := "N"
	if swabFlag != nil && strings.ToUpper(*swabFlag) == "Y" {
		sw = "Y"
	}

	av := "OK"
	if availFlag != nil && strings.ToUpper(*availFlag) == "NOK" {
		av = "NOK"
	}

	w := 0.0
	if weight != nil {
		w = *weight
	}
	// if tank is being used (weight > 0), swab should be reset to N
	if w > 0 && sw == "Y" {
		sw = "N"
	}

	return sw, av
}

func (h *IBCAPI) persistSwabReset(ctx context.Context, ibcNo string, weight *float64, currentSwab *string) {
	if currentSwab == nil || strings.ToUpper(*currentSwab) != "Y" {
		return
	}
	w := 0.0
	if weight != nil {
		w = *weight
	}
	if w <= emptyWeightThreshold {
		return
	}

	// Tangki terbukti aktif bermuatan material baru -> reset permanen flag swab di database
	if _, err := h.DB.Exec(ctx, `
        UPDATE ibc_action_state
        SET swab_flag = 'N', updated_at = now()
        WHERE ibc_no = $1 AND swab_flag = 'Y'
    `, ibcNo); err != nil {
		log.Printf("[WARN] persistSwabReset failed for %s: %v", ibcNo, err)
	}
}

// DASHBOARD TYPES

type DashboardStatusDistribution struct {
	Clean int `json:"clean"`
	Dirty int `json:"dirty"`
	Empty int `json:"empty"`
}

type DashboardResponse struct {
	ReadyToUse     int                         `json:"ready_to_use"`
	AvailableToUse int                         `json:"available_to_use"`
	NeedWash       int                         `json:"need_wash"`
	InUse          int                         `json:"in_use"`
	CleanHoldGt14  int                         `json:"clean_hold_gt_14"`
	IbcTotal       int                         `json:"ibc_total"`
	StatusDist     DashboardStatusDistribution `json:"status_distribution"`

	ReadyToUseList     []string `json:"ready_to_use_list"`
	AvailableToUseList []string `json:"available_to_use_list"`
	InUseList          []string `json:"in_use_list"`
	CleanHoldGt14List  []string `json:"clean_hold_gt_14_list"`
	WashList           []string `json:"wash_list"`
}

// DASHBOARD IBC CENTER 

func (h *IBCAPI) Dashboard(c *fiber.Ctx) error {
	c.Set("X-Dashboard-Version", "v2026-01-21-01")

	ctx := context.Background()

	// Clean Hold state di-sync secara background 24/7 oleh ibc-center-fetch worker (BUG-19)

	// 1) Get total IBC tank (try manufacture API first; fallback to DB count)
	ibcTotal := 0
	{
		req, err := http.NewRequestWithContext(ctx, http.MethodGet,
			"http://10.127.15.131:22000/api/r/dashboard/manufacture", nil)
		if err == nil {
			client := &http.Client{Timeout: 5 * time.Second}
			resp, err := client.Do(req)
			if err == nil && resp != nil {
				defer resp.Body.Close()

				var raw any
				dec := json.NewDecoder(resp.Body)
				dec.UseNumber()
				if err := dec.Decode(&raw); err == nil {
					switch v := raw.(type) {
					case json.Number:
						if n, err := v.Int64(); err == nil {
							ibcTotal = int(n)
						}
					case float64:
						ibcTotal = int(v)
					case int:
						ibcTotal = v
					case map[string]any:
						if tankAny, ok := v["ibc_tank"]; ok {
							if tankMap, ok := tankAny.(map[string]any); ok {
								if totalAny, ok := tankMap["ibc_total"]; ok {
									switch t := totalAny.(type) {
									case json.Number:
										if n, err := t.Int64(); err == nil {
											ibcTotal = int(n)
										}
									case float64:
										ibcTotal = int(t)
									case int:
										ibcTotal = t
									}
								}
							}
						}
						if ibcTotal == 0 {
							if dataAny, ok := v["data"]; ok {
								if dataMap, ok := dataAny.(map[string]any); ok {
									if tankAny, ok := dataMap["ibc_tank"]; ok {
										if tankMap, ok := tankAny.(map[string]any); ok {
											if totalAny, ok := tankMap["ibc_total"]; ok {
												switch t := totalAny.(type) {
												case json.Number:
													if n, err := t.Int64(); err == nil {
														ibcTotal = int(n)
													}
												case float64:
													ibcTotal = int(t)
												case int:
													ibcTotal = t
												}
											}
										}
									}
								}
							}
						}
					}
				}
			}
		}
	}

	// fallback kalau manufacture belum siap / placeholder 404
	if ibcTotal <= 0 || ibcTotal == 404 {
		if err := h.DB.QueryRow(ctx, `SELECT COUNT(*) FROM ibc_usage_current`).Scan(&ibcTotal); err != nil {
			return fiber.NewError(500, err.Error())
		}
	}

	// 2) init response (make slices non-nil => [] not null)
	respData := DashboardResponse{
		IbcTotal: ibcTotal,

		ReadyToUseList:     make([]string, 0),
		AvailableToUseList: make([]string, 0),
		InUseList:          make([]string, 0),
		CleanHoldGt14List:  make([]string, 0),
		WashList:           make([]string, 0),
	}

	// 3) Usage summary: counts + lists for Ready/Available/InUse + status distribution
	usageRows, err := h.DB.Query(ctx, `
		SELECT ibc_no, cleaned::text, LOWER(status) AS status, weight_kg, item_code
		FROM ibc_usage_current
		LIMIT 500;
	`)
	if err != nil {
		return fiber.NewError(500, err.Error())
	}
	defer usageRows.Close()

	for usageRows.Next() {
		var ibcNo, cleaned, status string
		var weight *float64
		var itemCode *string
		if err := usageRows.Scan(&ibcNo, &cleaned, &status, &weight, &itemCode); err != nil {
			return fiber.NewError(500, err.Error())
		}

		// status_distribution
		if strings.EqualFold(cleaned, "clean") {
			respData.StatusDist.Clean++
		} else if strings.EqualFold(cleaned, "dirty") {
			respData.StatusDist.Dirty++
		}
		if strings.ToLower(status) == "empty" {
			respData.StatusDist.Empty++
		}

		// notification buckets -> counts + lists
		n := deriveNotification(cleaned, status, weight, itemCode)
		switch n {
		case "Ready to Use":
			respData.ReadyToUse++
			respData.ReadyToUseList = append(respData.ReadyToUseList, ibcNo)
		case "Available to Use":
			respData.AvailableToUse++
			respData.AvailableToUseList = append(respData.AvailableToUseList, ibcNo)
		case "In Use":
			respData.InUse++
			respData.InUseList = append(respData.InUseList, ibcNo)
		}
	}
	if err := usageRows.Err(); err != nil {
		return fiber.NewError(500, err.Error())
	}

	// 4) Cleaning summary: NeedWash + WashList + CleanHold>14 + list
	//    (uses ibc_clean_state.cleaned_at_derived)

	cleanRows, err := h.DB.Query(ctx, `
SELECT
  u.ibc_no,
  u.cleaned::text AS cleaned,
  LOWER(u.status) AS status,
  u.weight_kg,

  -- HANYA hitung durasi jika tangki berstatus CLEAN, EMPTY (penyimpanan), dan IDLE (weight <= 0.05)
  CASE
    WHEN s.cleaned_at_derived IS NOT NULL
	 AND LOWER(u.cleaned::text) = 'clean'
	 AND LOWER(COALESCE(u.status, '')) = 'empty'
	 AND COALESCE(u.weight_kg, 0) <= 0.05
    THEN EXTRACT(EPOCH FROM (now() - s.cleaned_at_derived))::bigint
    ELSE 0
  END AS clean_hold_secs,

  CASE
	WHEN LOWER(u.cleaned::text) <> 'clean'
	THEN true
    WHEN s.cleaned_at_derived IS NOT NULL
	 AND LOWER(COALESCE(u.status, '')) = 'empty'
	 AND COALESCE(u.weight_kg, 0) <= 0.05
    THEN (now() - s.cleaned_at_derived) <= interval '14 days'
    ELSE true
  END AS within_14_days
FROM ibc_usage_current u
LEFT JOIN ibc_clean_state s ON s.ibc_no = u.ibc_no
ORDER BY u.ibc_no
LIMIT 500;
	`)
	if err != nil {
		return fiber.NewError(500, err.Error())
	}
	defer cleanRows.Close()

	const minWeightThreshold = 0.05

	for cleanRows.Next() {
		var ibcNo, cleaned, status string
		var weight *float64
		var cleanHoldSecs *int64
		var within14 bool

		if err := cleanRows.Scan(
			&ibcNo,
			&cleaned,
			&status,
			&weight,
			&cleanHoldSecs,
			&within14,
		); err != nil {
			return fiber.NewError(500, err.Error())
		}
		w := 0.0
		if weight != nil {
			w = *weight
		}
		isIdle := w <= minWeightThreshold

		if !within14 && strings.EqualFold(cleaned, "clean") && strings.EqualFold(status, "empty") && isIdle {
			respData.CleanHoldGt14++
			respData.CleanHoldGt14List = append(respData.CleanHoldGt14List, ibcNo)
		}

		// Need wash if dirty OR clean hold > 14 days
		if isIdle && (strings.EqualFold(cleaned, "dirty") || (!within14 && strings.EqualFold(cleaned, "clean"))) {
			respData.NeedWash++
			respData.WashList = append(respData.WashList, ibcNo)
		}
	}
	if err := cleanRows.Err(); err != nil {
		return fiber.NewError(500, err.Error())
	}

	return c.JSON(respData)
}
