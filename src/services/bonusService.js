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
  const todayDate = new Date().toISOString().slice(0, 10);
  const rows = [];
  let totalAccrued = 0;

  for (const it of bonusItems) {
    const pct = Number(it.bonusPercent || 0);
    const netTotal = Number(it.netTotal || 0);
    const bonusAmount = Number(((netTotal * pct) / 100).toFixed(2));
    if (bonusAmount <= 0) continue;

    totalAccrued += bonusAmount;
    const desc = `Məhsul bonusu: ${it.productName || 'Məhsul'} (x${it.quantity || 1}, ${pct}%)${saleTag}`;
    rows.push({
      txRow: {
        staff_id: resolvedStaffId,
        user_id: userId,
        type: 'bonus',
        amount: bonusAmount,
        description: desc,
      },
      pbRow: {
        user_id: userId,
        staff_id: resolvedStaffId,
        type: 'bonus',
        amount: bonusAmount,
        reason: desc,
        event_date: todayDate,
        synced_to_salary: true,
      },
    });
  }

  if (rows.length === 0) return { accrued: 0 };

  try {
    const { data: insertedTx, error } = await supabase
      .from('staff_transactions')
      .insert(rows.map((r) => r.txRow))
      .select('id');
    if (error) {
      console.warn('Product bonus insert error:', error);
      return { accrued: 0, error };
    }

    // Also record in staff_penalties_bonuses (or profiles.__staff_penalties_bonuses fallback) so Analiz / KPI & Cərimə və Bonuslar reflect it
    const pbPayload = rows.map((r, idx) => ({
      ...r.pbRow,
      salary_transaction_id: insertedTx?.[idx]?.id || null,
    }));
    const { error: pbErr } = await supabase.from('staff_penalties_bonuses').insert(pbPayload);
    if (pbErr) {
      const msg = String(pbErr.message || '').toLowerCase();
      const isMissingTbl =
        String(pbErr.code || '') === '42P01' ||
        String(pbErr.code || '') === 'PGRST205' ||
        pbErr.status === 404 ||
        msg.includes('does not exist') ||
        msg.includes('could not find the table');

      if (isMissingTbl) {
        try {
          const { data: profRow } = await supabase
            .from('profiles')
            .select('role_permissions')
            .eq('id', userId)
            .maybeSingle();
          const currentPerms =
            profRow?.role_permissions && typeof profRow.role_permissions === 'object'
              ? profRow.role_permissions
              : {};
          const existingList = Array.isArray(currentPerms.__staff_penalties_bonuses)
            ? currentPerms.__staff_penalties_bonuses
            : [];
          const fallbackItems = pbPayload.map((item, i) => ({
            ...item,
            id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
            created_at: new Date().toISOString(),
          }));
          await supabase
            .from('profiles')
            .update({
              role_permissions: {
                ...currentPerms,
                __staff_penalties_bonuses: [...fallbackItems, ...existingList],
              },
            })
            .eq('id', userId);
        } catch (fbErr) {
          console.warn('profiles.__staff_penalties_bonuses fallback warning:', fbErr);
        }
      } else {
        console.warn('staff_penalties_bonuses bonus sync warning:', pbErr);
      }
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
    await Promise.all([
      supabase
        .from('staff_transactions')
        .delete()
        .eq('user_id', userId)
        .eq('type', 'bonus')
        .ilike('description', `%[SaleID:${saleId}]%`),
      supabase
        .from('staff_penalties_bonuses')
        .delete()
        .eq('user_id', userId)
        .eq('type', 'bonus')
        .ilike('reason', `%[SaleID:${saleId}]%`),
    ]);
  } catch (err) {
    console.warn('Failed to reverse product bonuses for sale:', saleId, err);
  }
}
