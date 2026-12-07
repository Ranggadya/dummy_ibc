-- deploy/db/005_master_products.sql
-- Migrasi: Master Data Produk, Dynamic Campaign, dan Alokasi Tangki oleh Supervisor

-- 1. TABEL MASTER PRODUK & FORMULA
CREATE TABLE IF NOT EXISTS public.master_products (
    id SERIAL PRIMARY KEY,
    bulk_code VARCHAR(50) NOT NULL,
    minor_code VARCHAR(50),
    product_name VARCHAR(150) NOT NULL,
    is_campaign BOOLEAN NOT NULL DEFAULT true,
    campaign_hold_hours INT NOT NULL DEFAULT 120,
    badge_color VARCHAR(10) NOT NULL DEFAULT '#62bcc8',
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by VARCHAR(50) DEFAULT 'system',
    updated_by VARCHAR(50) DEFAULT 'system',
    CONSTRAINT uq_master_products_bulk UNIQUE (bulk_code)
);

CREATE INDEX IF NOT EXISTS idx_master_products_active ON public.master_products(is_active);
CREATE INDEX IF NOT EXISTS idx_master_products_campaign ON public.master_products(is_campaign) WHERE is_active = true;

-- 2. SEEDING DATA PRODUK EKSISTING
INSERT INTO public.master_products 
    (bulk_code, minor_code, product_name, is_campaign, campaign_hold_hours, badge_color, created_by)
VALUES
    ('PEBJ3', 'XEBJ3', 'Produk Ruah PEBJ3 / Minor XEBJ3', true, 120, '#ffed00', 'migration_seed'),
    ('PEBJ4', 'XEBJ4', 'Produk Ruah PEBJ4 / Minor XEBJ4', true, 120, '#ffed00', 'migration_seed'),
    ('PBSJ1', 'XBSJ1', 'Produk Ruah PBSJ1 / Minor XBSJ1', true, 120, '#62bcc8', 'migration_seed'),
    ('PEGA2', 'XEGA2', 'Produk Ruah PEGA2 / Minor XEGA2', true, 120, '#cb6ce6', 'migration_seed'),
    ('PEMA2', 'XEMA2', 'Produk Ruah PEMA2 / Minor XEMA2', true, 120, '#87cb28', 'migration_seed'),
    ('PEMA3', 'XEMA3', 'Produk Ruah PEMA3 / Minor XEMA3', true, 120, '#87cb28', 'migration_seed'),
    ('PENT1', 'XENT1', 'Produk Ruah PENT1 / Minor XENT1', true, 120, '#ffff93', 'migration_seed'),
    ('PEOM1', 'XEOM1', 'Produk Ruah PEOM1 / Minor XEOM1', true, 120, '#ff9900', 'migration_seed'),
    ('PEGM1', 'XEGM1', 'Produk Ruah PEGM1 / Minor XEGM1', true, 120, '#ff08c9', 'migration_seed'),
    ('PEBK1', 'XEBK1', 'Produk Ruah PEBK1 / Minor XEBK1', true, 120, '#ff5400', 'migration_seed'),
    ('2AS006000J', NULL, 'Material Pendukung 2AS006', false, 0, '#dadee0', 'migration_seed'),
    ('2AC006000J', NULL, 'Material Pendukung 2AC006', false, 0, '#dadee0', 'migration_seed'),
    ('2AS012000',  NULL, 'Material Pendukung 2AS012', false, 0, '#dadee0', 'migration_seed')
ON CONFLICT (bulk_code) DO NOTHING;

-- 3. TABEL PENUGASAN / ALOKASI TANGKI OLEH SUPERVISOR
CREATE TABLE IF NOT EXISTS public.ibc_allocations (
    id SERIAL PRIMARY KEY,
    ibc_no VARCHAR(50) NOT NULL,
    target_product_code VARCHAR(50) NOT NULL,
    target_batch_no VARCHAR(50),
    assigned_by VARCHAR(50) NOT NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    notes TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'ALLOCATED', -- 'ALLOCATED', 'IN_PROCESS', 'COMPLETED', 'CANCELLED'
    cancelled_by VARCHAR(50),
    cancelled_at TIMESTAMPTZ,
    cancellation_reason TEXT,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ibc_allocations_ibc ON public.ibc_allocations(ibc_no);
CREATE INDEX IF NOT EXISTS idx_ibc_allocations_active ON public.ibc_allocations(status) WHERE status = 'ALLOCATED';

-- 4. KOLOM ALOKASI PADA TABEL REALTIME ibc_usage_current
ALTER TABLE public.ibc_usage_current
    ADD COLUMN IF NOT EXISTS allocated_product_code VARCHAR(50),
    ADD COLUMN IF NOT EXISTS allocated_batch_no VARCHAR(50),
    ADD COLUMN IF NOT EXISTS allocated_by VARCHAR(50),
    ADD COLUMN IF NOT EXISTS allocated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS allocation_notes TEXT;
