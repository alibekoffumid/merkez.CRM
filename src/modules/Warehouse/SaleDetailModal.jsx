import React, { useState } from 'react';
import { 
  X, 
  ShoppingBag, 
  Calendar, 
  Clock, 
  CreditCard, 
  User, 
  Phone, 
  Warehouse as WarehouseIcon, 
  Tag, 
  Barcode as BarcodeIcon, 
  DollarSign, 
  Package, 
  CheckCircle2, 
  Printer, 
  Trash2, 
  Copy, 
  Check, 
  TrendingUp, 
  Layers, 
  FileText,
  Building,
  Coins,
  ArrowUpRight,
  ShieldCheck,
  Receipt,
  RotateCcw,
  ArrowLeftRight,
  Edit2,
  Percent,
  Save,
  Loader2
} from 'lucide-react';
import ModalPortal from '../../components/Common/ModalPortal';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-hot-toast';
import { supabase } from '../../supabaseClient';
import { printThermalReceipt57mm } from './thermalReceiptService';
import Dropdown from '../../components/Common/Dropdown';
import {
  BANK_LIST,
  getMergedBankList,
  getAvailableBankMonths,
  getBankPercentForMonth,
  calculateCreditMetrics,
  calculateBirmarketMetrics
} from './paymentCalculators';

export const formatUnitName = (rawUnit, lang = 'az') => {
  if (!rawUnit) return lang === 'az' ? 'əd' : lang === 'ru' ? 'шт.' : 'pcs';

  const u = String(rawUnit).trim().toLowerCase();

  if (['pcs', 'piece', 'pieces', 'ədəd', 'əd', 'əd.', 'ед', 'ед.', 'шт', 'шт.', 'штука'].includes(u)) {
    return lang === 'az' ? 'əd' : lang === 'ru' ? 'шт.' : 'pcs';
  }
  if (['pack', 'paket', 'пакет', 'пачка', 'упаковка', 'упак', 'уп', 'bağlama', 'baglama'].includes(u)) {
    return lang === 'az' ? 'Paket' : lang === 'ru' ? 'Пачка' : 'pack';
  }
  if (['kg', 'kiloqram', 'килограмм', 'кг', 'kq'].includes(u)) {
    return lang === 'az' ? 'Kq' : lang === 'ru' ? 'Кг' : 'kg';
  }
  if (['g', 'q', 'gram', 'qram', 'грамм', 'гр', 'г'].includes(u)) {
    return lang === 'az' ? 'Qram' : lang === 'ru' ? 'Грамм' : 'g';
  }
  if (['liter', 'litr', 'литр', 'л', 'l'].includes(u)) {
    return lang === 'az' ? 'Litr' : lang === 'ru' ? 'Литр' : 'liter';
  }
  if (['ml', 'millilitr', 'миллилитр', 'мл'].includes(u)) {
    return lang === 'az' ? 'Ml' : lang === 'ru' ? 'Мл' : 'ml';
  }
  if (['bottle', 'şüşə', 'suse', 'бутылка', 'бут'].includes(u)) {
    return lang === 'az' ? 'Şüşə' : lang === 'ru' ? 'Бутылка' : 'bottle';
  }
  if (['m', 'metr', 'метр', 'м'].includes(u)) {
    return lang === 'az' ? 'Metr' : lang === 'ru' ? 'Метр' : 'm';
  }
  if (['m2', 'm²', 'kv.m', 'кв.м'].includes(u)) {
    return 'm²';
  }

  return rawUnit.charAt(0).toUpperCase() + rawUnit.slice(1);
};

// Channel badge colors & styles
export const getChannelBadge = (channel) => {
  const ch = (channel || '').toLowerCase();
  if (ch.includes('birmarket')) {
    return { bg: 'bg-red-50 text-red-700 border-red-200', label: 'Birmarket' };
  }
  if (ch.includes('kredit')) {
    return { bg: 'bg-amber-50 text-amber-700 border-amber-200', label: channel };
  }
  if (ch.includes('instagram')) {
    return { bg: 'bg-pink-50 text-pink-700 border-pink-200', label: 'Instagram' };
  }
  if (ch.includes('web site') || ch.includes('website') || ch.includes('sayt')) {
    return { bg: 'bg-indigo-50 text-indigo-700 border-indigo-200', label: 'Web site' };
  }
  if (ch.includes('sosial')) {
    return { bg: 'bg-purple-50 text-purple-700 border-purple-200', label: 'Instagram' };
  }
  if (ch.includes('tap.az') || ch.includes('tap')) {
    return { bg: 'bg-emerald-50 text-emerald-700 border-emerald-200', label: 'Tap.az' };
  }
  if (ch.includes('lalafo')) {
    return { bg: 'bg-orange-50 text-orange-700 border-orange-200', label: 'Lalafo' };
  }
  if (ch.includes('tiktok')) {
    return { bg: 'bg-slate-900 text-white border-slate-700', label: 'TikTok' };
  }
  return { bg: 'bg-blue-50 text-blue-700 border-blue-200', label: channel || 'Mağaza' };
};

const EDITABLE_PAYMENT_OPTIONS = [
  { key: 'cash', label: 'Nağd', az: 'Nağd', ru: 'Наличные', en: 'Cash' },
  { key: 'terminal', label: 'POS Terminal', az: 'POS Terminal', ru: 'POS-терминал', en: 'POS Terminal' },
  { key: 'card', label: 'Kartdan karta', az: 'Kartdan karta', ru: 'С карты на карту', en: 'Card transfer' },
  { key: 'transfer', label: 'Köçürmə', az: 'Köçürmə', ru: 'Перевод', en: 'Bank transfer' },
  { key: 'birmarket', label: 'Birmarket', az: 'Birmarket', ru: 'Birmarket', en: 'Birmarket' },
  { key: 'split', label: 'Qarışıq', az: 'Qarışıq', ru: 'Смешанная', en: 'Split' },
  { key: 'credit', label: 'Kredit', az: 'Kredit', ru: 'Кредит', en: 'Credit' }
];

const DEFAULT_EDITABLE_CHANNELS = [
  'Mağaza',
  'Instagram',
  'Web site',
  'Birmarket',
  'Tap.az',
  'Lalafo',
  'TikTok'
];

const detectSalePaymentMeta = (saleInfo, rawNote = '') => {
  const pm = (saleInfo?.paymentMethod || '').toLowerCase();
  let paymentKey = '__keep__';
  if (pm === 'nağd' || pm === 'cash') paymentKey = 'cash';
  else if (pm.includes('terminal') || pm.includes('pos')) paymentKey = 'terminal';
  else if (pm.includes('kartdan')) paymentKey = 'card';
  else if (pm.includes('köçürmə') || pm.includes('transfer')) paymentKey = 'transfer';
  else if (pm.includes('birmarket')) paymentKey = 'birmarket';
  else if (pm.includes('qarışıq') || pm.includes('split')) paymentKey = 'split';
  else if (pm.includes('kredit')) paymentKey = 'credit';

  let splitCash = 0;
  let splitCard = 0;
  let splitTerminal = 0;
  let splitCredit = 0;
  let splitCreditBank = 'Birkart';
  let splitCreditMonths = 12;

  const splitText = saleInfo?.splitBreakdown || (rawNote.match(/\[Qarışıq:\s*([^\]]+)\]/i)?.[1] || '');
  if (splitText) {
    const cM = splitText.match(/Nağd:\s*₼?([0-9.,]+)/i);
    const kM = splitText.match(/(?:Kart(?:dan\s*karta)?|Card):\s*₼?([0-9.,]+)/i);
    const tM = splitText.match(/(?:POS\s*)?Terminal:\s*₼?([0-9.,]+)/i);
    const crM = splitText.match(/Kredit:\s*₼?([0-9.,]+)/i);
    const crMeta = splitText.match(/Kredit:\s*₼?[0-9.,]+\s*\(\s*([^-\)]+?)\s*-\s*(\d{1,2})\s*ay/i);
    if (cM) splitCash = parseFloat(cM[1].replace(',', '.')) || 0;
    if (kM) splitCard = parseFloat(kM[1].replace(',', '.')) || 0;
    if (tM) splitTerminal = parseFloat(tM[1].replace(',', '.')) || 0;
    if (crM) splitCredit = parseFloat(crM[1].replace(',', '.')) || 0;
    if (crMeta) {
      splitCreditBank = crMeta[1].trim() || 'Birkart';
      splitCreditMonths = parseInt(crMeta[2], 10) || 12;
    }
  }

  let downpaymentMethodKey = 'cash';
  const dm = String(saleInfo?.downpaymentMethod || '').toLowerCase();
  if (dm.includes('terminal') || dm.includes('pos')) downpaymentMethodKey = 'terminal';
  else if (dm.includes('kart')) downpaymentMethodKey = 'card';

  const birmarketCategory = /aksesuar/i.test(saleInfo?.birmarketCategory || rawNote) ? 'Aksesuarlar' : 'Alətlər';
  const birmarketNoCommission = /komissiyasız/i.test(saleInfo?.birmarketCategory || rawNote);

  return {
    paymentKey,
    bank: saleInfo?.bank || 'Birkart',
    months: saleInfo?.months ? Number(saleInfo.months) : 12,
    downpaymentAmount: saleInfo?.downpaymentAmount > 0 ? String(saleInfo.downpaymentAmount) : '',
    downpaymentMethod: downpaymentMethodKey,
    birmarketCategory,
    birmarketNoCommission,
    splitCash,
    splitCard,
    splitTerminal,
    splitCredit,
    splitCreditBank,
    splitCreditMonths
  };
};

const rewriteSaleNotePaymentAndChannel = (rawNote = '', opts = {}) => {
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
    splitCreditContract = 0
  } = opts;

  let note = String(rawNote || '');

  // Preserve bank from existing tags / legacy "[Kanal: Kredit - Bank]" before stripping "[Kanal: ...]"
  const origExplicitBank = note.match(/\[Bank:\s*([^\]]+)\]/i)?.[1]?.trim() || '';
  const origLegacyChanBank = note.match(/\[Kanal:\s*Kredit\s*-\s*([^\]]+)\]/i)?.[1]?.trim() || '';
  const origParensBankMatch = note.match(/(?:Kredit Satışı|Kredit)\s*\(\s*([^-\)]+?)\s*-\s*\d{1,2}\s*ay\b/i);
  const origParensBank = (origParensBankMatch && !/^\d+\s*ay/i.test(origParensBankMatch[1].trim()))
    ? origParensBankMatch[1].trim()
    : '';
  const preservedBank = origExplicitBank || origLegacyChanBank || origParensBank;

  // Always preserve bracketed tail tags ([Satıcı], [Müştəri], [Qiymət], [Endirim], [Məbləğ], [SaleID], [STATUS], etc.)
  note = note.replace(/\[Kanal:[^\]]+\]/gi, '');

  const cleanChannel = String(channel || 'Mağaza').trim() || 'Mağaza';
  const cleanBank = String(bank || 'Birkart').trim() || 'Birkart';
  const parsedMonths = parseInt(months, 10) || 12;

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
  const effectiveBankToKeep = paymentKey === 'credit'
    ? cleanBank
    : (paymentKey === '__keep__' && !hasBankTagAlready && preservedBank ? preservedBank : '');
  const bankPrefix = effectiveBankToKeep ? `[Bank: ${effectiveBankToKeep}] ` : '';
  return `[Kanal: ${cleanChannel}] ${bankPrefix}${note}`.trim();
};

export const parseSaleNote = (note = '', product = null, quantity = 1, isAdmin = true) => {
  const qty = Math.abs(parseFloat(quantity) || 1);
  const prodPrice = product?.price ? Number(product.price) : 0;
  const prodCost = isAdmin && product?.purchase_price ? Number(product.purchase_price) : null;

  const info = {
    channel: 'Mağaza',
    paymentMethod: 'Nağd',
    sellerName: null,
    customerName: null,
    customerPhone: null,
    unitPrice: prodPrice,
    totalAmount: prodPrice * qty,
    costPrice: prodCost,
    totalCost: prodCost !== null ? prodCost * qty : null,
    profit: null,
    kassaAmount: null,
    months: null,
    bank: null,
    birmarketCategory: null,
    advanceAmount: null,
    advanceRecipient: null,
    expenseCategory: null,
    expenseDescription: null,
    expenseRecipient: null,
    rawNotes: note || '',
    cleanNote: ''
  };

  if (!note) {
    if (isAdmin && info.totalCost !== null) {
      info.profit = (info.totalAmount - info.totalCost);
    }
    return info;
  }

  // 1. Channel
  const channelMatch = note.match(/\[Kanal:\s*([^\]]+)\]/i);
  if (channelMatch) {
    const rawChan = channelMatch[1].trim();
    if (rawChan.toLowerCase().startsWith('kredit - ')) {
      info.bank = rawChan.replace(/kredit - /i, '').trim();
      info.channel = 'Mağaza';
    } else {
      info.channel = rawChan;
    }
  }

  // 1.1. Bank & Credit Duration (months)
  const explicitBankTag = note.match(/\[Bank:\s*([^\]]+)\]/i);
  const parensBankMatch = note.match(/(?:Kredit Satışı|Kredit)\s*\(\s*([^-\)]+?)\s*-\s*\d{1,2}\s*ay\b/i);
  if (explicitBankTag) {
    info.bank = explicitBankTag[1].trim();
  } else if (parensBankMatch && !/^\d+\s*ay/i.test(parensBankMatch[1].trim())) {
    info.bank = parensBankMatch[1].trim();
  }

  const monthsFromParens = note.match(/(?:Kredit[^()\n]*)\([^)]*?(\d{1,2})\s*ay\b/i);
  if (monthsFromParens) {
    info.months = parseInt(monthsFromParens[1], 10);
  } else if (/kredit/i.test(note)) {
    const looseMonths = note.match(/\b(\d{1,2})\s*ay(?:lıq|liq)?\b/i);
    if (looseMonths) info.months = parseInt(looseMonths[1], 10);
  }

  // 1.5. Seller / Cashier
  const sellerMatch = note.match(/\[(?:Satıcı|Kassir|Seller):\s*([^\]]+)\]/i);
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

  // 3. Payment Method
  const payMatch = note.match(/\(Ödəniş:\s*([^)]+)\)/i);
  if (payMatch) {
    const raw = payMatch[1].trim();
    const lower = raw.replace(/İ/g, 'i').replace(/\u0307/g, '').toLowerCase();
    if (lower === 'nəqd' || lower === 'nağd' || lower === 'cash' || lower === 'neqd' || lower === 'nagd') {
      info.paymentMethod = 'Nağd';
    } else if (lower.includes('terminal') || lower.includes('pos')) {
      info.paymentMethod = 'POS Terminal';
    } else if (lower.includes('qarışıq') || lower.includes('bölünmüş') || lower.includes('split')) {
      info.paymentMethod = 'Qarışıq (Bölünmüş)';
    } else if (lower.includes('birmarket')) {
      info.paymentMethod = 'Birmarket';
    } else if (
      lower.includes('kredit') ||
      lower.includes('birkart') ||
      lower.includes('tamkart') ||
      lower.includes('birbank') ||
      lower.includes('ferrum') ||
      lower.includes('abb kredit') ||
      lower.includes('kapital kredit')
    ) {
      info.paymentMethod = 'Kredit';
    } else if (lower.includes('kart') || lower.includes('card')) {
      info.paymentMethod = 'Kartdan karta';
    } else if (lower.includes('köçürmə') || lower.includes('kocurme') || lower.includes('transfer')) {
      info.paymentMethod = 'Köçürmə';
    } else if (lower.includes('nisyə') || lower.includes('nisye') || lower.includes('borc')) {
      info.paymentMethod = 'Nisyə';
    } else if (lower.includes('beh') || lower.includes('avans')) {
      info.paymentMethod = 'Beh';
    } else {
      info.paymentMethod = raw;
    }
  } else if (/\[Qarışıq:|qarışıq|bölünmüş|split/i.test(note)) {
    info.paymentMethod = 'Qarışıq (Bölünmüş)';
  } else if (/birmarket/i.test(note) || /birmarket/i.test(info.channel)) {
    info.paymentMethod = 'Birmarket';
  } else if (/\[Bank:\s*[^\]]+\]|Kredit\s+Satışı|kredit|ferrum/i.test(note) || /kredit/i.test(info.channel)) {
    info.paymentMethod = 'Kredit';
  } else if (/\[Avans:/i.test(note)) {
    info.paymentMethod = 'Beh';
  } else if (/xərc|расход|expense/i.test(note)) {
    info.paymentMethod = 'Digər xərclər';
  } else if (/beh|avans|deposit/i.test(note)) {
    info.paymentMethod = 'Beh';
  } else if (/nisyə|borc/i.test(note)) {
    info.paymentMethod = 'Nisyə';
  } else if (/terminal|pos/i.test(note)) {
    info.paymentMethod = 'POS Terminal';
  } else if (/kart|card/i.test(note)) {
    info.paymentMethod = 'Kartdan karta';
  } else {
    info.paymentMethod = 'Nağd';
  }

  // 3.5. Split Breakdown
  const splitMatch = note.match(/\[Qarışıq:\s*([^\]]+)\]/i);
  if (splitMatch) {
    info.splitBreakdown = splitMatch[1].trim();
  }

  // 3.6. Downpayment in Credit
  const downMatch = note.match(/\[İlkin ödəniş:\s*₼?([0-9.,]+)\s*\(([^)]+)\)\]/i);
  if (downMatch) {
    info.downpaymentAmount = parseFloat(downMatch[1].replace(',', '.'));
    info.downpaymentMethod = downMatch[2].trim();
  }

  // 3.7. Gift Detection (Hədiyyə / Подарок)
  const normAz = (str = '') => String(str).replace(/İ/g, 'i').replace(/\u0307/g, '').toLowerCase().trim();
  const noteNorm = normAz(note);
  const prodNameNorm = normAz(product?.name || '');
  let isGift = false;
  let giftValue = 0;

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
        .map(entry => entry.replace(/\s*\(x[\d.,]+.*$/, '').trim())
        .filter(Boolean);
      if (prodNameNorm && giftNames.some(gn => gn === prodNameNorm)) {
        isGift = true;
      }
    } else {
      isGift = true;
    }
    const valMatch = giftContent.match(/dəyəri:\s*₼?([0-9.,]+)/);
    if (valMatch) {
      giftValue = parseFloat(valMatch[1].replace(',', '.'));
    }
  }

  info.isGift = isGift;
  info.giftValue = giftValue;

  // 4. Stored price / total if saved in note
  let unitPrice = isGift ? 0 : prodPrice;
  const priceMatch = (note || '').match(/\[Qiymət:\s*₼?([0-9.,]+)\]/i);
  if (priceMatch) {
    unitPrice = isGift ? 0 : parseFloat(priceMatch[1].replace(',', '.'));
  }
  info.unitPrice = unitPrice;
  const originalGross = isGift ? 0 : (unitPrice * qty);
  info.originalGross = originalGross;

  // 5. Discount detection (supports [Endirim: ₼5.00], [Скидка: 5], [Endirim: 10%], etc.)
  let discountAmount = 0;
  let discountPercent = null;
  const discBracketMatch = (note || '').match(/\[(?:Endirim|Скидка|Discount):\s*₼?([0-9.,]+)%?\]/i);
  if (discBracketMatch && !isGift) {
    if (discBracketMatch[0].includes('%')) {
      discountPercent = parseFloat(discBracketMatch[1].replace(',', '.'));
      discountAmount = (originalGross * discountPercent) / 100;
    } else {
      discountAmount = parseFloat(discBracketMatch[1].replace(',', '.'));
    }
  } else if (!isGift) {
    const looseDiscMatch = (note || '').match(/(?:endirim|скидка|discount)\s*:\s*₼?([0-9.,]+)%?/i);
    if (looseDiscMatch) {
      if (looseDiscMatch[0].includes('%')) {
        discountPercent = parseFloat(looseDiscMatch[1].replace(',', '.'));
        discountAmount = (originalGross * discountPercent) / 100;
      } else {
        discountAmount = parseFloat(looseDiscMatch[1].replace(',', '.'));
      }
    }
  }

  let totalAmount = 0;
  const totalMatch = (note || '').match(/\[Məbləğ:\s*₼?([0-9.,]+)\]/i) || (note || '').match(/\[Cəmi:\s*₼?([0-9.,]+)\]/i);
  if (totalMatch && !isGift) {
    totalAmount = parseFloat(totalMatch[1].replace(',', '.'));
    if (discountAmount === 0 && totalAmount < originalGross && unitPrice > 0) {
      discountAmount = Math.max(0, originalGross - totalAmount);
    }
  } else if (!isGift) {
    totalAmount = Math.max(0, originalGross - discountAmount);
  } else {
    totalAmount = 0;
  }

  info.totalAmount = totalAmount;
  info.discount = discountAmount;
  info.discountPercent = discountPercent;

  // 6. Birmarket details
  const birmarketMatch = note.match(/Satış\s*\(([^)]+)\):\s*Kassaya\/Saytda:\s*₼?([0-9.,]+),\s*Mənfəət:\s*₼?([0-9.,]+)/i);
  if (birmarketMatch) {
    info.birmarketCategory = birmarketMatch[1].trim();
    info.kassaAmount = parseFloat(birmarketMatch[2].replace(',', '.'));
    info.profit = parseFloat(birmarketMatch[3].replace(',', '.'));
  }

  // 7. Credit details
  const creditMatch = note.match(/Kredit Satışı\s*\(([0-9]+)\s*ay\):\s*Kassaya:\s*₼?([0-9.,]+),\s*Mənfəət:\s*₼?([0-9.,]+)/i);
  if (creditMatch) {
    info.months = parseInt(creditMatch[1], 10);
    info.kassaAmount = parseFloat(creditMatch[2].replace(',', '.'));
    info.profit = parseFloat(creditMatch[3].replace(',', '.'));
  }

  // 8. Advance / Beh details
  const advMatch = note.match(/\[(?:Avans|Beh):\s*₼?([0-9.,]+)\]/i);
  if (advMatch) {
    info.advanceAmount = parseFloat(advMatch[1].replace(',', '.'));
  }
  const advRecipMatch = note.match(/\[(?:Avans Alan|Usta\/İşçi|Usta|İşçi):\s*([^\]]+)\]/i);
  if (advRecipMatch) {
    info.advanceRecipient = advRecipMatch[1].trim();
  }

  // 8.5. Other Expense (Digər xərclər) details
  const expCatMatch = note.match(/\[Xərc:\s*([^\]]+)\]/i);
  if (expCatMatch) {
    info.expenseCategory = expCatMatch[1].trim();
    if (!info.paymentMethod || info.paymentMethod === 'Nağd') {
      info.paymentMethod = 'Digər xərclər';
    }
  }
  const expDescMatch = note.match(/\[İzah:\s*([^\]]+)\]/i);
  if (expDescMatch) {
    info.expenseDescription = expDescMatch[1].trim();
  }
  const expRecipMatch = note.match(/\[(?:Xərcləyən|Xərc Alan):\s*([^\]]+)\]/i);
  if (expRecipMatch) {
    info.expenseRecipient = expRecipMatch[1].trim();
  }

  // Fallback profit calculation if not parsed
  if (info.profit === null) {
    info.profit = info.totalAmount - info.totalCost;
  }

  // 9. Status & Return / Exchange detection
  info.status = 'completed';
  if (/\[STATUS:\s*REFUNDED\]/i.test(note) || /\[Qaytarıldı:/i.test(note)) {
    info.status = 'refunded';
  } else if (/\[STATUS:\s*EXCHANGED\]/i.test(note) || /\[Dəyişdiril/i.test(note) || /\[Dəyişdirmə/i.test(note)) {
    info.status = 'exchanged';
  } else if (/\[STATUS:\s*CANCELLED\]/i.test(note)) {
    info.status = 'cancelled';
  }

  if (info.status === 'refunded' || info.status === 'exchanged') {
    const reasonMatch = note.match(/\[Səbəb:\s*([^\]]+)\]/i);
    const returnQtyMatch = note.match(/\[Qaytarılan Miqdar:\s*([0-9.,]+)\]/i) || note.match(/\[Qaytarıldı:\s*([0-9.,]+)\s*əd/i) || note.match(/\[Köhnə Miqdar:\s*([0-9.,]+)\]/i);
    const returnAmtMatch = note.match(/\[Qaytarılan Məbləğ:\s*₼?([0-9.,]+)\]/i) || note.match(/\[Qaytarıldı:[^\]]*₼([0-9.,]+)/i) || note.match(/\[Qaytarılan dəyər:\s*₼?([0-9.,]+)\]/i) || note.match(/\[Köhnə Məbləğ:\s*₼?([0-9.,]+)\]/i);
    const methodMatch = note.match(/\[Üsul:\s*([^\]]+)\]/i) || note.match(/\[Qaytarılma Üsulu:\s*([^\]]+)\]/i);
    
    // Exchange details:
    const oldProdMatch = note.match(/\[Köhnə Məhsul:\s*([^\]]+)\]/i) || note.match(/Əvvəlki məhsul:\s*([^\[]+)/i);
    const newProdMatch = note.match(/\[Yeni Məhsul:\s*([^\]]+)\]/i) || note.match(/\[Dəyişdirildi:\s*([^\]]+)\]/i);
    const exchangePairMatch = note.match(/\[Dəyişdirilib:\s*([^\]]+)\]/i) || note.match(/\[Dəyişdirmə:\s*([^\]]+)\]/i);
    const diffMatch = note.match(/\[Fərq:\s*₼?([0-9.,+-]+)\]/i);
    const diffTextMatch = note.match(/\[Fərq İzahı:\s*([^\]]+)\]/i);
    const returnDateMatch = note.match(/\[(?:Qaytarılma|Dəyişdirilmə) Tarixi:\s*([^\]]+)\]/i);

    let oldProdName = oldProdMatch ? oldProdMatch[1].trim().replace(/\[#[A-F0-9]+\]/gi, '').trim() : null;
    let newProdName = newProdMatch ? newProdMatch[1].trim() : (product?.name || null);
    if (!oldProdName && exchangePairMatch && exchangePairMatch[1].includes('➔')) {
      const parts = exchangePairMatch[1].split('➔');
      oldProdName = parts[0]?.trim();
      newProdName = parts[1]?.trim();
    }

    info.returnInfo = {
      type: info.status,
      reason: reasonMatch ? reasonMatch[1].trim() : null,
      returnQuantity: returnQtyMatch ? parseFloat(returnQtyMatch[1].replace(',', '.')) : qty,
      refundAmount: returnAmtMatch ? parseFloat(returnAmtMatch[1].replace(',', '.')) : null,
      refundMethod: methodMatch ? methodMatch[1].trim() : (info.paymentMethod || 'Nağd'),
      oldProductName: oldProdName,
      newProductName: newProdName,
      exchangePair: exchangePairMatch ? exchangePairMatch[1].trim() : null,
      priceDifference: diffMatch ? parseFloat(diffMatch[1].replace(',', '.')) : null,
      diffText: diffTextMatch ? diffTextMatch[1].trim() : null,
      returnDate: returnDateMatch ? returnDateMatch[1].trim() : null,
    };
  }

  // Extract clean custom note (strip metadata brackets)
  info.cleanNote = note
    .replace(/\[Qarışıq:[^\]]+\]/gi, '')
    .replace(/\[İlkin ödəniş:[^\]]+\]/gi, '')
    .replace(/\[Kreditə qalan:[^\]]+\]/gi, '')
    .replace(/\[Kanal:[^\]]+\]/gi, '')
    .replace(/\[Bank:[^\]]+\]/gi, '')
    .replace(/\(Ödəniş:[^)]+\)/gi, '')
    .replace(/Kredit\s*\([^)]+\)/gi, '')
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
    .replace(/\[Beh:[^\]]+\]/gi, '')
    .replace(/\[Avans Alan:[^\]]+\]/gi, '')
    .replace(/\[Usta\/İşçi:[^\]]+\]/gi, '')
    .replace(/\[SaleID:[^\]]+\]/gi, '')
    .replace(/\[STATUS:[^\]]+\]/gi, '')
    .replace(/\[Qaytarıldı:[^\]]+\]/gi, '')
    .replace(/\[Qaytarılan Məhsul:[^\]]+\]/gi, '')
    .replace(/\[Dəyişdirildi:[^\]]+\]/gi, '')
    .replace(/\[Dəyişdirilib:[^\]]+\]/gi, '')
    .replace(/\[Dəyişdirmə:[^\]]+\]/gi, '')
    .replace(/\[Dəyişdirmə \/ Обмен\]/gi, '')
    .replace(/\[Köhnə Məhsul:[^\]]+\]/gi, '')
    .replace(/\[Köhnə Qiymət:[^\]]+\]/gi, '')
    .replace(/\[Köhnə Miqdar:[^\]]+\]/gi, '')
    .replace(/\[Köhnə Məbləğ:[^\]]+\]/gi, '')
    .replace(/\[Yeni Məhsul:[^\]]+\]/gi, '')
    .replace(/\[Yeni Qiymət:[^\]]+\]/gi, '')
    .replace(/\[Yeni Miqdar:[^\]]+\]/gi, '')
    .replace(/\[Yeni Məbləğ:[^\]]+\]/gi, '')
    .replace(/\[Qaytarılan dəyər:[^\]]+\]/gi, '')
    .replace(/\[Yeni dəyər:[^\]]+\]/gi, '')
    .replace(/\[Səbəb:[^\]]+\]/gi, '')
    .replace(/\[Qaytarılan Miqdar:[^\]]+\]/gi, '')
    .replace(/\[Qaytarılan Məbləğ:[^\]]+\]/gi, '')
    .replace(/\[Üsul:[^\]]+\]/gi, '')
    .replace(/\[Qaytarılma Üsulu:[^\]]+\]/gi, '')
    .replace(/\[Dəyişdirilən Məhsul:[^\]]+\]/gi, '')
    .replace(/\[Fərq:[^\]]+\]/gi, '')
    .replace(/\[Fərq İzahı:[^\]]+\]/gi, '')
    .replace(/\[(?:Qaytarılma|Dəyişdirilmə) Tarixi:[^\]]+\]/gi, '')
    .replace(/Əvvəlki məhsul:[^\]]+/gi, '')
    .replace(/^Məhsul Satışı\s*\(Ödəniş:[^)]+\)/gi, '')
    .trim();

  return info;
};

const SaleDetailModal = ({ 
  isOpen, 
  onClose, 
  sale, 
  warehouseName, 
  categoryName, 
  onDelete, 
  canDelete = false,
  canEditMeta = false,
  customChannels = [],
  currentStaff,
  onOpenReturnModal,
  onUpdateSale
}) => {
  const { t, i18n } = useTranslation();
  const [copiedField, setCopiedField] = useState(null);
  const [currentSale, setCurrentSale] = useState(sale);
  const [isEditingDiscount, setIsEditingDiscount] = useState(false);
  const [discountType, setDiscountType] = useState('amount'); // 'amount' (₼) or 'percent' (%)
  const [discountInput, setDiscountInput] = useState('');
  const [savingDiscount, setSavingDiscount] = useState(false);

  // Payment method & sales channel inline editor state
  const [isEditingMeta, setIsEditingMeta] = useState(false);
  const [editMetaMode, setEditMetaMode] = useState('both'); // 'channel' | 'payment' | 'both'
  const [editChannel, setEditChannel] = useState('Mağaza');
  const [customChannelInput, setCustomChannelInput] = useState('');
  const [editPaymentKey, setEditPaymentKey] = useState('cash');
  const [editBank, setEditBank] = useState('Birkart');
  const [editMonths, setEditMonths] = useState(12);
  const [editBasePrice, setEditBasePrice] = useState('');
  const [editExtraMarkup, setEditExtraMarkup] = useState('0');
  const [editDownpaymentAmount, setEditDownpaymentAmount] = useState('');
  const [editDownpaymentMethod, setEditDownpaymentMethod] = useState('cash');
  const [editBirmarketCategory, setEditBirmarketCategory] = useState('Alətlər');
  const [editBirmarketNoCommission, setEditBirmarketNoCommission] = useState(false);
  const [editSplitCash, setEditSplitCash] = useState('');
  const [editSplitCard, setEditSplitCard] = useState('');
  const [editSplitTerminal, setEditSplitTerminal] = useState('');
  const [editSplitCredit, setEditSplitCredit] = useState('');
  const [editSplitCreditBank, setEditSplitCreditBank] = useState('Birkart');
  const [editSplitCreditMonths, setEditSplitCreditMonths] = useState(12);
  const [bankSettings, setBankSettings] = useState([]);
  const [bankSettingsLoaded, setBankSettingsLoaded] = useState(false);
  const [zeroInterestBanks, setZeroInterestBanks] = useState(() => {
    try {
      const saved = localStorage.getItem('crm_zero_interest_banks');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });
  const [savingMeta, setSavingMeta] = useState(false);
  const [linkedReceiptTotal, setLinkedReceiptTotal] = useState(null);
  const [linkedItemsCount, setLinkedItemsCount] = useState(1);
  const metaEditorRef = React.useRef(null);

  const toggleZeroInterest = (bankName) => {
    setZeroInterestBanks((prev) => {
      const next = { ...prev, [bankName]: !prev[bankName] };
      try {
        localStorage.setItem('crm_zero_interest_banks', JSON.stringify(next));
      } catch (e) {}
      return next;
    });
  };

  React.useEffect(() => {
    if (isOpen && isEditingMeta && (editPaymentKey === 'credit' || editPaymentKey === 'split') && !bankSettingsLoaded) {
      let active = true;
      supabase
        .from('bank_credit_tariffs')
        .select('bank_name, months, bank_percent, tax_percent, store_percent')
        .then(({ data }) => {
          if (active && Array.isArray(data)) {
            setBankSettings(data);
          }
          if (active) setBankSettingsLoaded(true);
        })
        .catch(() => {
          if (active) setBankSettingsLoaded(true);
        });
      return () => { active = false; };
    }
  }, [isOpen, isEditingMeta, editPaymentKey, bankSettingsLoaded]);

  React.useEffect(() => {
    const months = getAvailableBankMonths(editBank, bankSettings);
    if (months.length > 0 && !months.includes(Number(editMonths))) {
      setEditMonths(months[0]);
    }
  }, [editBank, bankSettings]);

  React.useEffect(() => {
    const months = getAvailableBankMonths(editSplitCreditBank, bankSettings);
    if (months.length > 0 && !months.includes(Number(editSplitCreditMonths))) {
      setEditSplitCreditMonths(months[0]);
    }
  }, [editSplitCreditBank, bankSettings]);

  React.useEffect(() => {
    setCurrentSale(sale);
    setIsEditingDiscount(false);
    setDiscountInput('');
    setIsEditingMeta(false);
    setEditMetaMode('both');
    setCustomChannelInput('');
    setLinkedReceiptTotal(null);
    setLinkedItemsCount(1);
  }, [sale]);

  // Strictly Owner (!currentStaff) or Admin role can view cost prices & profits
  const isAdmin = !currentStaff || currentStaff?.role === 'Admin' || currentStaff?.role?.toLowerCase() === 'admin' || currentStaff?.role?.toLowerCase() === 'owner';
  const canEditSaleMeta = Boolean(canEditMeta || isAdmin);

  if (!isOpen || !sale) return null;

  const activeSale = currentSale || sale;
  const prod = activeSale.products;
  const quantity = Math.abs(parseFloat(activeSale.quantity) || 1);
  const saleInfo = parseSaleNote(activeSale.notes, prod, quantity, isAdmin);
  const unitLabel = formatUnitName(prod?.unit, i18n.language);
  
  // Format Date and Time
  const dateObj = new Date(activeSale.issued_at || activeSale.created_at || Date.now());
  const timeObj = activeSale.created_at ? new Date(activeSale.created_at) : (activeSale.issued_at && activeSale.issued_at.includes('T') ? new Date(activeSale.issued_at) : dateObj);
  const formattedDate = dateObj.toLocaleDateString(i18n.language === 'az' ? 'az-AZ' : i18n.language === 'ru' ? 'ru-RU' : 'en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  const formattedTime = timeObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

  const originalGross = Number(saleInfo.originalGross) || (saleInfo.unitPrice * quantity);
  let calculatedDiscountAmount = 0;
  const numInput = parseFloat(discountInput) || 0;
  if (discountType === 'percent') {
    calculatedDiscountAmount = Number(((originalGross * numInput) / 100).toFixed(2));
  } else {
    calculatedDiscountAmount = Number(numInput.toFixed(2));
  }
  calculatedDiscountAmount = Math.max(0, Math.min(originalGross, calculatedDiscountAmount));
  const previewNewTotal = Math.max(0, Number((originalGross - calculatedDiscountAmount).toFixed(2)));

  const handleStartEditDiscount = () => {
    setIsEditingDiscount(true);
    setDiscountType('amount');
    setDiscountInput(saleInfo.discount > 0 ? String(saleInfo.discount) : '');
  };

  const handleSaveDiscount = async () => {
    if (calculatedDiscountAmount < 0 || isNaN(calculatedDiscountAmount)) {
      toast.error('Düzgün endirim daxil edin');
      return;
    }

    setSavingDiscount(true);
    try {
      const rawNotes = activeSale.notes || '';
      let updatedNotes = rawNotes;

      // 1. Update or insert [Endirim: ₼...] tag
      if (calculatedDiscountAmount > 0) {
        if (/\[(?:Endirim|Скидка|Discount):[^\]]+\]/i.test(updatedNotes)) {
          updatedNotes = updatedNotes.replace(/\[(?:Endirim|Скидка|Discount):[^\]]+\]/gi, `[Endirim: ₼${calculatedDiscountAmount.toFixed(2)}]`);
        } else if (updatedNotes.includes('[Qiymət:')) {
          updatedNotes = updatedNotes.replace(/(\[Qiymət:[^\]]+\])/i, `$1 [Endirim: ₼${calculatedDiscountAmount.toFixed(2)}]`);
        } else if (updatedNotes.includes('[Məbləğ:')) {
          updatedNotes = updatedNotes.replace(/(\[Məbləğ:[^\]]+\])/i, `[Endirim: ₼${calculatedDiscountAmount.toFixed(2)}] $1`);
        } else {
          updatedNotes += ` [Endirim: ₼${calculatedDiscountAmount.toFixed(2)}]`;
        }
      } else {
        // If 0 discount, remove any existing endirim tag
        updatedNotes = updatedNotes.replace(/\s*\[(?:Endirim|Скидка|Discount):[^\]]+\]/gi, '');
      }

      // 2. Update [Məbləğ: ₼...] or [Cəmi: ₼...] tag
      if (/\[Məbləğ:[^\]]+\]/i.test(updatedNotes)) {
        updatedNotes = updatedNotes.replace(/\[Məbləğ:[^\]]+\]/gi, `[Məbləğ: ₼${previewNewTotal.toFixed(2)}]`);
      } else if (/\[Cəmi:[^\]]+\]/i.test(updatedNotes)) {
        updatedNotes = updatedNotes.replace(/\[Cəmi:[^\]]+\]/gi, `[Cəmi: ₼${previewNewTotal.toFixed(2)}]`);
      } else {
        updatedNotes += ` [Məbləğ: ₼${previewNewTotal.toFixed(2)}]`;
      }

      // 3. Update stock_dispatches WITHOUT altering issued_at or created_at
      const { data: updatedRecord, error: dispError } = await supabase
        .from('stock_dispatches')
        .update({
          notes: updatedNotes
        })
        .eq('id', activeSale.id)
        .select('*, products(id, name, barcode, category_id, price, purchase_price, unit, image_url, stock_quantity)')
        .single();

      if (dispError) throw dispError;

      // 4. Update linked retail_sales if present
      const saleIdMatch = rawNotes.match(/\[SaleID:\s*([a-zA-Z0-9_-]+)\]/i);
      const linkedSaleId = saleIdMatch ? saleIdMatch[1] : null;

      if (linkedSaleId) {
        try {
          await supabase
            .from('retail_sales')
            .update({
              total_amount: previewNewTotal,
              discount_amount: calculatedDiscountAmount
            })
            .eq('id', linkedSaleId);

          await supabase
            .from('retail_sale_items')
            .update({
              total: previewNewTotal,
              discount_amount: calculatedDiscountAmount,
              price_at_sale: quantity > 0 ? (previewNewTotal / quantity) : previewNewTotal
            })
            .eq('sale_id', linkedSaleId)
            .eq('product_id', activeSale.product_id);
        } catch (rErr) {
          console.warn('Could not update linked retail_sales:', rErr);
        }
      }

      const refreshedSale = {
        ...activeSale,
        notes: updatedNotes,
        ...(updatedRecord || {})
      };
      setCurrentSale(refreshedSale);
      setIsEditingDiscount(false);
      toast.success(
        i18n.language === 'az' ? 'Endirim uğurla tətbiq edildi! Çek və hesabat məbləği yeniləndi.' :
        i18n.language === 'ru' ? 'Скидка успешно обновлена! Чек и отчёты пересчитаны.' :
        'Discount successfully updated!'
      );

      if (onUpdateSale) {
        onUpdateSale(refreshedSale);
      }
    } catch (err) {
      console.error('Error updating discount:', err);
      toast.error(err.message || 'Xəta baş verdi');
    } finally {
      setSavingDiscount(false);
    }
  };

  const handleCopy = (text, fieldName) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    toast.success(
      i18n.language === 'az' ? `${fieldName} kopyalandı` : 
      i18n.language === 'ru' ? `${fieldName} скопировано` : 
      `${fieldName} copied`
    );
    setTimeout(() => setCopiedField(null), 2000);
  };

  const mergedChannelOptions = (() => {
    let savedCustom = [];
    try {
      const parsed = JSON.parse(localStorage.getItem('crm_custom_sales_channels') || '[]');
      if (Array.isArray(parsed)) savedCustom = parsed;
    } catch (e) {}
    const list = [
      ...DEFAULT_EDITABLE_CHANNELS,
      ...(Array.isArray(customChannels) ? customChannels : []),
      ...savedCustom,
      saleInfo.channel || 'Mağaza'
    ]
      .map((c) => String(c || '').trim())
      .filter(Boolean);
    return Array.from(new Set(list));
  })();

  const handleStartEditMeta = async (mode = 'both') => {
    if (!canEditSaleMeta) return;
    setIsEditingDiscount(false);
    setEditMetaMode(mode);

    const detected = detectSalePaymentMeta(saleInfo, activeSale.notes || '');
    setEditChannel(saleInfo.channel || 'Mağaza');
    setCustomChannelInput('');
    setEditPaymentKey(detected.paymentKey);
    setEditBank(detected.bank || 'Birkart');
    setEditMonths(detected.months || 12);
    setEditExtraMarkup('0');
    setEditDownpaymentAmount(detected.downpaymentAmount || '');
    setEditDownpaymentMethod(detected.downpaymentMethod || 'cash');
    setEditBirmarketCategory(detected.birmarketCategory || 'Alətlər');
    setEditBirmarketNoCommission(Boolean(detected.birmarketNoCommission));
    setEditSplitCreditBank(detected.splitCreditBank || 'Birkart');
    setEditSplitCreditMonths(detected.splitCreditMonths || 12);

    // Check if part of a multi-item receipt ([SaleID: ...]) so split/credit/birmarket totals match the full receipt
    const saleIdMatch = (activeSale.notes || '').match(/\[SaleID:\s*([a-zA-Z0-9_-]+)\]/i);
    const linkedSaleId = saleIdMatch ? saleIdMatch[1] : null;
    let receiptSum = saleInfo.totalAmount || 0;
    let count = 1;

    if (linkedSaleId && activeSale.user_id) {
      try {
        const { data: siblingRows } = await supabase
          .from('stock_dispatches')
          .select('id, product_id, quantity, notes, products(price, purchase_price)')
          .eq('user_id', activeSale.user_id)
          .ilike('notes', `%[SaleID: ${linkedSaleId}]%`);
        if (Array.isArray(siblingRows) && siblingRows.length > 0) {
          count = siblingRows.length;
          receiptSum = siblingRows.reduce((acc, row) => {
            const q = Math.abs(parseFloat(row.quantity) || 1);
            const parsed = parseSaleNote(row.notes, row.products, q, isAdmin);
            return acc + (Number(parsed.totalAmount) || 0);
          }, 0);
        }
      } catch (e) {
        console.warn('Could not inspect sibling receipt rows:', e);
      }
    }

    setLinkedReceiptTotal(Number(receiptSum.toFixed(2)));
    setLinkedItemsCount(count);
    setEditBasePrice(receiptSum > 0 ? Number(receiptSum).toFixed(2) : '0');

    if (detected.paymentKey === 'split') {
      setEditSplitCash(detected.splitCash ? String(detected.splitCash) : '');
      setEditSplitCard(detected.splitCard ? String(detected.splitCard) : '');
      setEditSplitTerminal(detected.splitTerminal ? String(detected.splitTerminal) : '');
      setEditSplitCredit(detected.splitCredit ? String(detected.splitCredit) : '');
    } else {
      setEditSplitCash(receiptSum > 0 ? Number(receiptSum).toFixed(2) : '');
      setEditSplitCard('');
      setEditSplitTerminal('');
      setEditSplitCredit('');
    }

    setIsEditingMeta(true);
    setTimeout(() => {
      metaEditorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  // Live payment metrics for Credit, Split Credit, and Birmarket (matching SellProductModal)
  const expectedReceiptTotal = linkedReceiptTotal != null ? linkedReceiptTotal : (saleInfo.totalAmount || 0);
  const editCreditActiveMonths = getAvailableBankMonths(editBank, bankSettings);
  const editSplitCreditActiveMonths = getAvailableBankMonths(editSplitCreditBank, bankSettings);
  const isEditZeroInterest = editPaymentKey === 'credit' && Boolean(zeroInterestBanks[editBank]);
  const isEditSplitZeroInterest = editPaymentKey === 'split' && Boolean(zeroInterestBanks[editSplitCreditBank]);

  const metaRawBasePrice = (parseFloat(editBasePrice) || 0) + ((editPaymentKey === 'birmarket' && editBirmarketNoCommission) ? 0 : (parseFloat(editExtraMarkup) || 0));
  const numEditDownpayment = (editPaymentKey === 'credit' && editDownpaymentAmount) ? (parseFloat(editDownpaymentAmount) || 0) : 0;
  const metaNetPrincipal = Math.max(0, metaRawBasePrice - numEditDownpayment);

  const editCreditMetrics = calculateCreditMetrics({
    netAmount: metaNetPrincipal,
    bankName: editBank,
    months: editMonths,
    isZeroInterest: isEditZeroInterest,
    bankSettings
  });

  const editBirmarketMetrics = calculateBirmarketMetrics({
    netAmount: metaNetPrincipal,
    category: editBirmarketCategory,
    noCommission: editBirmarketNoCommission
  });

  const numMetaSplitCash = parseFloat(editSplitCash) || 0;
  const numMetaSplitCard = parseFloat(editSplitCard) || 0;
  const numMetaSplitTerminal = parseFloat(editSplitTerminal) || 0;
  const numMetaSplitCredit = parseFloat(editSplitCredit) || 0;
  const currentMetaSplitSum = Number((numMetaSplitCash + numMetaSplitCard + numMetaSplitTerminal + numMetaSplitCredit).toFixed(2));
  const remainingMetaSplit = Number((expectedReceiptTotal - currentMetaSplitSum).toFixed(2));

  const fillRemainingMetaSplit = (fieldKey) => {
    const otherSum =
      (fieldKey !== 'cash' ? numMetaSplitCash : 0) +
      (fieldKey !== 'card' ? numMetaSplitCard : 0) +
      (fieldKey !== 'terminal' ? numMetaSplitTerminal : 0) +
      (fieldKey !== 'credit' ? numMetaSplitCredit : 0);
    const rem = Math.max(0, Number((expectedReceiptTotal - otherSum).toFixed(2)));
    const val = rem > 0 ? rem.toFixed(2) : '';
    if (fieldKey === 'cash') setEditSplitCash(val);
    else if (fieldKey === 'card') setEditSplitCard(val);
    else if (fieldKey === 'terminal') setEditSplitTerminal(val);
    else if (fieldKey === 'credit') setEditSplitCredit(val);
  };

  const editSplitCreditMetrics = calculateCreditMetrics({
    netAmount: numMetaSplitCredit,
    bankName: editSplitCreditBank,
    months: editSplitCreditMonths,
    isZeroInterest: isEditSplitZeroInterest,
    bankSettings
  });

  const handleSavePaymentAndChannel = async () => {
    if (!canEditSaleMeta) return;

    const effectiveChannel =
      editMetaMode === 'payment'
        ? (saleInfo.channel || 'Mağaza')
        : (editChannel === '__custom__' ? customChannelInput : editChannel).trim();

    if (editMetaMode !== 'payment' && !effectiveChannel) {
      toast.error(i18n.language === 'az' ? 'Satış kanalını daxil edin' : 'Укажите канал продаж');
      return;
    }

    const effectivePaymentKey = editMetaMode === 'channel' ? '__keep__' : editPaymentKey;
    const sCash = Math.max(0, numMetaSplitCash);
    const sCard = Math.max(0, numMetaSplitCard);
    const sTerminal = Math.max(0, numMetaSplitTerminal);
    const sCredit = Math.max(0, numMetaSplitCredit);

    if (effectivePaymentKey === 'split') {
      const splitSum = Number((sCash + sCard + sTerminal + sCredit).toFixed(2));
      if (splitSum <= 0) {
        toast.error(i18n.language === 'az' ? 'Qarışıq ödəniş məbləğlərini daxil edin' : 'Введите суммы смешанной оплаты');
        return;
      }
      if (expectedReceiptTotal > 0 && Math.abs(splitSum - expectedReceiptTotal) > 0.05) {
        toast.error(
          i18n.language === 'az'
            ? `Qarışıq ödənişlərin cəmi (₼${splitSum.toFixed(2)}) çek məbləğinə (₼${expectedReceiptTotal.toFixed(2)}) bərabər olmalıdır`
            : `Сумма частей (₼${splitSum.toFixed(2)}) должна совпадать с суммой чека (₼${expectedReceiptTotal.toFixed(2)})`
        );
        return;
      }
    }

    if (effectivePaymentKey === 'credit' && numEditDownpayment > metaRawBasePrice) {
      toast.error(i18n.language === 'az' ? 'İlkin ödəniş məhsul dəyərindən çox ola bilməz' : 'Первоначальный взнос не может превышать стоимость');
      return;
    }

    setSavingMeta(true);
    try {
      const rawNotes = activeSale.notes || '';
      const saleIdMatch = rawNotes.match(/\[SaleID:\s*([a-zA-Z0-9_-]+)\]/i);
      const linkedSaleId = saleIdMatch ? saleIdMatch[1] : null;

      const rewriteOpts = {
        channel: effectiveChannel,
        paymentKey: effectivePaymentKey,
        bank: editBank,
        months: editMonths,
        downpaymentAmount: numEditDownpayment,
        downpaymentMethod: editDownpaymentMethod,
        creditContractTotal: editCreditMetrics.contractTotal,
        creditMonthlyPayment: editCreditMetrics.monthlyPayment,
        creditGrossAmount: editCreditMetrics.grossAmount,
        creditPureProfit: metaNetPrincipal,
        creditNetAmount: metaNetPrincipal,
        birmarketCategory: editBirmarketCategory,
        birmarketNoCommission: editBirmarketNoCommission,
        birmarketGrossAmount: editBirmarketMetrics.grossAmount,
        birmarketPureProfit: editBirmarketMetrics.pureProfit,
        splitCash: sCash,
        splitCard: sCard,
        splitTerminal: sTerminal,
        splitCredit: sCredit,
        splitCreditBank: editSplitCreditBank,
        splitCreditMonths: editSplitCreditMonths,
        splitCreditContract: editSplitCreditMetrics.contractTotal
      };

      let targetRows = [activeSale];
      if (linkedSaleId && activeSale.user_id) {
        const { data: siblingRows, error: sibErr } = await supabase
          .from('stock_dispatches')
          .select('id, notes')
          .eq('user_id', activeSale.user_id)
          .ilike('notes', `%[SaleID: ${linkedSaleId}]%`);
        if (!sibErr && Array.isArray(siblingRows) && siblingRows.length > 0) {
          targetRows = siblingRows;
        }
      }

      let refreshedActive = null;
      for (const row of targetRows) {
        const updatedNotes = rewriteSaleNotePaymentAndChannel(row.notes || '', rewriteOpts);
        const isCurrent = row.id === activeSale.id;
        let q = supabase
          .from('stock_dispatches')
          .update({ notes: updatedNotes })
          .eq('id', row.id);

        if (isCurrent) {
          const { data: updatedRecord, error: updErr } = await q
            .select('*, products(id, name, barcode, category_id, price, purchase_price, unit, image_url, stock_quantity)')
            .single();
          if (updErr) throw updErr;
          refreshedActive = {
            ...activeSale,
            notes: updatedNotes,
            ...(updatedRecord || {})
          };
        } else {
          const { error: sibUpdErr } = await q;
          if (sibUpdErr) throw sibUpdErr;
        }
      }

      if (linkedSaleId && effectivePaymentKey && effectivePaymentKey !== '__keep__') {
        try {
          await supabase
            .from('retail_sales')
            .update({ payment_method: effectivePaymentKey })
            .eq('id', linkedSaleId);
        } catch (rErr) {
          console.warn('Could not update linked retail_sales payment_method:', rErr);
        }
      }

      const finalSaleObj = refreshedActive || {
        ...activeSale,
        notes: rewriteSaleNotePaymentAndChannel(rawNotes, rewriteOpts)
      };

      setCurrentSale(finalSaleObj);
      setIsEditingMeta(false);
      toast.success(
        editMetaMode === 'channel'
          ? (i18n.language === 'az' ? 'Satış kanalı yeniləndi!' : i18n.language === 'ru' ? 'Канал продаж обновлён!' : 'Sales channel updated!')
          : editMetaMode === 'payment'
          ? (i18n.language === 'az' ? 'Ödəniş üsulu yeniləndi! Kassa və hesabatlar yeniləndi.' : i18n.language === 'ru' ? 'Тип оплаты обновлён! Касса и отчёты пересчитаны.' : 'Payment method updated!')
          : (i18n.language === 'az'
            ? 'Satış kanalı və ödəniş üsulu yeniləndi! Hesabatlar və kassa yeniləndi.'
            : i18n.language === 'ru'
            ? 'Канал продаж и тип оплаты обновлены! Касса и отчёты пересчитаны.'
            : 'Sales channel and payment method updated!')
      );

      if (onUpdateSale) {
        onUpdateSale(finalSaleObj);
      }
    } catch (err) {
      console.error('Error updating payment/channel:', err);
      toast.error(err.message || 'Xəta baş verdi');
    } finally {
      setSavingMeta(false);
    }
  };

  const handlePrintReceipt = () => {
    printThermalReceipt57mm({
      receiptNumber: `№${activeSale.id ? activeSale.id.slice(0, 8).toUpperCase() : Date.now().toString().slice(-6)}`,
      transactionId: activeSale.id,
      storeName: 'Rast musiqi alətləri mağazası',
      date: activeSale.issued_at || activeSale.created_at || new Date(),
      warehouseName: warehouseName || 'Əsas Anbar / Mağaza',
      customerName: saleInfo.customerName || '',
      customerPhone: saleInfo.customerPhone || '',
      channel: saleInfo.channel || '',
      paymentMethod: saleInfo.paymentMethod || 'Nağd',
      items: [
        {
          name: prod?.name || 'Məhsul',
          barcode: prod?.barcode || '',
          quantity,
          unit: unitLabel,
          price: saleInfo.unitPrice || 0,
          total: saleInfo.totalAmount || 0,
          discount: saleInfo.discount || 0
        }
      ],
      subtotal: saleInfo.originalGross || saleInfo.totalAmount || 0,
      discountAmount: saleInfo.discount || 0,
      total: saleInfo.totalAmount || 0,
      creditDetails: saleInfo.months ? {
        bank: saleInfo.bank || 'Birkart',
        months: saleInfo.months,
        monthlyPayment: (saleInfo.totalAmount || 0) / (saleInfo.months || 1),
        contractTotal: saleInfo.totalAmount || 0
      } : null,
      notes: saleInfo.cleanNote || '',
      paperWidth: '57mm'
    });
  };

  const channelBadge = getChannelBadge(saleInfo.channel);

  return (
    <ModalPortal>
      <div 
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-200"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="bg-white rounded-2xl shadow-2xl max-w-5xl w-full border border-gray-100 overflow-hidden flex flex-col my-auto animate-in zoom-in-95 duration-200 max-h-[94vh]">
          
          {/* Header */}
          <div className="bg-gradient-to-r from-[#07071a] via-[#0f0f33] to-[#1c1c4f] text-white px-4 py-3 sm:px-6 sm:py-3.5 relative shrink-0">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500/20 to-indigo-500/20 border border-blue-400/30 flex items-center justify-center text-blue-400 shadow-inner shrink-0">
                  <Receipt className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base sm:text-lg font-black tracking-tight text-white">
                      {i18n.language === 'az' ? 'Satış Haqqında Tam Məlumat' : 
                       i18n.language === 'ru' ? 'Полная информация о продаже' : 
                       'Sale Full Details'}
                    </h2>
                    {saleInfo.status === 'refunded' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        <RotateCcw className="w-3 h-3" />
                        {i18n.language === 'az' ? 'Qaytarılıb' : i18n.language === 'ru' ? 'Возвращен' : 'Refunded'}
                      </span>
                    ) : saleInfo.status === 'exchanged' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-500/20 text-blue-300 border border-blue-500/30">
                        <ArrowLeftRight className="w-3 h-3" />
                        {i18n.language === 'az' ? 'Dəyişdirilib' : i18n.language === 'ru' ? 'Обменен' : 'Exchanged'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                        <CheckCircle2 className="w-3 h-3" />
                        {i18n.language === 'az' ? 'Tamamlandı' : i18n.language === 'ru' ? 'Завершена' : 'Completed'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5 text-xs text-gray-400 font-medium flex-wrap">
                    <span className="font-mono text-gray-300 font-bold">#{activeSale.id.slice(0, 8).toUpperCase()}</span>
                    <span>•</span>
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-gray-400" />
                      {formattedDate} {formattedTime}
                    </span>
                    {saleInfo.sellerName && (
                      <>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-400/30 font-bold text-[11px]">
                          <User className="w-3 h-3 text-blue-400" />
                          {i18n.language === 'az' ? 'Satıcı:' : i18n.language === 'ru' ? 'Продавец:' : 'Seller:'} {saleInfo.sellerName}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <button
                onClick={onClose}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-gray-300 hover:text-white flex items-center justify-center transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Modal Body */}
          <div className="p-3.5 sm:p-5 overflow-y-auto space-y-3.5 flex-1">
            
            {/* RETURN AUDIT BANNER */}
            {saleInfo.status === 'refunded' && (
              <div className="bg-amber-50 border border-amber-200/90 rounded-2xl p-4 shadow-sm animate-in fade-in duration-200">
                <div className="flex items-center gap-2 text-amber-900 font-black text-sm mb-2.5">
                  <div className="w-7 h-7 rounded-lg bg-amber-100 flex items-center justify-center text-amber-700">
                    <RotateCcw className="w-4 h-4" />
                  </div>
                  <span>{i18n.language === 'az' ? 'Məhsul Qaytarılıb (Geri Qaytarış Rəsmiləşdirilib)' : 'Товар возвращен (Оформлен возврат)'}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white/80 p-3 rounded-xl border border-amber-200/60 text-xs">
                  <div>
                    <span className="text-[10px] font-bold text-gray-400 uppercase block mb-0.5">{i18n.language === 'az' ? 'Səbəb' : 'Причина'}:</span>
                    <span className="font-bold text-gray-800">{saleInfo.returnInfo?.reason || '—'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-gray-400 uppercase block mb-0.5">{i18n.language === 'az' ? 'Qaytarılan Miqdar' : 'Количество'}:</span>
                    <span className="font-bold text-gray-800">{saleInfo.returnInfo?.returnQuantity || quantity} {unitLabel}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-gray-400 uppercase block mb-0.5">{i18n.language === 'az' ? 'Qaytarılan Məbləğ' : 'Сумма возврата'}:</span>
                    <span className="font-black text-amber-700">₼{(saleInfo.returnInfo?.refundAmount ?? saleInfo.totalAmount).toFixed(2)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-gray-400 uppercase block mb-0.5">{i18n.language === 'az' ? 'Qaytarılma Üsulu' : 'Способ возврата'}:</span>
                    <span className="font-bold text-gray-800">{saleInfo.returnInfo?.refundMethod || saleInfo.paymentMethod}</span>
                  </div>
                </div>
              </div>
            )}

            {/* EXCHANGE AUDIT BANNER */}
            {saleInfo.status === 'exchanged' && (
              <div className="bg-blue-50 border border-blue-200/90 rounded-2xl p-4 shadow-sm animate-in fade-in duration-200">
                <div className="flex items-center gap-2 text-blue-900 font-black text-sm mb-2.5">
                  <div className="w-7 h-7 rounded-lg bg-blue-100 flex items-center justify-center text-blue-700">
                    <ArrowLeftRight className="w-4 h-4" />
                  </div>
                  <span>{i18n.language === 'az' ? 'Məhsul Dəyişdirilib (Mübadilə Rəsmiləşdirilib)' : 'Товар обменен на другой (Оформлен обмен)'}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white/80 p-3 rounded-xl border border-blue-200/60 text-xs">
                  <div>
                    <span className="text-[10px] font-bold text-gray-400 uppercase block mb-0.5">{i18n.language === 'az' ? 'Köhnə Məhsul' : 'Старый товар'}:</span>
                    <span className="font-bold text-rose-700 line-through">{saleInfo.returnInfo?.oldProductName || '—'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-gray-400 uppercase block mb-0.5">{i18n.language === 'az' ? 'Yeni Məhsul' : 'Новый товар'}:</span>
                    <span className="font-bold text-emerald-700">{saleInfo.returnInfo?.newProductName || prod?.name || '—'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-gray-400 uppercase block mb-0.5">{i18n.language === 'az' ? 'Səbəb' : 'Причина'}:</span>
                    <span className="font-bold text-gray-800">{saleInfo.returnInfo?.reason || '—'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-gray-400 uppercase block mb-0.5">{i18n.language === 'az' ? 'Qiymət Fərqi' : 'Разница цен'}:</span>
                    <span className={`font-black ${
                      (saleInfo.returnInfo?.priceDifference || 0) > 0 ? 'text-amber-700' : 
                      (saleInfo.returnInfo?.priceDifference || 0) < 0 ? 'text-emerald-700' : 'text-gray-700'
                    }`}>
                      {saleInfo.returnInfo?.diffText || (
                        (saleInfo.returnInfo?.priceDifference || 0) > 0 ? `+₼${saleInfo.returnInfo.priceDifference.toFixed(2)}` :
                        (saleInfo.returnInfo?.priceDifference || 0) < 0 ? `-₼${Math.abs(saleInfo.returnInfo.priceDifference).toFixed(2)}` : '₼0.00'
                      )}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* 1. Top Financial KPI Cards */}
            <div className={`grid grid-cols-2 ${isAdmin && saleInfo.totalCost !== null ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-2.5`}>
              {/* Total Sale Amount (Faktiki Satış Məbləği) */}
              <div className="bg-gradient-to-br from-emerald-50 to-green-50/40 border border-emerald-100/80 rounded-xl p-3 flex flex-col justify-between">
                <div className="flex items-center justify-between text-emerald-600 mb-1">
                  <span className="text-[10px] font-black uppercase tracking-wider">
                    {i18n.language === 'az' ? 'Faktiki Satış Məbləği' : i18n.language === 'ru' ? 'Сумма реализации' : 'Total'}
                  </span>
                  <DollarSign className="w-4 h-4" />
                </div>
                <div className="text-xl sm:text-2xl font-black text-emerald-700 tracking-tight flex items-baseline gap-1.5 flex-wrap">
                  <span>₼{saleInfo.totalAmount.toFixed(2)}</span>
                  {saleInfo.discount > 0 && (
                    <span className="text-xs line-through text-gray-400 font-semibold">
                      ₼{saleInfo.originalGross.toFixed(2)}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between text-[10px] font-bold text-emerald-600/80 mt-1">
                  <span>₼{saleInfo.unitPrice.toFixed(2)} / {unitLabel}</span>
                  {saleInfo.discount > 0 && (
                    <span className="px-1.5 py-0.5 rounded font-black bg-rose-100 text-rose-700">
                      -{saleInfo.discount.toFixed(2)} ₼
                    </span>
                  )}
                </div>
              </div>

              {/* Quantity */}
              <div className="bg-gradient-to-br from-blue-50 to-indigo-50/40 border border-blue-100/80 rounded-xl p-3.5 flex flex-col justify-between">
                <div className="flex items-center justify-between text-blue-600 mb-1">
                  <span className="text-[10px] font-black uppercase tracking-wider">
                    {i18n.language === 'az' ? 'Miqdar' : i18n.language === 'ru' ? 'Количество' : 'Quantity'}
                  </span>
                  <Package className="w-4 h-4" />
                </div>
                <div className="text-xl sm:text-2xl font-black text-blue-700 tracking-tight">
                  {quantity} <span className="text-sm font-bold">{unitLabel}</span>
                </div>
                <div className="text-[10px] font-bold text-blue-600/80 mt-1 truncate">
                  {i18n.language === 'az' ? `Qalıq: ${prod?.stock_quantity ?? '—'} ${prod?.stock_quantity != null ? unitLabel : ''}` : `Остаток: ${prod?.stock_quantity ?? '—'} ${prod?.stock_quantity != null ? unitLabel : ''}`}
                </div>
              </div>

              {/* Payment Method */}
              <div className="bg-gradient-to-br from-purple-50 to-fuchsia-50/40 border border-purple-100/80 rounded-xl p-3.5 flex flex-col justify-between">
                <div className="flex items-center justify-between text-purple-600 mb-1">
                  <span className="text-[10px] font-black uppercase tracking-wider">
                    {i18n.language === 'az' ? 'Ödəniş' : i18n.language === 'ru' ? 'Оплата' : 'Payment'}
                  </span>
                  <CreditCard className="w-4 h-4" />
                </div>
                <div className="text-base sm:text-lg font-black text-purple-700 truncate tracking-tight">
                  {saleInfo.paymentMethod}
                </div>
                {saleInfo.splitBreakdown ? (
                  <div className="text-[10px] font-bold text-purple-800 bg-purple-100/70 p-1.5 rounded-lg mt-1 break-words">
                    {saleInfo.splitBreakdown}
                  </div>
                ) : saleInfo.downpaymentAmount > 0 ? (
                  <div className="text-[10px] font-bold text-emerald-700 bg-emerald-50 p-1 rounded-lg mt-1">
                    İlkin ödəniş: ₼{saleInfo.downpaymentAmount.toFixed(2)} ({saleInfo.downpaymentMethod})
                  </div>
                ) : (
                  <div className="text-[10px] font-bold text-purple-600/80 mt-1 truncate">
                    {saleInfo.channel}
                  </div>
                )}
              </div>

              {/* Profit / Cost (strictly Admin/Owner only) */}
              {isAdmin && saleInfo.totalCost !== null && (
                <div className="bg-gradient-to-br from-amber-50 to-orange-50/40 border border-amber-100/80 rounded-xl p-3.5 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-amber-600 mb-1">
                    <span className="text-[10px] font-black uppercase tracking-wider">
                      {i18n.language === 'az' ? 'Mənfəət' : i18n.language === 'ru' ? 'Прибыль' : 'Profit'}
                    </span>
                    <TrendingUp className="w-4 h-4" />
                  </div>
                  <div className="text-xl sm:text-2xl font-black text-amber-700 tracking-tight">
                    +₼{saleInfo.profit !== null ? saleInfo.profit.toFixed(2) : (saleInfo.totalAmount - saleInfo.totalCost).toFixed(2)}
                  </div>
                  <div className="text-[10px] font-bold text-amber-600/80 mt-1 truncate">
                    {i18n.language === 'az' ? `Maya: ₼${saleInfo.totalCost.toFixed(2)}` : `Себест.: ₼${saleInfo.totalCost.toFixed(2)}`}
                  </div>
                </div>
              )}
            </div>

            {/* 2. Product, Customer & Payment Details Strip (3 compact columns on desktop) */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">

              {/* Product Information Card */}
              <div className="bg-gray-50/70 border border-gray-100 rounded-xl p-3.5 flex flex-col justify-between">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-black text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-blue-600" />
                    {i18n.language === 'az' ? 'Satılan Məhsul' : i18n.language === 'ru' ? 'Товар' : 'Product'}
                  </span>
                  {categoryName && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-600 border border-blue-100 truncate max-w-[140px]">
                      {categoryName}
                    </span>
                  )}
                </div>

                <div className="flex items-start gap-3">
                  {prod?.image_url ? (
                    <img 
                      src={prod.image_url} 
                      alt={prod.name} 
                      className="w-12 h-12 rounded-xl object-cover border border-gray-200 shadow-sm shrink-0" 
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-white border border-gray-200/80 flex items-center justify-center text-gray-400 shrink-0 shadow-sm">
                      <Package className="w-5 h-5 text-gray-300" />
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <h3 className="text-sm font-black text-gray-900 leading-snug line-clamp-2">
                      {prod?.name || (i18n.language === 'az' ? 'Məhsul adı qeyd edilməyib' : 'Товар')}
                    </h3>

                    <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                      {prod?.barcode ? (
                        <button 
                          onClick={() => handleCopy(prod.barcode, 'Barkod')}
                          className="inline-flex items-center gap-1 px-2 py-0.5 bg-white hover:bg-gray-100 border border-gray-200 rounded-md text-[11px] font-mono font-bold text-gray-700 transition-colors shadow-2xs group"
                          title={i18n.language === 'az' ? 'Barkodu kopyala' : 'Скопировать штрихкод'}
                        >
                          <BarcodeIcon className="w-3 h-3 text-gray-400 group-hover:text-blue-600" />
                          <span>{prod.barcode}</span>
                          {copiedField === 'Barkod' ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-2.5 h-2.5 text-gray-300 group-hover:text-gray-500" />
                          )}
                        </button>
                      ) : (
                        <span className="text-xs text-gray-400 font-mono">—</span>
                      )}

                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-gray-200 rounded-md text-[11px] font-bold text-gray-700">
                        <WarehouseIcon className="w-3 h-3 text-gray-400" />
                        {warehouseName || 'Əsas Anbar'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Customer Box */}
              <div className="bg-gray-50/70 border border-gray-100 rounded-xl p-3.5 flex flex-col justify-between">
                <div>
                  <span className="text-[11px] font-black text-gray-400 uppercase tracking-wider flex items-center gap-1.5 mb-2.5">
                    <User className="w-3.5 h-3.5 text-indigo-600" />
                    {i18n.language === 'az' ? 'Müştəri Məlumatı' : i18n.language === 'ru' ? 'Информация о клиенте' : 'Customer'}
                  </span>

                  {saleInfo.customerName ? (
                    <div className="space-y-1.5">
                      <div className="text-sm font-black text-gray-900 flex items-center justify-between">
                        <span>{saleInfo.customerName}</span>
                      </div>
                      {saleInfo.customerPhone && (
                        <div className="flex items-center gap-2">
                          <a 
                            href={`tel:${saleInfo.customerPhone}`}
                            className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-700 hover:underline"
                          >
                            <Phone className="w-3 h-3" />
                            {saleInfo.customerPhone}
                          </a>
                          <button 
                            onClick={() => handleCopy(saleInfo.customerPhone, 'Telefon')}
                            className="p-1 hover:bg-gray-200 rounded text-gray-400 hover:text-gray-600"
                            title="Kopyala"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-xs text-gray-500 font-medium py-1">
                      {i18n.language === 'az' ? 'Standart / Qeydiyyatsız alıcı (Anonim)' : 
                       i18n.language === 'ru' ? 'Стандартный / Розничный покупатель' : 
                       'Walk-in / Standard Customer'}
                    </div>
                  )}
                </div>

                <div className="pt-3 mt-3 border-t border-gray-200/60 flex items-center justify-between text-xs text-gray-500 font-medium">
                  <span>{i18n.language === 'az' ? 'Satış Kanalı:' : 'Канал продаж:'}</span>
                  <div className="flex items-center gap-1.5">
                    <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${channelBadge.bg}`}>
                      {channelBadge.label}
                    </span>
                    {canEditSaleMeta && saleInfo.status !== 'refunded' && (
                      <button
                        type="button"
                        onClick={() => handleStartEditMeta('channel')}
                        className="p-1 rounded-md text-purple-600 hover:text-purple-800 hover:bg-purple-50 transition-colors"
                        title={i18n.language === 'az' ? 'Satış kanalını dəyiş' : i18n.language === 'ru' ? 'Изменить канал продаж' : 'Edit sales channel'}
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
                {saleInfo.sellerName && (
                  <div className="pt-2 mt-2 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500 font-medium">
                    <span className="flex items-center gap-1">
                      <User className="w-3.5 h-3.5 text-blue-500" />
                      {i18n.language === 'az' ? 'Məsul Satıcı:' : 'Ответственный продавец:'}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                      {saleInfo.sellerName}
                    </span>
                  </div>
                )}
              </div>

              {/* Payment Details Box */}
              <div className="bg-gray-50/70 border border-gray-100 rounded-xl p-4 flex flex-col justify-between">
                <div>
                  <span className="text-[11px] font-black text-gray-400 uppercase tracking-wider flex items-center gap-1.5 mb-2.5">
                    <CreditCard className="w-3.5 h-3.5 text-purple-600" />
                    {i18n.language === 'az' ? 'Ödəniş və Maliyyə' : i18n.language === 'ru' ? 'Оплата и финансы' : 'Payment Details'}
                  </span>

                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-gray-500 font-medium">{i18n.language === 'az' ? 'Ödəniş üsulu:' : 'Способ оплаты:'}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-gray-900 bg-white px-2 py-0.5 rounded border border-gray-200">
                          {saleInfo.paymentMethod}{saleInfo.bank ? ` (${saleInfo.bank})` : ''}
                        </span>
                        {canEditSaleMeta && saleInfo.status !== 'refunded' && (
                          <button
                            type="button"
                            onClick={() => handleStartEditMeta('payment')}
                            className="p-1 rounded-md text-purple-600 hover:text-purple-800 hover:bg-purple-50 transition-colors"
                            title={i18n.language === 'az' ? 'Ödəniş üsulunu dəyiş' : i18n.language === 'ru' ? 'Изменить тип оплаты' : 'Edit payment method'}
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-gray-500 font-medium">{i18n.language === 'az' ? 'Vahid qiymət:' : 'Цена за ед.:'}</span>
                      <span className="font-bold text-gray-900">₼{saleInfo.unitPrice.toFixed(2)}</span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-gray-500 font-medium">{i18n.language === 'az' ? 'Miqdar:' : 'Количество:'}</span>
                      <span className="font-bold text-gray-900">{quantity} {unitLabel}</span>
                    </div>

                    {saleInfo.discount > 0 && (
                      <>
                        <div className="flex items-center justify-between pt-1 border-t border-gray-200/60">
                          <span className="text-gray-500 font-medium">{i18n.language === 'az' ? 'İlkin məbləğ:' : 'Сумма без скидки:'}</span>
                          <span className="font-bold text-gray-500 line-through">₼{saleInfo.originalGross.toFixed(2)}</span>
                        </div>

                        <div className="flex items-center justify-between text-rose-600 bg-rose-50/80 px-2 py-1 rounded-md border border-rose-100 font-bold">
                          <span className="flex items-center gap-1 text-[11px]">
                            <Tag className="w-3.5 h-3.5" />
                            {i18n.language === 'az' ? 'Tətbiq edilmiş endirim:' : 'Скидка:'}
                          </span>
                          <span className="text-xs font-black">-₼{saleInfo.discount.toFixed(2)}</span>
                        </div>
                      </>
                    )}

                    {saleInfo.advanceAmount != null && (
                      <div className="flex items-center justify-between pt-1 border-t border-teal-200/60 bg-teal-50/70 p-2 rounded-lg border border-teal-100 font-bold">
                        <span className="text-teal-800">{i18n.language === 'az' ? 'Ödənilən Avans:' : 'Внесенный аванс:'}</span>
                        <span className="text-xs font-black text-teal-900">₼{saleInfo.advanceAmount.toFixed(2)}</span>
                      </div>
                    )}

                    {saleInfo.advanceRecipient && (
                      <div className="flex items-center justify-between pt-1 border-t border-gray-200/60">
                        <span className="text-gray-500 font-medium">{i18n.language === 'az' ? 'Avans alan (İşçi/Usta):' : 'Кому выдан аванс:'}</span>
                        <span className="font-bold text-teal-800 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                          {saleInfo.advanceRecipient}
                        </span>
                      </div>
                    )}

                    {saleInfo.expenseCategory && (
                      <div className="flex items-center justify-between pt-1 border-t border-orange-200/60 bg-orange-50/70 p-2 rounded-lg border border-orange-100 font-bold">
                        <span className="text-orange-900">{i18n.language === 'az' ? 'Xərc Kateqoriyası:' : 'Категория расхода:'}</span>
                        <span className="text-xs font-black text-orange-950">{saleInfo.expenseCategory}</span>
                      </div>
                    )}

                    {saleInfo.expenseDescription && (
                      <div className="flex items-center justify-between pt-1 border-t border-gray-200/60">
                        <span className="text-gray-500 font-medium">{i18n.language === 'az' ? 'Xərc İzahı:' : 'Описание расхода:'}</span>
                        <span className="font-bold text-gray-800">{saleInfo.expenseDescription}</span>
                      </div>
                    )}

                    {saleInfo.expenseRecipient && (
                      <div className="flex items-center justify-between pt-1 border-t border-gray-200/60">
                        <span className="text-gray-500 font-medium">{i18n.language === 'az' ? 'Xərcləyən / Təhvil alan:' : 'Потратил / получил:'}</span>
                        <span className="font-bold text-orange-800 bg-orange-50 px-2 py-0.5 rounded border border-orange-200">
                          {saleInfo.expenseRecipient}
                        </span>
                      </div>
                    )}

                    {saleInfo.months && (
                      <div className="flex items-center justify-between pt-1 border-t border-gray-200/60">
                        <span className="text-gray-500 font-medium">{i18n.language === 'az' ? 'Kredit müddəti:' : 'Срок кредита:'}</span>
                        <span className="font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                          {saleInfo.months} {i18n.language === 'az' ? 'ay' : 'мес.'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 mt-3 border-t border-gray-200/60 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-black text-gray-700">{i18n.language === 'az' ? 'Yekun məbləğ:' : 'Общая сумма:'}</span>
                    {saleInfo.status !== 'refunded' && (
                      <button
                        type="button"
                        onClick={handleStartEditDiscount}
                        className="text-[11px] font-bold text-blue-600 hover:text-blue-800 hover:underline flex items-center gap-1 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 transition-colors"
                        title={i18n.language === 'az' ? 'Endirimi redaktə et' : 'Редактировать скидку'}
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>{saleInfo.discount > 0 ? (i18n.language === 'az' ? 'Endirimi dəyiş' : 'Изменить скидку') : (i18n.language === 'az' ? '+ Endirim əlavə et' : '+ Скидка')}</span>
                      </button>
                    )}
                  </div>
                  <span className="font-black text-emerald-700 text-sm">₼{saleInfo.totalAmount.toFixed(2)}</span>
                </div>
              </div>

            </div>

            {/* Inline Discount Editor */}
            {isEditingDiscount && (
              <div className="bg-blue-50/80 border-2 border-blue-300 rounded-2xl p-4 space-y-3.5 shadow-sm animate-in fade-in zoom-in-95">
                <div className="flex items-center justify-between border-b border-blue-200/80 pb-2.5">
                  <div className="flex items-center gap-2 text-blue-900 font-bold text-sm">
                    <Tag className="w-4 h-4 text-blue-600" />
                    <span>{i18n.language === 'az' ? 'Satış Endiriminin Redaktəsi' : 'Редактирование скидки по чеку'}</span>
                  </div>
                  <div className="flex items-center bg-white rounded-lg p-0.5 border border-blue-200">
                    <button
                      type="button"
                      onClick={() => setDiscountType('amount')}
                      className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all ${
                        discountType === 'amount' ? 'bg-blue-600 text-white shadow-xs' : 'text-gray-600 hover:text-gray-900'
                      }`}
                    >
                      ₼ Məbləğ
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountType('percent')}
                      className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all ${
                        discountType === 'percent' ? 'bg-blue-600 text-white shadow-xs' : 'text-gray-600 hover:text-gray-900'
                      }`}
                    >
                      % Faiz
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                  <div className="bg-white/80 p-3 rounded-xl border border-blue-100">
                    <span className="block text-[11px] font-bold text-gray-400 uppercase mb-0.5">
                      {i18n.language === 'az' ? 'İlkin Məbləğ' : 'Без скидки'}
                    </span>
                    <span className="text-sm font-black text-gray-800">
                      ₼{originalGross.toFixed(2)}
                    </span>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-blue-900 uppercase mb-1">
                      {discountType === 'amount' 
                        ? (i18n.language === 'az' ? 'Endirim məbləği (₼)' : 'Сумма скидки (₼)')
                        : (i18n.language === 'az' ? 'Endirim faizi (%)' : 'Процент скидки (%)')}
                    </label>
                    <div className="flex items-center bg-white border-2 border-blue-300 rounded-xl px-3 py-2 shadow-xs focus-within:border-blue-600">
                      <span className="text-xs font-black text-gray-400 mr-2 select-none">
                        {discountType === 'amount' ? '₼' : '%'}
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={discountType === 'amount' ? originalGross : 100}
                        autoFocus
                        className="w-full bg-transparent text-sm font-bold text-gray-900 focus:outline-none"
                        placeholder="0.00"
                        value={discountInput}
                        onChange={(e) => setDiscountInput(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="bg-emerald-50/80 p-3 rounded-xl border border-emerald-200">
                    <span className="block text-[11px] font-bold text-emerald-800 uppercase mb-0.5">
                      {i18n.language === 'az' ? 'Yeni Yekun Məbləğ' : 'Новая сумма чека'}
                    </span>
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-base font-black text-emerald-700">
                        ₼{previewNewTotal.toFixed(2)}
                      </span>
                      {calculatedDiscountAmount > 0 && (
                        <span className="text-[11px] font-bold text-rose-600">
                          (-₼{calculatedDiscountAmount.toFixed(2)})
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-blue-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <p className="text-[11px] text-blue-800 font-medium leading-relaxed">
                    {i18n.language === 'az'
                      ? `ℹ️ Çekin tarixi (${formattedDate}, ${formattedTime}) dəyişməyəcək, hesabatlarda və kassada məbləğ avtomatik yenilənəcək.`
                      : `ℹ️ Дата чека (${formattedDate}, ${formattedTime}) останется прежней, а отчёты и касса пересчитаются.`}
                  </p>
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setIsEditingDiscount(false)}
                      className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-200/60 transition-colors"
                    >
                      {i18n.language === 'az' ? 'Ləğv et' : 'Отмена'}
                    </button>
                    <button
                      type="button"
                      disabled={savingDiscount}
                      onClick={handleSaveDiscount}
                      className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md shadow-blue-500/20 flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {savingDiscount ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      <span>{i18n.language === 'az' ? 'Yadda Saxla' : 'Сохранить'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Inline Channel & Payment Method Editor */}
            {isEditingMeta && canEditSaleMeta && (
              <div ref={metaEditorRef} className="bg-purple-50/80 border-2 border-purple-300 rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-sm animate-in fade-in zoom-in-95">
                <div className="flex items-center justify-between border-b border-purple-200/80 pb-2">
                  <div className="flex items-center gap-2 text-purple-900 font-bold text-sm">
                    <CreditCard className="w-4 h-4 text-purple-600" />
                    <span>
                      {editMetaMode === 'channel'
                        ? (i18n.language === 'az'
                          ? 'Satış Kanalını Dəyiş'
                          : i18n.language === 'ru'
                          ? 'Изменение канала продаж'
                          : 'Edit Sales Channel')
                        : editMetaMode === 'payment'
                        ? (i18n.language === 'az'
                          ? 'Ödəniş Üsulunu Dəyiş'
                          : i18n.language === 'ru'
                          ? 'Изменение типа оплаты'
                          : 'Edit Payment Method')
                        : (i18n.language === 'az'
                          ? 'Satış Kanalı və Ödəniş Üsulunu Dəyiş'
                          : i18n.language === 'ru'
                          ? 'Изменение канала продаж и типа оплаты'
                          : 'Edit Sales Channel & Payment Method')}
                    </span>
                  </div>
                  {linkedItemsCount > 1 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-200/70 text-purple-900">
                      {i18n.language === 'az'
                        ? `${linkedItemsCount} məhsullu çek (hamısı yenilənəcək)`
                        : `Чек из ${linkedItemsCount} товаров`}
                    </span>
                  )}
                </div>

                <div className={`grid grid-cols-1 ${editMetaMode === 'both' ? 'lg:grid-cols-2' : ''} gap-4 items-start`}>
                {/* 1. Sales Channel selector */}
                {editMetaMode !== 'payment' && (
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-purple-900 uppercase">
                    {i18n.language === 'az' ? 'Satış Kanalı' : i18n.language === 'ru' ? 'Канал продаж' : 'Sales Channel'}
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {mergedChannelOptions.map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => setEditChannel(ch)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                          editChannel === ch
                            ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                            : 'bg-white text-gray-700 border-purple-200 hover:border-purple-400'
                        }`}
                      >
                        {ch}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setEditChannel('__custom__')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                        editChannel === '__custom__'
                          ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                          : 'bg-white text-purple-700 border-dashed border-purple-300 hover:border-purple-500'
                      }`}
                    >
                      + {i18n.language === 'az' ? 'Digər' : 'Другой'}
                    </button>
                  </div>
                  {editChannel === '__custom__' && (
                    <input
                      type="text"
                      value={customChannelInput}
                      onChange={(e) => setCustomChannelInput(e.target.value)}
                      placeholder={i18n.language === 'az' ? 'Kanal adını yazın...' : 'Введите название канала...'}
                      className="mt-1.5 w-full bg-white border-2 border-purple-300 rounded-xl px-3 py-2 text-xs font-bold text-gray-900 focus:outline-none focus:border-purple-600"
                    />
                  )}
                </div>
                )}

                {/* 2. Payment Method selector */}
                {editMetaMode !== 'channel' && (
                <div className="space-y-2">
                  <label className="block text-[11px] font-bold text-purple-900 uppercase">
                    {i18n.language === 'az' ? 'Ödəniş Üsulu' : i18n.language === 'ru' ? 'Тип оплаты' : 'Payment Method'}
                  </label>
                  {detectSalePaymentMeta(saleInfo, activeSale.notes || '').paymentKey === '__keep__' && (
                    <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                      {i18n.language === 'az'
                        ? `Mövcud ödəniş (${saleInfo.paymentMethod}) saxlanıla və ya aşağıdan yenisinə dəyişdirilə bilər.`
                        : `Текущий тип оплаты (${saleInfo.paymentMethod}) можно оставить или переключить ниже.`}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    {detectSalePaymentMeta(saleInfo, activeSale.notes || '').paymentKey === '__keep__' && (
                      <button
                        type="button"
                        onClick={() => setEditPaymentKey('__keep__')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                          editPaymentKey === '__keep__'
                            ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                            : 'bg-white text-amber-800 border-amber-200 hover:border-amber-400'
                        }`}
                      >
                        {saleInfo.paymentMethod} ({i18n.language === 'az' ? 'dəyişmə' : 'не менять'})
                      </button>
                    )}
                    {EDITABLE_PAYMENT_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          setEditPaymentKey(opt.key);
                          if (opt.key === 'birmarket' && editMetaMode === 'both') {
                            setEditChannel('Birmarket');
                          }
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                          editPaymentKey === opt.key
                            ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                            : 'bg-white text-gray-700 border-purple-200 hover:border-purple-400'
                        }`}
                      >
                        {i18n.language === 'ru' ? opt.ru : i18n.language === 'en' ? opt.en : opt.az}
                      </button>
                    ))}
                  </div>

                  {/* Full Credit Configuration & Live Calculator (matching SellProductModal) */}
                  {editPaymentKey === 'credit' && (
                    <div className="bg-white/95 border border-purple-200 p-3.5 rounded-xl space-y-3 mt-2 shadow-2xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 items-end">
                        <div>
                          <label className="block text-[10px] font-black text-gray-500 uppercase mb-1">
                            {i18n.language === 'az' ? 'Məhsulun ana dəyəri (₼)' : 'Базовая цена (₼)'}
                          </label>
                          <input
                            type="number"
                            step="any"
                            value={editBasePrice}
                            onChange={(e) => setEditBasePrice(e.target.value)}
                            className="w-full px-2.5 py-1.5 bg-purple-50/40 border border-purple-200 rounded-lg text-xs font-bold text-gray-900 focus:outline-none focus:border-purple-600"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-black text-gray-500 uppercase mb-1">
                            {i18n.language === 'az' ? 'Əlavə qiymət (₼)' : 'Доп. наценка (₼)'}
                          </label>
                          <input
                            type="number"
                            step="any"
                            value={editExtraMarkup}
                            onChange={(e) => setEditExtraMarkup(e.target.value)}
                            className="w-full px-2.5 py-1.5 bg-purple-50/40 border border-purple-200 rounded-lg text-xs font-bold text-gray-900 focus:outline-none focus:border-purple-600"
                          />
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-[10px] font-black text-gray-500 uppercase">
                              {i18n.language === 'az' ? 'Seçilən Bank' : 'Банк'}
                            </label>
                            <button
                              type="button"
                              onClick={() => toggleZeroInterest(editBank)}
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-all ${
                                isEditZeroInterest ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                              }`}
                            >
                              {isEditZeroInterest ? '✓ 0% Faizsiz' : '0% et'}
                            </button>
                          </div>
                          <Dropdown
                            value={editBank}
                            onChange={(val) => setEditBank(val)}
                            buttonClassName="w-full rounded-xl px-3 py-2 text-xs font-bold text-gray-800 bg-purple-50/40 border border-purple-200 hover:border-purple-500 shadow-2xs"
                            options={Array.from(new Set([...getMergedBankList(bankSettings), ...(saleInfo.bank ? [saleInfo.bank] : [])])).map((b) => ({
                              value: b,
                              label: `${b}${zeroInterestBanks[b] ? ' (0% Faizsiz)' : ''}`
                            }))}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-black text-gray-500 uppercase mb-1">
                            {i18n.language === 'az' ? 'Kredit müddəti' : 'Срок кредита'}
                          </label>
                          <Dropdown
                            value={Number(editMonths)}
                            onChange={(val) => setEditMonths(Number(val))}
                            menuWidth={170}
                            buttonClassName="w-full rounded-xl px-3 py-2 text-xs font-bold text-gray-800 bg-purple-50/40 border border-purple-200 hover:border-purple-500 shadow-2xs"
                            options={(editCreditActiveMonths.length > 0 ? editCreditActiveMonths : [2, 3, 6, 9, 12, 18, 24]).map((m) => {
                              const pct = getBankPercentForMonth(editBank, m, bankSettings, isEditZeroInterest);
                              const pctStr = pct > 0 ? ` (${pct.toFixed(2).replace(/\.?0+$/, '')}%)` : '';
                              return {
                                value: Number(m),
                                label: `${m} ay${pctStr}`
                              };
                            })}
                          />
                        </div>
                      </div>

                      {/* Downpayment */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end pt-2 border-t border-purple-100">
                        <div>
                          <label className="block text-[10px] font-black text-gray-500 uppercase mb-1">
                            {i18n.language === 'az' ? 'İlkin ödəniş (varsa)' : 'Первоначальный взнос'}
                          </label>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            max={metaRawBasePrice}
                            placeholder="0.00"
                            value={editDownpaymentAmount}
                            onChange={(e) => setEditDownpaymentAmount(e.target.value)}
                            className="w-full px-3 py-2 bg-purple-50/40 border border-purple-200 rounded-xl text-xs font-bold text-gray-900 focus:outline-none focus:border-purple-600"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-black text-gray-500 uppercase mb-1">
                            {i18n.language === 'az' ? 'İlkin ödəniş üsulu' : 'Способ взноса'}
                          </label>
                          <Dropdown
                            value={editDownpaymentMethod}
                            onChange={(val) => setEditDownpaymentMethod(val)}
                            menuWidth={180}
                            buttonClassName="w-full rounded-xl px-3 py-2 text-xs font-bold text-gray-800 bg-purple-50/40 border border-purple-200 hover:border-purple-500 shadow-2xs"
                            options={[
                              { value: 'cash', label: i18n.language === 'az' ? 'Nağd' : 'Наличные' },
                              { value: 'card', label: i18n.language === 'az' ? 'Kartdan karta' : 'С карты на карту' },
                              { value: 'terminal', label: 'POS Terminal' }
                            ]}
                          />
                        </div>
                        <div className="bg-blue-50/80 border border-blue-200/70 rounded-lg px-2.5 py-1.5 flex items-center justify-between text-xs font-bold">
                          <span className="text-gray-600">{i18n.language === 'az' ? 'Kreditə qalan:' : 'В кредит:'}</span>
                          <span className="text-blue-700 font-black">₼{metaNetPrincipal.toFixed(2)}</span>
                        </div>
                      </div>

                      {/* Credit Summary Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-gray-50/90 border border-gray-200/80 rounded-xl p-2.5 text-xs font-bold">
                        <div>
                          <span className="block text-[10px] text-gray-400 uppercase">{i18n.language === 'az' ? 'Faiz dərəcəsi' : 'Ставка'}</span>
                          <span className={isEditZeroInterest ? 'text-emerald-600 font-black' : 'text-orange-600 font-black'}>
                            {isEditZeroInterest ? '0% (Faizsiz)' : `${editCreditMetrics.commissionRateDisplay.toFixed(2).replace(/\.?0+$/, '')}%`}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-gray-400 uppercase">{i18n.language === 'az' ? 'Cəmi (Müqavilə)' : 'Договор'}</span>
                          <span className="text-gray-900 font-black">₼{editCreditMetrics.contractTotal.toFixed(2)}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-gray-400 uppercase">{i18n.language === 'az' ? 'Aylıq ödəniş' : 'Ежемесячно'}</span>
                          <span className="text-blue-700 font-black">₼{editCreditMetrics.monthlyPayment.toFixed(2)} / ay</span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-gray-400 uppercase">{i18n.language === 'az' ? 'Kassaya vurulan' : 'В кассу'}</span>
                          <span className="text-emerald-700 font-black">₼{editCreditMetrics.grossAmount.toFixed(2)}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Full Birmarket Configuration & Calculator */}
                  {editPaymentKey === 'birmarket' && (
                    <div className="bg-white/95 border border-purple-200 p-3.5 rounded-xl space-y-3 mt-2 shadow-2xs">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                        <div>
                          <label className="block text-[10px] font-black text-gray-500 uppercase mb-1">
                            {editBirmarketNoCommission
                              ? (i18n.language === 'az' ? 'Satış qiyməti (Birmarket)' : 'Цена продажи (Birmarket)')
                              : (i18n.language === 'az' ? 'Məhsulun ana dəyəri (₼)' : 'Базовая цена (₼)')}
                          </label>
                          <input
                            type="number"
                            step="any"
                            value={editBasePrice}
                            onChange={(e) => setEditBasePrice(e.target.value)}
                            className="w-full px-2.5 py-1.5 bg-purple-50/40 border border-purple-200 rounded-lg text-xs font-bold text-gray-900 focus:outline-none focus:border-purple-600"
                          />
                        </div>
                        {!editBirmarketNoCommission && (
                          <div>
                            <label className="block text-[10px] font-black text-gray-500 uppercase mb-1">
                              {i18n.language === 'az' ? 'Əlavə qiymət (₼)' : 'Доп. наценка (₼)'}
                            </label>
                            <input
                              type="number"
                              step="any"
                              value={editExtraMarkup}
                              onChange={(e) => setEditExtraMarkup(e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-purple-50/40 border border-purple-200 rounded-lg text-xs font-bold text-gray-900 focus:outline-none focus:border-purple-600"
                            />
                          </div>
                        )}
                        <div className={editBirmarketNoCommission ? 'sm:col-span-2' : ''}>
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-[10px] font-black text-gray-500 uppercase">
                              {i18n.language === 'az' ? 'Məhsul Kateqoriyası' : 'Категория'}
                            </label>
                            <button
                              type="button"
                              onClick={() => setEditBirmarketNoCommission((v) => !v)}
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-all ${
                                editBirmarketNoCommission ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-gray-100 text-gray-600 border-gray-200'
                              }`}
                            >
                              {editBirmarketNoCommission ? '✓ 0% Komissiyasız' : 'Komissiyanı söndür'}
                            </button>
                          </div>
                          <Dropdown
                            value={editBirmarketCategory}
                            onChange={(val) => setEditBirmarketCategory(val)}
                            buttonClassName="w-full rounded-xl px-3 py-2 text-xs font-bold text-gray-800 bg-purple-50/40 border border-purple-200 hover:border-purple-500 shadow-2xs"
                            options={[
                              { value: 'Alətlər', label: editBirmarketNoCommission ? 'Alətlər (0% komissiya)' : 'Alətlər (10%)' },
                              { value: 'Aksesuarlar', label: editBirmarketNoCommission ? 'Aksesuarlar (0% komissiya)' : 'Aksesuarlar (15%)' }
                            ]}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 bg-gray-50/90 border border-gray-200/80 rounded-xl p-2.5 text-xs font-bold">
                        <div>
                          <span className="block text-[10px] text-gray-400 uppercase">{i18n.language === 'az' ? 'Faiz dərəcəsi' : 'Ставка'}</span>
                          <span className="text-orange-600 font-black">{editBirmarketMetrics.ratePercent}%</span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-gray-400 uppercase">{i18n.language === 'az' ? 'Sayta / Kassaya' : 'На сайт / В кассу'}</span>
                          <span className="text-gray-900 font-black">₼{editBirmarketMetrics.grossAmount.toFixed(2)}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-gray-400 uppercase">{i18n.language === 'az' ? 'Alverə yazılan' : 'В торговлю'}</span>
                          <span className="text-emerald-700 font-black">₼{editBirmarketMetrics.pureProfit.toFixed(2)}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Full 4-part Split Payment (Qarışıq) matching SellProductModal */}
                  {editPaymentKey === 'split' && (
                    <div className="bg-white/95 p-3.5 rounded-xl border border-purple-200 mt-2 space-y-3 shadow-2xs">
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span className="text-purple-900">
                          {i18n.language === 'az' ? 'Qarışıq Ödəniş Bölgüsü' : 'Разделение платежа'}
                        </span>
                        <span className="text-gray-600">
                          {i18n.language === 'az' ? 'Çek cəmi:' : 'Сумма чека:'}{' '}
                          <strong className="text-emerald-700">
                            ₼{expectedReceiptTotal.toFixed(2)}
                          </strong>
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                        {[
                          { key: 'cash', az: 'Nağd (₼)', ru: 'Наличные (₼)', value: editSplitCash, setter: setEditSplitCash, num: numMetaSplitCash },
                          { key: 'card', az: 'Kartdan karta (₼)', ru: 'Карта (₼)', value: editSplitCard, setter: setEditSplitCard, num: numMetaSplitCard },
                          { key: 'terminal', az: 'POS Terminal (₼)', ru: 'POS-терминал (₼)', value: editSplitTerminal, setter: setEditSplitTerminal, num: numMetaSplitTerminal },
                          { key: 'credit', az: 'Kredit payı (₼)', ru: 'Доля в кредит (₼)', value: editSplitCredit, setter: setEditSplitCredit, num: numMetaSplitCredit }
                        ].map((f) => (
                          <div key={f.key}>
                            <div className="flex items-center justify-between gap-1 mb-1">
                              <label className="block text-[10px] font-bold text-gray-500 uppercase truncate">
                                {i18n.language === 'ru' ? f.ru : f.az}
                              </label>
                              {remainingMetaSplit > 0 && f.num === 0 && (
                                <button
                                  type="button"
                                  onClick={() => fillRemainingMetaSplit(f.key)}
                                  className="text-[9.5px] font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 px-1.5 py-0.5 rounded transition-colors shrink-0"
                                >
                                  +{remainingMetaSplit.toFixed(2)}
                                </button>
                              )}
                            </div>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="0.00"
                              value={f.value}
                              onChange={(e) => f.setter(e.target.value)}
                              className="w-full bg-purple-50/40 border border-purple-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-gray-900 focus:outline-none focus:border-purple-600"
                            />
                          </div>
                        ))}
                      </div>

                      {numMetaSplitCredit > 0 && (
                        <div className="p-2.5 rounded-xl bg-indigo-50/60 border border-indigo-200/80 space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                            <div className="sm:col-span-2">
                              <div className="flex items-center justify-between mb-1">
                                <label className="block text-[10px] font-black text-gray-500 uppercase">
                                  {i18n.language === 'az' ? 'Kredit Bankı' : 'Банк'}
                                </label>
                                <button
                                  type="button"
                                  onClick={() => toggleZeroInterest(editSplitCreditBank)}
                                  className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold ${
                                    isEditSplitZeroInterest ? 'bg-emerald-600 text-white' : 'bg-white text-gray-600 border border-gray-200'
                                  }`}
                                >
                                  {isEditSplitZeroInterest ? '✓ 0% Faizsiz' : '0% et'}
                                </button>
                              </div>
                              <Dropdown
                                value={editSplitCreditBank}
                                onChange={(val) => setEditSplitCreditBank(val)}
                                menuWidth={210}
                                buttonClassName="w-full rounded-xl px-3 py-2 text-xs font-bold text-gray-800 bg-white border border-indigo-200 hover:border-indigo-500 shadow-2xs"
                                options={getMergedBankList(bankSettings).map((b) => ({
                                  value: b,
                                  label: `${b}${zeroInterestBanks[b] ? ' (0%)' : ''}`
                                }))}
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-black text-gray-500 uppercase mb-1">
                                {i18n.language === 'az' ? 'Müddət' : 'Срок'}
                              </label>
                              <Dropdown
                                value={Number(editSplitCreditMonths)}
                                onChange={(val) => setEditSplitCreditMonths(Number(val))}
                                menuWidth={140}
                                buttonClassName="w-full rounded-xl px-3 py-2 text-xs font-bold text-gray-800 bg-white border border-indigo-200 hover:border-indigo-500 shadow-2xs"
                                options={(editSplitCreditActiveMonths.length > 0 ? editSplitCreditActiveMonths : [2, 3, 6, 9, 12, 18, 24]).map((m) => ({
                                  value: Number(m),
                                  label: `${m} ay`
                                }))}
                              />
                            </div>
                            <div className="bg-white/90 rounded-lg px-2.5 py-1.5 border border-indigo-100 text-[11px] font-bold">
                              <span className="block text-[9.5px] text-gray-400 uppercase">{i18n.language === 'az' ? 'Müqavilə / Aylıq' : 'Договор / Мес.'}</span>
                              <span className="text-indigo-700 font-black">
                                ₼{editSplitCreditMetrics.contractTotal.toFixed(2)} ({editSplitCreditMetrics.monthlyPayment.toFixed(2)}/ay)
                              </span>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[11px] font-bold text-gray-600 pt-1 border-t border-purple-100">
                        <span>
                          {remainingMetaSplit > 0.05
                            ? `${i18n.language === 'az' ? 'Qalıq:' : 'Остаток:'} ₼${remainingMetaSplit.toFixed(2)}`
                            : remainingMetaSplit < -0.05
                            ? `${i18n.language === 'az' ? 'Artıq:' : 'Превышение:'} ₼${Math.abs(remainingMetaSplit).toFixed(2)}`
                            : (i18n.language === 'az' ? '✓ Məbləğ tam bölündü' : '✓ Сумма распределена точно')}
                        </span>
                        <span>
                          {i18n.language === 'az' ? 'Daxil edilən cəm:' : 'Итого введено:'}{' '}
                          <span className={Math.abs(currentMetaSplitSum - expectedReceiptTotal) <= 0.05 ? 'text-emerald-700' : 'text-rose-600'}>
                            ₼{currentMetaSplitSum.toFixed(2)}
                          </span>
                        </span>
                      </div>
                    </div>
                  )}
                </div>
                )}
                </div>

                <div className="pt-2 border-t border-purple-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <p className="text-[11px] text-purple-900 font-medium leading-relaxed">
                    {i18n.language === 'az'
                      ? `ℹ️ Çekin tarixi (${formattedDate}, ${formattedTime}) və anbar qalığı dəyişməyəcək; kassa və Z-hesabat avtomatik yenilənəcək.`
                      : `ℹ️ Дата чека (${formattedDate}, ${formattedTime}) и остатки не изменятся; касса и Z-отчёт пересчитаются автоматически.`}
                  </p>
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setIsEditingMeta(false)}
                      className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-200/60 transition-colors"
                    >
                      {i18n.language === 'az' ? 'Ləğv et' : 'Отмена'}
                    </button>
                    <button
                      type="button"
                      disabled={savingMeta}
                      onClick={handleSavePaymentAndChannel}
                      className="px-4 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-md shadow-purple-500/20 flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {savingMeta ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      <span>{i18n.language === 'az' ? 'Yadda Saxla' : 'Сохранить'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 4. Notes Section (if cleanNote exists) */}
            {saleInfo.cleanNote && (
              <div className="bg-amber-50/50 border border-amber-200/60 rounded-xl p-3.5">
                <span className="text-[10px] font-black text-amber-700 uppercase tracking-wider flex items-center gap-1 mb-1">
                  <FileText className="w-3 h-3" />
                  {i18n.language === 'az' ? 'Əlavə Qeyd' : i18n.language === 'ru' ? 'Примечание' : 'Notes'}
                </span>
                <p className="text-xs text-amber-900 font-medium leading-relaxed">
                  {saleInfo.cleanNote}
                </p>
              </div>
            )}

            {/* Raw System Log note preview */}
            <div className="bg-gray-50 border border-gray-100 rounded-lg p-2.5 text-[10px] font-mono text-gray-500 break-words">
              <span className="font-bold text-gray-700 uppercase mr-1">Sistem jurnalı:</span>
              {activeSale.notes || '—'}
            </div>

          </div>

          {/* Modal Footer */}
          <div className="bg-gray-50/80 border-t border-gray-100 px-4 sm:px-5 py-3 flex items-center justify-between gap-2 shrink-0 flex-wrap">
            <div>
              {canDelete && (
                <button
                  type="button"
                  onClick={() => {
                    onDelete(activeSale);
                    onClose();
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-red-600 hover:text-red-700 hover:bg-red-50 border border-red-200 transition-colors flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{i18n.language === 'az' ? 'Satışı Sil' : i18n.language === 'ru' ? 'Удалить продажу' : 'Delete Sale'}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {saleInfo.status !== 'refunded' && (
                <button
                  type="button"
                  onClick={() => {
                    setIsEditingMeta(false);
                    handleStartEditDiscount();
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-blue-700 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-all flex items-center gap-1.5 active:scale-95 shadow-sm"
                >
                  <Edit2 className="w-3.5 h-3.5 text-blue-600" />
                  <span>{i18n.language === 'az' ? 'Endirimi Redaktə Et' : i18n.language === 'ru' ? 'Редактировать скидку' : 'Edit Discount'}</span>
                </button>
              )}

              {saleInfo.status !== 'refunded' && saleInfo.status !== 'exchanged' && onOpenReturnModal && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenReturnModal(activeSale);
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-amber-700 hover:text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 transition-all flex items-center gap-1.5 active:scale-95 shadow-sm"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-amber-600" />
                  <span>{i18n.language === 'az' ? 'Məhsulu Qaytar / Dəyişdir' : i18n.language === 'ru' ? 'Возврат / Обмен товара' : 'Return / Exchange'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handlePrintReceipt}
                className="px-4 py-2 bg-gray-900 hover:bg-gray-800 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-2 active:scale-95"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{i18n.language === 'az' ? 'Çap Et (57mm)' : i18n.language === 'ru' ? 'Печать чека (57мм)' : 'Print Receipt (57mm)'}</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-white hover:bg-gray-100 border border-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-colors"
              >
                {i18n.language === 'az' ? 'Bağla' : i18n.language === 'ru' ? 'Закрыть' : 'Close'}
              </button>
            </div>
          </div>

        </div>
      </div>
    </ModalPortal>
  );
};

export default SaleDetailModal;
