import { supabase } from '../config/supabase';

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

export function isCentralWarehouseName(warehouseName?: string): boolean {
  const n = normAzText(warehouseName || '');
  if (!n) return false;
  const isStore = n.includes('dukkan') || n.includes('magaza') || n.includes('filial') || n.includes('store') || n.includes('shop');
  if (isStore) return false;
  return n.includes('anbar') && (n.includes('ehmedli') || n.includes('ahmadli') || /^anbar\b/.test(n));
}

export function resolveWarehouseAutoSend(
  warehouse: any,
  rolePermissions?: Record<string, any> | null,
  warehouseIdFallback?: string
): boolean {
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

  return true;
}

export interface WarehouseOrderItem {
  product_id?: string;
  name: string;
  barcode?: string;
  article?: string;
  quantity: number;
  unit?: string;
  price?: number;
  total?: number;
  channel?: string;
  saleRef?: string;
  sellerName?: string;
  date?: string | Date;
}

const MAX_LINE_WIDTH = 32;

function wrapReceiptLine(
  firstPrefix: string,
  text: string,
  maxWidth: number = MAX_LINE_WIDTH,
  contIndent: string = '  '
): string[] {
  const clean = String(text ?? '').replace(/\r\n/g, '\n').trim();
  if (!clean) return firstPrefix.trimEnd() ? [firstPrefix.trimEnd()] : [];

  const result: string[] = [];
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

export function formatAssemblySheetText({
  orderNumber,
  warehouseName = '',
  staffName = '',
  date = new Date(),
  items = []
}: {
  orderNumber?: string;
  warehouseName?: string;
  staffName?: string;
  date?: Date;
  items: WarehouseOrderItem[];
}) {
  const d = date instanceof Date ? date : new Date(date);
  const pad = (n: number) => String(n).padStart(2, '0');
  const dateStr = `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

  const line = '-'.repeat(MAX_LINE_WIDTH);
  const doubleLine = '='.repeat(MAX_LINE_WIDTH);

  const lines: string[] = [];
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

export async function createWarehousePrintJob({
  warehouseId,
  warehouseName,
  staffName,
  items,
  userId,
  forceManual = false
}: {
  warehouseId?: string;
  warehouseName?: string;
  staffName?: string;
  items: WarehouseOrderItem[];
  userId?: string;
  forceManual?: boolean;
}) {
  if (!items || items.length === 0) return null;

  if (isCentralWarehouseName(warehouseName)) {
    return null;
  }

  if (!forceManual && warehouseId) {
    try {
      const [whRes, profRes] = await Promise.all([
        supabase.from('warehouses').select('*').eq('id', warehouseId).maybeSingle(),
        userId
          ? supabase.from('profiles').select('role_permissions').eq('id', userId).maybeSingle()
          : Promise.resolve({ data: null }),
      ]);
      const whRow = whRes?.data || { id: warehouseId, name: warehouseName };
      const rolePerms = (profRes?.data as any)?.role_permissions || null;
      if (!resolveWarehouseAutoSend(whRow, rolePerms, warehouseId)) {
        return null;
      }
    } catch (e) {
      // ignore fallback check errors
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
    console.warn('Error inserting print job from mobile:', error);
    return null;
  }
  return { data, orderNumber, text, totalQty };
}
