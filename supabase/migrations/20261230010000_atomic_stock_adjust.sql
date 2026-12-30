-- Atomic stock adjustment RPC to prevent read-modify-write race conditions
CREATE OR REPLACE FUNCTION public.adjust_product_stock(
  p_product_id UUID,
  p_delta NUMERIC
)
RETURNS NUMERIC
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_new_qty NUMERIC;
BEGIN
  UPDATE public.products
  SET stock_quantity = COALESCE(stock_quantity, 0) + COALESCE(p_delta, 0)
  WHERE id = p_product_id
    AND user_id = auth.uid()
  RETURNING stock_quantity INTO v_new_qty;

  RETURN v_new_qty;
END;
$$;

GRANT EXECUTE ON FUNCTION public.adjust_product_stock(UUID, NUMERIC) TO authenticated;
