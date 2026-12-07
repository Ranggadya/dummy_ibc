package repo

import (
	"context"
	"strings"

	"ibc_center/api/internal/model"

	"github.com/jackc/pgx/v5/pgxpool"
)

type ProductRepo struct {
	db *pgxpool.Pool
}

func NewProductRepo(db *pgxpool.Pool) *ProductRepo {
	return &ProductRepo{db: db}
}

// ListProducts mengambil daftar produk dengan filter hanya aktif atau semua
func (r *ProductRepo) ListProducts(ctx context.Context, onlyActive bool) ([]model.MasterProduct, error) {
	query := `
		SELECT id, bulk_code, minor_code, product_name, is_campaign, 
		       campaign_hold_hours, badge_color, description, is_active, 
		       created_at, updated_at, created_by, updated_by
		FROM master_products
	`
	if onlyActive {
		query += " WHERE is_active = true"
	}
	query += " ORDER BY is_active DESC, bulk_code ASC"

	rows, err := r.db.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]model.MasterProduct, 0)
	for rows.Next() {
		var p model.MasterProduct
		if err := rows.Scan(
			&p.ID, &p.BulkCode, &p.MinorCode, &p.ProductName, &p.IsCampaign,
			&p.CampaignHoldHours, &p.BadgeColor, &p.Description, &p.IsActive,
			&p.CreatedAt, &p.UpdatedAt, &p.CreatedBy, &p.UpdatedBy,
		); err != nil {
			return nil, err
		}
		items = append(items, p)
	}
	return items, rows.Err()
}

// GetByID mengambil satu data produk berdasarkan ID
func (r *ProductRepo) GetByID(ctx context.Context, id int64) (*model.MasterProduct, error) {
	row := r.db.QueryRow(ctx, `
		SELECT id, bulk_code, minor_code, product_name, is_campaign, 
		       campaign_hold_hours, badge_color, description, is_active, 
		       created_at, updated_at, created_by, updated_by
		FROM master_products
		WHERE id = $1
	`, id)

	var p model.MasterProduct
	if err := row.Scan(
		&p.ID, &p.BulkCode, &p.MinorCode, &p.ProductName, &p.IsCampaign,
		&p.CampaignHoldHours, &p.BadgeColor, &p.Description, &p.IsActive,
		&p.CreatedAt, &p.UpdatedAt, &p.CreatedBy, &p.UpdatedBy,
	); err != nil {
		return nil, err
	}
	return &p, nil
}

// GetByBulkCode mengambil satu data produk berdasarkan kode ruah
func (r *ProductRepo) GetByBulkCode(ctx context.Context, bulkCode string) (*model.MasterProduct, error) {
	row := r.db.QueryRow(ctx, `
		SELECT id, bulk_code, minor_code, product_name, is_campaign, 
		       campaign_hold_hours, badge_color, description, is_active, 
		       created_at, updated_at, created_by, updated_by
		FROM master_products
		WHERE UPPER(bulk_code) = UPPER($1)
	`, strings.TrimSpace(bulkCode))

	var p model.MasterProduct
	if err := row.Scan(
		&p.ID, &p.BulkCode, &p.MinorCode, &p.ProductName, &p.IsCampaign,
		&p.CampaignHoldHours, &p.BadgeColor, &p.Description, &p.IsActive,
		&p.CreatedAt, &p.UpdatedAt, &p.CreatedBy, &p.UpdatedBy,
	); err != nil {
		return nil, err
	}
	return &p, nil
}

// Create menyimpan produk baru ke database
func (r *ProductRepo) Create(ctx context.Context, p *model.MasterProduct, actor string) (*model.MasterProduct, error) {
	p.BulkCode = strings.ToUpper(strings.TrimSpace(p.BulkCode))
	if p.MinorCode != nil {
		mc := strings.ToUpper(strings.TrimSpace(*p.MinorCode))
		if mc != "" {
			p.MinorCode = &mc
		} else {
			p.MinorCode = nil
		}
	}
	if p.BadgeColor == "" {
		p.BadgeColor = "#62bcc8"
	}

	err := r.db.QueryRow(ctx, `
		INSERT INTO master_products 
			(bulk_code, minor_code, product_name, is_campaign, campaign_hold_hours, badge_color, description, is_active, created_by, updated_by)
		VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8, $8)
		RETURNING id, created_at, updated_at, is_active
	`, p.BulkCode, p.MinorCode, p.ProductName, p.IsCampaign, p.CampaignHoldHours, p.BadgeColor, p.Description, actor).
		Scan(&p.ID, &p.CreatedAt, &p.UpdatedAt, &p.IsActive)

	return p, err
}

// Update mengubah parameter produk eksisting
func (r *ProductRepo) Update(ctx context.Context, p *model.MasterProduct, actor string) error {
	p.BulkCode = strings.ToUpper(strings.TrimSpace(p.BulkCode))
	if p.MinorCode != nil {
		mc := strings.ToUpper(strings.TrimSpace(*p.MinorCode))
		if mc != "" {
			p.MinorCode = &mc
		} else {
			p.MinorCode = nil
		}
	}

	_, err := r.db.Exec(ctx, `
		UPDATE master_products
		SET bulk_code = $1,
		    minor_code = $2,
		    product_name = $3,
		    is_campaign = $4,
		    campaign_hold_hours = $5,
		    badge_color = $6,
		    description = $7,
		    updated_at = NOW(),
		    updated_by = $8
		WHERE id = $9
	`, p.BulkCode, p.MinorCode, p.ProductName, p.IsCampaign, p.CampaignHoldHours, p.BadgeColor, p.Description, actor, p.ID)
	return err
}

// SetStatus mengubah status aktif/discontinue (soft delete)
func (r *ProductRepo) SetStatus(ctx context.Context, id int64, isActive bool, actor string) error {
	_, err := r.db.Exec(ctx, `
		UPDATE master_products
		SET is_active = $1, updated_at = NOW(), updated_by = $2
		WHERE id = $3
	`, isActive, actor, id)
	return err
}

// GetActiveCampaignCodes mengambil set kode campaign yang sedang aktif (ruah & minor)
func (r *ProductRepo) GetActiveCampaignCodes(ctx context.Context) (map[string]bool, error) {
	rows, err := r.db.Query(ctx, `
		SELECT UPPER(bulk_code) FROM master_products WHERE is_campaign = true AND is_active = true
		UNION
		SELECT UPPER(minor_code) FROM master_products WHERE is_campaign = true AND is_active = true AND minor_code IS NOT NULL
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make(map[string]bool)
	for rows.Next() {
		var code string
		if err := rows.Scan(&code); err == nil && code != "" {
			res[code] = true
		}
	}
	return res, rows.Err()
}
