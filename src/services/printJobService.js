/**
 * printJobService.js
 * Service for creating and queuing warehouse order / assembly sheet print jobs in Supabase.
 * The warehouse laptop in another network picks up 'pending' jobs and prints them on the thermal printer.
 */

import { supabase } from '../supabaseClient';

const MAX_LINE_WIDTH = 32;

const normAzText = (str = '') =>
  String(str || '')
    .replace(/İ/g, 'i')
    .replace(/\u0307/g, '')
    .toLowerCase()
    .replace(/ə/g, 'e')
    .replace(/ğ/g, 'g')
    .replace(/ş/g, 's')
    .replace(/ç/g, 'c')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ı/g, 'i')
    .trim();

/**
 * Returns true for central/direct warehouse points (e.g. "Anbar Əhmədli")
 * whose sales must NOT generate branch assembly sheets in `print_jobs`.
 * Store branches ("DÜKKAN - ƏHMƏDLİ", "DÜKKAN YASAMAL") return false.
 */
export function isCentralWarehouseName(warehouseName = '') {
  const n = normAzText(warehouseName);
  if (!n) return false;
  const isStore = n.includes('dukkan') || n.includes('magaza') || n.includes('filial') || n.includes('store') || n.includes('shop');
  if (isStore) return false;
  return n.includes('anbar') && (n.includes('ehmedli') || n.includes('ahmadli') || /^anbar\b/.test(n));
}

/**
 * Resolves whether auto-send to warehouse printer is enabled across:
 * 1. Central warehouse check (always false)
 * 2. `warehouses.auto_send_order` DB column (when present)
 * 3. `profiles.role_permissions.__warehouse_auto_send[warehouseId]` (cross-device Supabase store)
 * 4. `localStorage` fallback
 */
export function resolveWarehouseAutoSend(warehouse, rolePermissions = null, warehouseIdFallback = null) {
  const whId = warehouse?.id || warehouseIdFallback;
  const whName = warehouse?.name || '';
  if (isCentralWarehouseName(whName)) return false;

  if (typeof warehouse?.auto_send_order === 'boolean') {
    return warehouse.auto_send_order;
  }

  const mapVal = whId ? rolePermissions?.__warehouse_auto_send?.[whId] : undefined;
  if (typeof mapVal === 'boolean') {
    return mapVal;
  }

  if (whId && typeof window !== 'undefined') {
    try {
      const cached = window.localStorage.getItem(`merkez_auto_send_order_${whId}`);
      if (cached === 'false') return false;
      if (cached === 'true') return true;
    } catch (e) {}
  }

  return true;
}

/**
 * Persists per-warehouse auto_send_order flags inside `profiles.role_permissions.__warehouse_auto_send`
 * so the setting synchronizes immediately across all PCs, browsers, and mobile devices
 * even if the optional `warehouses.auto_send_order` column migration has not been run yet.
 */
export async function persistWarehouseAutoSendToProfile(userId, warehouseId, enabled) {
  if (!userId || !warehouseId) return false;
  try {
    const { data: profData, error: selErr } = await supabase
      .from('profiles')
      .select('role_permissions')
      .eq('id', userId)
      .maybeSingle();

    if (selErr) return false;

    const currentRp =
      profData?.role_permissions && typeof profData.role_permissions === 'object'
        ? { ...profData.role_permissions }
        : {};

    const nextMap = {
      ...(currentRp.__warehouse_auto_send && typeof currentRp.__warehouse_auto_send === 'object'
        ? currentRp.__warehouse_auto_send
        : {}),
      [warehouseId]: Boolean(enabled),
    };

    const nextRolePermissions = {
      ...currentRp,
      __warehouse_auto_send: nextMap,
    };

    const { error: updErr } = await supabase
      .from('profiles')
      .update({ role_permissions: nextRolePermissions })
      .eq('id', userId);

    return !updErr;
  } catch (e) {
    console.warn('Could not persist warehouse auto_send_order to profile:', e);
    return false;
  }
}

/**
 * Wraps a line (or prefixed label + text) to fit cleanly within thermal paper width.
 * Hard-breaks single tokens longer than the available width so text never clips at the edge.
 */
function wrapReceiptLine(firstPrefix, text, maxWidth = MAX_LINE_WIDTH, contIndent = '  ') {
  const clean = String(text ?? '').replace(/\r\n/g, '\n').trim();
  if (!clean) return firstPrefix.trimEnd() ? [firstPrefix.trimEnd()] : [];

  const result = [];
  const paragraphs = clean.split('\n');

  paragraphs.forEach((para, pIdx) => {
    const words = para.trim().split(/\s+/).filter(Boolean);
    let prefix = pIdx === 0 ? firstPrefix : contIndent;
    let current = prefix;

    if (words.length === 0) {
      if (prefix.trimEnd()) result.push(prefix.trimEnd());
      return;
    }

    for (const word of words) {
      const needsSpace = current.length > prefix.length;
      const candidate = needsSpace ? `${current} ${word}` : `${current}${word}`;

      if (candidate.length <= maxWidth) {
        current = candidate;
      } else {
        if (current.trimEnd().length > 0 && current !== prefix) {
          result.push(current);
          prefix = contIndent;
          current = contIndent;
        }
        // Hard-break a single word that exceeds remaining line capacity
        let remaining = word;
        while (prefix.length + remaining.length > maxWidth) {
          const sliceLen = Math.max(1, maxWidth - prefix.length);
          result.push(`${prefix}${remaining.slice(0, sliceLen)}`);
          remaining = remaining.slice(sliceLen);
          prefix = contIndent;
          current = contIndent;
        }
        current = `${prefix}${remaining}`;
      }
    }

    if (current.trimEnd().length > 0) {
      result.push(current);
    }
  });

  return result;
}

/**
 * Format clean, human-readable structured assembly sheet text (32-character width for 58mm/80mm thermal receipt printers)
 */
export function formatAssemblySheetText({
  orderNumber,
  warehouseName = '',
  staffName = '',
  date = new Date(),
  items = []
}) {
  const d = date instanceof Date ? date : new Date(date);
  const pad = (n) => String(n).padStart(2, '0');
  const dateStr = `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

  const line = '-'.repeat(MAX_LINE_WIDTH);
  const doubleLine = '='.repeat(MAX_LINE_WIDTH);

  const lines = [];
  lines.push(doubleLine);
  lines.push(`     SKLADA SIFARIŞ VƏRƏQİ`);
  lines.push(`        (YIĞIM / ANBAR)`);
  lines.push(doubleLine);
  lines.push(...wrapReceiptLine('Tarix:     ', dateStr, MAX_LINE_WIDTH, '  '));
  if (orderNumber)   lines.push(...wrapReceiptLine('Sifariş №: ', orderNumber, MAX_LINE_WIDTH, '  '));
  if (warehouseName) lines.push(...wrapReceiptLine('Filial:    ', warehouseName, MAX_LINE_WIDTH, '  '));
  if (staffName)     lines.push(...wrapReceiptLine('Göndərən:  ', staffName, MAX_LINE_WIDTH, '  '));
  lines.push(line);

  let totalQty = 0;
  let totalAmount = 0;

  items.forEach((item, index) => {
    const qty = Number(item.quantity) || 1;
    const price = Number(item.price) || 0;
    const itemTotal = (item.total !== undefined && item.total !== null) ? Number(item.total) : (qty * price);
    totalQty += qty;
    totalAmount += itemTotal;

    const num = `${index + 1}. `;
    const indent = ' '.repeat(Math.min(num.length, 4));
    lines.push(...wrapReceiptLine(num, item.name || 'Məhsul', MAX_LINE_WIDTH, indent));
    lines.push(...wrapReceiptLine('   Say: ', `${qty} ${item.unit || 'əd'}`, MAX_LINE_WIDTH, '   '));
    lines.push(...wrapReceiptLine('   Satış qiyməti: ', `${price.toFixed(2)} ₼`, MAX_LINE_WIDTH, '   '));
    if (index < items.length - 1) {
      lines.push(`   - - - - - - - - - - - - - -`);
    }
  });

  lines.push(doubleLine);
  lines.push(`CƏMİ ÇEŞİD:     ${items.length}`);
  lines.push(`CƏMİ SAY:       ${totalQty} əd`);
  lines.push(`YEKUN MƏBLƏĞ:   ${totalAmount.toFixed(2)} ₼`);
  lines.push(doubleLine);
  lines.push(`Status: PENDING (GÖZLƏYİR)`);
  lines.push(`${doubleLine}\n\n`);

  const text = `${lines.join('\n')}\n`;
  return { text, totalQty, totalAmount };
}

/**
 * Creates a print job record in Supabase `print_jobs` table with status 'pending'
 */
export async function createWarehousePrintJob({
  warehouseId,
  warehouseName,
  staffName,
  items,
  userId,
  forceManual = false
}) {
  if (!items || items.length === 0) {
    throw new Error('Heç bir məhsul seçilməyib');
  }

  if (isCentralWarehouseName(warehouseName)) {
    return { skipped: true, reason: 'central_warehouse' };
  }

  // Server-truth check so automatic print jobs cannot fire if disabled from another PC/browser
  if (!forceManual && warehouseId) {
    try {
      const [whRes, profRes] = await Promise.all([
        supabase.from('warehouses').select('*').eq('id', warehouseId).maybeSingle(),
        userId
          ? supabase.from('profiles').select('role_permissions').eq('id', userId).maybeSingle()
          : Promise.resolve({ data: null }),
      ]);
      const whRow = whRes?.data || { id: warehouseId, name: warehouseName };
      const rolePerms = profRes?.data?.role_permissions || null;
      if (!resolveWarehouseAutoSend(whRow, rolePerms, warehouseId)) {
        return { skipped: true, reason: 'auto_send_disabled' };
      }
    } catch (checkErr) {
      console.warn('Auto-send pre-check warning:', checkErr);
    }
  }

  const orderNumber = `ORD-${Date.now().toString().slice(-6)}`;
  const { text, totalQty, totalAmount } = formatAssemblySheetText({
    orderNumber,
    warehouseName,
    staffName,
    date: new Date(),
    items
  });

  const payload = {
    user_id: userId || null,
    warehouse_id: warehouseId || null,
    title: `Sklada sifariş (${items.length} məhsul)`,
    job_type: 'assembly_sheet',
    content: text,
    items: items,
    metadata: {
      order_number: orderNumber,
      warehouse_id: warehouseId,
      warehouse_name: warehouseName,
      sender_name: staffName,
      total_items: items.length,
      total_quantity: totalQty,
      total_amount: totalAmount,
      sent_at: new Date().toISOString()
    },
    status: 'pending'
  };

  const { data, error } = await supabase
    .from('print_jobs')
    .insert([payload])
    .select()
    .single();

  if (error) {
    throw error;
  }

  return { data, orderNumber, text, totalQty };
}
