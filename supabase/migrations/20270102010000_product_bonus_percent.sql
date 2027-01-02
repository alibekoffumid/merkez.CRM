-- Add per-product staff bonus percentage column
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS bonus_percent NUMERIC DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_products_bonus_percent
  ON public.products (user_id, warehouse_id)
  WHERE bonus_percent > 0;
