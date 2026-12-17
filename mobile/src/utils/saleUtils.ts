import { Product } from '../types';

export const STORE_EXPENSES_ENABLED = false;
export const AUTO_CASH_DEDUCTION_CATEGORIES = ['Müştəri qaytarışı'];

export const normAz = (str = '') =>
  String(str).replace(/İ/g, 'i').replace(/\u0307/g, '').toLowerCase().trim();

export const isAutoCashDeductionRecord = (exp: any = {}) =>
  AUTO_CASH_DEDUCTION_CATEGORIES.includes(String(exp?.category || '').trim());

export const isCashExpenseSource = (description = '') => {
  const desc = String(description || '');
  const sourceMatch = desc.match(/\[Mənbə:\s*([^\]]+)\]/i);
  if (sourceMatch) {
    const srcLower = sourceMatch[1].toLowerCase();
    return !(srcLower.includes('bank') || srcLower.includes('kart'));
  }
  return !(desc.includes('Bank') || desc.includes('Kart'));
};

export interface SplitBreakdown {
  hasSplit: boolean;
  cash: number;
  cardTransfer: number;
  terminal: number;
  credit: number;
  totalCard: number;
}

export const parseSplitBreakdown = (note = ''): SplitBreakdown => {
  const splitMatch = String(note || '').match(/\[Qarışıq:\s*([^\]]+)\]/i);
  if (!splitMatch) {
    return { hasSplit: false, cash: 0, cardTransfer: 0, terminal: 0, credit: 0, totalCard: 0 };
  }
  const inner = splitMatch[1];
  const cashM = inner.match(/Nağd:\s*₼?([0-9.,]+)/i);
  const cardM = inner.match(/(?:Kart(?:dan\s*[-–]?\s*karta)?|Card):\s*₼?([0-9.,]+)/i);
  const termM = inner.match(/(?:POS\s*)?Terminal:\s*₼?([0-9.,]+)/i);
  const credM = inner.match(/Kredit:\s*₼?([0-9.,]+)/i);

  const cash = cashM ? (parseFloat(cashM[1].replace(',', '.')) || 0) : 0;
  const cardTransfer = cardM ? (parseFloat(cardM[1].replace(',', '.')) || 0) : 0;
  const terminal = termM ? (parseFloat(termM[1].replace(',', '.')) || 0) : 0;
  const credit = credM ? (parseFloat(credM[1].replace(',', '.')) || 0) : 0;

  return {
    hasSplit: true,
    cash,
    cardTransfer,
    terminal,
    credit,
    totalCard: Number((cardTransfer + terminal).toFixed(2)),
  };
};

export const parseCreditDownpayment = (note = ''): { amount: number; methodLabel: string; bucket: 'cash' | 'terminal' | 'card' } => {
  const normalized = String(note || '').replace(/İ/g, 'I').replace(/\u0307/g, '');
  const downMatch = normalized.match(/\[Ilkin\s+ödəniş:\s*₼?([0-9.,]+)\s*\(([^)]+)\)\]/i);
  if (!downMatch) {
    return { amount: 0, methodLabel: '', bucket: 'cash' };
  }
  const amount = parseFloat(downMatch[1].replace(',', '.')) || 0;
  const methodLabel = downMatch[2].trim();
  const m = normAz(methodLabel);
  let bucket: 'cash' | 'terminal' | 'card' = 'cash';
  if (m.includes('terminal') || m.includes('pos')) bucket = 'terminal';
  else if (m.includes('kart') || m.includes('card') || m.includes('köçür') || m.includes('kocur') || m.includes('transfer')) bucket = 'card';
  return { amount, methodLabel, bucket };
};

export const parseRentalDispatchFee = (d: any): { rentalFee: number; isCash: boolean; paymentMethod: string } | null => {
  if (!d || String(d.reason || '').toUpperCase() !== 'RENTAL') return null;
  let parsed: any = null;
  try {
    parsed = typeof d.notes === 'string' && d.notes.trim().startsWith('{') ? JSON.parse(d.notes) : null;
  } catch (e) {
    parsed = null;
  }
  if (!parsed) return null;
  const rentalFee = Number(parsed.rental_fee || 0);
  const paymentMethod = String(parsed.payment_method || 'Nağd').trim() || 'Nağd';
  const m = normAz(paymentMethod);
  const isCash = !(
    m.includes('kart') ||
    m.includes('card') ||
    m.includes('terminal') ||
    m.includes('pos') ||
    m.includes('bank') ||
    m.includes('kocur') ||
    m.includes('köçür') ||
    m.includes('transfer')
  );
  return {
    rentalFee: Number.isFinite(rentalFee) ? Number(rentalFee.toFixed(2)) : 0,
    isCash,
    paymentMethod,
  };
};

export interface ParsedSaleInfo {
  channel: string;
  paymentMethod: string;
  sellerName?: string | null;
  customerName: string | null;
  customerPhone: string | null;
  unitPrice: number;
  originalGross: number;
  totalAmount: number;
  discount: number;
  discountPercent: number | null;
  costPrice: number;
  totalCost: number;
  profit: number | null;
  kassaAmount: number | null;
  months: number | null;
  bank: string | null;
  birmarketCategory: string | null;
  advanceAmount: number | null;
  advanceRecipient: string | null;
  splitDetails: SplitBreakdown;
  downpaymentAmount: number;
  downpaymentBucket: 'cash' | 'terminal' | 'card';
  isGift: boolean;
  rawNotes: string;
  cleanNote: string;
}

export const getChannelBadge = (channel: string) => {
  const ch = (channel || '').toLowerCase();
  if (ch.includes('birmarket')) {
    return { bg: '#FEF2F2', border: '#FECACA', text: '#DC2626', label: 'Birmarket' };
  }
  if (ch.includes('kredit')) {
    return { bg: '#FFFBEB', border: '#FDE68A', text: '#D97706', label: channel };
  }
  if (ch.includes('instagram')) {
    return { bg: '#FDF2F8', border: '#FBCFE8', text: '#DB2777', label: 'Instagram' };
  }
  if (ch.includes('web site') || ch.includes('website') || ch.includes('sayt')) {
    return { bg: '#EEF2FF', border: '#C7D2FE', text: '#4F46E5', label: 'Web site' };
  }
  if (ch.includes('sosial')) {
    return { bg: '#FAF5FF', border: '#E9D5FF', text: '#9333EA', label: 'Instagram' };
  }
  if (ch.includes('tap.az') || ch.includes('tap')) {
    return { bg: '#ECFDF5', border: '#A7F3D0', text: '#059669', label: 'Tap.az' };
  }
  if (ch.includes('lalafo')) {
    return { bg: '#FFF7ED', border: '#FED7AA', text: '#EA580C', label: 'Lalafo' };
  }
  if (ch.includes('tiktok')) {
    return { bg: '#111827', border: '#374151', text: '#FFFFFF', label: 'TikTok' };
  }
  return { bg: '#EFF6FF', border: '#BFDBFE', text: '#2563EB', label: channel || 'Mağaza' };
};

export const parseSaleNote = (note = '', product?: Partial<Product> | null, quantity = 1): ParsedSaleInfo => {
  const qty = Math.abs(parseFloat(String(quantity)) || 1);
  const prodPrice = product?.sale_price ? Number(product.sale_price) : product?.price ? Number(product.price) : 0;
  const prodCost = product?.purchase_price ? Number(product.purchase_price) : 0;

  const noteNorm = normAz(note);
  const prodNameNorm = normAz(product?.name || '');
  let isGift = false;
  if (prodNameNorm.startsWith('[🎁') || prodNameNorm.includes('hədiyyə') || prodNameNorm.includes('подарок')) {
    isGift = true;
  }
  const giftBlockMatch = noteNorm.match(/\[🎁\s*hədiyyə[^\]]*\]/) || noteNorm.match(/\[hədiyyə[^\]]*\]/);
  if (giftBlockMatch) {
    const giftContent = giftBlockMatch[0];
    if (giftContent.includes('hədiyyə:')) {
      const rawAfterColon = giftContent.replace(/^\[?(?:🎁\s*)?hədiyyə\s*:/, '').replace(/\]$/, '');
      const giftNames = rawAfterColon
        .split(/\),\s*/)
        .map((entry) => entry.replace(/\s*\(x[\d.,]+.*$/, '').trim())
        .filter(Boolean);
      if (prodNameNorm && giftNames.some((gn) => gn === prodNameNorm)) {
        isGift = true;
      }
    } else {
      isGift = true;
    }
  }

  const info: ParsedSaleInfo = {
    channel: 'Mağaza',
    paymentMethod: 'Nağd',
    sellerName: null,
    customerName: null,
    customerPhone: null,
    unitPrice: isGift ? 0 : prodPrice,
    originalGross: isGift ? 0 : prodPrice * qty,
    totalAmount: isGift ? 0 : prodPrice * qty,
    discount: 0,
    discountPercent: null,
    costPrice: prodCost,
    totalCost: prodCost * qty,
    profit: null,
    kassaAmount: null,
    months: null,
    bank: null,
    birmarketCategory: null,
    advanceAmount: null,
    advanceRecipient: null,
    splitDetails: parseSplitBreakdown(note),
    downpaymentAmount: 0,
    downpaymentBucket: 'cash',
    isGift,
    rawNotes: note || '',
    cleanNote: '',
  };

  if (!note) {
    info.profit = info.totalAmount - info.totalCost;
    return info;
  }

  // 1. Channel
  const channelMatch = note.match(/\[Kanal:\s*([^\]]+)\]/i);
  if (channelMatch) {
    info.channel = channelMatch[1].trim();
    if (info.channel.toLowerCase().startsWith('kredit - ')) {
      info.bank = info.channel.replace(/kredit - /i, '').trim();
      info.channel = 'Mağaza';
    }
  }

  const bankTagMatch = note.match(/\[Bank:\s*([^\]]+)\]/i);
  if (bankTagMatch) {
    info.bank = bankTagMatch[1].trim();
  }

  const sellerMatch = note.match(/\[(?:Satıcı|Kassir|Seller|Satan):\s*([^\]]+)\]/i);
  if (sellerMatch) {
    info.sellerName = sellerMatch[1].trim();
  }

  // 2. Customer
  const customerMatch = note.match(/\[Müştəri:\s*([^\]]+)\]/i);
  if (customerMatch) {
    const custRaw = customerMatch[1].trim();
    const phoneMatch = custRaw.match(/\(([^)]+)\)/);
    if (phoneMatch) {
      info.customerPhone = phoneMatch[1].trim();
      info.customerName = custRaw.replace(/\([^)]+\)/, '').trim();
    } else {
      info.customerName = custRaw;
    }
  }

  // 3. Payment Method (matching web dailySalesReportService.js priorities)
  const payMatch = note.match(/\(Ödəniş:\s*([^)]+)\)/i);
  if (payMatch) {
    const rawPay = payMatch[1].trim();
    const lowerPay = normAz(rawPay);
    if (lowerPay === 'nəqd' || lowerPay === 'nağd' || lowerPay === 'cash' || lowerPay === 'neqd' || lowerPay === 'nagd') {
      info.paymentMethod = 'Nağd';
    } else if (lowerPay.includes('split') || lowerPay.includes('qarışıq') || lowerPay.includes('bölünmüş')) {
      info.paymentMethod = 'Qarışıq (Bölünmüş)';
    } else if (lowerPay.includes('terminal') || lowerPay.includes('pos')) {
      info.paymentMethod = 'POS Terminal';
    } else if (lowerPay.includes('birmarket')) {
      info.paymentMethod = 'Birmarket';
    } else if (
      lowerPay.includes('kredit') ||
      lowerPay.includes('birkart') ||
      lowerPay.includes('tamkart') ||
      lowerPay.includes('birbank') ||
      lowerPay.includes('ferrum') ||
      lowerPay.includes('abb kredit') ||
      lowerPay.includes('kapital kredit')
    ) {
      info.paymentMethod = 'Kredit';
    } else if (lowerPay.includes('kart') || lowerPay.includes('card')) {
      info.paymentMethod = 'Kartdan karta';
    } else if (lowerPay.includes('köçürmə') || lowerPay.includes('kocurme') || lowerPay.includes('transfer')) {
      info.paymentMethod = 'Köçürmə';
    } else if (lowerPay.includes('nisyə') || lowerPay.includes('nisye') || lowerPay.includes('borc')) {
      info.paymentMethod = 'Nisyə';
    } else if (lowerPay.includes('beh') || lowerPay.includes('avans')) {
      info.paymentMethod = 'Beh (Avans)';
    } else {
      info.paymentMethod = rawPay;
    }
  } else if (/\[Qarışıq:|split|qarışıq|bölünmüş/i.test(note)) {
    info.paymentMethod = 'Qarışıq (Bölünmüş)';
  } else if (/birmarket/i.test(note) || /birmarket/i.test(info.channel)) {
    info.paymentMethod = 'Birmarket';
  } else if (/\[Bank:\s*[^\]]+\]|Kredit\s+Satışı|kredit|ferrum/i.test(note) || /kredit/i.test(info.channel)) {
    info.paymentMethod = 'Kredit';
  } else if (/\[Avans:/i.test(note)) {
    info.paymentMethod = 'Beh (Avans)';
  } else if (/xərc|расход|expense/i.test(note)) {
    info.paymentMethod = 'Digər xərclər';
  } else if (/beh|avans/i.test(note)) {
    info.paymentMethod = 'Beh (Avans)';
  } else if (/nisyə|borc/i.test(note)) {
    info.paymentMethod = 'Nisyə';
  } else if (/terminal|pos/i.test(note)) {
    info.paymentMethod = 'POS Terminal';
  } else if (/kart|card/i.test(note)) {
    info.paymentMethod = 'Kartdan karta';
  } else if (/köçürmə|kocurme|transfer/i.test(note)) {
    info.paymentMethod = 'Köçürmə';
  } else {
    info.paymentMethod = 'Nağd';
  }

  // Advance & Credit Downpayment detection
  const avansMatch = note.match(/\[Avans:\s*[^0-9\s]*\s*([0-9.,]+)[^\]]*\]/i);
  if (avansMatch) {
    info.advanceAmount = parseFloat(avansMatch[1].replace(',', '.'));
  }
  const alanMatch = note.match(/\[Avans Alan:\s*([^\]]+)\]/i);
  if (alanMatch) {
    info.advanceRecipient = alanMatch[1].trim();
  }
  const dp = parseCreditDownpayment(note);
  info.downpaymentAmount = dp.amount;
  info.downpaymentBucket = dp.bucket;

  // 4. Stored price / total if saved in note
  const priceMatch = note.match(/\[Qiymət:\s*₼?([0-9.,]+)\]/i);
  if (priceMatch) {
    info.unitPrice = isGift ? 0 : parseFloat(priceMatch[1].replace(',', '.'));
  }
  const originalGross = isGift ? 0 : info.unitPrice * qty;
  info.originalGross = originalGross;

  // 5. Discount detection (supports [Endirim: 10% (-₼15.00)], [Endirim: ₼5.00], [Скидка: 5], [Endirim: 10%])
  let discountAmount = 0;
  let discountPercent: number | null = null;
  const discBracketMatch = note.match(/\[(?:Endirim|Скидка|Discount):\s*([^\]]+)\]/i);
  if (discBracketMatch && !isGift) {
    const inner = discBracketMatch[1].trim();
    const pctWithAmt = inner.match(/([0-9.,]+)\s*%\s*\(\s*-?\s*₼?\s*([0-9.,]+)\s*\)/);
    if (pctWithAmt) {
      discountPercent = parseFloat(pctWithAmt[1].replace(',', '.'));
      discountAmount = parseFloat(pctWithAmt[2].replace(',', '.'));
    } else {
      const simpleDisc = inner.match(/^₼?([0-9.,]+)(%?)$/);
      if (simpleDisc) {
        if (simpleDisc[2] === '%') {
          discountPercent = parseFloat(simpleDisc[1].replace(',', '.'));
          discountAmount = (originalGross * discountPercent) / 100;
        } else {
          discountAmount = parseFloat(simpleDisc[1].replace(',', '.'));
        }
      }
    }
  } else if (!isGift) {
    const looseDiscMatch = note.match(/(?:endirim|скидка|discount)\s*:\s*₼?([0-9.,]+)(%?)/i);
    if (looseDiscMatch) {
      if (looseDiscMatch[2] === '%') {
        discountPercent = parseFloat(looseDiscMatch[1].replace(',', '.'));
        discountAmount = (originalGross * discountPercent) / 100;
      } else {
        discountAmount = parseFloat(looseDiscMatch[1].replace(',', '.'));
      }
    }
  }

  const totalMatch = note.match(/\[Məbləğ:\s*₼?([0-9.,]+)\]/i) || note.match(/\[Cəmi:\s*₼?([0-9.,]+)\]/i);
  if (totalMatch && !isGift) {
    info.totalAmount = parseFloat(totalMatch[1].replace(',', '.'));
    if (discountAmount === 0 && info.totalAmount < originalGross && info.unitPrice > 0) {
      discountAmount = Math.max(0, originalGross - info.totalAmount);
    }
  } else if (!isGift) {
    info.totalAmount = Math.max(0, originalGross - discountAmount);
  } else {
    info.totalAmount = 0;
  }

  info.discount = discountAmount;
  info.discountPercent = discountPercent;

  // 6. Birmarket details
  const birmarketMatch = note.match(/Satış\s*\(([^)]+)\):\s*Kassaya\/Saytda:\s*₼?([0-9.,]+),\s*Mənfəət:\s*₼?([0-9.,]+)/i);
  if (birmarketMatch) {
    info.birmarketCategory = birmarketMatch[1].trim();
    info.kassaAmount = parseFloat(birmarketMatch[2].replace(',', '.'));
    info.profit = parseFloat(birmarketMatch[3].replace(',', '.'));
  }

  // 7. Credit details (both modern "Kredit Satışı (Bank - 12 ay): Müqavilə:..." and legacy "Kredit Satışı (12 ay): Kassaya:...")
  const creditNewMatch = note.match(/Kredit\s+Satışı\s*\(\s*([^-\)]+?)\s*-\s*(\d{1,2})\s*ay\s*\)\s*:\s*Müqavilə:\s*₼?([0-9.,]+)/i);
  if (creditNewMatch) {
    if (!info.bank) info.bank = creditNewMatch[1].trim();
    info.months = parseInt(creditNewMatch[2], 10);
    const kassaM = note.match(/Kassaya:\s*₼?([0-9.,]+)/i);
    const profM = note.match(/Mənfəət:\s*₼?([0-9.,]+)/i);
    if (kassaM) info.kassaAmount = parseFloat(kassaM[1].replace(',', '.'));
    if (profM) info.profit = parseFloat(profM[1].replace(',', '.'));
  } else {
    const creditLegacyMatch = note.match(/Kredit Satışı\s*\(([0-9]+)\s*ay\):\s*Kassaya:\s*₼?([0-9.,]+),\s*Mənfəət:\s*₼?([0-9.,]+)/i);
    if (creditLegacyMatch) {
      info.months = parseInt(creditLegacyMatch[1], 10);
      info.kassaAmount = parseFloat(creditLegacyMatch[2].replace(',', '.'));
      info.profit = parseFloat(creditLegacyMatch[3].replace(',', '.'));
    } else {
      const mMatch = note.match(/\b(\d{1,2})\s*ay\b/i);
      if (mMatch && info.paymentMethod === 'Kredit') {
        info.months = parseInt(mMatch[1], 10);
      }
    }
  }

  // Fallback profit calculation if not parsed
  if (info.profit === null) {
    info.profit = info.totalAmount - info.totalCost;
  }

  // Extract clean custom note (strip metadata brackets)
  const qeydMatch = note.match(/\[Qeyd:\s*([^\]]+)\]/i);
  info.cleanNote = qeydMatch
    ? qeydMatch[1].trim()
    : note
        .replace(/\[Kanal:[^\]]+\]/gi, '')
        .replace(/\[Bank:[^\]]+\]/gi, '')
        .replace(/\[Satıcı:[^\]]+\]/gi, '')
        .replace(/\[Kassir:[^\]]+\]/gi, '')
        .replace(/\[Müştəri:[^\]]+\]/gi, '')
        .replace(/\[Qiymət:[^\]]+\]/gi, '')
        .replace(/\[Endirim:[^\]]+\]/gi, '')
        .replace(/\[Скидка:[^\]]+\]/gi, '')
        .replace(/\[Discount:[^\]]+\]/gi, '')
        .replace(/\[Məbləğ:[^\]]+\]/gi, '')
        .replace(/\[Cəmi:[^\]]+\]/gi, '')
        .replace(/\[Avans:[^\]]+\]/gi, '')
        .replace(/\[Avans Alan:[^\]]+\]/gi, '')
        .replace(/\[Qarışıq:[^\]]+\]/gi, '')
        .replace(/\[İlkin ödəniş:[^\]]+\]/gi, '')
        .replace(/\[Kreditə qalan:[^\]]+\]/gi, '')
        .replace(/\[SaleID:[^\]]+\]/gi, '')
        .replace(/\[🎁[^\]]+\]/gi, '')
        .replace(/^Məhsul Satışı\s*\(Ödəniş:[^)]+\)/gi, '')
        .replace(/^POS Satış\s*#[A-Z0-9-]+\s*\(Ödəniş:[^)]+\)/gi, '')
        .trim();

  return info;
};

export const EDITABLE_PAYMENT_OPTIONS = [
  { key: 'cash', label: 'Nağd' },
  { key: 'terminal', label: 'POS Terminal' },
  { key: 'card', label: 'Kartdan karta' },
  { key: 'transfer', label: 'Köçürmə' },
  { key: 'birmarket', label: 'Birmarket' },
  { key: 'split', label: 'Qarışıq' },
  { key: 'credit', label: 'Kredit' },
] as const;

export const DEFAULT_EDITABLE_CHANNELS = [
  'Mağaza',
  'Instagram',
  'Web site',
  'Birmarket',
  'Tap.az',
  'Lalafo',
  'TikTok',
];

export const detectSalePaymentMeta = (saleInfo: ParsedSaleInfo, rawNote = '') => {
  const pm = String(saleInfo?.paymentMethod || '').toLowerCase();
  let paymentKey = '__keep__';
  if (pm === 'nağd' || pm === 'cash') paymentKey = 'cash';
  else if (pm.includes('terminal') || pm.includes('pos')) paymentKey = 'terminal';
  else if (pm.includes('kartdan')) paymentKey = 'card';
  else if (pm.includes('köçürmə') || pm.includes('transfer')) paymentKey = 'transfer';
  else if (pm.includes('birmarket')) paymentKey = 'birmarket';
  else if (pm.includes('qarışıq') || pm.includes('split')) paymentKey = 'split';
  else if (pm.includes('kredit')) paymentKey = 'credit';

  const splitCash = saleInfo?.splitDetails?.cash || 0;
  const splitCard = saleInfo?.splitDetails?.cardTransfer || 0;
  const splitTerminal = saleInfo?.splitDetails?.terminal || 0;
  const splitCredit = saleInfo?.splitDetails?.credit || 0;
  let splitCreditBank = 'Birkart';
  let splitCreditMonths = 12;

  const splitText = rawNote.match(/\[Qarışıq:\s*([^\]]+)\]/i)?.[1] || '';
  if (splitText) {
    const crMeta = splitText.match(/Kredit:\s*₼?[0-9.,]+\s*\(\s*([^-\)]+?)\s*-\s*(\d{1,2})\s*ay/i);
    if (crMeta) {
      splitCreditBank = crMeta[1].trim() || 'Birkart';
      splitCreditMonths = parseInt(crMeta[2], 10) || 12;
    }
  }

  let downpaymentMethod: 'cash' | 'terminal' | 'card' = 'cash';
  if (saleInfo?.downpaymentBucket === 'terminal') downpaymentMethod = 'terminal';
  else if (saleInfo?.downpaymentBucket === 'card') downpaymentMethod = 'card';

  const birmarketCategory: 'Alətlər' | 'Aksesuarlar' = /aksesuar/i.test(saleInfo?.birmarketCategory || rawNote)
    ? 'Aksesuarlar'
    : 'Alətlər';
  const birmarketNoCommission = /komissiyasız/i.test(saleInfo?.birmarketCategory || rawNote);

  return {
    paymentKey,
    bank: saleInfo?.bank || 'Birkart',
    months: saleInfo?.months ? Number(saleInfo.months) : 12,
    downpaymentAmount: saleInfo?.downpaymentAmount > 0 ? String(saleInfo.downpaymentAmount) : '',
    downpaymentMethod,
    birmarketCategory,
    birmarketNoCommission,
    splitCash,
    splitCard,
    splitTerminal,
    splitCredit,
    splitCreditBank,
    splitCreditMonths,
  };
};

export interface RewriteSaleMetaOptions {
  channel?: string;
  paymentKey?: string;
  bank?: string;
  months?: number;
  downpaymentAmount?: number;
  downpaymentMethod?: 'cash' | 'terminal' | 'card';
  creditContractTotal?: number;
  creditMonthlyPayment?: number;
  creditGrossAmount?: number;
  creditPureProfit?: number;
  creditNetAmount?: number;
  birmarketCategory?: 'Alətlər' | 'Aksesuarlar';
  birmarketNoCommission?: boolean;
  birmarketGrossAmount?: number;
  birmarketPureProfit?: number;
  splitCash?: number;
  splitCard?: number;
  splitTerminal?: number;
  splitCredit?: number;
  splitCreditBank?: string;
  splitCreditMonths?: number;
  splitCreditContract?: number;
}

export const rewriteSaleNotePaymentAndChannel = (rawNote = '', opts: RewriteSaleMetaOptions = {}) => {
  const {
    channel = 'Mağaza',
    paymentKey = '__keep__',
    bank = 'Birkart',
    months = 12,
    downpaymentAmount = 0,
    downpaymentMethod = 'cash',
    creditContractTotal = 0,
    creditMonthlyPayment = 0,
    creditGrossAmount = 0,
    creditPureProfit = 0,
    creditNetAmount = 0,
    birmarketCategory = 'Alətlər',
    birmarketNoCommission = false,
    birmarketGrossAmount = 0,
    birmarketPureProfit = 0,
    splitCash = 0,
    splitCard = 0,
    splitTerminal = 0,
    splitCredit = 0,
    splitCreditBank = 'Birkart',
    splitCreditMonths = 12,
    splitCreditContract = 0,
  } = opts;

  let note = String(rawNote || '');

  const origExplicitBank = note.match(/\[Bank:\s*([^\]]+)\]/i)?.[1]?.trim() || '';
  const origLegacyChanBank = note.match(/\[Kanal:\s*Kredit\s*-\s*([^\]]+)\]/i)?.[1]?.trim() || '';
  const origParensBankMatch = note.match(/(?:Kredit Satışı|Kredit)\s*\(\s*([^-\)]+?)\s*-\s*\d{1,2}\s*ay\b/i);
  const origParensBank =
    origParensBankMatch && !/^\d+\s*ay/i.test(origParensBankMatch[1].trim())
      ? origParensBankMatch[1].trim()
      : '';
  const preservedBank = origExplicitBank || origLegacyChanBank || origParensBank;

  note = note.replace(/\[Kanal:[^\]]+\]/gi, '');

  const cleanChannel = String(channel || 'Mağaza').trim() || 'Mağaza';
  const cleanBank = String(bank || 'Birkart').trim() || 'Birkart';
  const parsedMonths = parseInt(String(months), 10) || 12;

  if (paymentKey && paymentKey !== '__keep__') {
    note = note
      .replace(/\[Bank:[^\]]+\]/gi, '')
      .replace(/\[Qarışıq:[^\]]+\]/gi, '')
      .replace(/\(Ödəniş:[^)]+\)/gi, '')
      .replace(/\(Оплата:[^)]+\)/gi, '')
      .replace(/Kredit\s+Satışı\s*\([^)]+\)\s*:?\s*(?:Müqavilə:[^,\[]*,?\s*)?(?:Aylıq:[^,\[]*,?\s*)?(?:Kassaya:[^,\[]*,?\s*)?(?:Mənfəət:[^,\[]*,?\s*)?/gi, '')
      .replace(/Kredit\s*\([^)]+\)/gi, '')
      .replace(/\[İlkin ödəniş:[^\]]+\]/gi, '')
      .replace(/\[Kreditə qalan:[^\]]+\]/gi, '')
      .replace(/Satış\s*\([^)]+\):\s*Kassaya\/Saytda:[^,\[]*,?\s*(?:Mənfəət:[^,\[]*,?\s*)?/gi, '');

    const payOption = EDITABLE_PAYMENT_OPTIONS.find((o) => o.key === paymentKey);
    const payLabel = payOption ? payOption.label : 'Nağd';

    let paymentSnippet = `Məhsul Satışı (Ödəniş: ${payLabel})`;
    if (paymentKey === 'split') {
      const c = Math.max(0, Number(splitCash) || 0);
      const k = Math.max(0, Number(splitCard) || 0);
      const t = Math.max(0, Number(splitTerminal) || 0);
      const cr = Math.max(0, Number(splitCredit) || 0);
      let spText = `[Qarışıq: Nağd: ₼${c.toFixed(2)}, Kartdan karta: ₼${k.toFixed(2)}, POS Terminal: ₼${t.toFixed(2)}`;
      if (cr > 0) {
        spText += `, Kredit: ₼${cr.toFixed(2)} (${splitCreditBank} - ${splitCreditMonths} ay, Müqavilə: ₼${Number(splitCreditContract || cr).toFixed(2)})`;
      }
      spText += ']';
      paymentSnippet = `Məhsul Satışı (Ödəniş: Qarışıq) ${spText}`;
    } else if (paymentKey === 'credit') {
      const numDown = Math.max(0, Number(downpaymentAmount) || 0);
      const downLabel = downpaymentMethod === 'card' ? 'Kartdan karta' : downpaymentMethod === 'terminal' ? 'POS Terminal' : 'Nağd';
      const isFerrum = cleanBank.toLowerCase().includes('ferrum');
      let crNote = isFerrum
        ? `Kredit Satışı (${cleanBank} - ${parsedMonths} ay): Müqavilə: ₼${Number(creditContractTotal || 0).toFixed(2)}, Aylıq: ₼${Number(creditMonthlyPayment || 0).toFixed(2)}, Kassaya: ₼${Number(creditGrossAmount || 0).toFixed(2)}, Mənfəət: ₼${Number(creditPureProfit || 0).toFixed(2)} (Ödəniş: Kredit)`
        : `Kredit Satışı (${cleanBank} - ${parsedMonths} ay): Müqavilə: ₼${Number(creditContractTotal || 0).toFixed(2)}, Aylıq: ₼${Number(creditMonthlyPayment || 0).toFixed(2)}, Mənfəət: ₼${Number(creditPureProfit || 0).toFixed(2)} (Ödəniş: Kredit)`;
      if (numDown > 0) {
        crNote += ` [İlkin ödəniş: ₼${numDown.toFixed(2)} (${downLabel})] [Kreditə qalan: ₼${Number(creditNetAmount || 0).toFixed(2)}]`;
      }
      paymentSnippet = crNote;
    } else if (paymentKey === 'birmarket') {
      const catLabel = birmarketCategory + (birmarketNoCommission ? ' - Komissiyasız' : '');
      paymentSnippet = `Satış (${catLabel}): Kassaya/Saytda: ₼${Number(birmarketGrossAmount || 0).toFixed(2)}, Mənfəət: ₼${Number(birmarketPureProfit || 0).toFixed(2)} (Ödəniş: Birmarket)`;
    }

    if (/^\s*Məhsul Satışı\b/i.test(note)) {
      note = note.replace(/^\s*Məhsul Satışı\b\s*/i, `${paymentSnippet} `);
    } else {
      note = `${paymentSnippet} ${note}`;
    }
  }

  note = note.replace(/\s{2,}/g, ' ').trim();
  const hasBankTagAlready = /\[Bank:\s*[^\]]+\]/i.test(note);
  const effectiveBankToKeep =
    paymentKey === 'credit'
      ? cleanBank
      : paymentKey === '__keep__' && !hasBankTagAlready && preservedBank
      ? preservedBank
      : '';
  const bankPrefix = effectiveBankToKeep ? `[Bank: ${effectiveBankToKeep}] ` : '';
  return `[Kanal: ${cleanChannel}] ${bankPrefix}${note}`.trim();
};
