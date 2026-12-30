/**
 * Atomic product stock adjustment helper.
 * Uses Supabase RPC `adjust_product_stock` to avoid concurrent read-modify-write race conditions,
 * falling back to a fresh DB read + update only if the RPC has not been migrated yet.
 */
export async function adjustProductStockAtomic(supabase, productId, delta) {
  if (!supabase || !productId || !Number.isFinite(Number(delta))) return { error: null };
  const numericDelta = Number(delta);

  const { data, error } = await supabase.rpc('adjust_product_stock', {
    p_product_id: productId,
    p_delta: numericDelta,
  });

  if (!error) {
    return { data, error: null };
  }

  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  const isMissingRpc =
    code === '42883' ||
    code === 'PGRST202' ||
    error.status === 404 ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist');

  if (!isMissingRpc) {
    return { data: null, error };
  }

  // Fallback: always read fresh stock_quantity from DB (never stale UI state)
  const { data: prodRow, error: readErr } = await supabase
    .from('products')
    .select('stock_quantity')
    .eq('id', productId)
    .maybeSingle();

  if (readErr) return { data: null, error: readErr };

  const currentQty = Number(prodRow?.stock_quantity || 0);
  const nextQty = currentQty + numericDelta;

  const { error: updErr } = await supabase
    .from('products')
    .update({ stock_quantity: nextQty })
    .eq('id', productId);

  return { data: nextQty, error: updErr || null };
}
