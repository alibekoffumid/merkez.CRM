/**
 * openingCashService.js
 * Stores and reads daily cash register opening balance (cash-only) per user, warehouse, and date.
 * Uses `daily_cash_balances` as primary storage with a transparent fallback to `business_expenses`
 * (category = '__OPENING_CASH__') so the feature works immediately even before migration runs.
 */

export const OPENING_CASH_FALLBACK_CATEGORY = '__OPENING_CASH__';

const isMissingTableError = (err) => {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('daily_cash_balances') && (msg.includes('does not exist') || msg.includes('schema cache') || msg.includes('not found'))
  );
};

export const getLocalDateStr = (d = new Date()) => {
  const dt = d instanceof Date ? d : new Date(d);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const parseFallbackBy = (desc = '') => {
  const m = String(desc).match(/\[By:\s*([^\]]+)\]/i);
  return m ? m[1].trim() : null;
};

const matchesWarehouseTag = (desc = '', warehouseId) => {
  const m = String(desc).match(/\[WH:\s*([^\]]+)\]/i);
  if (!warehouseId) return true;
  if (!m) return true;
  return m[1].trim() === String(warehouseId);
};

export async function getOpeningCash(supabase, userId, warehouseId, dateStr = getLocalDateStr()) {
  if (!supabase || !userId || !dateStr) {
    return { opening_cash: 0, updated_by: null, updated_at: null, is_set: false };
  }

  try {
    let query = supabase
      .from('daily_cash_balances')
      .select('id, opening_cash, updated_by, updated_at, warehouse_id')
      .eq('user_id', userId)
      .eq('shift_date', dateStr);

    if (warehouseId) {
      query = query.eq('warehouse_id', warehouseId);
    } else {
      query = query.is('warehouse_id', null);
    }

    const { data, error } = await query.maybeSingle();

    if (!error) {
      if (!data) {
        return { opening_cash: 0, updated_by: null, updated_at: null, is_set: false };
      }
      return {
        id: data.id,
        opening_cash: Number(data.opening_cash || 0),
        updated_by: data.updated_by || null,
        updated_at: data.updated_at || null,
        is_set: true
      };
    }

    if (!isMissingTableError(error)) {
      console.warn('getOpeningCash query warning:', error.message);
      return { opening_cash: 0, updated_by: null, updated_at: null, is_set: false };
    }
  } catch (e) {
    console.warn('getOpeningCash exception:', e);
  }

  // Fallback: read from business_expenses sentinel rows
  try {
    const { data: fbRows, error: fbErr } = await supabase
      .from('business_expenses')
      .select('id, amount, description, created_at, expense_date')
      .eq('user_id', userId)
      .eq('category', OPENING_CASH_FALLBACK_CATEGORY)
      .eq('expense_date', dateStr)
      .order('created_at', { ascending: false });

    if (!fbErr && fbRows && fbRows.length > 0) {
      const matched = fbRows.find(r => matchesWarehouseTag(r.description, warehouseId));
      if (matched) {
        return {
          id: matched.id,
          opening_cash: Number(matched.amount || 0),
          updated_by: parseFallbackBy(matched.description),
          updated_at: matched.created_at || null,
          is_set: true
        };
      }
    }
  } catch (fbCatch) {
    console.warn('getOpeningCash fallback error:', fbCatch);
  }

  return { opening_cash: 0, updated_by: null, updated_at: null, is_set: false };
}

export async function saveOpeningCash(supabase, { userId, warehouseId, dateStr = getLocalDateStr(), amount, staffName }) {
  const numAmount = Math.max(0, Number(parseFloat(amount) || 0));
  const cleanStaff = String(staffName || 'Kassir').trim();
  const nowIso = new Date().toISOString();

  // 1. Try primary table `daily_cash_balances`
  try {
    let existingQuery = supabase
      .from('daily_cash_balances')
      .select('id')
      .eq('user_id', userId)
      .eq('shift_date', dateStr);

    if (warehouseId) {
      existingQuery = existingQuery.eq('warehouse_id', warehouseId);
    } else {
      existingQuery = existingQuery.is('warehouse_id', null);
    }

    const { data: existing, error: selErr } = await existingQuery.maybeSingle();

    if (!selErr) {
      if (existing?.id) {
        const { data: updated, error: updErr } = await supabase
          .from('daily_cash_balances')
          .update({
            opening_cash: numAmount,
            updated_by: cleanStaff,
            updated_at: nowIso
          })
          .eq('id', existing.id)
          .select()
          .single();

        if (updErr) throw updErr;
        return {
          id: updated.id,
          opening_cash: Number(updated.opening_cash || 0),
          updated_by: updated.updated_by || cleanStaff,
          updated_at: updated.updated_at || nowIso,
          is_set: true
        };
      }

      const { data: inserted, error: insErr } = await supabase
        .from('daily_cash_balances')
        .insert([{
          user_id: userId,
          warehouse_id: warehouseId || null,
          shift_date: dateStr,
          opening_cash: numAmount,
          updated_by: cleanStaff,
          updated_at: nowIso
        }])
        .select()
        .single();

      if (insErr) throw insErr;
      return {
        id: inserted.id,
        opening_cash: Number(inserted.opening_cash || 0),
        updated_by: inserted.updated_by || cleanStaff,
        updated_at: inserted.updated_at || nowIso,
        is_set: true
      };
    }

    if (!isMissingTableError(selErr)) {
      throw selErr;
    }
  } catch (err) {
    if (!isMissingTableError(err)) {
      throw err;
    }
  }

  // 2. Fallback: store inside `business_expenses` with category = '__OPENING_CASH__'
  const whTag = warehouseId || 'default';
  const desc = `[WH:${whTag}] [By:${cleanStaff}] Səhər kassa açılış qalığı`;

  const { data: fbRows, error: fbSelErr } = await supabase
    .from('business_expenses')
    .select('id, description')
    .eq('user_id', userId)
    .eq('category', OPENING_CASH_FALLBACK_CATEGORY)
    .eq('expense_date', dateStr);

  if (fbSelErr) throw fbSelErr;

  const existingFb = (fbRows || []).find(r => matchesWarehouseTag(r.description, warehouseId));
  if (existingFb?.id) {
    const { data: updFb, error: updFbErr } = await supabase
      .from('business_expenses')
      .update({
        amount: numAmount,
        description: desc
      })
      .eq('id', existingFb.id)
      .select()
      .single();
    if (updFbErr) throw updFbErr;
    return {
      id: updFb.id,
      opening_cash: Number(updFb.amount || 0),
      updated_by: cleanStaff,
      updated_at: nowIso,
      is_set: true
    };
  }

  const { data: insFb, error: insFbErr } = await supabase
    .from('business_expenses')
    .insert([{
      user_id: userId,
      category: OPENING_CASH_FALLBACK_CATEGORY,
      description: desc,
      amount: numAmount,
      expense_date: dateStr
    }])
    .select()
    .single();

  if (insFbErr) throw insFbErr;

  return {
    id: insFb.id,
    opening_cash: Number(insFb.amount || 0),
    updated_by: cleanStaff,
    updated_at: nowIso,
    is_set: true
  };
}

