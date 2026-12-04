import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { 
  X, 
  Wallet, 
  Banknote, 
  Plus, 
  Trash2, 
  Search, 
  Calendar, 
  Clock, 
  User, 
  Tag, 
  FileText, 
  CheckCircle2, 
  Printer, 
  ArrowDownRight, 
  Receipt, 
  Coins, 
  TrendingDown, 
  Layers, 
  AlertCircle,
  CreditCard,
  Building2,
  Check,
  RefreshCw,
  Car,
  Utensils,
  Package,
  Wrench,
  Briefcase,
  RotateCcw
} from 'lucide-react';
import ModalPortal from '../../components/Common/ModalPortal';
import Dropdown from '../../components/Common/Dropdown';
import DatePicker from '../../components/Common/DatePicker';
import AnimatedNumber from '../../components/Common/AnimatedNumber';
import { supabase } from '../../supabaseClient';
import { useUser } from '../../core/UserContext';
import { toast } from 'react-hot-toast';
import { printThermalExpenseVoucher } from './thermalReceiptService';
import { getOpeningCash, saveOpeningCash, OPENING_CASH_FALLBACK_CATEGORY } from '../../services/openingCashService';
import {
  calculateCashInflowFromDispatches,
  calculateRentalCashInflowFromDispatches,
  STORE_EXPENSES_ENABLED,
  isAutoCashDeductionRecord,
  isCashExpenseSource
} from '../../services/dailySalesReportService';

const EXPENSE_CATEGORIES = [
  { 
    id: 'Taksi', 
    icon: Car, 
    labelAz: 'Taksi / Nəqliyyat', 
    shortAz: 'Taksi',
    labelRu: 'Такси / Транспорт', 
    shortRu: 'Такси',
    color: 'text-amber-600 bg-amber-50 border-amber-200' 
  },
  { 
    id: 'Yemək', 
    icon: Utensils, 
    labelAz: 'Yemək / Qida', 
    shortAz: 'Yemək',
    labelRu: 'Обед / Еда', 
    shortRu: 'Еда / Обед',
    color: 'text-orange-600 bg-orange-50 border-orange-200' 
  },
  { 
    id: 'Kuryer', 
    icon: Package, 
    labelAz: 'Kuryer / Çatdırılma', 
    shortAz: 'Kuryer',
    labelRu: 'Курьер / Доставка', 
    shortRu: 'Курьер',
    color: 'text-blue-600 bg-blue-50 border-blue-200' 
  },
  { 
    id: 'Təsərrüfat', 
    icon: Wrench, 
    labelAz: 'Təsərrüfat / Xırdavat', 
    shortAz: 'Təsərrüfat',
    labelRu: 'Хоз. расходы', 
    shortRu: 'Хозрасходы',
    color: 'text-emerald-600 bg-emerald-50 border-emerald-200' 
  },
  { 
    id: 'Kommunal', 
    icon: Building2, 
    labelAz: 'Kommunal / İcarə', 
    shortAz: 'Kommunal',
    labelRu: 'Аренда / Коммуналка', 
    shortRu: 'Коммуналка',
    color: 'text-indigo-600 bg-indigo-50 border-indigo-200' 
  },
  { 
    id: 'Maaş', 
    icon: Briefcase, 
    labelAz: 'Maaş / Avans', 
    shortAz: 'Maaş / Avans',
    labelRu: 'Зарплата / Аванс', 
    shortRu: 'Зарплата',
    color: 'text-purple-600 bg-purple-50 border-purple-200' 
  },
  { 
    id: 'Müştəri qaytarışı', 
    icon: RotateCcw, 
    labelAz: 'Müştəri qaytarışı', 
    shortAz: 'Qaytarış',
    labelRu: 'Возврат клиенту', 
    shortRu: 'Возврат',
    color: 'text-rose-600 bg-rose-50 border-rose-200' 
  },
  { 
    id: 'Digər', 
    icon: FileText, 
    labelAz: 'Digər xərc', 
    shortAz: 'Digər xərc',
    labelRu: 'Прочие расходы', 
    shortRu: 'Прочие',
    color: 'text-slate-600 bg-slate-100 border-slate-200' 
  }
];

export const parseExpenseDetails = (description = '') => {
  const desc = String(description || '');
  const recipMatch = desc.match(/\[Xərcləyən:\s*([^\]]+)\]/i) || desc.match(/\[Qəbul edən:\s*([^\]]+)\]/i);
  const sourceMatch = desc.match(/\[Mənbə:\s*([^\]]+)\]/i);
  const cleanNote = desc
    .replace(/\[Növ:\s*[^\]]+\]/gi, '')
    .replace(/\[Beh\]/gi, '')
    .replace(/\[Xərcləyən:\s*[^\]]+\]/gi, '')
    .replace(/\[Qəbul edən:\s*[^\]]+\]/gi, '')
    .replace(/\[Müştəri:\s*[^\]]+\]/gi, '')
    .replace(/\[Mənbə:\s*[^\]]+\]/gi, '')
    .trim();

  return {
    recipient: recipMatch ? recipMatch[1].trim() : null,
    source: sourceMatch ? sourceMatch[1].trim() : 'Nağd Kassa',
    cleanNote: cleanNote || '—'
  };
};

const getTodayLocalDate = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const CashboxExpensesModal = ({ isOpen, onClose, warehouseId, warehouseName }) => {
  const { t, i18n } = useTranslation();
  const { profile, currentStaff } = useUser();
  const isAdmin = !currentStaff || currentStaff?.role === 'Admin' || currentStaff?.role?.toLowerCase() === 'admin' || currentStaff?.role?.toLowerCase() === 'owner';

  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [expenses, setExpenses] = useState([]);
  const [todayCashSalesTotal, setTodayCashSalesTotal] = useState(0);
  const [todayCashRentalTotal, setTodayCashRentalTotal] = useState(0);
  const [staffAndMasters, setStaffAndMasters] = useState([]);
  const [openingCash, setOpeningCash] = useState(0);
  const [openingCashInput, setOpeningCashInput] = useState('');
  const [openingCashUpdatedBy, setOpeningCashUpdatedBy] = useState(null);
  const [savingOpeningCash, setSavingOpeningCash] = useState(false);

  // Filter & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilterCategory, setSelectedFilterCategory] = useState('all');
  const [dateFilter, setDateFilter] = useState('today'); // 'today' | 'all'

  // Add Expense Form State
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Taksi');
  const [description, setDescription] = useState('');
  const [recipient, setRecipient] = useState('');
  const [paymentSource, setPaymentSource] = useState('Nağd Kassa'); // 'Nağd Kassa' | 'Bank / Kart hesabı'
  const [expenseDate, setExpenseDate] = useState(getTodayLocalDate);

  const todayStr = useMemo(() => getTodayLocalDate(), [isOpen]);

  // Fetch expenses, cash sales and staff
  const fetchData = async () => {
    if (!profile?.id) return;
    setLoading(true);
    try {
      const currentDateStr = getTodayLocalDate();

      // 1. Fetch business_expenses
      const { data: expData, error: expErr } = await supabase
        .from('business_expenses')
        .select('*')
        .eq('user_id', profile.id)
        .order('created_at', { ascending: false });

      if (expErr) throw expErr;
      setExpenses((expData || []).filter(e => !String(e.category || '').startsWith('__')));

      // 1.1. Fetch today's opening cash balance (cash-only) for this warehouse
      try {
        const oc = await getOpeningCash(supabase, profile.id, warehouseId, currentDateStr);
        setOpeningCash(oc.opening_cash || 0);
        setOpeningCashInput(oc.is_set ? String(oc.opening_cash) : '');
        setOpeningCashUpdatedBy(oc.updated_by || null);
      } catch (ocErr) {
        console.warn('Error loading opening cash in CashboxExpensesModal:', ocErr);
      }

      // 2. Fetch today's cash sales & cash rentals from stock_dispatches (matching Z-Hesabat / Tarixçə rules)
      const startOfDay = new Date(`${currentDateStr}T00:00:00.000`);
      const endOfDay = new Date(`${currentDateStr}T23:59:59.999`);
      const dayRangeFilter = `and(created_at.gte.${startOfDay.toISOString()},created_at.lte.${endOfDay.toISOString()}),and(issued_at.gte.${startOfDay.toISOString()},issued_at.lte.${endOfDay.toISOString()})`;

      let dispQuery = supabase
        .from('stock_dispatches')
        .select('id, product_id, quantity, notes, created_at, issued_at, reason, total_amount, products(id, name, price)')
        .eq('user_id', profile.id)
        .in('reason', ['sale', 'RENTAL'])
        .or(dayRangeFilter);

      if (warehouseId) {
        dispQuery = dispQuery.eq('warehouse_id', warehouseId);
      }

      let { data: salesDispatches, error: sErr } = await dispQuery;
      if (sErr) {
        // Fallback if total_amount column doesn't exist in older schemas
        let fbQuery = supabase
          .from('stock_dispatches')
          .select('id, product_id, quantity, notes, created_at, issued_at, reason, products(id, name, price)')
          .eq('user_id', profile.id)
          .in('reason', ['sale', 'RENTAL'])
          .or(dayRangeFilter);
        if (warehouseId) {
          fbQuery = fbQuery.eq('warehouse_id', warehouseId);
        }
        const fbRes = await fbQuery;
        salesDispatches = fbRes.data;
        sErr = fbRes.error;
      }

      if (!sErr && salesDispatches) {
        const dayDispatches = salesDispatches.filter(d => {
          const eff = new Date(d.issued_at || d.created_at);
          return eff >= startOfDay && eff <= endOfDay;
        });
        setTodayCashSalesTotal(calculateCashInflowFromDispatches(dayDispatches));
        setTodayCashRentalTotal(calculateRentalCashInflowFromDispatches(dayDispatches));
      }

      // 3. Fetch staff and masters
      fetchStaffAndMasters();

    } catch (err) {
      console.error('Error fetching cashbox data:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchStaffAndMasters = async () => {
    if (!profile?.id) return;
    try {
      const list = [];
      const seen = new Set();

      const { data: staffData } = await supabase
        .from('staff')
        .select('id, name, role')
        .eq('user_id', profile.id)
        .order('name');

      if (staffData) {
        staffData.forEach(s => {
          if (s.name && !seen.has(s.name.toLowerCase().trim())) {
            seen.add(s.name.toLowerCase().trim());
            list.push({
              id: `staff_${s.id}`,
              name: s.name,
              displayName: `${s.name}${s.role ? ` (${s.role})` : ''}`
            });
          }
        });
      }

      const { data: mastersData } = await supabase
        .from('warehouse_masters')
        .select('id, name')
        .eq('user_id', profile.id)
        .order('name');

      if (mastersData) {
        mastersData.forEach(m => {
          if (m.name && !seen.has(m.name.toLowerCase().trim())) {
            seen.add(m.name.toLowerCase().trim());
            list.push({
              id: `master_${m.id}`,
              name: m.name,
              displayName: `${m.name} (Usta)`
            });
          }
        });
      }

      list.sort((a, b) => a.displayName.localeCompare(b.displayName));
      setStaffAndMasters(list);
    } catch (err) {
      console.warn('Error fetching staff list:', err);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchData();
    }
  }, [isOpen, profile?.id, warehouseId]);

  // Calculations
  const todayEntries = useMemo(() => {
    return expenses.filter(e => {
      const d = e.expense_date || (e.created_at ? e.created_at.split('T')[0] : '');
      if (d !== todayStr) return false;
      return STORE_EXPENSES_ENABLED ? true : isAutoCashDeductionRecord(e);
    });
  }, [expenses, todayStr]);

  // Today's Cash Deductions (returns & second-hand buybacks, or all cash expenses when enabled)
  const todayCashDeductions = useMemo(() => {
    return todayEntries.filter(e => isCashExpenseSource(e.description));
  }, [todayEntries]);

  const todayCashExpensesTotal = useMemo(() => {
    return todayCashDeductions.reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
  }, [todayCashDeductions]);

  const todayCashInflowTotal = useMemo(() => {
    return Number((todayCashSalesTotal + todayCashRentalTotal).toFixed(2));
  }, [todayCashSalesTotal, todayCashRentalTotal]);

  // Actual cash in register = Opening cash + Cash sales + Cash rental fees - Cash deductions (returns & 2nd-hand buybacks)
  const netCashInHand = useMemo(() => {
    return Math.max(0, openingCash + todayCashSalesTotal + todayCashRentalTotal - todayCashExpensesTotal);
  }, [openingCash, todayCashSalesTotal, todayCashRentalTotal, todayCashExpensesTotal]);

  const handleSaveOpeningCash = async (e) => {
    if (e) e.preventDefault();
    if (!profile?.id) return;
    const raw = String(openingCashInput || '').trim().replace(',', '.');
    const parsed = raw === '' ? 0 : parseFloat(raw);
    if (isNaN(parsed) || parsed < 0) {
      toast.error(i18n.language === 'az' ? 'Düzgün məbləğ daxil edin' : 'Введите корректную сумму');
      return;
    }
    setSavingOpeningCash(true);
    try {
      const staffLabel = (currentStaff && currentStaff !== 'owner')
        ? (currentStaff.name || currentStaff.username)
        : (profile?.full_name || profile?.name || 'Kassir');
      const saved = await saveOpeningCash(supabase, {
        userId: profile.id,
        warehouseId,
        dateStr: todayStr,
        amount: parsed,
        staffName: staffLabel
      });
      setOpeningCash(saved.opening_cash);
      setOpeningCashInput(String(saved.opening_cash));
      setOpeningCashUpdatedBy(saved.updated_by || staffLabel);
      toast.success(
        i18n.language === 'az'
          ? `Səhər açılış kassa qalığı saxlanıldı: ₼${saved.opening_cash.toFixed(2)}`
          : `Утренний остаток кассы сохранён: ₼${saved.opening_cash.toFixed(2)}`
      );
    } catch (err) {
      console.error('Error saving opening cash:', err);
      toast.error(err.message || (i18n.language === 'az' ? 'Yadda saxlanılarkən xəta' : 'Ошибка сохранения'));
    } finally {
      setSavingOpeningCash(false);
    }
  };

  // Filtered expenses list
  const filteredExpenses = useMemo(() => {
    return expenses.filter(e => {
      // Date filter
      if (dateFilter === 'today') {
        const d = e.expense_date || (e.created_at ? e.created_at.split('T')[0] : '');
        if (d !== todayStr) return false;
      }

      // Category filter
      if (selectedFilterCategory !== 'all') {
        if (e.category !== selectedFilterCategory) return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const cat = (e.category || '').toLowerCase();
        const desc = (e.description || '').toLowerCase();
        const amt = String(e.amount || '');
        return cat.includes(q) || desc.includes(q) || amt.includes(q);
      }

      return true;
    });
  }, [expenses, dateFilter, selectedFilterCategory, searchQuery, todayStr]);

  // Submit new expense (Məxaric)
  const handleAddExpense = async (e) => {
    e.preventDefault();
    const parsedAmount = parseFloat(amount);
    if (!amount || isNaN(parsedAmount) || parsedAmount <= 0) {
      toast.error(i18n.language === 'az' ? 'Düzgün məbləğ daxil edin' : 'Введите корректную сумму');
      return;
    }

    if (!category) {
      toast.error(i18n.language === 'az' ? 'Xərc kateqoriyasını seçin' : 'Выберите категорию расхода');
      return;
    }

    setIsSubmitting(true);
    try {
      let fullDescription = description.trim() || 'Xərc';
      if (recipient.trim()) {
        fullDescription += ` [Xərcləyən: ${recipient.trim()}]`;
      }
      fullDescription += ` [Mənbə: ${paymentSource}]`;

      const { data, error } = await supabase
        .from('business_expenses')
        .insert([{
          user_id: profile.id,
          category,
          description: fullDescription,
          amount: parsedAmount,
          expense_date: expenseDate || todayStr
        }])
        .select()
        .single();

      if (error) throw error;

      toast.success(i18n.language === 'az' ? `₼${parsedAmount.toFixed(2)} məbləğində xərc qeydə alındı` : `Расход на сумму ₼${parsedAmount.toFixed(2)} сохранён`);
      
      // Auto-print thermal voucher option
      try {
        printThermalExpenseVoucher({
          receiptNumber: (data?.id || Date.now().toString()).slice(0, 8).toUpperCase(),
          date: new Date(),
          warehouseName: warehouseName || 'Əsas Mağaza',
          category,
          amount: parsedAmount,
          description: description.trim() || '—',
          recipient: recipient.trim() || 'Kassa',
          paymentSource,
          cashierName: currentStaff?.name || profile?.full_name || 'Kassir'
        });
      } catch (printErr) {
        console.warn('Auto print notice:', printErr);
      }

      // Reset form
      setAmount('');
      setDescription('');
      setRecipient('');
      setPaymentSource('Nağd Kassa');
      setExpenseDate(todayStr);

      fetchData();
    } catch (err) {
      console.error('Error adding expense:', err);
      toast.error(err.message || (i18n.language === 'az' ? 'Xəta baş verdi' : 'Произошла ошибка'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete expense
  const handleDeleteExpense = async (exp) => {
    if (!isAdmin) {
      toast.error(i18n.language === 'az' ? 'Yalnız admin bu qeydi silə bilər' : 'Только администратор может удалять записи');
      return;
    }

    if (!window.confirm(i18n.language === 'az' ? 'Bu xərc əməliyyatını silmək istədiyinizə əminsiniz?' : 'Вы уверены, что хотите удалить эту запись расхода?')) {
      return;
    }

    try {
      const { error } = await supabase
        .from('business_expenses')
        .delete()
        .eq('id', exp.id);

      if (error) throw error;

      toast.success(i18n.language === 'az' ? 'Xərc qeydi silindi' : 'Запись расхода удалена');
      setExpenses(prev => prev.filter(item => item.id !== exp.id));
    } catch (err) {
      console.error('Error deleting expense:', err);
      toast.error(err.message || 'Xəta baş verdi');
    }
  };

  // Manual print voucher
  const handlePrintVoucher = (exp) => {
    const details = parseExpenseDetails(exp.description);

    printThermalExpenseVoucher({
      receiptNumber: (exp.id || Date.now().toString()).slice(0, 8).toUpperCase(),
      date: exp.created_at || new Date(),
      warehouseName: warehouseName || 'Əsas Mağaza',
      category: exp.category,
      amount: parseFloat(exp.amount) || 0,
      description: details.cleanNote,
      recipient: details.recipient || 'Kassa',
      paymentSource: details.source,
      cashierName: currentStaff?.name || profile?.full_name || 'Kassir'
    });
  };

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div 
        className="fixed inset-0 bg-gray-950/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-200"
        onClick={onClose}
      >
        <div 
          className={`bg-white w-full ${STORE_EXPENSES_ENABLED ? 'max-w-5xl h-[94vh] max-h-[850px]' : 'max-w-4xl max-h-[90vh]'} rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 border border-gray-100`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100 bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-transparent shrink-0">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 text-white flex items-center justify-center shadow-lg shadow-amber-500/20">
                <Wallet className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-xl font-black text-gray-900 tracking-tight">
                    {STORE_EXPENSES_ENABLED
                      ? (i18n.language === 'az' ? 'KASSA VƏ MAĞAZA XƏRCLƏRİ' : 'КАССА И РАСХОДЫ МАГАЗИНА')
                      : (i18n.language === 'az' ? 'KASSA (NAĞD BALANS)' : 'КАССА (НАЛИЧНЫЙ БАЛАНС)')}
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-200">
                    {warehouseName || 'Əsas Mağaza'}
                  </span>
                </div>
                <p className="text-xs text-gray-500 font-medium mt-0.5">
                  {STORE_EXPENSES_ENABLED
                    ? (i18n.language === 'az'
                        ? 'Kassadan nağd məxaric, gündəlik təsərrüfat, taksi, yemək və şəxsi xərclərin operativ idarə edilməsi'
                        : 'Кассовые расходы: такси, обеды, хозяйственные нужды и зарплатные выплаты')
                    : (i18n.language === 'az'
                        ? 'Günlük nağd kassa uçotu: səhər açılış qalığı, nağd satışlar, nağd icarə haqqı və qaytarışlar'
                        : 'Ежедневный учёт наличных в кассе: утренний остаток, продажи, аренда и возвраты')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button 
                onClick={fetchData} 
                disabled={loading}
                className="w-10 h-10 rounded-xl bg-gray-50 hover:bg-gray-100 text-gray-600 flex items-center justify-center transition-colors border border-gray-200 disabled:opacity-50"
                title={i18n.language === 'az' ? 'Yenilə' : 'Обновить'}
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-600' : ''}`} />
              </button>
              <button 
                onClick={onClose}
                className="w-10 h-10 rounded-xl bg-gray-50 hover:bg-gray-100 text-gray-400 hover:text-gray-700 flex items-center justify-center transition-colors border border-gray-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Top Live Financial Ribbon */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 p-5 border-b border-gray-100 bg-slate-50/60 shrink-0">
            {/* 0. Morning Opening Cash (Editable cash-only start balance) */}
            <form onSubmit={handleSaveOpeningCash} className="bg-sky-50/70 p-4 rounded-2xl border border-sky-200/80 shadow-2xs flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-sky-800 block">
                  {i18n.language === 'az' ? 'Səhər Açılış (Nağd)' : 'Утренний остаток (Нал)'}
                </span>
                {openingCashUpdatedBy && (
                  <span className="text-[9px] font-bold text-sky-700 bg-sky-100 px-1.5 py-0.5 rounded truncate max-w-[110px]">
                    {openingCashUpdatedBy}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-black text-sky-700">₼</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={openingCashInput}
                    onChange={(e) => setOpeningCashInput(e.target.value)}
                    placeholder="0.00"
                    className="w-full pl-6 pr-2 py-1.5 bg-white border border-sky-200 rounded-xl text-base font-black text-sky-950 focus:outline-none focus:border-sky-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingOpeningCash}
                  className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-black rounded-xl transition-colors shrink-0 disabled:opacity-50"
                >
                  {savingOpeningCash ? '...' : (i18n.language === 'az' ? 'Saxla' : 'Сохр.')}
                </button>
              </div>
            </form>

            {/* 1. Today's Total Cash Inflow (Sales + Cash Rental Fee) */}
            <div className="bg-white p-4 rounded-2xl border border-gray-200/80 shadow-2xs flex items-center justify-between">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-gray-400 block mb-0.5">
                  {i18n.language === 'az' ? '1. Nağd Daxilolma' : '1. Наличные поступления'}
                </span>
                <div className="text-2xl font-black text-emerald-600 tracking-tight">
                  +₼<AnimatedNumber value={todayCashInflowTotal} />
                </div>
                <span className="text-[10px] font-bold text-emerald-600/80 mt-0.5 block">
                  {todayCashRentalTotal > 0
                    ? `Satış: ₼${todayCashSalesTotal.toFixed(2)} + İcarə: ₼${todayCashRentalTotal.toFixed(2)}`
                    : (i18n.language === 'az' ? 'Kassaya nağd daxilolma' : 'Поступления в кассу')}
                </span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <Coins className="w-5 h-5" />
              </div>
            </div>

            {/* 2. Today's Cash Deductions (Returns / Second-hand buybacks, or Store Expenses if enabled) */}
            <div className="bg-white p-4 rounded-2xl border border-gray-200/80 shadow-2xs flex items-center justify-between">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-gray-400 block mb-0.5">
                  {STORE_EXPENSES_ENABLED
                    ? (i18n.language === 'az' ? '2. Bugünkü Kassa Xərcləri' : '2. Расходы из кассы')
                    : (i18n.language === 'az' ? '2. Qaytarış / İkinci Əl (Nağd)' : '2. Возвраты / Б/У выкуп')}
                </span>
                <div className="text-2xl font-black text-rose-600 tracking-tight">
                  -₼<AnimatedNumber value={todayCashExpensesTotal} />
                </div>
                <span className="text-[10px] font-bold text-rose-600/80 mt-0.5 block">
                  {STORE_EXPENSES_ENABLED
                    ? `${todayEntries.length} ${i18n.language === 'az' ? 'xərc əməliyyatı' : 'операций (Taksi, yemək və s.)'}`
                    : `${todayCashDeductions.length} ${i18n.language === 'az' ? 'nağd çıxış əməliyyatı' : 'наличных вычетов'}`}
                </span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <TrendingDown className="w-5 h-5" />
              </div>
            </div>

            {/* 3. Net Cash in Hand */}
            <div className="bg-gradient-to-br from-amber-500 to-orange-600 text-white p-4 rounded-2xl shadow-md shadow-orange-500/15 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-100 block mb-0.5">
                  {i18n.language === 'az' ? '3. Faktiki Nağd Kassa Qalığı' : '3. Остаток в кассе (На руках)'}
                </span>
                <div className="text-2xl font-black tracking-tight text-white">
                  ₼<AnimatedNumber value={netCashInHand} />
                </div>
                <span className="text-[10px] font-bold text-amber-100/90 mt-0.5 block">
                  {STORE_EXPENSES_ENABLED
                    ? (i18n.language === 'az'
                        ? `Açılış (₼${openingCash.toFixed(0)}) + Satış − Xərc`
                        : `Утро (₼${openingCash.toFixed(0)}) + Нал − Расход`)
                    : (i18n.language === 'az'
                        ? `Açılış (₼${openingCash.toFixed(0)}) + Daxilolma − Qaytarış`
                        : `Утро (₼${openingCash.toFixed(0)}) + Приход − Возврат`)}
                </span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center text-white shrink-0">
                <Banknote className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* Modal Body */}
          {STORE_EXPENSES_ENABLED ? (
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 custom-scrollbar bg-slate-50/30">
            
            {/* LEFT COLUMN: Operations Form (5 cols) */}
            <div className="lg:col-span-5 flex flex-col gap-4">
              <div className="bg-white p-5 rounded-2xl border border-gray-200/80 shadow-sm flex flex-col gap-4">
                
                {/* Form Header */}
                <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                  <h4 className="text-sm font-black text-gray-900 flex items-center gap-2">
                    <Plus className="w-4 h-4 text-orange-600" />
                    <span>{i18n.language === 'az' ? 'Yeni Xərc Qeydiyyatı' : 'Новый расход кассы'}</span>
                  </h4>
                  <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full text-orange-600 bg-orange-50 border border-orange-100">
                    {i18n.language === 'az' ? 'Kassa Məxarici' : 'Расходный ордер'}
                  </span>
                </div>

                {/* EXPENSE FORM */}
                <form onSubmit={handleAddExpense} className="space-y-4">
                  {/* Amount Input */}
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-gray-500 mb-1.5 px-0.5">
                      {i18n.language === 'az' ? 'Xərc Məbləği' : 'Сумма расхода'} (₼) *
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="0.00"
                        className="w-full pl-9 pr-4 py-3 bg-white border border-gray-200 rounded-xl text-lg font-black text-gray-900 placeholder:text-gray-300 focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 shadow-xs"
                      />
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-black text-gray-400">₼</span>
                    </div>
                  </div>

                  {/* Category Chips */}
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-gray-500 mb-1.5 px-0.5">
                      {i18n.language === 'az' ? 'Xərc Təyinatı / Kateqoriya' : 'Категория расхода'} *
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {EXPENSE_CATEGORIES.map(cat => {
                        const IconComponent = cat.icon;
                        const isSelected = category === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setCategory(cat.id)}
                            className={`px-3 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2.5 border text-left active:scale-[0.98] ${
                              isSelected
                                ? 'bg-orange-600 text-white border-orange-600 shadow-sm shadow-orange-500/25 ring-2 ring-orange-200'
                                : 'bg-white text-gray-700 border-gray-200 hover:bg-orange-50/40 hover:border-orange-200 hover:text-gray-900 shadow-2xs'
                            }`}
                          >
                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                              isSelected ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                            }`}>
                              <IconComponent className="w-3.5 h-3.5" />
                            </div>
                            <span className="truncate leading-tight font-black">
                              {i18n.language === 'az' ? cat.shortAz : cat.shortRu}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Description / Notes */}
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-gray-500 mb-1.5 px-0.5">
                      {i18n.language === 'az' ? 'Xərcin İzahı / Səbəbi' : 'Описание / Причина расхода'}
                    </label>
                    <input
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder={i18n.language === 'az' ? 'Məs: Çatdırılma üçün taksi, ustaların naharı...' : 'Напр: Такси для доставки, обед мастерам...'}
                      className="w-full px-3.5 py-2.5 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 shadow-2xs"
                    />
                  </div>

                  {/* Recipient / Spender */}
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-gray-500 mb-1.5 px-0.5">
                      {i18n.language === 'az' ? 'Xərcləyən / Pulu alan şəxs' : 'Кто потратил / получил деньги'}
                    </label>
                    <Dropdown
                      value={recipient}
                      onChange={(val) => setRecipient(val)}
                      buttonClassName="w-full rounded-xl px-3.5 py-2.5 text-xs font-bold text-gray-700 bg-white border border-gray-200 hover:border-orange-500 shadow-2xs"
                      options={[
                        { value: '', label: i18n.language === 'az' ? 'İşçi və ya Ustanı seçin...' : 'Выберите сотрудника или мастера...' },
                        ...staffAndMasters.map(sm => ({
                          value: sm.name,
                          label: sm.displayName
                        }))
                      ]}
                      searchable={true}
                    />
                    <input
                      type="text"
                      value={recipient}
                      onChange={(e) => setRecipient(e.target.value)}
                      placeholder={i18n.language === 'az' ? 'Və ya adı bura yazın (məs: Kuryer Rauf)' : 'Или введите имя вручную (напр: Курьер Рауф)'}
                      className="w-full mt-1.5 px-3 py-1.5 bg-gray-50/70 border border-gray-200/70 rounded-lg text-[11px] font-semibold text-gray-700 placeholder:text-gray-400 focus:outline-none focus:border-orange-400"
                    />
                  </div>

                  {/* Source and Date row */}
                  <div className="grid grid-cols-2 gap-3">
                    {/* Source */}
                    <div>
                      <label className="block text-[11px] font-black uppercase tracking-wider text-gray-500 mb-1.5 px-0.5">
                        {i18n.language === 'az' ? 'Ödəniş Mənbəyi' : 'Источник выплаты'}
                      </label>
                      <Dropdown
                        value={paymentSource}
                        onChange={(val) => setPaymentSource(val)}
                        buttonClassName="w-full h-[42px] px-3.5 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-800 hover:border-orange-500 focus:outline-none shadow-2xs flex items-center justify-between"
                        options={[
                          { 
                            value: 'Nağd Kassa', 
                            label: i18n.language === 'az' ? 'Nağd Kassa' : 'Наличные из кассы' 
                          },
                          { 
                            value: 'Bank / Kart hesabı', 
                            label: i18n.language === 'az' ? 'Bank / Kart hesabı' : 'С карты / Расч. счета' 
                          }
                        ]}
                      />
                    </div>

                    {/* Date */}
                    <div>
                      <label className="block text-[11px] font-black uppercase tracking-wider text-gray-500 mb-1.5 px-0.5">
                        {i18n.language === 'az' ? 'Tarix' : 'Дата'}
                      </label>
                      <DatePicker
                        value={expenseDate}
                        onChange={(val) => setExpenseDate(val)}
                        customTrigger={({ toggle, displayDate }) => (
                          <button
                            type="button"
                            onClick={toggle}
                            className="w-full h-[42px] px-3.5 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-800 hover:border-orange-500 focus:outline-none shadow-2xs flex items-center justify-between transition-all"
                          >
                            <span className="truncate">{displayDate}</span>
                            <Calendar className="w-4 h-4 text-gray-400 shrink-0 ml-2" />
                          </button>
                        )}
                      />
                    </div>
                  </div>

                  {/* Submit Button */}
                  <button
                    type="submit"
                    disabled={isSubmitting || !amount}
                    className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 text-white font-black text-sm transition-all shadow-md shadow-orange-600/20 flex items-center justify-center gap-2 disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98]"
                  >
                    <TrendingDown className="w-4 h-4" />
                    <span>{i18n.language === 'az' ? 'Kassadan Məxaric Et (Çıxarış)' : 'Провести расход из кассы'}</span>
                  </button>
                </form>
              </div>
            </div>

            {/* RIGHT COLUMN: Expenses History & Audit List (7 cols) */}
            <div className="lg:col-span-7 flex flex-col gap-3">
              <div className="bg-white p-5 rounded-2xl border border-gray-200/80 shadow-sm flex flex-col flex-1 min-h-[450px]">
                
                {/* Header & Filter Controls */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-gray-100">
                  <div>
                    <h4 className="text-sm font-black text-gray-900 flex items-center gap-2">
                      <Receipt className="w-4 h-4 text-gray-500" />
                      <span>{i18n.language === 'az' ? 'Xərclər Tarixçəsi və Reyestri' : 'Журнал расходов кассы'}</span>
                    </h4>
                    <p className="text-[11px] text-gray-400 font-medium">
                      {filteredExpenses.length} {i18n.language === 'az' ? 'qeydə alınmış xərc' : 'записей'}
                    </p>
                  </div>

                  {/* Date Filter Tabs */}
                  <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-xl shrink-0 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setDateFilter('today')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                        dateFilter === 'today'
                          ? 'bg-white text-orange-600 shadow-xs'
                          : 'text-gray-500 hover:text-gray-800'
                      }`}
                    >
                      {i18n.language === 'az' ? 'Yalnız Bugün' : 'Только сегодня'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDateFilter('all')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                        dateFilter === 'all'
                          ? 'bg-white text-orange-600 shadow-xs'
                          : 'text-gray-500 hover:text-gray-800'
                      }`}
                    >
                      {i18n.language === 'az' ? 'Bütün Tarixlər' : 'Все даты'}
                    </button>
                  </div>
                </div>

                {/* Search Bar & Category Filter */}
                <div className="flex flex-col sm:flex-row gap-2.5 my-3.5">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={i18n.language === 'az' ? 'İzah, kateqoriya və ya məbləğlə axtarış...' : 'Поиск по описанию, категории, сумме...'}
                      className="w-full pl-8 pr-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-orange-500"
                    />
                  </div>

                  <div className="shrink-0">
                    <Dropdown
                      value={selectedFilterCategory}
                      onChange={(val) => setSelectedFilterCategory(val)}
                      buttonClassName="h-[38px] px-3.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-700 hover:bg-white hover:border-orange-500 shadow-2xs flex items-center justify-between min-w-[170px]"
                      options={[
                        { 
                          value: 'all', 
                          label: i18n.language === 'az' ? 'Bütün Kateqoriyalar' : 'Все категории' 
                        },
                        ...EXPENSE_CATEGORIES.map(c => ({
                          value: c.id,
                          label: i18n.language === 'az' ? c.labelAz : c.labelRu
                        }))
                      ]}
                    />
                  </div>
                </div>

                {/* Operations List */}
                <div className="flex-1 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                  {loading ? (
                    <div className="flex flex-col items-center justify-center py-16 text-gray-400 gap-2">
                      <RefreshCw className="w-6 h-6 animate-spin text-orange-600" />
                      <span className="text-xs font-bold">{i18n.language === 'az' ? 'Xərclər yüklənir...' : 'Загрузка...'}</span>
                    </div>
                  ) : filteredExpenses.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 text-center text-gray-400 gap-2">
                      <div className="w-12 h-12 rounded-2xl bg-gray-50 flex items-center justify-center text-gray-300">
                        <Wallet className="w-6 h-6" />
                      </div>
                      <span className="text-xs font-bold text-gray-600">
                        {i18n.language === 'az' ? 'Qeydə alınmış xərc tapılmadı' : 'Записи расходов не найдены'}
                      </span>
                      <p className="text-[11px] text-gray-400 max-w-xs">
                        {i18n.language === 'az' ? 'Kassadan çıxarılan xərcləri sol tərəfdəki formadan əlavə edə bilərsiniz' : 'Добавляйте расходы через форму слева'}
                      </p>
                    </div>
                  ) : (
                    filteredExpenses.map((exp) => {
                      const details = parseExpenseDetails(exp.description);

                      const catConfig = EXPENSE_CATEGORIES.find(c => c.id === exp.category) || {
                        icon: FileText,
                        labelAz: exp.category || 'Digər',
                        labelRu: exp.category || 'Прочее',
                        shortAz: exp.category || 'Digər',
                        shortRu: exp.category || 'Прочее',
                        color: 'text-slate-600 bg-slate-50 border-slate-200'
                      };
                      const IconComponent = catConfig.icon || FileText;

                      return (
                        <div 
                          key={exp.id}
                          className="p-3.5 rounded-2xl border border-gray-100 hover:border-orange-200 bg-white hover:bg-orange-50/20 transition-all flex items-center justify-between gap-3 group shadow-2xs"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${catConfig.color || 'bg-orange-50 text-orange-600 border-orange-100/80'}`}>
                              <IconComponent className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-black text-gray-900 text-xs">
                                  {i18n.language === 'az' ? catConfig.labelAz : catConfig.labelRu}
                                </span>
                                <span className="text-[10px] font-bold text-gray-400">
                                  {exp.expense_date || (exp.created_at ? exp.created_at.split('T')[0] : '')}
                                </span>
                                {details.source && (
                                  <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-md ${
                                    details.source === 'Nağd Kassa' 
                                      ? 'bg-amber-100/80 text-amber-800 border border-amber-200' 
                                      : 'bg-blue-100/80 text-blue-800 border border-blue-200'
                                  }`}>
                                    {details.source}
                                  </span>
                                )}
                              </div>
                              
                              {/* Description info */}
                              <p className="text-xs font-semibold text-gray-600 truncate mt-0.5">
                                {details.cleanNote}
                              </p>

                              <div className="flex items-center gap-2 mt-1 flex-wrap">
                                {details.recipient && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-gray-700 bg-gray-100 px-2 py-0.5 rounded">
                                    <User className="w-3 h-3 text-gray-400" />
                                    <span>Xərcləyən: {details.recipient}</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Right: Amount & Actions */}
                          <div className="flex items-center gap-3 shrink-0">
                            <div className="text-right">
                              <div className="text-base font-black text-rose-600">
                                -₼{Number(exp.amount || 0).toFixed(2)}
                              </div>
                              <span className="text-[9px] font-bold text-gray-400 block uppercase">
                                Kassa Məxarici
                              </span>
                            </div>

                            <div className="flex items-center gap-1">
                              {/* Print Voucher */}
                              <button
                                type="button"
                                onClick={() => handlePrintVoucher(exp)}
                                className="w-8 h-8 rounded-lg bg-gray-100 hover:bg-orange-50 text-gray-600 hover:text-orange-600 flex items-center justify-center transition-colors border border-gray-200/80"
                                title="Xərc Orderini Çap Et (57mm/80mm)"
                              >
                                <Printer className="w-4 h-4" />
                              </button>

                              {/* Admin Delete */}
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteExpense(exp)}
                                  className="w-8 h-8 rounded-lg bg-gray-100 hover:bg-rose-50 text-gray-400 hover:text-rose-600 flex items-center justify-center transition-colors border border-gray-200/80"
                                  title="Sil"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

          </div>
          ) : (
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 custom-scrollbar bg-slate-50/30 space-y-4">
            <div className="bg-white p-5 rounded-2xl border border-gray-200/80 shadow-sm">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-gray-100">
                <div className="flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-rose-500" />
                  <h4 className="text-sm font-black text-gray-900">
                    {i18n.language === 'az'
                      ? 'Bugünkü Nağd Kassa Çıxışları (Qaytarış və İkinci Əl Alış)'
                      : 'Сегодняшние вычеты из наличной кассы (Возвраты и выкуп б/у)'}
                  </h4>
                </div>
                <span className="text-xs font-black text-rose-600 bg-rose-50 border border-rose-100 px-2.5 py-1 rounded-xl">
                  -₼{todayCashExpensesTotal.toFixed(2)}
                </span>
              </div>

              {todayCashDeductions.length === 0 ? (
                <div className="py-8 text-center text-xs text-gray-400 font-semibold">
                  {i18n.language === 'az'
                    ? 'Bu gün kassadan nağd qaytarış və ya ikinci əl alış çıxışı qeydə alınmayıb.'
                    : 'За сегодня наличных возвратов или выкупов б/у товара не зафиксировано.'}
                </div>
              ) : (
                <div className="divide-y divide-gray-100 mt-2">
                  {todayCashDeductions.map((exp) => {
                    const details = parseExpenseDetails(exp.description);
                    return (
                      <div key={exp.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-black text-gray-900">{exp.category}</span>
                            {details.recipient && (
                              <span className="text-[10px] font-bold text-gray-500 bg-gray-100 px-2 py-0.5 rounded">
                                {details.recipient}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-gray-600 truncate mt-0.5">{details.cleanNote}</p>
                        </div>
                        <span className="text-sm font-black text-rose-600 shrink-0">
                          -₼{Number(exp.amount || 0).toFixed(2)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          )}
        </div>
      </div>
    </ModalPortal>
  );
};

export default CashboxExpensesModal;
