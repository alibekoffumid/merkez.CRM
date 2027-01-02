/**
 * Product-level staff bonus calculation and accrual service.
 */

export async function resolveSellerStaffId(supabase, userId, { staffId = null, sellerName = '' } = {}) {
  if (staffId) return staffId;
  const cleanName = String(sellerName || '').trim().toLowerCase();
  if (!supabase || !userId || !cleanName) return null;

  try {
    const { data } = await supabase
      .from('staff')
      .select('id, name')
      .eq('user_id', userId);

    if (!Array.isArray(data)) return null;
    const exact = data.find((s) => String(s.name || '').trim().toLowerCase() === cleanName);
    return exact?.id || null;
  } catch {
    return null;
  }
}

/**
 * Accrues staff_transactions (type = 'bonus') for sold items that have bonus_percent > 0.
 * Bonus is calculated on the actual net item revenue (after discounts, excluding bank credit markup & gifts).
 */
export async function accrueProductBonuses(
  supabase,
  {
    userId,
    staffId = null,
    sellerName = '',
    saleId = null,
    items = [],
  } = {}
) {
  if (!supabase || !userId || !Array.isArray(items) || items.length === 0) return { accrued: 0 };

  const bonusItems = items.filter(
    (it) => !it.isGift && Number(it.bonusPercent || 0) > 0 && Number(it.netTotal || 0) > 0
  );
  if (bonusItems.length === 0) return { accrued: 0 };

  const resolvedStaffId = await resolveSellerStaffId(supabase, userId, { staffId, sellerName });
  if (!resolvedStaffId) return { accrued: 0 };

  const saleTag = saleId ? ` [SaleID:${saleId}]` : '';
  const rows = [];
  let totalAccrued = 0;

  for (const it of bonusItems) {
    const pct = Number(it.bonusPercent || 0);
    const netTotal = Number(it.netTotal || 0);
    const bonusAmount = Number(((netTotal * pct) / 100).toFixed(2));
    if (bonusAmount <= 0) continue;

    totalAccrued += bonusAmount;
    rows.push({
      staff_id: resolvedStaffId,
      user_id: userId,
      type: 'bonus',
      amount: bonusAmount,
      description: `Məhsul bonusu: ${it.productName || 'Məhsul'} (x${it.quantity || 1}, ${pct}%)${saleTag}`,
    });
  }

  if (rows.length === 0) return { accrued: 0 };

  try {
    const { error } = await supabase.from('staff_transactions').insert(rows);
    if (error) {
      console.warn('Product bonus insert error:', error);
      return { accrued: 0, error };
    }
    return { accrued: Number(totalAccrued.toFixed(2)), count: rows.length };
  } catch (err) {
    console.warn('Product bonus accrual exception:', err);
    return { accrued: 0, error: err };
  }
}

export async function reverseProductBonusesForSale(supabase, userId, saleId) {
  if (!supabase || !userId || !saleId) return;
  try {
    await supabase
      .from('staff_transactions')
      .delete()
      .eq('user_id', userId)
      .eq('type', 'bonus')
      .ilike('description', `%[SaleID:${saleId}]%`);
  } catch (err) {
    console.warn('Failed to reverse product bonuses for sale:', saleId, err);
  }
}
