-- Sync product names and barcodes across all warehouses of the same user
-- 1. Function & Trigger: whenever a product's name or barcode is updated in any branch,
--    automatically propagate the new name and barcode to matching products in all other branches.

CREATE OR REPLACE FUNCTION public.sync_product_identity_across_warehouses()
RETURNS TRIGGER AS $$
DECLARE
  v_old_bc TEXT := NULLIF(BTRIM(OLD.barcode), '');
  v_new_bc TEXT := NULLIF(BTRIM(NEW.barcode), '');
  v_old_name TEXT := NULLIF(BTRIM(OLD.name), '');
BEGIN
  IF current_setting('app.syncing_product_identity', true) = 'true' THEN
    RETURN NEW;
  END IF;

  IF COALESCE(NEW.is_deleted, false) = true THEN
    RETURN NEW;
  END IF;

  IF (NEW.name IS NOT DISTINCT FROM OLD.name) AND (v_new_bc IS NOT DISTINCT FROM v_old_bc) THEN
    RETURN NEW;
  END IF;

  PERFORM set_config('app.syncing_product_identity', 'true', true);

  UPDATE public.products AS target
  SET
    name = NEW.name,
    barcode = COALESCE(v_new_bc, target.barcode)
  WHERE target.user_id = NEW.user_id
    AND target.id <> NEW.id
    AND target.warehouse_id IS DISTINCT FROM NEW.warehouse_id
    AND COALESCE(target.is_deleted, false) = false
    AND (
      (v_old_bc IS NOT NULL AND BTRIM(target.barcode) = v_old_bc)
      OR (v_old_bc IS NULL AND v_new_bc IS NOT NULL AND BTRIM(target.barcode) = v_new_bc)
      OR (v_old_bc IS NULL AND v_new_bc IS NULL AND v_old_name IS NOT NULL AND LOWER(BTRIM(target.name)) = LOWER(v_old_name))
    )
    AND (
      target.name IS DISTINCT FROM NEW.name
      OR (v_new_bc IS NOT NULL AND BTRIM(target.barcode) IS DISTINCT FROM v_new_bc)
    );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_sync_product_identity_across_warehouses ON public.products;
CREATE TRIGGER trg_sync_product_identity_across_warehouses
  AFTER UPDATE OF name, barcode ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_product_identity_across_warehouses();
