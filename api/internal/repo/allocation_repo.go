package repo

import (
	"context"
	"strings"

	"ibc_center/api/internal/model"

	"github.com/jackc/pgx/v5/pgxpool"
)

type AllocationRepo struct {
	db *pgxpool.Pool
}

func NewAllocationRepo(db *pgxpool.Pool) *AllocationRepo {
	return &AllocationRepo{db: db}
}

// Assign menugaskan produk ke tangki IBC dan menyinkronkan ke ibc_usage_current
func (r *AllocationRepo) Assign(ctx context.Context, ibcNo, productCode string, batchNo, notes *string, actor string) (*model.IBCAllocation, error) {
	ibcNo = strings.TrimSpace(ibcNo)
	productCode = strings.ToUpper(strings.TrimSpace(productCode))

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	// 1. Batalkan alokasi aktif sebelumnya pada tangki ini jika ada
	_, err = tx.Exec(ctx, `
		UPDATE ibc_allocations
		SET status = 'CANCELLED',
		    cancelled_by = 'system_reassigned',
		    cancelled_at = NOW(),
		    cancellation_reason = 'Reassigned by supervisor to new product'
		WHERE ibc_no = $1 AND status = 'ALLOCATED'
	`, ibcNo)
	if err != nil {
		return nil, err
	}

	// 2. Insert record penugasan baru
	var alloc model.IBCAllocation
	err = tx.QueryRow(ctx, `
		INSERT INTO ibc_allocations 
			(ibc_no, target_product_code, target_batch_no, assigned_by, notes, status, assigned_at)
		VALUES ($1, $2, $3, $4, $5, 'ALLOCATED', NOW())
		RETURNING id, ibc_no, target_product_code, target_batch_no, assigned_by, assigned_at, notes, status, created_at, updated_at
	`, ibcNo, productCode, batchNo, actor, notes).Scan(
		&alloc.ID, &alloc.IBCNo, &alloc.TargetProductCode, &alloc.TargetBatchNo,
		&alloc.AssignedBy, &alloc.AssignedAt, &alloc.Notes, &alloc.Status,
		&alloc.CreatedAt, &alloc.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}

	// 3. Sinkronisasi kolom alokasi pada ibc_usage_current untuk respon cepat di UI
	_, err = tx.Exec(ctx, `
		UPDATE ibc_usage_current
		SET allocated_product_code = $1,
		    allocated_batch_no = $2,
		    allocated_by = $3,
		    allocated_at = $4,
		    allocation_notes = $5
		WHERE ibc_no = $6
	`, alloc.TargetProductCode, alloc.TargetBatchNo, alloc.AssignedBy, alloc.AssignedAt, alloc.Notes, ibcNo)
	if err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &alloc, nil
}

// Unassign membatalkan penugasan tangki dengan alasan tertulis
func (r *AllocationRepo) Unassign(ctx context.Context, ibcNo string, reason string, actor string) error {
	ibcNo = strings.TrimSpace(ibcNo)

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	_, err = tx.Exec(ctx, `
		UPDATE ibc_allocations
		SET status = 'CANCELLED',
		    cancelled_by = $1,
		    cancelled_at = NOW(),
		    cancellation_reason = $2,
		    updated_at = NOW()
		WHERE ibc_no = $3 AND status = 'ALLOCATED'
	`, actor, reason, ibcNo)
	if err != nil {
		return err
	}

	_, err = tx.Exec(ctx, `
		UPDATE ibc_usage_current
		SET allocated_product_code = NULL,
		    allocated_batch_no = NULL,
		    allocated_by = NULL,
		    allocated_at = NULL,
		    allocation_notes = NULL
		WHERE ibc_no = $1
	`, ibcNo)
	if err != nil {
		return err
	}

	return tx.Commit(ctx)
}

// GetActiveByIBC mengambil alokasi aktif untuk tangki tertentu
func (r *AllocationRepo) GetActiveByIBC(ctx context.Context, ibcNo string) (*model.IBCAllocation, error) {
	row := r.db.QueryRow(ctx, `
		SELECT a.id, a.ibc_no, a.target_product_code, a.target_batch_no, 
		       a.assigned_by, a.assigned_at, a.notes, a.status, 
		       COALESCE(mp.badge_color, '#62bcc8') AS badge_color,
		       COALESCE(mp.product_name, '') AS product_name
		FROM ibc_allocations a
		LEFT JOIN master_products mp ON mp.bulk_code = a.target_product_code
		WHERE a.ibc_no = $1 AND a.status = 'ALLOCATED'
		ORDER BY a.assigned_at DESC
		LIMIT 1
	`, strings.TrimSpace(ibcNo))

	var alloc model.IBCAllocation
	if err := row.Scan(
		&alloc.ID, &alloc.IBCNo, &alloc.TargetProductCode, &alloc.TargetBatchNo,
		&alloc.AssignedBy, &alloc.AssignedAt, &alloc.Notes, &alloc.Status,
		&alloc.BadgeColor, &alloc.ProductName,
	); err != nil {
		return nil, err
	}
	return &alloc, nil
}

// ListAllocations mengambil daftar alokasi terbaru
func (r *AllocationRepo) ListAllocations(ctx context.Context, status string, limit int) ([]model.IBCAllocation, error) {
	if limit <= 0 {
		limit = 100
	}

	query := `
		SELECT a.id, a.ibc_no, a.target_product_code, a.target_batch_no, 
		       a.assigned_by, a.assigned_at, a.notes, a.status,
		       a.cancelled_by, a.cancelled_at, a.cancellation_reason, a.completed_at,
		       a.created_at, a.updated_at,
		       COALESCE(mp.badge_color, '#62bcc8') AS badge_color,
		       COALESCE(mp.product_name, '') AS product_name
		FROM ibc_allocations a
		LEFT JOIN master_products mp ON mp.bulk_code = a.target_product_code
	`
	var rowsArgs []any
	if status != "" {
		query += " WHERE a.status = $1 ORDER BY a.assigned_at DESC LIMIT $2"
		rowsArgs = append(rowsArgs, status, limit)
	} else {
		query += " ORDER BY a.assigned_at DESC LIMIT $1"
		rowsArgs = append(rowsArgs, limit)
	}

	rows, err := r.db.Query(ctx, query, rowsArgs...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]model.IBCAllocation, 0)
	for rows.Next() {
		var a model.IBCAllocation
		if err := rows.Scan(
			&a.ID, &a.IBCNo, &a.TargetProductCode, &a.TargetBatchNo,
			&a.AssignedBy, &a.AssignedAt, &a.Notes, &a.Status,
			&a.CancelledBy, &a.CancelledAt, &a.CancellationReason, &a.CompletedAt,
			&a.CreatedAt, &a.UpdatedAt,
			&a.BadgeColor, &a.ProductName,
		); err != nil {
			return nil, err
		}
		items = append(items, a)
	}
	return items, rows.Err()
}

// CompleteAllocationIfFilled menandai alokasi selesai saat tangki terbukti terisi bahan di lapangan
func (r *AllocationRepo) CompleteAllocationIfFilled(ctx context.Context, ibcNo string) error {
	_, err := r.db.Exec(ctx, `
		UPDATE ibc_allocations
		SET status = 'COMPLETED', completed_at = NOW(), updated_at = NOW()
		WHERE ibc_no = $1 AND status = 'ALLOCATED';

		UPDATE ibc_usage_current
		SET allocated_product_code = NULL,
		    allocated_batch_no = NULL,
		    allocated_by = NULL,
		    allocated_at = NULL,
		    allocation_notes = NULL
		WHERE ibc_no = $1;
	`, strings.TrimSpace(ibcNo))
	return err
}
