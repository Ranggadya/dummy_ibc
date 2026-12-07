// api/internal/ibc/store.go
package ibc

import (
	"context"
	"database/sql"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

const metaKeyCleanHoldBaseline = "clean_hold_baseline"

// helper: pilih timestamp event yang lebih natural daripada time.Now()
// - kalau r.UpdatedAt valid (tahun > 2000) pakai itu
// - kalau tidak, fallback ke time.Now()
func eventTime(r TankRow) time.Time {
	if r.UpdatedAt.Year() > 2000 {
		return r.UpdatedAt
	}
	return time.Now()
}

func isReadyBaselineCandidate(r TankRow) bool {
	w := 0.0
	if r.WeightKg != nil {
		w = *r.WeightKg
	}
	return strings.EqualFold(r.Cleaned, "clean") &&
		strings.EqualFold(r.Status, "empty") &&
		w == 0
}

func getBaseline(ctx context.Context, db *pgxpool.Pool) (*time.Time, error) {
	var t sql.NullTime
	err := db.QueryRow(ctx, `SELECT ts FROM ibc_meta WHERE key=$1`, metaKeyCleanHoldBaseline).Scan(&t)
	if err != nil {
		// kalau table belum ada / row belum ada, return nil tanpa error fatal
		return nil, nil
	}
	if !t.Valid {
		return nil, nil
	}
	tt := t.Time
	return &tt, nil
}

func setBaselineIfEmpty(ctx context.Context, db *pgxpool.Pool, ts time.Time) error {
	// upsert: hanya set kalau ts masih NULL
	_, err := db.Exec(ctx, `
INSERT INTO ibc_meta(key, ts)
VALUES ($1, $2)
ON CONFLICT (key) DO UPDATE
SET ts = COALESCE(ibc_meta.ts, EXCLUDED.ts),
    updated_at = now()
`, metaKeyCleanHoldBaseline, ts)
	return err
}

// Upsert 1 row dari watcher / pipeline internal API
func upsertCurrent(ctx context.Context, db *pgxpool.Pool, r TankRow) error {
	var (
		prevWeight       sql.NullFloat64
		prevFirstFill    sql.NullTime
		prevCleaned      sql.NullString
		prevLastCleanEnd sql.NullTime
	)

	// Ambil state sebelumnya
	_ = db.QueryRow(ctx, `
		SELECT weight_kg, first_fill_at, cleaned, last_clean_end_at
		  FROM ibc_usage_current
		 WHERE ibc_no = $1
	`, r.IBCNo).Scan(
		&prevWeight,
		&prevFirstFill,
		&prevCleaned,
		&prevLastCleanEnd,
	)

	// ============= PRIO 1: FIRST_FILL / EXP_DATE HANDLING =============
	curW := 0.0
	if r.WeightKg != nil {
		curW = *r.WeightKg
	}

	var firstFill *time.Time

	// Reset cycle jika empty + weight=0
	if strings.EqualFold(r.Status, "empty") && curW == 0 {
		firstFill = nil
	} else {
		// bawa nilai lama kalau ada
		if prevFirstFill.Valid {
			t := prevFirstFill.Time
			firstFill = &t
		}

		// start first_fill kalau weight 0 → >0 pada campaign
		if (curW > 0) &&
			(prevWeight.Valid && prevWeight.Float64 == 0) &&
			firstFill == nil &&
			isCampaign(r.ItemCode) {

			t := eventTime(r)
			firstFill = &t
		}
	}

	var exp *time.Time
	if firstFill != nil && isCampaign(r.ItemCode) {
		t := firstFill.Add(5 * 24 * time.Hour)
		exp = &t
	}

	// ============= PRIO 2: CLEAN HOLD TIME (GLOBAL BASELINE + DIRTY->CLEAN RESET) =============

	// 1) ambil baseline global (kalau ada)
	baseline, _ := getBaseline(ctx, db)

	// 2) kalau baseline belum ada, dan row ini memenuhi syarat patokan, set baseline SEKALI
	if baseline == nil && isReadyBaselineCandidate(r) {
		bt := eventTime(r)
		_ = setBaselineIfEmpty(ctx, db, bt)
		baseline = &bt
	}

	nowIsClean := strings.EqualFold(r.Cleaned, "clean")
	prevIsDirty := prevCleaned.Valid && strings.EqualFold(prevCleaned.String, "dirty")

	var lastCleanEnd *time.Time

	switch {
	// A) kalau sudah punya anchor sebelumnya, PERTAHANKAN (ini kunci supaya gak reset tiap refresh)
	case prevLastCleanEnd.Valid:
		t := prevLastCleanEnd.Time
		lastCleanEnd = &t

	// B) event utama: Dirty -> Clean => reset anchor (proxy wash selesai)
	case prevIsDirty && nowIsClean:
		t := eventTime(r)
		lastCleanEnd = &t

	// C) belum punya anchor -> pakai baseline global kalau ada (samain semua)
	case baseline != nil:
		lastCleanEnd = baseline

	// D) baseline belum ada -> biarin NULL dulu (UI akan '-' sampai baseline ketemu)
	default:
		lastCleanEnd = nil
	}

	// ============= PRIO 3: UPSERT KE TABLE =============
	_, err := db.Exec(ctx, `
	  INSERT INTO ibc_usage_current
	    (ibc_no, item_code, batch_no, weight_kg, cleaned, status,
	     first_fill_at, exp_date, last_clean_end_at, updated_at)
	  VALUES ($1, $2, $3, $4, $5, $6,
	          $7, $8, $9, now())
	  ON CONFLICT (ibc_no)
	  DO UPDATE SET
	    item_code         = EXCLUDED.item_code,
	    batch_no          = EXCLUDED.batch_no,
	    weight_kg         = EXCLUDED.weight_kg,
	    cleaned           = EXCLUDED.cleaned,
	    status            = EXCLUDED.status,
	    first_fill_at     = EXCLUDED.first_fill_at,
	    exp_date          = EXCLUDED.exp_date,
	    last_clean_end_at = EXCLUDED.last_clean_end_at,
	    updated_at        = now()
	`,
		r.IBCNo,
		r.ItemCode,
		r.BatchNo,
		r.WeightKg,
		r.Cleaned,
		r.Status,
		firstFill,
		exp,
		lastCleanEnd,
	)

	return err
}

func UpsertMany(ctx context.Context, db *pgxpool.Pool, rows []TankRow) error {
	tx, err := db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	for _, r := range rows {
		if err := upsertCurrent(ctx, db, r); err != nil {
			return err
		}
	}

	return tx.Commit(ctx)
}
