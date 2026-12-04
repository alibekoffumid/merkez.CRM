import { supabase } from '../config/supabase';
import { productService, getActiveUserId } from './productService';

export const OPENING_CASH_FALLBACK_CATEGORY = '__OPENING_CASH__';

export interface OpeningCashRecord {
  id?: string;
  opening_cash: number;
  updated_by: string | null;
  updated_at: string | null;
  is_set: boolean;
}

export function getLocalDateStr(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isMissingTableError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    (msg.includes('daily_cash_balances') &&
      (msg.includes('does not exist') || msg.includes('schema cache') || msg.includes('not found')))
  );
}

function parseFallbackBy(desc: string = ''): string | null {
  const m = String(desc).match(/\[By:\s*([^\]]+)\]/i);
  return m ? m[1].trim() : null;
}

function matchesWarehouseTag(desc: string = '', warehouseId?: string | null): boolean {
  const m = String(desc).match(/\[WH:\s*([^\]]+)\]/i);
  if (!warehouseId) {
    return m ? m[1].trim() === 'default' : true;
  }
  return m ? m[1].trim() === String(warehouseId) : false;
}

export const openingCashService = {
  async getOpeningCash(
    warehouseId?: string | null,
    dateStr: string = getLocalDateStr()
  ): Promise<OpeningCashRecord> {
    const userId = await getActiveUserId();
    if (!userId) return { opening_cash: 0, updated_by: null, updated_at: null, is_set: false };

    const targetWhId = warehouseId || (await productService.getActiveWarehouseId());

    try {
      let query = supabase
        .from('daily_cash_balances')
        .select('id, opening_cash, updated_by, updated_at, warehouse_id')
        .eq('user_id', userId)
        .eq('shift_date', dateStr);

      if (targetWhId) {
        query = query.eq('warehouse_id', targetWhId);
      } else {
        query = query.is('warehouse_id', null);
      }

      const { data: rows, error } = await query.limit(1);
      const data = rows?.[0] || null;

      if (!error) {
        if (!data) {
          return { opening_cash: 0, updated_by: null, updated_at: null, is_set: false };
        }
        return {
          id: data.id,
          opening_cash: Number(data.opening_cash || 0),
          updated_by: data.updated_by || null,
          updated_at: data.updated_at || null,
          is_set: true,
        };
      }

      if (!isMissingTableError(error)) {
        console.warn('Mobile getOpeningCash warning:', error.message);
        return { opening_cash: 0, updated_by: null, updated_at: null, is_set: false };
      }
    } catch (e) {
      console.warn('Mobile getOpeningCash error:', e);
    }

    // Fallback to business_expenses sentinel row
    try {
      const { data: fbRows, error: fbErr } = await supabase
        .from('business_expenses')
        .select('id, amount, description, created_at, expense_date')
        .eq('user_id', userId)
        .eq('category', OPENING_CASH_FALLBACK_CATEGORY)
        .eq('expense_date', dateStr)
        .order('created_at', { ascending: false });

      if (!fbErr && fbRows && fbRows.length > 0) {
        const matched = fbRows.find((r) => matchesWarehouseTag(r.description, targetWhId));
        if (matched) {
          return {
            id: matched.id,
            opening_cash: Number(matched.amount || 0),
            updated_by: parseFallbackBy(matched.description),
            updated_at: matched.created_at || null,
            is_set: true,
          };
        }
      }
    } catch (fbCatch) {
      console.warn('Mobile getOpeningCash fallback error:', fbCatch);
    }

    return { opening_cash: 0, updated_by: null, updated_at: null, is_set: false };
  },

  async saveOpeningCash({
    warehouseId,
    dateStr = getLocalDateStr(),
    amount,
    staffName,
  }: {
    warehouseId?: string | null;
    dateStr?: string;
    amount: number | string;
    staffName?: string;
  }): Promise<OpeningCashRecord> {
    const userId = await getActiveUserId();
    if (!userId) throw new Error('İstifadəçi sessiyası tapılmadı');

    const targetWhId = warehouseId || (await productService.getActiveWarehouseId());
    const numAmount = Math.max(0, Number(parseFloat(String(amount).replace(',', '.')) || 0));
    const cleanStaff = String(staffName || 'Kassir').trim();
    const nowIso = new Date().toISOString();

    try {
      let existingQuery = supabase
        .from('daily_cash_balances')
        .select('id')
        .eq('user_id', userId)
        .eq('shift_date', dateStr);

      if (targetWhId) {
        existingQuery = existingQuery.eq('warehouse_id', targetWhId);
      } else {
        existingQuery = existingQuery.is('warehouse_id', null);
      }

      const { data: existingRows, error: selErr } = await existingQuery.limit(1);
      const existing = existingRows?.[0] || null;

      if (!selErr) {
        if (existing?.id) {
          const { data: updated, error: updErr } = await supabase
            .from('daily_cash_balances')
            .update({
              opening_cash: numAmount,
              updated_by: cleanStaff,
              updated_at: nowIso,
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
            is_set: true,
          };
        }

        const { data: inserted, error: insErr } = await supabase
          .from('daily_cash_balances')
          .insert([
            {
              user_id: userId,
              warehouse_id: targetWhId || null,
              shift_date: dateStr,
              opening_cash: numAmount,
              updated_by: cleanStaff,
              updated_at: nowIso,
            },
          ])
          .select()
          .single();

        if (insErr) throw insErr;
        return {
          id: inserted.id,
          opening_cash: Number(inserted.opening_cash || 0),
          updated_by: inserted.updated_by || cleanStaff,
          updated_at: inserted.updated_at || nowIso,
          is_set: true,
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

    // Fallback: store inside business_expenses
    const whTag = targetWhId || 'default';
    const desc = `[WH:${whTag}] [By:${cleanStaff}] Səhər kassa açılış qalığı`;

    const { data: fbRows, error: fbSelErr } = await supabase
      .from('business_expenses')
      .select('id, description')
      .eq('user_id', userId)
      .eq('category', OPENING_CASH_FALLBACK_CATEGORY)
      .eq('expense_date', dateStr);

    if (fbSelErr) throw fbSelErr;

    const existingFb = (fbRows || []).find((r) => matchesWarehouseTag(r.description, targetWhId));
    if (existingFb?.id) {
      const { data: updFb, error: updFbErr } = await supabase
        .from('business_expenses')
        .update({
          amount: numAmount,
          description: desc,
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
        is_set: true,
      };
    }

    const { data: insFb, error: insFbErr } = await supabase
      .from('business_expenses')
      .insert([
        {
          user_id: userId,
          category: OPENING_CASH_FALLBACK_CATEGORY,
          description: desc,
          amount: numAmount,
          expense_date: dateStr,
        },
      ])
      .select()
      .single();

    if (insFbErr) throw insFbErr;

    return {
      id: insFb.id,
      opening_cash: Number(insFb.amount || 0),
      updated_by: cleanStaff,
      updated_at: nowIso,
      is_set: true,
    };
  },
};
