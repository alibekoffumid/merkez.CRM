-- Add role-level permissions matrix on profiles and per-staff overrides on staff
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS role_permissions JSONB DEFAULT '{}'::jsonb;

ALTER TABLE public.staff
  ADD COLUMN IF NOT EXISTS custom_permissions JSONB DEFAULT NULL;
