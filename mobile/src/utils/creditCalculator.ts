export const BANK_RATES: Record<string, Record<number, number>> = {
  'ABB Kredit': { 1: 0.0, 2: 0.02, 3: 0.03, 6: 0.055, 9: 0.08, 12: 0.10, 18: 0.17, 24: 0.23 },
  'Birkart': { 2: 0.032, 3: 0.043, 6: 0.074, 9: 0.10, 12: 0.13, 18: 0.17 },
  'Tamkart': { 2: 0.03, 3: 0.041, 6: 0.072, 9: 0.098, 12: 0.128 },
  'Kapital Kredit 35': { 2: 0.04, 3: 0.055, 6: 0.085, 12: 0.155, 18: 0.24, 24: 0.30, 35: 0.46 },
  'Ferrum Standart': { 3: 0.10, 6: 0.15, 9: 0.19, 12: 0.24 },
  'Ferrum Fast': { 3: 0.18, 6: 0.22 },
  'Ferrum DTI': { 3: 0.08, 6: 0.12, 9: 0.16, 12: 0.19 },
  'Ideal Kredit': { 3: 0.10, 6: 0.15, 9: 0.19, 12: 0.24, 15: 0.27, 18: 0.31 },
};

export const MARKUP_RATES: Record<string, Record<number, number>> = {
  'ABB Kredit': { 1: 0.0, 2: 0.079, 3: 0.09, 6: 0.119, 9: 0.1495, 12: 0.175, 18: 0.274, 24: 0.3735 },
  'Birkart': { 2: 0.0925, 3: 0.105, 6: 0.142, 9: 0.175, 12: 0.216, 18: 0.274 },
  'Tamkart': { 2: 0.09, 3: 0.1025, 6: 0.14, 9: 0.1725, 12: 0.213 },
  'Kapital Kredit 35': { 2: 0.101, 3: 0.1159, 6: 0.148, 12: 0.222, 18: 0.312, 24: 0.3751, 35: 0.545 },
  'Ferrum Standart': { 3: 0.177, 6: 0.246, 9: 0.308, 12: 0.3935 },
  'Ferrum Fast': { 3: 0.29, 6: 0.36 },
  'Ferrum DTI': { 3: 0.151, 6: 0.204, 9: 0.261, 12: 0.308 },
  'Ideal Kredit': { 3: 0.175, 6: 0.244, 9: 0.305, 12: 0.392, 15: 0.449, 18: 0.533 },
};

export const CREDIT_BANKS = [
  'ABB Kredit',
  'Birkart',
  'Tamkart',
  'Kapital Kredit 35',
  'Ferrum Standart',
  'Ferrum Fast',
  'Ferrum DTI',
  'Ideal Kredit',
] as const;

export type CreditBank = string;

export interface BankTariffSetting {
  bank_name: string;
  months: number;
  bank_percent: number;
  tax_percent?: number;
  store_percent?: number;
}

export interface CreditCalculationResult {
  baseAmount: number;
  markupRate: number;
  markupPercent: number;
  interestAmount: number;
  contractTotal: number;
  monthlyPayment: number;
  bankSentAmount: number;
  grossAmount: number;
  alverAmount: number;
}

export function getMergedCreditBanks(bankSettings: BankTariffSetting[] = []): string[] {
  const seen = new Set(CREDIT_BANKS.map((b) => b.toLowerCase()));
  const merged: string[] = [...CREDIT_BANKS];
  for (const row of Array.isArray(bankSettings) ? bankSettings : []) {
    const name = String(row?.bank_name || '').trim();
    if (name && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      merged.push(name);
    }
  }
  return merged;
}

export function calculateCredit(
  amount: number,
  bank: CreditBank,
  months: number,
  isZeroInterest: boolean = false,
  bankSettings: BankTariffSetting[] = []
): CreditCalculationResult {
  const base = Math.max(0, amount);
  const bankLower = String(bank || '').toLowerCase();
  const tariff = Array.isArray(bankSettings)
    ? bankSettings.find((s) => String(s?.bank_name || '').toLowerCase() === bankLower && Number(s.months) === Number(months))
    : undefined;

  const exactMarkup = isZeroInterest ? 0 : MARKUP_RATES[bank]?.[months];

  let bankPercent = 0;
  let taxPercent = 4.0;
  let storePercent = bankLower.includes('ferrum') ? 1.65 : 1.5;

  if (!isZeroInterest) {
    bankPercent = tariff && tariff.bank_percent != null
      ? Number(tariff.bank_percent)
      : ((BANK_RATES[bank]?.[months] || 0) * 100);
    taxPercent = tariff && tariff.tax_percent != null ? Number(tariff.tax_percent) : 4.0;
    storePercent = tariff && tariff.store_percent != null ? Number(tariff.store_percent) : storePercent;
  }

  const dBank = isZeroInterest ? 0 : bankPercent / 100;
  const dTax = isZeroInterest ? 0 : taxPercent / 100;
  const dStore = isZeroInterest ? 0 : storePercent / 100;
  const isFeeDeductedFromGross = !isZeroInterest && (bankLower.includes('ferrum') || bankLower.includes('abb'));
  const denominator = isFeeDeductedFromGross
    ? (1 - dBank) * (1 - dTax - dStore)
    : (1 - dBank - dTax - dStore);
  const rawGross = isZeroInterest ? base : (denominator > 0 ? base / denominator : base);

  const contractTotal = isZeroInterest
    ? Number(base.toFixed(2))
    : (exactMarkup !== undefined
        ? Number((base * (1 + exactMarkup)).toFixed(2))
        : Math.ceil(rawGross));

  const interestAmount = isZeroInterest ? 0 : Number((contractTotal - base).toFixed(2));
  const markupRate = isZeroInterest
    ? 0
    : (exactMarkup !== undefined ? exactMarkup : (base > 0 ? (contractTotal - base) / base : 0));
  const markupPercent = markupRate * 100;
  const monthlyPayment = months > 0
    ? (isZeroInterest ? Number((base / months).toFixed(2)) : Number((Math.ceil(contractTotal) / months).toFixed(2)))
    : contractTotal;
  const bankSentAmount = isZeroInterest
    ? contractTotal
    : (bank === 'Kapital Kredit 35' || bank === 'Ideal Kredit'
        ? Math.ceil(base * 1.0575)
        : Math.ceil(contractTotal));

  const grossAmount = isZeroInterest
    ? contractTotal
    : (bank === 'Kapital Kredit 35' || bank === 'Ideal Kredit'
        ? bankSentAmount
        : (bankLower === 'birkart' || bankLower === 'tamkart'
            ? Math.ceil(contractTotal)
            : Math.ceil(contractTotal) * (1 - dBank)));
  const alverAmount = base;

  return {
    baseAmount: base,
    markupRate,
    markupPercent,
    interestAmount,
    contractTotal,
    monthlyPayment,
    bankSentAmount,
    grossAmount,
    alverAmount,
  };
}

export function getAvailableMonths(bank: CreditBank, bankSettings: BankTariffSetting[] = []): number[] {
  const bankLower = String(bank || '').toLowerCase();
  const matching = (Array.isArray(bankSettings) ? bankSettings : []).filter(
    (s) => String(s?.bank_name || '').toLowerCase() === bankLower && Number(s?.months) > 0
  );
  if (matching.length > 0) {
    return Array.from(new Set(matching.map((s) => Number(s.months)))).sort((a, b) => a - b);
  }
  const rates = MARKUP_RATES[bank];
  if (!rates) return [3, 6, 12];
  return Object.keys(rates)
    .map(Number)
    .sort((a, b) => a - b);
}
