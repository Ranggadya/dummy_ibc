-- Penambahan kolom prev_item_code
ALTER TABLE public.ibc_usage_current
  ADD COLUMN IF NOT EXISTS prev_item_code TEXT;
