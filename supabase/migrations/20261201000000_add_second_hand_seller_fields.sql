-- Migration: Add second-hand seller details (name, phone, FIN code) to products
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS seller_name TEXT,
  ADD COLUMN IF NOT EXISTS seller_phone TEXT,
  ADD COLUMN IF NOT EXISTS seller_fin TEXT;
