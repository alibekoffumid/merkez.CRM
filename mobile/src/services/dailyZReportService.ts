import { Alert, Linking, NativeModules } from 'react-native';
import { supabase } from '../config/supabase';
import { openingCashService } from './openingCashService';
import {
  EscPosBuilder,
  receiptService,
  uint8ToBase64,
  utf8ToBase64,
  cleanAzeriText,
} from './receiptService';
import {
  isAutoCashDeductionRecord,
  isCashExpenseSource,
  normAz,
  parseCreditDownpayment,
  parseRentalDispatchFee,
  parseSaleNote,
  STORE_EXPENSES_ENABLED,
} from '../utils/saleUtils';
import { buildXlsxBase64, XlsxSheetSpec } from '../utils/xlsxBuilder';

const { DirectPrinter } = NativeModules;

export interface ReportSectionOptions {
  mode: 'detailed' | 'products_only';
  showPrices: boolean;
  showFinancialSummary: boolean;
  showPaymentBreakdown: boolean;
  showReceipts: boolean;
  showProfit: boolean;
  showBarcodes: boolean;
  showCategories: boolean;
  showSignatures: boolean;
  showNotesColumn: boolean;
}

export interface ZReportBusinessInfo {
  businessName: string;
  warehouseName?: string;
  address?: string;
  voen?: string;
  phone?: string;
  cashierName: string;
}

export interface ZReportProductRow {
  id: string;
  name: string;
  barcode: string;
  category: string;
  unit: string;
  quantity: number;
  avgPrice: number;
  totalRevenue: number;
}

export interface ZReportTransactionItem {
  id: string;
  name: string;
  quantity: number;
  price: number;
  basePrice: number;
  discount: number;
  total: number;
  unit: string;
  barcode: string;
}

export interface ZReportTransaction {
  receiptNumber: string;
  id: string;
  shortId: string;
  createdAt: string;
  time: string;
  dateTime: string;
  itemsCount: number;
  itemsSummary: string;
  paymentMethod: string;
  creditBank: string | null;
  creditMonths: number | null;
  discount: number;
  total: number;
  advanceAmount: number | null;
  advanceRecipient: string | null;
  customerName: string | null;
  customerPhone: string | null;
  sellerName: string | null;
  channel: string;
  notes: string;
  splitDetails: {
    cash: number;
    cardTransfer: number;
    terminal: number;
    card: number;
    credit: number;
  };
  items: ZReportTransactionItem[];
}

export interface ZReportRentalRow {
  id: string;
  createdAt: string;
  productName: string;
  clientName: string;
  staffName: string;
  rentalFee: number;
  paymentMethod: string;
  isCash: boolean;
}

export interface ZReportCancelledTx {
  receiptNumber: string;
  id: string;
  shortId: string;
  time: string;
  itemsCount: number;
  itemsSummary: string;
  paymentMethod: string;
  discount: number;
  total: number;
  status: string;
}

export interface MobileDailyZReportData {
  dateStr: string;
  formattedDate: string;
  shortDate: string;
  generatedAt: string;
  shiftStartTime: string;
  shiftEndTime: string;
  salesCount: number;
  totalItemsCount: number;
  totalRevenue: number;
  totalCash: number;
  totalCard: number;
  totalCredit: number;
  totalDebt: number;
  totalDeposit: number;
  totalExpense: number;
  totalSplit: number;
  totalDiscounts: number;
  rentals: ZReportRentalRow[];
  totalRentalFee: number;
  cashRentalFee: number;
  cardRentalFee: number;
  openingCash: number;
  openingCashSet: boolean;
  openingCashUpdatedBy: string | null;
  cashDeductionsTotal: number;
  cashRefundDeductions: number;
  cashBuybackDeductions: number;
  netCashInHand: number;
  canViewCostPrices: boolean;
  totalCostPrice: number | null;
  grossProfit: number | null;
  marginPercent: number | null;
  averageTicket: number;
  products: ZReportProductRow[];
  transactions: ZReportTransaction[];
  cancelledCount: number;
  cancelledItemsCount: number;
  cancelledRevenue: number;
  cancelledTransactions: ZReportCancelledTx[];
  warehouseName: string;
  warehouseAddress: string;
}

const AZ_MONTHS = [
  'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'İyun',
  'İyul', 'Avqust', 'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDateAz(date: Date): string {
  return `${pad2(date.getDate())} ${AZ_MONTHS[date.getMonth()] || ''} ${date.getFullYear()}`;
}

function formatShortDateAz(dateStr: string): string {
  const [y, m, d] = dateStr.split('-');
  return y && m && d ? `${d}.${m}.${y}` : dateStr;
}

function formatTimeAz(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function formatDateTimeAz(dateOrIso: Date | string): string {
  const d = dateOrIso instanceof Date ? dateOrIso : new Date(dateOrIso);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isCancelledDispatch(d: any): boolean {
  if (!d) return false;
  if (d.is_deleted === true || d.is_hidden === true) return true;
  const st = String(d.status || '').toLowerCase().trim();
  if (['cancelled', 'canceled', 'deleted', 'refunded', 'void', 'silindi', 'ləğv'].includes(st)) return true;
  const notes = String(d.notes || '');
  if (/\[STATUS:\s*(?:REFUNDED|CANCELLED|LƏĞV|QAYTARILIB)\]/i.test(notes)) return true;
  if (/\[STATUS:\s*EXCHANGED\]/i.test(notes) && !/\[Yeni Məhsul:/i.test(notes)) return true;
  return false;
}

function parseFullRentalDispatch(d: any): ZReportRentalRow | null {
  const feeInfo = parseRentalDispatchFee(d);
  if (!feeInfo || feeInfo.rentalFee <= 0) return null;
  let parsed: any = {};
  try {
    parsed = typeof d.notes === 'string' && d.notes.trim().startsWith('{') ? JSON.parse(d.notes) : {};
  } catch {
    parsed = {};
  }
  return {
    id: d.id,
    createdAt: String(parsed.created_at || d.issued_at || d.created_at || ''),
    productName: String(parsed.product_name || d.products?.name || 'Məhsul'),
    clientName: String(parsed.client_name || ''),
    staffName: String(parsed.staff_name || '-'),
    rentalFee: feeInfo.rentalFee,
    paymentMethod: feeInfo.paymentMethod,
    isCash: feeInfo.isCash,
  };
}

export async function fetchMobileDailyZReportData(params: {
  userId: string;
  dateStr: string;
  endDateStr?: string;
  warehouseId?: string | null;
  canViewCostPrices: boolean;
}): Promise<MobileDailyZReportData> {
  const { userId, warehouseId, canViewCostPrices } = params;
  let startStr = params.dateStr;
  let endStr = params.endDateStr || params.dateStr;
  if (startStr > endStr) {
    const tmp = startStr;
    startStr = endStr;
    endStr = tmp;
  }
  const isRange = startStr !== endStr;
  const dateStr = isRange ? `${startStr}_${endStr}` : startStr;

  const [sy, sm, sd] = startStr.split('-').map(Number);
  const [ey, em, ed] = endStr.split('-').map(Number);
  const startOfDay = new Date(sy, (sm || 1) - 1, sd || 1, 0, 0, 0, 0);
  const endOfDay = new Date(ey, (em || 1) - 1, ed || 1, 23, 59, 59, 999);

  const productSelectFields = canViewCostPrices
    ? 'id, name, barcode, purchase_price, price, category_id, unit, warehouse_id'
    : 'id, name, barcode, price, category_id, unit, warehouse_id';

  const startIso = startOfDay.toISOString();
  const endIso = endOfDay.toISOString();

  // Execute all independent Supabase queries in parallel (no full-table products scan)
  const warehousePromise =
    warehouseId && warehouseId !== 'ALL'
      ? supabase
          .from('warehouses')
          .select('name, address')
          .eq('id', warehouseId)
          .maybeSingle()
          .then((res) => res.data, () => null)
      : Promise.resolve(null);

  const categoriesPromise = supabase
    .from('categories')
    .select('id, name')
    .eq('user_id', userId)
    .then((res) => res.data || [], () => []);

  const dispatchesPromise = (async () => {
    const rows: any[] = [];
    let dFrom = 0;
    const dStep = 1000;
    let dHasMore = true;
    while (dHasMore) {
      let q = supabase
        .from('stock_dispatches')
        .select(`id, product_id, quantity, issued_at, notes, created_at, reason, warehouse_id, total_amount, products(${productSelectFields})`)
        .eq('user_id', userId)
        .or(
          `and(created_at.gte.${startIso},created_at.lte.${endIso}),and(issued_at.gte.${startIso},issued_at.lte.${endIso})`
        )
        .order('created_at', { ascending: true })
        .range(dFrom, dFrom + dStep - 1);

      if (warehouseId && warehouseId !== 'ALL') {
        q = q.eq('warehouse_id', warehouseId);
      }

      let { data: dChunk, error: dErr } = await q;
      if (dErr) {
        let fbQ = supabase
          .from('stock_dispatches')
          .select(`id, product_id, quantity, issued_at, notes, created_at, reason, warehouse_id, products(${productSelectFields})`)
          .eq('user_id', userId)
          .gte('created_at', startIso)
          .lte('created_at', endIso)
          .order('created_at', { ascending: true })
          .range(dFrom, dFrom + dStep - 1);
        if (warehouseId && warehouseId !== 'ALL') {
          fbQ = fbQ.eq('warehouse_id', warehouseId);
        }
        const fb = await fbQ;
        dChunk = fb.data as any;
        dErr = fb.error;
      }

      if (dErr || !dChunk || dChunk.length === 0) break;
      rows.push(...dChunk);
      if (dChunk.length < dStep) dHasMore = false;
      else dFrom += dStep;
    }
    return rows;
  })();

  const expensesOrFilter = isRange
    ? `and(expense_date.gte.${startStr},expense_date.lte.${endStr}),and(created_at.gte.${startIso},created_at.lte.${endIso})`
    : `expense_date.eq.${startStr},and(created_at.gte.${startIso},created_at.lte.${endIso})`;

  const expensesPromise = supabase
    .from('business_expenses')
    .select('category, amount, description, expense_date, created_at')
    .eq('user_id', userId)
    .or(expensesOrFilter)
    .then((res) => res.data || [], () => []);

  const openingCashPromise =
    !isRange && warehouseId && warehouseId !== 'ALL'
      ? openingCashService.getOpeningCash(warehouseId, startStr).catch(() => null)
      : Promise.resolve(null);

  const [whData, catsData, allDayDispatches, bExpData, ocData] = await Promise.all([
    warehousePromise,
    categoriesPromise,
    dispatchesPromise,
    expensesPromise,
    openingCashPromise,
  ]);

  const warehouseName = whData?.name || '';
  const warehouseAddress = whData?.address || '';

  const categoriesMap = new Map<string, string>();
  (catsData || []).forEach((c: any) => {
    if (c.id) categoriesMap.set(c.id, c.name);
  });

  // Build productsMap from joined dispatch products; fetch only any missing product IDs
  const productsMap = new Map<string, any>();
  const missingProductIds = new Set<string>();
  allDayDispatches.forEach((disp: any) => {
    if (disp.products) {
      const p = disp.products;
      if (p.id) productsMap.set(p.id, p);
      if (p.barcode) productsMap.set(String(p.barcode).trim(), p);
    } else if (disp.product_id) {
      missingProductIds.add(String(disp.product_id));
    }
  });

  const unresolvedIds = Array.from(missingProductIds).filter((id) => !productsMap.has(id));
  if (unresolvedIds.length > 0) {
    const idChunks: string[][] = [];
    for (let i = 0; i < unresolvedIds.length; i += 200) {
      idChunks.push(unresolvedIds.slice(i, i + 200));
    }
    const fetchedChunks = await Promise.all(
      idChunks.map((ids) =>
        supabase
          .from('products')
          .select(productSelectFields)
          .in('id', ids)
          .then((res) => res.data || [], () => [])
      )
    );
    fetchedChunks.flat().forEach((p: any) => {
      if (p?.id) productsMap.set(p.id, p);
      if (p?.barcode) productsMap.set(String(p.barcode).trim(), p);
    });
  }

  // Business expenses (customer cash returns)
  let cashDeductionsTotal = 0;
  let cashRefundDeductions = 0;
  let cashBuybackDeductions = 0;
  (bExpData || []).forEach((exp: any) => {
    if (String(exp.category || '').startsWith('__')) return;
    const amt = Number(exp.amount || 0);
    if (amt <= 0) return;
    if (isAutoCashDeductionRecord(exp) && isCashExpenseSource(exp.description)) {
      cashDeductionsTotal += amt;
      if (String(exp.category || '').trim() === 'Müştəri qaytarışı') {
        cashRefundDeductions += amt;
      } else {
        cashBuybackDeductions += amt;
      }
    }
  });

  // Opening cash
  const openingCash = Number(ocData?.opening_cash || 0);
  const openingCashSet = Boolean(ocData?.is_set);
  const openingCashUpdatedBy: string | null = ocData?.updated_by || null;

  // 7. Rentals
  const rentalsList: ZReportRentalRow[] = [];
  let totalRentalFee = 0;
  let cashRentalFee = 0;
  let cardRentalFee = 0;
  allDayDispatches.forEach((disp) => {
    if (String(disp.reason || '').toUpperCase() !== 'RENTAL') return;
    const parsedRental = parseFullRentalDispatch(disp);
    if (!parsedRental) return;
    if (parsedRental.createdAt) {
      const eff = new Date(parsedRental.createdAt);
      if (!Number.isNaN(eff.getTime()) && (eff < startOfDay || eff > endOfDay)) return;
    }
    rentalsList.push(parsedRental);
    totalRentalFee += parsedRental.rentalFee;
    if (parsedRental.isCash) cashRentalFee += parsedRental.rentalFee;
    else cardRentalFee += parsedRental.rentalFee;
  });

  // 8. Cancelled vs valid sale dispatches
  const cancelledDispatches = allDayDispatches.filter((disp) =>
    /\[STATUS:\s*(?:REFUNDED|CANCELLED|LƏĞV|QAYTARILIB)\]/i.test(String(disp.notes || ''))
  );

  const validSaleDispatches = allDayDispatches.filter((disp) => {
    if (String(disp.reason || '').toUpperCase() === 'RENTAL') return false;
    if (isCancelledDispatch(disp)) return false;
    const notes = String(disp.notes || '');
    const isSale =
      !disp.reason ||
      disp.reason === 'sale' ||
      String(disp.reason).toLowerCase().includes('sat') ||
      /#SALE-|\[SaleID:|Ödəniş:/i.test(notes);
    const qty = Math.abs(parseFloat(String(disp.quantity)) || 0);
    return isSale && qty > 0;
  });

  // Group dispatches into transactions
  const groups = new Map<string, any[]>();
  validSaleDispatches.forEach((disp) => {
    const notes = String(disp.notes || '');
    const saleIdMatch = notes.match(/\[SaleID:\s*([^\]]+)\]/i);
    const saleRefMatch = notes.match(/#SALE-([0-9A-Za-z]+)/i);
    const custMatch = notes.match(/\[Müştəri:\s*([^\]]+)\]/i);
    const chanMatch = notes.match(/\[Kanal:\s*([^\]]+)\]/i);

    let gKey = '';
    if (saleIdMatch) gKey = 'ID:' + saleIdMatch[1].trim();
    else if (saleRefMatch) gKey = 'REF:' + saleRefMatch[0].toUpperCase();
    else if (custMatch) gKey = 'CUST:' + (chanMatch ? chanMatch[1] : '') + '_' + custMatch[1].trim();
    else {
      const minute = disp.created_at ? new Date(disp.created_at).toISOString().substring(0, 16) : '0000';
      gKey = 'NOTE:' + minute + '_' + notes.substring(0, 40);
    }

    if (!groups.has(gKey)) groups.set(gKey, []);
    groups.get(gKey)!.push(disp);
  });

  let totalRevenue = 0;
  let totalCash = 0;
  let totalCard = 0;
  let totalCredit = 0;
  let totalDebt = 0;
  let totalDeposit = 0;
  let totalExpense = 0;
  let totalSplit = 0;
  let totalDiscounts = 0;
  let totalItemsCount = 0;
  let totalCostPrice = 0;

  const productAggregationMap = new Map<string, ZReportProductRow>();
  const transactionsList: ZReportTransaction[] = [];

  let txIdx = 0;
  groups.forEach((dispList, gKey) => {
    const first = dispList[0];
    let groupTotal = 0;
    let groupDiscount = 0;
    let groupMethod = 'Nağd';
    let groupSplitCash = 0;
    let groupSplitCardTransfer = 0;
    let groupSplitTerminal = 0;
    let groupSplitCard = 0;
    let groupSplitCredit = 0;
    let groupCust: string | null = null;
    let groupCustPhone: string | null = null;
    let groupAdvAmt: number | null = null;
    let groupAdvRecip: string | null = null;
    let groupSeller: string | null = null;
    let groupChannel = 'Mağaza';

    const parsedRows = dispList.map((disp) => {
      const q = Math.abs(parseFloat(String(disp.quantity)) || 1);
      const prodMeta = disp.products || productsMap.get(disp.product_id) || {};
      const noteStr = String(disp.notes || '');
      const p = parseSaleNote(noteStr, prodMeta, q);
      const rawDiscTag = (noteStr.match(/\[(?:Endirim|Скидка|Discount):[^\]]+\]/i)?.[0] || '').trim().toLowerCase();
      const hasTotalTag = /\[(?:Məbləğ|Cəmi):[^\]]+\]/i.test(noteStr);
      const gross = p.isGift ? 0 : p.unitPrice * q;
      const isGrossNotNet = !p.isGift && p.discount > 0 && p.unitPrice > 0 && Math.abs(p.totalAmount - gross) < 0.02;

      groupMethod = p.paymentMethod;
      if (p.channel) groupChannel = p.channel;
      if (p.splitDetails.cash) groupSplitCash = Math.max(groupSplitCash, p.splitDetails.cash);
      if (p.splitDetails.cardTransfer) groupSplitCardTransfer = Math.max(groupSplitCardTransfer, p.splitDetails.cardTransfer);
      if (p.splitDetails.terminal) groupSplitTerminal = Math.max(groupSplitTerminal, p.splitDetails.terminal);
      if (p.splitDetails.totalCard) groupSplitCard = Math.max(groupSplitCard, p.splitDetails.totalCard);
      if (p.splitDetails.credit) groupSplitCredit = Math.max(groupSplitCredit, p.splitDetails.credit);
      if (p.customerName) groupCust = p.customerName;
      if (p.customerPhone) groupCustPhone = p.customerPhone;
      if (p.advanceAmount) groupAdvAmt = p.advanceAmount;
      if (p.advanceRecipient) groupAdvRecip = p.advanceRecipient;
      if (p.sellerName) groupSeller = p.sellerName;

      return { disp, q, prodMeta, p, rawDiscTag, hasTotalTag, gross, isGrossNotNet };
    });

    // Distribute single cart-level discount once across non-gift items if legacy multi-item format
    const discRows = parsedRows.filter((r) => !r.p.isGift && r.p.discount > 0);
    if (discRows.length > 0 && discRows.every((r) => r.isGrossNotNet || !r.hasTotalTag)) {
      const uniqueTags = new Set(discRows.map((r) => r.rawDiscTag).filter(Boolean));
      const sharedTag = uniqueTags.size === 1 ? Array.from(uniqueTags)[0] : '';
      const isPercentagePerItem = sharedTag.includes('%') && !/\(-?₼?[0-9.,]+\)/.test(sharedTag);
      if (discRows.length === 1 || (uniqueTags.size === 1 && !isPercentagePerItem)) {
        const totalReceiptDiscount = discRows[0].p.discount;
        const totalNonGiftGross = discRows.reduce((s, r) => s + r.gross, 0);
        let allocated = 0;
        discRows.forEach((r, idx) => {
          const itemDisc =
            idx === discRows.length - 1
              ? Math.max(0, Number((totalReceiptDiscount - allocated).toFixed(2)))
              : totalNonGiftGross > 0
              ? Number(((r.gross / totalNonGiftGross) * totalReceiptDiscount).toFixed(2))
              : 0;
          allocated += itemDisc;
          r.p.discount = itemDisc;
          r.p.totalAmount = Math.max(0, Number((r.gross - itemDisc).toFixed(2)));
        });
      }
    }

    const txItems: ZReportTransactionItem[] = [];
    let saleItemsQuantity = 0;
    const saleItemNames: string[] = [];

    parsedRows.forEach(({ disp, q, prodMeta, p }) => {
      groupTotal += p.totalAmount;
      groupDiscount += p.discount;
      saleItemsQuantity += q;
      totalItemsCount += q;
      const itemName = p.isGift ? `[🎁 Hədiyyə] ${prodMeta.name || 'Məhsul'}` : prodMeta.name || 'Naməlum Məhsul';
      saleItemNames.push(`${itemName} (${q})`);

      if (canViewCostPrices && p.costPrice > 0) {
        totalCostPrice += p.costPrice * q;
      }

      const prodKey = String(prodMeta.id || disp.product_id || itemName);
      const catName = (prodMeta.category_id && categoriesMap.get(prodMeta.category_id)) || 'Ümumi';
      const existing = productAggregationMap.get(prodKey);
      if (!existing) {
        productAggregationMap.set(prodKey, {
          id: prodKey,
          name: itemName,
          barcode: prodMeta.barcode || '-',
          category: catName,
          unit: prodMeta.unit || 'ədəd',
          quantity: q,
          avgPrice: p.unitPrice,
          totalRevenue: p.totalAmount,
        });
      } else {
        existing.quantity += q;
        existing.totalRevenue += p.totalAmount;
        existing.avgPrice = existing.quantity > 0 ? existing.totalRevenue / existing.quantity : existing.avgPrice;
      }

      txItems.push({
        id: disp.id,
        name: itemName,
        quantity: q,
        price: p.unitPrice,
        basePrice: Number(prodMeta.price || p.unitPrice),
        discount: p.discount,
        total: p.totalAmount,
        unit: prodMeta.unit || 'ədəd',
        barcode: prodMeta.barcode || '-',
      });
    });

    const recordedTotal = Number(first.total_amount || 0);
    const isCreditOrMarketplace = /kredit|birmarket/i.test(groupMethod);
    if (!isCreditOrMarketplace && recordedTotal > 0 && Math.abs(groupTotal - recordedTotal) > 0.01) {
      groupTotal = recordedTotal;
    }

    const combinedNotes = dispList.map((d) => d.notes || '').filter(Boolean).join(' | ');
    const paymentMethodNorm = normAz(groupMethod);
    const notesNorm = normAz(combinedNotes);

    totalRevenue += groupTotal;
    totalDiscounts += groupDiscount;

    if (paymentMethodNorm === 'split' || notesNorm.includes('[qarışıq:') || paymentMethodNorm.includes('qarışıq')) {
      totalSplit += groupTotal;
      let sCash = groupSplitCash;
      let sCard = groupSplitCardTransfer + groupSplitTerminal;
      if (sCard === 0 && groupSplitCard > 0) sCard = groupSplitCard;
      let sCredit = groupSplitCredit;

      if (sCash === 0 && sCard === 0 && sCredit === 0) {
        const sp = parseSaleNote(combinedNotes).splitDetails;
        sCash = sp.cash;
        sCard = sp.totalCard;
        sCredit = sp.credit;
      }
      const splitSum = sCash + sCard + sCredit;
      if (splitSum > 0) {
        if (Math.abs(splitSum - groupTotal) > 0.02 && groupTotal > 0) {
          const factor = groupTotal / splitSum;
          totalCash += sCash * factor;
          totalCard += sCard * factor;
          totalCredit += sCredit * factor;
        } else {
          totalCash += sCash;
          totalCard += sCard;
          totalCredit += sCredit;
        }
      } else {
        totalCash += groupTotal / 2;
        totalCard += groupTotal / 2;
      }
    } else if (
      paymentMethodNorm.includes('kart') ||
      paymentMethodNorm.includes('card') ||
      paymentMethodNorm.includes('terminal') ||
      paymentMethodNorm.includes('pos') ||
      paymentMethodNorm.includes('köçürmə') ||
      paymentMethodNorm.includes('kocurme')
    ) {
      totalCard += groupTotal;
    } else if (
      paymentMethodNorm.includes('kredit') ||
      paymentMethodNorm.includes('birmarket') ||
      paymentMethodNorm.includes('birkart') ||
      paymentMethodNorm.includes('tamkart') ||
      paymentMethodNorm.includes('ferrum')
    ) {
      const dp = parseCreditDownpayment(combinedNotes);
      if (dp.amount > 0) {
        if (dp.bucket === 'cash') totalCash += dp.amount;
        else totalCard += dp.amount;
        totalCredit += Math.max(0, groupTotal - dp.amount);
      } else {
        totalCredit += groupTotal;
      }
    } else if (paymentMethodNorm.includes('nisyə') || paymentMethodNorm.includes('borc')) {
      totalDebt += groupTotal;
    } else if (paymentMethodNorm.includes('beh') || paymentMethodNorm.includes('avans')) {
      const adv = groupAdvAmt ?? 0;
      if (adv > 0 && adv < groupTotal) {
        totalDeposit += adv;
        totalDebt += groupTotal - adv;
      } else {
        totalDeposit += groupTotal;
      }
    } else if (paymentMethodNorm.includes('xərc') || paymentMethodNorm.includes('digər')) {
      totalExpense += groupTotal;
    } else {
      totalCash += groupTotal;
    }

    const explicitBankMatch = combinedNotes.match(/\[Bank:\s*([^\]]+)\]/i);
    const parensBankMatch = combinedNotes.match(/(?:Kredit[^()\n\]]*?)\(\s*([^-\)]+?)\s*-\s*\d{1,2}\s*ay\b/i);
    const rawChanMatch = combinedNotes.match(/\[Kanal:\s*([^\]]+)\]/i)?.[1]?.trim() || groupChannel;
    const isLegacyCreditChan = rawChanMatch.toLowerCase().startsWith('kredit - ');
    const creditBank = explicitBankMatch
      ? explicitBankMatch[1].trim()
      : parensBankMatch && !/^\d+\s*ay/i.test(parensBankMatch[1].trim())
      ? parensBankMatch[1].trim()
      : isLegacyCreditChan
      ? rawChanMatch.replace(/kredit - /i, '').trim()
      : null;

    const monthsMatch =
      combinedNotes.match(/(?:Kredit[^()\n]*)\([^)]*?(\d{1,2})\s*ay\b/i) ||
      combinedNotes.match(/[-–]\s*(\d{1,2})\s*ay\b/i) ||
      (/kredit/i.test(groupMethod) || /kredit/i.test(combinedNotes)
        ? combinedNotes.match(/\b(\d{1,2})\s*ay(?:lıq|liq)?\b/i)
        : null);
    const creditMonths = monthsMatch ? parseInt(monthsMatch[1], 10) : null;

    const cleanChannel = isLegacyCreditChan ? 'Mağaza' : rawChanMatch || 'Mağaza';
    const createdIso = String(first.issued_at || first.created_at || '');
    txIdx++;

    transactionsList.push({
      receiptNumber: `№${String(txIdx).padStart(4, '0')}`,
      id: first.id,
      shortId: gKey.replace('REF:', '').replace('CUST:', '').replace('ID:', ''),
      createdAt: createdIso,
      time: formatTimeAz(createdIso),
      dateTime: formatDateTimeAz(createdIso),
      itemsCount: saleItemsQuantity,
      itemsSummary:
        saleItemNames.slice(0, 3).join(', ') +
        (saleItemNames.length > 3 ? ` və daha ${saleItemNames.length - 3}` : ''),
      paymentMethod: groupMethod,
      creditBank,
      creditMonths,
      discount: groupDiscount,
      total: groupTotal,
      advanceAmount: groupAdvAmt,
      advanceRecipient: groupAdvRecip,
      customerName: groupCust,
      customerPhone: groupCustPhone,
      sellerName: groupSeller,
      channel: cleanChannel,
      notes: combinedNotes,
      splitDetails: {
        cash: groupSplitCash,
        cardTransfer: groupSplitCardTransfer,
        terminal: groupSplitTerminal,
        card: groupSplitCard,
        credit: groupSplitCredit,
      },
      items: txItems,
    });
  });

  // Fallback recovery for missing credit banks from customer_debts / customer_credits
  const missingBankTxs = transactionsList.filter((tx) => {
    const isCr = /kredit/i.test(tx.paymentMethod) || tx.splitDetails.credit > 0 || Boolean(tx.creditMonths);
    return isCr && !tx.creditBank;
  });

  if (missingBankTxs.length > 0) {
    try {
      const winStart = new Date(startOfDay.getTime() - 2 * 60 * 60 * 1000).toISOString();
      const winEnd = new Date(endOfDay.getTime() + 2 * 60 * 60 * 1000).toISOString();
      const [debtsRes, creditsRes] = await Promise.all([
        supabase
          .from('customer_debts')
          .select('description, created_at, customers(name)')
          .eq('user_id', userId)
          .eq('type', 'debt')
          .gte('created_at', winStart)
          .lte('created_at', winEnd),
        supabase
          .from('customer_credits')
          .select('months, notes, created_at, customers(name)')
          .eq('user_id', userId)
          .gte('created_at', winStart)
          .lte('created_at', winEnd),
      ]);

      const normCust = (s: string | null | undefined) =>
        String(s || '').replace(/\([^)]*\)/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
      const candidates: Array<{
        source: 'debt' | 'credit';
        bank: string;
        months: number | null;
        customerName: string;
        productText: string;
        createdAtMs: number;
      }> = [];

      (debtsRes.data || []).forEach((row: any) => {
        const desc = String(row.description || '');
        const match = desc.match(/(?:Kredit(?:\s+Payı)?)\s*\(\s*([^-\)]+?)\s*-\s*(\d{1,2})\s*ay\b/i);
        if (!match) return;
        const bank = match[1].trim();
        if (!bank || /^kredit$/i.test(bank)) return;
        const pm = desc.match(/\[([^\]]+)\]:/);
        candidates.push({
          source: 'debt',
          bank,
          months: parseInt(match[2], 10) || null,
          customerName: normCust(row.customers?.name),
          productText: String(pm?.[1] || '').toLowerCase(),
          createdAtMs: row.created_at ? new Date(row.created_at).getTime() : 0,
        });
      });

      (creditsRes.data || []).forEach((row: any) => {
        const n = String(row.notes || '');
        const bm = n.match(/\bBank:\s*([^,|]+)/i);
        const bank = bm ? bm[1].trim() : '';
        if (!bank || /^kredit$/i.test(bank)) return;
        const pm = n.match(/Məhsul\(lar\):\s*([^|]+)/i);
        candidates.push({
          source: 'credit',
          bank,
          months: row.months ? Number(row.months) : null,
          customerName: normCust(row.customers?.name),
          productText: String(pm?.[1] || '').toLowerCase(),
          createdAtMs: row.created_at ? new Date(row.created_at).getTime() : 0,
        });
      });

      if (candidates.length > 0) {
        missingBankTxs.forEach((tx) => {
          const txCust = normCust(tx.customerName);
          const txMs = tx.createdAt ? new Date(tx.createdAt).getTime() : 0;
          const txItemNames = tx.items
            .map((it) => it.name.replace(/\[[^\]]+\]\s*/g, '').trim().toLowerCase())
            .filter(Boolean);

          let best: (typeof candidates)[number] | null = null;
          let bestScore = -1;
          candidates.forEach((cand) => {
            if (txCust && cand.customerName && txCust !== cand.customerName) return;
            if (!txCust && !txItemNames.some((n) => n.length >= 4 && cand.productText.includes(n.slice(0, 12)))) {
              return;
            }
            let score = 0;
            if (txCust && cand.customerName === txCust) score += 100;
            if (tx.creditMonths && cand.months && tx.creditMonths === cand.months) score += 30;
            if (txItemNames.some((n) => n.length >= 4 && cand.productText.includes(n.slice(0, 12)))) score += 40;
            if (txMs > 0 && cand.createdAtMs > 0) {
              const diffMin = Math.abs(txMs - cand.createdAtMs) / 60000;
              if (diffMin <= 5) score += 25;
              else if (diffMin <= 30) score += 10;
            }
            if (cand.source === 'debt') score += 5;
            if (score > bestScore) {
              bestScore = score;
              best = cand;
            }
          });
          if (best && bestScore >= 40) {
            tx.creditBank = (best as (typeof candidates)[number]).bank;
            if (!tx.creditMonths && (best as (typeof candidates)[number]).months) {
              tx.creditMonths = (best as (typeof candidates)[number]).months;
            }
          }
        });
      }
    } catch {
      // ignore fallback errors
    }
  }

  // Strictly preserve Revenue === Cash + Card + Credit + Debt + Deposit + Expense
  const computedSum = totalCash + totalCard + totalCredit + totalDebt + totalDeposit + totalExpense;
  const balanceDiff = Number((totalRevenue - computedSum).toFixed(2));
  if (balanceDiff !== 0 && totalRevenue > 0) {
    totalCash = Number((totalCash + balanceDiff).toFixed(2));
  }

  // Cancelled audit list
  let cancelledRevenue = 0;
  let cancelledItemsCount = 0;
  const cancelledTransactions: ZReportCancelledTx[] = [];
  cancelledDispatches.forEach((disp, idx) => {
    const q = Math.abs(parseFloat(String(disp.quantity)) || 1);
    const prodMeta = disp.products || productsMap.get(disp.product_id) || {};
    const p = parseSaleNote(String(disp.notes || ''), prodMeta, q);
    cancelledRevenue += p.totalAmount;
    cancelledItemsCount += q;
    cancelledTransactions.push({
      receiptNumber: `№L-${String(idx + 1).padStart(4, '0')}`,
      id: disp.id,
      shortId: String(disp.id || '').substring(0, 8).toUpperCase(),
      time: formatTimeAz(String(disp.created_at || '')),
      itemsCount: q,
      itemsSummary: `${prodMeta.name || 'Məhsul'} (${q})`,
      paymentMethod: p.paymentMethod,
      discount: p.discount,
      total: p.totalAmount,
      status: disp.status || 'Ləğv edilib',
    });
  });

  const sortedProducts = Array.from(productAggregationMap.values()).sort(
    (a, b) => b.quantity - a.quantity || b.totalRevenue - a.totalRevenue
  );

  const grossProfit = canViewCostPrices ? Number((totalRevenue - totalCostPrice).toFixed(2)) : null;
  const marginPercent =
    canViewCostPrices && totalRevenue > 0 && grossProfit !== null
      ? Number(((grossProfit / totalRevenue) * 100).toFixed(1))
      : null;

  const shiftStartTime = transactionsList.length > 0 ? transactionsList[0].time : '-';
  const shiftEndTime = transactionsList.length > 0 ? transactionsList[transactionsList.length - 1].time : '-';

  return {
    dateStr,
    formattedDate: isRange
      ? `${formatShortDateAz(startStr)} — ${formatShortDateAz(endStr)}`
      : formatDateAz(startOfDay),
    shortDate: isRange
      ? `${formatShortDateAz(startStr)}_${formatShortDateAz(endStr)}`
      : formatShortDateAz(startStr),
    generatedAt: formatDateTimeAz(new Date()),
    shiftStartTime,
    shiftEndTime,
    salesCount: transactionsList.length,
    totalItemsCount: Number(totalItemsCount.toFixed(2)),
    totalRevenue: Number(totalRevenue.toFixed(2)),
    totalCash: Number(totalCash.toFixed(2)),
    totalCard: Number(totalCard.toFixed(2)),
    totalCredit: Number(totalCredit.toFixed(2)),
    totalDebt: Number(totalDebt.toFixed(2)),
    totalDeposit: Number(totalDeposit.toFixed(2)),
    totalExpense: Number(totalExpense.toFixed(2)),
    totalSplit: Number(totalSplit.toFixed(2)),
    totalDiscounts: Number(totalDiscounts.toFixed(2)),
    rentals: rentalsList,
    totalRentalFee: Number(totalRentalFee.toFixed(2)),
    cashRentalFee: Number(cashRentalFee.toFixed(2)),
    cardRentalFee: Number(cardRentalFee.toFixed(2)),
    openingCash: Number(openingCash.toFixed(2)),
    openingCashSet,
    openingCashUpdatedBy,
    cashDeductionsTotal: Number(cashDeductionsTotal.toFixed(2)),
    cashRefundDeductions: Number(cashRefundDeductions.toFixed(2)),
    cashBuybackDeductions: Number(cashBuybackDeductions.toFixed(2)),
    netCashInHand: Number(Math.max(0, openingCash + totalCash + cashRentalFee - cashDeductionsTotal).toFixed(2)),
    canViewCostPrices,
    totalCostPrice: canViewCostPrices ? Number(totalCostPrice.toFixed(2)) : null,
    grossProfit,
    marginPercent,
    averageTicket: transactionsList.length > 0 ? Number((totalRevenue / transactionsList.length).toFixed(2)) : 0,
    products: sortedProducts,
    transactions: transactionsList,
    cancelledCount: cancelledTransactions.length,
    cancelledItemsCount: Number(cancelledItemsCount.toFixed(2)),
    cancelledRevenue: Number(cancelledRevenue.toFixed(2)),
    cancelledTransactions,
    warehouseName,
    warehouseAddress,
  };
}

export function buildDailyZReportXlsxBase64(
  data: MobileDailyZReportData,
  businessInfo: ZReportBusinessInfo,
  options: ReportSectionOptions
): { base64: string; filename: string } {
  const companyName = businessInfo.businessName || businessInfo.warehouseName || data.warehouseName || 'Mərkəz';
  const address = (businessInfo.address || data.warehouseAddress || '').trim();
  const cashierName = businessInfo.cashierName || 'Məsul Şəxs';

  const ledgerRows: XlsxSheetSpec['rows'] = [
    {
      height: 20,
      cells: [
        '', '', '', '', '', '', '',
        address ? { value: `ÜNVAN: ${address}`, style: 3 } : '',
        '', '', '', '',
      ],
    },
    { height: 22, cells: [{ value: `MAĞAZA: ${companyName}`, style: 3 }, '', '', '', '', '', '', '', '', '', '', ''] },
    { height: 20, cells: [{ value: `SATICI: ${cashierName}`, style: 3 }, '', '', '', '', '', '', '', '', '', '', ''] },
    { height: 20, cells: [{ value: `VAXT: ${data.formattedDate}`, style: 3 }, '', '', '', '', '', '', '', '', '', '', ''] },
    {
      height: 26,
      cells: [
        { value: '№', style: 4 },
        { value: 'MALIN ADI', style: 5 },
        { value: 'NAĞD', style: 4 },
        { value: 'POS Terminal', style: 4 },
        { value: 'KREDİT', style: 4 },
        { value: 'Kartdan - karta', style: 4 },
        { value: 'BORC USTA', style: 4 },
        { value: 'İCARƏ HAQQI', style: 4 },
        { value: 'SATICI', style: 4 },
        { value: 'SAAT', style: 4 },
        { value: 'KANAL', style: 4 },
        { value: 'KREDİT / BANK', style: 4 },
      ],
    },
  ];

  let runningNagd = 0;
  let runningTerminal = 0;
  let runningKredit = 0;
  let runningKart = 0;
  let runningBorcUsta = 0;
  let runningIcare = 0;
  let runningCashRental = 0;
  let seq = 0;

  if (options.mode !== 'products_only' && options.showPrices) {
    data.transactions.forEach((t) => {
      seq++;
      const malinAdi = t.items.length > 0
        ? t.items.map((it) => (it.quantity > 1 ? `${it.name} (${it.quantity})` : it.name)).join('+')
        : t.itemsSummary || 'Satış';

      let nNagd = 0;
      let nTerminal = 0;
      let nKredit = 0;
      let nKart = 0;
      let nBorcUsta = 0;

      const method = normAz(t.paymentMethod || '');
      const hasSplit =
        t.splitDetails.cash > 0 ||
        t.splitDetails.cardTransfer > 0 ||
        t.splitDetails.terminal > 0 ||
        t.splitDetails.card > 0 ||
        t.splitDetails.credit > 0;

      if (hasSplit) {
        nNagd = t.splitDetails.cash;
        nKart = t.splitDetails.cardTransfer;
        nTerminal = t.splitDetails.terminal;
        if (nKart === 0 && nTerminal === 0 && t.splitDetails.card > 0) nKart = t.splitDetails.card;
        nKredit = t.splitDetails.credit;
      } else if (method.includes('terminal') || method.includes('pos')) {
        nTerminal = t.total;
      } else if (
        method.includes('kredit') ||
        method.includes('birmarket') ||
        method.includes('tamkart') ||
        method.includes('birkart') ||
        method.includes('abb') ||
        method.includes('kapital') ||
        method.includes('ferrum')
      ) {
        const dp = parseCreditDownpayment(t.notes || '');
        if (dp.amount > 0) {
          if (dp.bucket === 'terminal') nTerminal = dp.amount;
          else if (dp.bucket === 'card') nKart = dp.amount;
          else nNagd = dp.amount;
          nKredit = Math.max(0, Number((t.total - dp.amount).toFixed(2)));
        } else {
          nKredit = t.total;
        }
      } else if (method.includes('kart') || method.includes('card') || method.includes('köçürmə') || method.includes('kocurme')) {
        nKart = t.total;
      } else if (method.includes('borc') || method.includes('nisyə') || method.includes('usta')) {
        nBorcUsta = t.total;
      } else {
        nNagd = t.total;
      }

      runningNagd += nNagd;
      runningTerminal += nTerminal;
      runningKredit += nKredit;
      runningKart += nKart;
      runningBorcUsta += nBorcUsta;

      const bankParts: string[] = [];
      if (t.creditBank) bankParts.push(t.creditBank);
      if (t.creditMonths) bankParts.push(`(${t.creditMonths} ay)`);
      const creditBankText = bankParts.length > 0 ? bankParts.join(' ') : '-';
      const odd = seq % 2 === 1;
      const cCenter = odd ? 13 : 1;
      const cLeft = odd ? 14 : 0;
      const cNum = odd ? 15 : 2;

      ledgerRows.push({
        height: 22,
        cells: [
          { value: seq, style: cCenter },
          { value: malinAdi, style: cLeft },
          { value: nNagd > 0 ? nNagd : null, style: cNum },
          { value: nTerminal > 0 ? nTerminal : null, style: cNum },
          { value: nKredit > 0 ? nKredit : null, style: cNum },
          { value: nKart > 0 ? nKart : null, style: cNum },
          { value: nBorcUsta > 0 ? nBorcUsta : null, style: cNum },
          { value: null, style: cNum },
          { value: t.sellerName || '-', style: cCenter },
          { value: t.time, style: cCenter },
          { value: t.channel || 'Mağaza', style: cCenter },
          { value: creditBankText, style: cCenter },
        ],
      });
    });

    data.rentals.forEach((r) => {
      seq++;
      runningIcare += r.rentalFee;
      if (r.isCash) runningCashRental += r.rentalFee;
      ledgerRows.push({
        height: 22,
        cells: [
          { value: seq, style: 1 },
          { value: `İcarə: ${r.productName}${r.clientName ? ` (${r.clientName})` : ''}`, style: 12 },
          { value: null, style: 11 },
          { value: null, style: 11 },
          { value: null, style: 11 },
          { value: null, style: 11 },
          { value: null, style: 11 },
          { value: r.rentalFee, style: 11 },
          { value: r.staffName || '-', style: 1 },
          { value: formatTimeAz(r.createdAt), style: 1 },
          { value: r.isCash ? 'İcarə (Nağd)' : `İcarə (${r.paymentMethod})`, style: 1 },
          { value: '-', style: 1 },
        ],
      });
    });
  }

  if (seq === 0) {
    ledgerRows.push({
      height: 22,
      cells: [
        { value: 1, style: 1 },
        { value: 'Günün satışı qeydə alınmayıb', style: 0 },
        '', '', '', '', '', '', '-', '', '-', '-',
      ],
    });
  }

  const grandTotal = Number((runningNagd + runningTerminal + runningKredit + runningKart + runningBorcUsta + runningIcare).toFixed(2));
  const netCash = Number(Math.max(0, data.openingCash + runningNagd + runningCashRental - data.cashDeductionsTotal).toFixed(2));

  ledgerRows.push(
    {
      height: 24,
      cells: [
        { value: '', style: 7 },
        { value: 'ÜMUMİ MƏBLƏĞ', style: 7 },
        { value: runningNagd, style: 6 },
        { value: runningTerminal, style: 6 },
        { value: runningKredit, style: 6 },
        { value: runningKart, style: 6 },
        { value: runningBorcUsta, style: 6 },
        { value: runningIcare, style: 6 },
        { value: '', style: 7 },
        { value: '', style: 7 },
        { value: '', style: 7 },
        { value: '', style: 7 },
      ],
    },
    {
      height: 24,
      cells: [
        { value: 2, style: 16 },
        { value: 'YEKUN MƏBLƏĞ', style: 17 },
        '', '', '', '', '',
        { value: grandTotal, style: 8 },
        '', '', '', '',
      ],
    },
    {
      height: data.openingCashUpdatedBy && data.openingCashUpdatedBy.length > 22 ? 28 : 22,
      cells: [
        { value: 3, style: 16 },
        { value: 'AÇILIŞ QALIĞI (SƏHƏR NAĞD)', style: 17 },
        '', '', '', '', '',
        { value: data.openingCash, style: 9 },
        { value: data.openingCashUpdatedBy || '', style: 1 },
        '', '', '',
      ],
    },
    {
      height: 24,
      cells: [
        { value: 4, style: 16 },
        { value: 'NƏTİCƏ / NAĞD (KASSADA)', style: 17 },
        '', '', '', '', '',
        { value: netCash, style: 10 },
        '', '', '', '',
      ],
    }
  );

  const ledgerSheet: XlsxSheetSpec = {
    name: 'Kassa Satış Cədvəli',
    colWidths: [5, 58, 13, 14, 13, 16, 13, 14, 30, 11, 17, 24],
    merges: ['A2:F2', 'A3:F3', 'A4:F4', 'H1:L1'],
    rows: ledgerRows,
  };

  // Sheet 2: Satılan Məhsullar
  const prodHeaders: XlsxSheetSpec['rows'][number]['cells'] = [
    { value: '№', style: 4 },
    { value: 'MƏHSULUN ADI', style: 5 },
    { value: 'BARKOD', style: 4 },
    { value: 'KATEQORİYA', style: 4 },
    { value: 'SATILAN MİQDAR', style: 4 },
  ];
  if (options.showPrices) {
    prodHeaders.push({ value: 'ORTA QİYMƏT', style: 4 }, { value: 'CƏMİ MƏBLƏĞ', style: 4 });
  }

  const prodRows: XlsxSheetSpec['rows'] = [
    { height: 22, cells: [{ value: `SATILAN MƏHSULLAR (${data.shortDate}) — ${companyName}`, style: 3 }] },
    { height: 24, cells: prodHeaders },
  ];

  data.products.forEach((p, i) => {
    const rowCells: XlsxSheetSpec['rows'][number]['cells'] = [
      { value: i + 1, style: 1 },
      { value: p.name, style: 0 },
      { value: p.barcode || '-', style: 1 },
      { value: p.category || '-', style: 1 },
      { value: `${p.quantity} ${p.unit || ''}`.trim(), style: 1 },
    ];
    if (options.showPrices) {
      rowCells.push({ value: Number(p.avgPrice.toFixed(2)), style: 2 }, { value: Number(p.totalRevenue.toFixed(2)), style: 2 });
    }
    prodRows.push({ height: 20, cells: rowCells });
  });

  const prodSheet: XlsxSheetSpec = {
    name: 'Satılan Məhsullar',
    colWidths: options.showPrices ? [6, 46, 18, 22, 16, 15, 16] : [6, 48, 18, 22, 16],
    merges: [options.showPrices ? 'A1:G1' : 'A1:E1'],
    rows: prodRows,
  };

  const base64 = buildXlsxBase64([ledgerSheet, prodSheet]);
  const filename = `Gun_Sonu_Satis_Hesabati_${data.dateStr}.xlsx`;
  return { base64, filename };
}

export function generateDailyZReportHtml(
  data: MobileDailyZReportData,
  businessInfo: ZReportBusinessInfo,
  format: 'a4' | 'thermal',
  options: ReportSectionOptions
): string {
  const showPrices = options.showPrices && options.mode !== 'products_only';
  const showProfit = Boolean(data.canViewCostPrices && options.showProfit && data.totalCostPrice !== null);
  const company = escapeHtml(businessInfo.businessName || businessInfo.warehouseName || data.warehouseName || 'Mərkəz');
  const address = escapeHtml(businessInfo.address || data.warehouseAddress || '');
  const cashier = escapeHtml(businessInfo.cashierName || 'Məsul Şəxs');

  const productRowsHtml = data.products
    .map(
      (p, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td><strong>${escapeHtml(p.name)}</strong>${options.showBarcodes && p.barcode && p.barcode !== '-' ? `<div style="font-size:10px;color:#64748b;">${escapeHtml(p.barcode)}</div>` : ''}</td>
        ${options.showCategories && format === 'a4' ? `<td>${escapeHtml(p.category)}</td>` : ''}
        <td style="text-align:center;font-weight:700;">${p.quantity} ${escapeHtml(p.unit)}</td>
        ${showPrices && format === 'a4' ? `<td style="text-align:right;">${p.avgPrice.toFixed(2)} ₼</td>` : ''}
        ${showPrices ? `<td style="text-align:right;font-weight:800;">${p.totalRevenue.toFixed(2)} ₼</td>` : ''}
      </tr>`
    )
    .join('');

  const receiptsHtml =
    showPrices && options.showReceipts && data.transactions.length > 0 && format === 'a4'
      ? `
      <h3 style="margin:18px 0 8px;font-size:13px;border-bottom:1px solid #cbd5e1;padding-bottom:4px;">ÇEKLƏRİN REYESTRİ (${data.transactions.length})</h3>
      <table>
        <thead>
          <tr>
            <th>Çek №</th><th>Saat</th><th>Məhsullar</th><th>Ödəniş / Kanal</th><th style="text-align:right;">Məbləğ</th>
          </tr>
        </thead>
        <tbody>
          ${data.transactions
            .map(
              (t) => `
            <tr>
              <td>${escapeHtml(t.receiptNumber)}</td>
              <td>${escapeHtml(t.time)}</td>
              <td>${escapeHtml(t.itemsSummary)}</td>
              <td>${escapeHtml(t.paymentMethod)}${t.creditBank ? ` · ${escapeHtml(t.creditBank)}` : ''} (${escapeHtml(t.channel)})</td>
              <td style="text-align:right;font-weight:700;">${t.total.toFixed(2)} ₼</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>`
      : '';

  return `<!DOCTYPE html>
<html lang="az">
<head>
  <meta charset="utf-8"/>
  <title>Z-Hesabat_${escapeHtml(data.shortDate)}</title>
  <style>
    @page { size: ${format === 'thermal' ? '80mm auto' : 'A4 portrait'}; margin: ${format === 'thermal' ? '3mm' : '12mm'}; }
    body { font-family: Arial, Roboto, sans-serif; color: #0f172a; margin: 0; padding: ${format === 'thermal' ? '4px' : '0'}; font-size: ${format === 'thermal' ? '11px' : '12px'}; }
    .hdr { text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 10px; }
    .hdr h1 { margin: 0; font-size: ${format === 'thermal' ? '15px' : '18px'}; }
    .hdr p { margin: 3px 0 0; font-size: 11px; color: #475569; }
    .grid { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
    .box { flex: 1; min-width: 110px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; background: #f8fafc; }
    .box .lbl { font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .box .val { font-size: 14px; font-weight: 900; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: ${format === 'thermal' ? '10px' : '11px'}; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: left; }
    th { background: #1e293b; color: #fff; font-size: 10px; }
  </style>
</head>
<body>
  <div class="hdr">
    <h1>${options.mode === 'products_only' ? 'SATILAN MƏHSULLAR SİYAHISI' : 'GÜN SONU Z-HESABAT'}</h1>
    <p><strong>${company}</strong>${address ? ` • ${address}` : ''}</p>
    <p>Tarix: ${escapeHtml(data.formattedDate)} • Məsul Şəxs: ${cashier} • Çap: ${escapeHtml(data.generatedAt)}</p>
  </div>

  ${
    showPrices && options.showFinancialSummary
      ? `<div class="grid">
          <div class="box"><div class="lbl">Cəmi Dövriyyə</div><div class="val">${data.totalRevenue.toFixed(2)} ₼</div></div>
          <div class="box"><div class="lbl">Nağd / Kassada</div><div class="val">${data.totalCash.toFixed(2)} / ${data.netCashInHand.toFixed(2)} ₼</div></div>
          <div class="box"><div class="lbl">Kart / POS</div><div class="val">${data.totalCard.toFixed(2)} ₼</div></div>
          <div class="box"><div class="lbl">Kredit</div><div class="val">${data.totalCredit.toFixed(2)} ₼</div></div>
          ${showProfit && data.grossProfit !== null ? `<div class="box"><div class="lbl">Xalis Mənfəət</div><div class="val">${data.grossProfit.toFixed(2)} ₼ (${data.marginPercent}%)</div></div>` : ''}
        </div>`
      : ''
  }

  <h3 style="margin:10px 0 6px;font-size:13px;">SATILAN MƏHSULLAR (${data.products.length} çeşid • ${data.totalItemsCount} ədəd)</h3>
  <table>
    <thead>
      <tr>
        <th style="text-align:center;">№</th>
        <th>Məhsulun adı</th>
        ${options.showCategories && format === 'a4' ? '<th>Kateqoriya</th>' : ''}
        <th style="text-align:center;">Say</th>
        ${showPrices && format === 'a4' ? '<th style="text-align:right;">Orta qiymət</th>' : ''}
        ${showPrices ? '<th style="text-align:right;">Məbləğ</th>' : ''}
      </tr>
    </thead>
    <tbody>${productRowsHtml || '<tr><td colspan="6" style="text-align:center;">Məhsul yoxdur</td></tr>'}</tbody>
  </table>

  ${receiptsHtml}
</body>
</html>`;
}

export async function exportDailyZReportXlsx(
  data: MobileDailyZReportData,
  businessInfo: ZReportBusinessInfo,
  options: ReportSectionOptions
): Promise<boolean> {
  if (!DirectPrinter?.shareBase64File) {
    Alert.alert('Xəta', 'Bu cihazda Excel paylaşımı dəstəklənmir (APK yenilənməlidir)');
    return false;
  }
  const { base64, filename } = buildDailyZReportXlsxBase64(data, businessInfo, options);
  await DirectPrinter.shareBase64File(
    base64,
    filename,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  return true;
}

export async function printDailyZReportPdfOrA4(
  data: MobileDailyZReportData,
  businessInfo: ZReportBusinessInfo,
  format: 'a4' | 'thermal',
  options: ReportSectionOptions
): Promise<boolean> {
  if (!DirectPrinter?.printHtmlDocument) {
    Alert.alert('Xəta', 'PDF / A4 çap funksiyası üçün APK yenilənməlidir');
    return false;
  }
  const html = generateDailyZReportHtml(data, businessInfo, format, options);
  const jobName = `Z-Hesabat_${data.dateStr}`;
  await DirectPrinter.printHtmlDocument(html, jobName);
  return true;
}

export async function printDailyZReportThermal80mm(
  data: MobileDailyZReportData,
  businessInfo: ZReportBusinessInfo,
  options: ReportSectionOptions
): Promise<boolean> {
  const cfg = await receiptService.getConfig();
  const showPrices = options.showPrices && options.mode !== 'products_only';
  const showProfit = Boolean(data.canViewCostPrices && options.showProfit && data.grossProfit !== null);
  const w = 42;
  const line = '-'.repeat(w);
  const dbl = '='.repeat(w);

  const b = new EscPosBuilder().init();
  b.align('center').bold(true).line(cleanAzeriText(businessInfo.businessName || 'MERKEZ')).bold(false);
  if (businessInfo.address) b.line(cleanAzeriText(businessInfo.address).slice(0, w));
  b.line(dbl);
  b.bold(true).line(options.mode === 'products_only' ? 'SATILAN MEHSULLAR (QIYMETSIZ)' : 'GUN SONU Z-HESABAT').bold(false);
  b.align('left');
  b.line(`Tarix: ${cleanAzeriText(data.formattedDate)}`);
  b.line(`Mesul: ${cleanAzeriText(businessInfo.cashierName || '-')}`);
  b.line(`Saat:  ${data.shiftStartTime} - ${data.shiftEndTime}`);
  b.line(line);

  if (showPrices && options.showFinancialSummary) {
    b.bold(true).line(`CEMI DOVRIYYE: ${data.totalRevenue.toFixed(2)} AZN`).bold(false);
    b.line(`Cek sayi:      ${data.salesCount} (${data.totalItemsCount} ed)`);
    if (data.totalDiscounts > 0) b.line(`Endirimler:   -${data.totalDiscounts.toFixed(2)} AZN`);
    b.line(line);
    b.line(`Nagd satis:    ${data.totalCash.toFixed(2)} AZN`);
    b.line(`Kart / POS:    ${data.totalCard.toFixed(2)} AZN`);
    b.line(`Kredit:        ${data.totalCredit.toFixed(2)} AZN`);
    if (data.totalDebt > 0) b.line(`Nisye (Borc):  ${data.totalDebt.toFixed(2)} AZN`);
    if (data.totalDeposit > 0) b.line(`Beh (Avans):   ${data.totalDeposit.toFixed(2)} AZN`);
    if (data.totalRentalFee > 0) b.line(`Icare haqqi:   ${data.totalRentalFee.toFixed(2)} AZN`);
    b.line(line);
    b.line(`Seher acilis:  ${data.openingCash.toFixed(2)} AZN`);
    b.line(`Qaytaris (-):  -${data.cashDeductionsTotal.toFixed(2)} AZN`);
    b.bold(true).line(`KASSADA NAGD:  ${data.netCashInHand.toFixed(2)} AZN`).bold(false);
    if (showProfit && data.grossProfit !== null) {
      b.line(`Xalis menfeet: ${data.grossProfit.toFixed(2)} AZN (${data.marginPercent}%)`);
    }
    b.line(dbl);
  }

  b.bold(true).line(`SATILAN MEHSULLAR (${data.products.length})`).bold(false);
  data.products.forEach((p, idx) => {
    const title = cleanAzeriText(`${idx + 1}. ${p.name}`).slice(0, w);
    b.line(title);
    const qtyPart = `   ${p.quantity} ${cleanAzeriText(p.unit || 'ed')}`;
    if (showPrices) {
      b.line(`${qtyPart} -> ${p.totalRevenue.toFixed(2)} AZN`);
    } else {
      b.line(qtyPart);
    }
  });

  b.line(dbl);
  b.align('center').line(`Cap: ${cleanAzeriText(data.generatedAt)}`);
  b.feedAndCut();

  const bytes = b.toUint8Array();
  if (cfg.connectionType !== 'rawbt' && DirectPrinter?.printRaw && cfg.ipAddress) {
    try {
      await DirectPrinter.printRaw(cfg.ipAddress, Number(cfg.port) || 9100, uint8ToBase64(bytes), 5000);
      return true;
    } catch (err) {
      console.warn('Direct 80mm Z-report print failed, trying RawBT:', err);
    }
  }

  // RawBT fallback via HTML
  const html = generateDailyZReportHtml(data, businessInfo, 'thermal', options);
  const rawbtB64 = utf8ToBase64(html);
  const rawbtUrl = `rawbt:data:text/html;base64,${rawbtB64}`;
  try {
    const supported = await Linking.canOpenURL(rawbtUrl);
    if (!supported) {
      throw new Error('RawBT tətbiqi quraşdırılmayıb və ya açıla bilmədi');
    }
    await Linking.openURL(rawbtUrl);
    return true;
  } catch (linkErr: any) {
    throw new Error(linkErr?.message || 'RawBT tətbiqi açıla bilmədi');
  }
}
