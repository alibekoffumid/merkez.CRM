export const BANK_RATES = {
  'ABB Kredit': { 1: 0.0, 2: 0.02, 3: 0.03, 6: 0.055, 9: 0.08, 12: 0.10, 18: 0.17, 24: 0.23 },
  'Birkart': { 2: 0.032, 3: 0.043, 6: 0.074, 9: 0.10, 12: 0.13, 18: 0.17 },
  'Tamkart': { 2: 0.03, 3: 0.041, 6: 0.072, 9: 0.098, 12: 0.128 },
  'Kapital Kredit 35': { 2: 0.04, 3: 0.055, 6: 0.085, 12: 0.155, 18: 0.24, 24: 0.30, 35: 0.46 },
  'Ferrum Standart': { 3: 0.10, 6: 0.15, 9: 0.19, 12: 0.24 },
  'Ferrum Fast': { 3: 0.18, 6: 0.22 },
  'Ferrum DTI': { 3: 0.08, 6: 0.12, 9: 0.16, 12: 0.19 },
  'Ideal Kredit': { 3: 0.10, 6: 0.15, 9: 0.19, 12: 0.24, 15: 0.27, 18: 0.31 }
};

export const BANK_LIST = [
  'ABB Kredit',
  'Birkart',
  'Tamkart',
  'Kapital Kredit 35',
  'Ferrum Standart',
  'Ferrum Fast',
  'Ferrum DTI',
  'Ideal Kredit'
];

export const MARKUP_RATES = {
  'ABB Kredit': { 1: 0.0, 2: 0.079, 3: 0.09, 6: 0.119, 9: 0.1495, 12: 0.175, 18: 0.274, 24: 0.3735 },
  'Birkart': { 2: 0.0925, 3: 0.105, 6: 0.142, 9: 0.175, 12: 0.216, 18: 0.274 },
  'Tamkart': { 2: 0.09, 3: 0.1025, 6: 0.14, 9: 0.1725, 12: 0.213 },
  'Kapital Kredit 35': { 2: 0.101, 3: 0.1159, 6: 0.148, 12: 0.222, 18: 0.312, 24: 0.3751, 35: 0.545 },
  'Ferrum Standart': { 3: 0.177, 6: 0.246, 9: 0.308, 12: 0.3935 },
  'Ferrum Fast': { 3: 0.29, 6: 0.36 },
  'Ferrum DTI': { 3: 0.151, 6: 0.204, 9: 0.261, 12: 0.308 },
  'Ideal Kredit': { 3: 0.175, 6: 0.244, 9: 0.305, 12: 0.392, 15: 0.449, 18: 0.533 }
};

export function getMergedBankList(bankSettings = []) {
  const seen = new Set(BANK_LIST.map((b) => b.toLowerCase()));
  const merged = [...BANK_LIST];
  for (const row of Array.isArray(bankSettings) ? bankSettings : []) {
    const name = String(row?.bank_name || '').trim();
    if (name && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      merged.push(name);
    }
  }
  return merged;
}

export function getAvailableBankMonths(bankName, bankSettings = []) {
  const target = String(bankName || '').toLowerCase();
  const matching = (Array.isArray(bankSettings) ? bankSettings : []).filter(
    (s) => String(s?.bank_name || '').toLowerCase() === target
  );
  if (matching.length > 0) {
    return Array.from(new Set(matching.map((s) => Number(s.months)).filter((m) => m > 0))).sort((a, b) => a - b);
  }
  return Object.keys(BANK_RATES[bankName] || {}).map(Number).sort((a, b) => a - b);
}

export function getBankPercentForMonth(bankName, month, bankSettings = [], isZeroInterest = false) {
  if (isZeroInterest) return 0;
  const target = String(bankName || '').toLowerCase();
  const setting = (Array.isArray(bankSettings) ? bankSettings : []).find(
    (s) => String(s?.bank_name || '').toLowerCase() === target && Number(s.months) === Number(month)
  );
  if (setting && setting.bank_percent != null) return Number(setting.bank_percent);
  return (BANK_RATES[bankName]?.[Number(month)] || 0) * 100;
}

/**
 * Shared credit contract/gross/monthly calculation matching SellProductModal.
 */
export function calculateCreditMetrics({
  netAmount = 0,
  bankName = 'Birkart',
  months = 12,
  isZeroInterest = false,
  bankSettings = [],
  activeTariff = null
}) {
  const principal = Math.max(0, Number(netAmount) || 0);
  const m = Number(months) || 1;
  const bankLower = String(bankName || '').toLowerCase();

  const resolvedTariff = activeTariff || (Array.isArray(bankSettings)
    ? bankSettings.find((s) => String(s?.bank_name || '').toLowerCase() === bankLower && Number(s.months) === m)
    : null);

  let bankPercent = 0;
  let taxPercent = 4.0;
  let storePercent = 0;

  if (!isZeroInterest) {
    bankPercent = resolvedTariff && resolvedTariff.bank_percent != null
      ? Number(resolvedTariff.bank_percent)
      : ((BANK_RATES[bankName]?.[m] || 0) * 100);
    taxPercent = resolvedTariff && resolvedTariff.tax_percent != null
      ? Number(resolvedTariff.tax_percent)
      : 4.0;
    const defaultShop = bankLower.includes('ferrum') ? 1.65 : 1.5;
    storePercent = resolvedTariff && resolvedTariff.store_percent != null
      ? Number(resolvedTariff.store_percent)
      : defaultShop;
  }

  const dBank = bankPercent / 100;
  const dTax = taxPercent / 100;
  const dStore = storePercent / 100;
  const isFeeDeductedFromGross = !isZeroInterest && (bankLower.includes('ferrum') || bankLower.includes('abb'));

  const denominator = isFeeDeductedFromGross
    ? (1 - dBank) * (1 - dTax - dStore)
    : (1 - dBank - dTax - dStore);

  const rawGross = isZeroInterest
    ? principal
    : (denominator > 0 ? (principal / denominator) : principal);

  const exactMarkup = !isZeroInterest ? MARKUP_RATES[bankName]?.[m] : 0;

  const contractTotal = isZeroInterest
    ? Number(principal.toFixed(2))
    : (exactMarkup !== undefined
        ? Number((principal * (1 + exactMarkup)).toFixed(2))
        : Math.ceil(rawGross));

  const kapital35KreditMebleg = isZeroInterest ? principal : Math.ceil(principal * 1.0575);

  const grossAmount = isZeroInterest
    ? principal
    : (bankName === 'Kapital Kredit 35' || bankName === 'Ideal Kredit'
        ? kapital35KreditMebleg
        : (bankLower === 'birkart' || bankLower === 'tamkart'
            ? Math.ceil(contractTotal)
            : Math.ceil(contractTotal) * (1 - dBank)));

  const calculatedNet = isZeroInterest
    ? principal
    : grossAmount * (1 - dTax - dStore);

  const monthlyPayment = m > 0
    ? (isZeroInterest ? Number((principal / m).toFixed(2)) : Math.ceil(contractTotal) / m)
    : grossAmount;

  const commissionRateDisplay = isZeroInterest
    ? 0
    : (exactMarkup !== undefined
        ? exactMarkup * 100
        : (principal > 0 ? (((contractTotal - principal) / principal) * 100) : 0));

  return {
    netAmount: principal,
    bankPercent,
    taxPercent,
    storePercent,
    dBank,
    contractTotal,
    kapital35KreditMebleg,
    grossAmount,
    calculatedNet,
    monthlyPayment,
    commissionRateDisplay
  };
}

/**
 * Shared Birmarket calculation matching SellProductModal.
 */
export function calculateBirmarketMetrics({
  netAmount = 0,
  category = 'Alətlər',
  noCommission = false
}) {
  const principal = Math.max(0, Number(netAmount) || 0);
  const grossAmount = noCommission
    ? principal
    : (category === 'Alətlər'
        ? Math.floor(principal * 1.1751 * 100) / 100
        : (principal * 1.245));

  const ratePercent = noCommission ? 0 : (category === 'Alətlər' ? 17.51 : 24.5);

  return {
    netAmount: principal,
    grossAmount,
    ratePercent,
    pureProfit: principal
  };
}
