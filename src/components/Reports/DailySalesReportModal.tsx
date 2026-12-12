import React, { useState, useEffect, useMemo } from 'react';
import ModalPortal from '../Common/ModalPortal';
import DatePicker from '../Common/DatePicker';
import { 
  Printer, 
  Download, 
  FileSpreadsheet, 
  FileText, 
  Calendar, 
  RefreshCw, 
  X, 
  DollarSign, 
  CreditCard, 
  Banknote, 
  ShoppingCart, 
  TrendingUp, 
  Package, 
  Clock, 
  CheckCircle2, 
  Receipt, 
  Percent, 
  Layers,
  Search,
  Eye,
  ArrowRight,
  ShieldCheck,
  Building2,
  CalendarDays,
  SlidersHorizontal,
  CheckSquare,
  Square,
  ClipboardList,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Ban,
  Copy
} from 'lucide-react';
import { supabase } from '../../supabaseClient';
import { printThermalReceipt57mm } from '../../modules/Warehouse/thermalReceiptService';
import { useUser } from '../../core/UserContext';
import { toast } from 'react-hot-toast';
import { saveOpeningCash } from '../../services/openingCashService';
import {
  fetchDailySalesReportData,
  printDailySalesReport,
  downloadDailySalesReportPDF,
  downloadDailySalesReportExcel,
  generateDailySalesReportHTML,
  DEFAULT_REPORT_OPTIONS
} from '../../services/dailySalesReportService.js';

interface DailySalesReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialDate?: string; // YYYY-MM-DD
  warehouseId?: string | null;
  warehouseName?: string;
  warehouseAddress?: string;
}

const formatIsoShort = (isoStr?: string | null) => {
  if (!isoStr) return '';
  const dt = new Date(isoStr);
  if (isNaN(dt.getTime())) return isoStr;
  return dt.toLocaleString('az-AZ', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const parseReceiptNoteDetails = (rawNotes?: string | null) => {
  const raw = String(rawNotes || '').trim();
  if (!raw) {
    return { isExchanged: false, isRefunded: false, cleanComment: '' };
  }

  const isExchanged = /\[STATUS:\s*EXCHANGED\]/i.test(raw) || /\[Dəyişdiril/i.test(raw);
  const isRefunded = /\[STATUS:\s*REFUNDED\]/i.test(raw) || /\[Qismən Qaytarıldı:/i.test(raw);

  const oldProduct = raw.match(/\[Köhnə Məhsul:\s*([^\]]+)\]/i)?.[1]?.trim() || '';
  const oldQty = raw.match(/\[Köhnə Miqdar:\s*([^\]]+)\]/i)?.[1]?.trim() || '';
  const oldAmount = raw.match(/\[Köhnə Məbləğ:\s*([^\]]+)\]/i)?.[1]?.trim() || '';
  const newProduct =
    raw.match(/\[Yeni Məhsul:\s*([^\]]+)\]/i)?.[1]?.trim() ||
    raw.match(/\[Dəyişdirilib:[^➔]*➔\s*([^\]]+)\]/i)?.[1]?.trim() ||
    '';
  const diffText =
    raw.match(/\[Fərq İzahı:\s*([^\]]+)\]/i)?.[1]?.trim() ||
    raw.match(/\[Fərq:\s*([^\]]+)\]/i)?.[1]?.trim() ||
    '';
  const reason = raw.match(/\[Səbəb:\s*([^\]]+)\]/i)?.[1]?.trim() || '';
  const eventDateRaw =
    raw.match(/\[Dəyişdirilmə Tarixi:\s*([^\]]+)\]/i)?.[1]?.trim() ||
    raw.match(/\[Qaytarılma Tarixi:\s*([^\]]+)\]/i)?.[1]?.trim() ||
    '';
  const refundSummary =
    raw.match(/\[Qaytarıldı:\s*([^\]]+)\]/i)?.[1]?.trim() ||
    raw.match(/\[Qismən Qaytarıldı:\s*([^\]]+)\]/i)?.[1]?.trim() ||
    '';
  const refundMethod = raw.match(/\[Üsul:\s*([^\]]+)\]/i)?.[1]?.trim() || '';
  const cashier = raw.match(/\[(?:Kassir|Satıcı):\s*([^\]]+)\]/i)?.[1]?.trim() || '';

  // Strip technical brackets & repetitive receipt prefixes, then deduplicate across items
  const cleanedSegments: string[] = [];
  const seen = new Set<string>();
  raw.split(/\s*\|\s*/).forEach((seg) => {
    const cleaned = seg
      .replace(/\[[^\]]+\]/g, ' ')
      .replace(/POS Satış #[0-9A-Za-z-]+\s*\(Ödəniş:[^)]+\)/gi, ' ')
      .replace(/Məhsul Satışı\s*\(Ödəniş:[^)]+\)/gi, ' ')
      .replace(/^Qeyd:\s*/i, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (cleaned && cleaned !== '—' && !seen.has(cleaned.toLowerCase())) {
      seen.add(cleaned.toLowerCase());
      cleanedSegments.push(cleaned);
    }
  });

  return {
    isExchanged,
    isRefunded,
    oldProduct,
    oldQty,
    oldAmount,
    newProduct,
    diffText,
    reason,
    eventDate: formatIsoShort(eventDateRaw),
    refundSummary,
    refundMethod,
    cashier,
    cleanComment: cleanedSegments.join(' • ')
  };
};

const DailySalesReportModal: React.FC<DailySalesReportModalProps> = ({
  isOpen,
  onClose,
  initialDate,
  warehouseId,
  warehouseName,
  warehouseAddress
}) => {
  const { profile, currentStaff, permissions } = useUser() as any;
  const isAdmin = (!currentStaff || currentStaff?.role === 'Admin' || currentStaff?.role?.toLowerCase() === 'admin' || currentStaff?.role?.toLowerCase() === 'owner')
    || (permissions?.canViewCostPrices !== false && Boolean(permissions?.isOwnerOrAdmin));
  const canViewCost = permissions?.canViewCostPrices !== false && isAdmin;
  
  // Format today as YYYY-MM-DD
  const getTodayStr = () => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const getYesterdayStr = () => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const [selectedDate, setSelectedDate] = useState<string>(initialDate || getTodayStr());
  const [loading, setLoading] = useState<boolean>(true);
  const [reportData, setReportData] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<'summary' | 'products' | 'transactions' | 'cancelled' | 'preview'>('summary');
  const [printFormat, setPrintFormat] = useState<'a4' | 'thermal'>('a4');
  const [searchProductQuery, setSearchProductQuery] = useState('');
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<any>(null);
  const [openingCashInput, setOpeningCashInput] = useState<string>('');
  const [editingOpeningCash, setEditingOpeningCash] = useState<boolean>(false);
  const [savingOpeningCash, setSavingOpeningCash] = useState<boolean>(false);

  // Report Mode: 'products_only' vs 'detailed'
  const [reportMode, setReportMode] = useState<'detailed' | 'products_only'>('detailed');
  const [showSettingsDrawer, setShowSettingsDrawer] = useState<boolean>(false);
  const [customCashierName, setCustomCashierName] = useState<string>('');

  // Granular section options (showProfit forced to false if not admin)
  const [customSections, setCustomSections] = useState({
    showPrices: true,
    showFinancialSummary: true,
    showPaymentBreakdown: true,
    showReceipts: true,
    showProfit: canViewCost,
    showBarcodes: true,
    showCategories: true,
    showSignatures: true,
    showNotesColumn: true
  });

  // Switch report mode preset
  const handleModeChange = (mode: 'detailed' | 'products_only') => {
    setReportMode(mode);
    if (mode === 'products_only') {
      setCustomSections({
        showPrices: false,
        showFinancialSummary: false,
        showPaymentBreakdown: false,
        showReceipts: false,
        showProfit: false,
        showBarcodes: true,
        showCategories: true,
        showSignatures: true,
        showNotesColumn: true
      });
      // Switch active tab to products list or preview
      if (activeTab === 'summary' || activeTab === 'transactions' || activeTab === 'cancelled') {
        setActiveTab('products');
      }
    } else {
      setCustomSections({
        showPrices: true,
        showFinancialSummary: true,
        showPaymentBreakdown: true,
        showReceipts: true,
        showProfit: canViewCost,
        showBarcodes: true,
        showCategories: true,
        showSignatures: true,
        showNotesColumn: true
      });
    }
  };

  // Toggle individual option
  const toggleSection = (key: keyof typeof customSections) => {
    setCustomSections(prev => {
      const next = { ...prev, [key]: !prev[key] };
      // Sync reportMode state
      if (!next.showPrices && !next.showFinancialSummary && !next.showReceipts) {
        setReportMode('products_only');
      } else if (next.showPrices) {
        setReportMode('detailed');
      }
      return next;
    });
  };

  // Active options combined
  const activeOptions = useMemo(() => {
    return {
      mode: reportMode,
      ...customSections
    };
  }, [reportMode, customSections]);

  // Active warehouse metadata (resolves warehouse name and address)
  const [activeWarehouse, setActiveWarehouse] = useState<{ id?: string; name?: string; address?: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    const resolveWarehouse = async () => {
      // 1. Direct props
      if (warehouseName) {
        if (isMounted) {
          setActiveWarehouse({
            id: warehouseId || undefined,
            name: warehouseName,
            address: warehouseAddress || ''
          });
        }
        return;
      }

      // 2. Target warehouse id (from prop or localStorage)
      let targetId = warehouseId;
      if (!targetId) {
        try {
          targetId = localStorage.getItem('warehouse_active_id');
        } catch (e) {
          targetId = null;
        }
      }

      if (targetId) {
        try {
          const { data: wh } = await supabase
            .from('warehouses')
            .select('id, name, address')
            .eq('id', targetId)
            .maybeSingle();

          if (isMounted && wh?.name) {
            setActiveWarehouse({
              id: wh.id,
              name: wh.name,
              address: wh.address || ''
            });
            return;
          }
        } catch (e) {
          console.warn('Error resolving warehouse by ID in DailySalesReportModal:', e);
        }
      }

      // 3. Fallback: User default warehouse
      if (profile?.id) {
        try {
          const { data: defaultWh } = await supabase
            .from('warehouses')
            .select('id, name, address')
            .eq('user_id', profile.id)
            .order('is_default', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (isMounted && defaultWh?.name) {
            setActiveWarehouse({
              id: defaultWh.id,
              name: defaultWh.name,
              address: defaultWh.address || ''
            });
            return;
          }
        } catch (e) {
          console.warn('Error resolving default warehouse:', e);
        }
      }

      if (isMounted) {
        setActiveWarehouse(null);
      }
    };

    resolveWarehouse();

    return () => {
      isMounted = false;
    };
  }, [isOpen, warehouseId, warehouseName, warehouseAddress, profile?.id]);

  // Business info extracted from active warehouse & user profile
  const businessInfo = useMemo(() => {
    const whName = warehouseName || activeWarehouse?.name || reportData?.warehouseName || profile?.business_name || profile?.company_name || 'Anbar / Mağaza';
    const rawAddress = (warehouseAddress !== undefined ? warehouseAddress : activeWarehouse?.address) || reportData?.warehouseAddress || profile?.address || '';
    const whAddress = typeof rawAddress === 'string' ? rawAddress.trim() : '';
    const defaultCashier = (currentStaff && currentStaff !== 'owner' ? (currentStaff.name || currentStaff.username) : '') || profile?.full_name || profile?.name || 'Məsul Şəxs';
    const finalCashier = (customCashierName && customCashierName.trim()) ? customCashierName.trim() : defaultCashier;

    return {
      businessName: whName,
      companyName: whName,
      warehouseName: whName,
      voen: profile?.voen || profile?.tax_id || '',
      address: whAddress,
      warehouseAddress: whAddress,
      phone: profile?.phone || '',
      cashierName: finalCashier
    };
  }, [profile, currentStaff, customCashierName, warehouseName, warehouseAddress, activeWarehouse, reportData?.warehouseName, reportData?.warehouseAddress]);

  useEffect(() => {
    if (isOpen && profile?.id) {
      loadReport();
    }
  }, [isOpen, selectedDate, profile?.id, warehouseId, activeWarehouse?.id]);

  const loadReport = async () => {
    if (!profile?.id) return;
    setLoading(true);
    try {
      const targetWhId = warehouseId || activeWarehouse?.id || (() => {
        try { return localStorage.getItem('warehouse_active_id'); } catch (e) { return null; }
      })();
      const data = await fetchDailySalesReportData(supabase, profile.id, selectedDate, false, currentStaff, targetWhId);
      setReportData(data);
      setOpeningCashInput(data?.openingCashSet ? String(data.openingCash || 0) : '');
      setEditingOpeningCash(false);
    } catch (err: any) {
      console.error('Hesabat yüklənərkən xəta:', err);
      toast.error('Günlük hesabat məlumatları yüklənə bilmədi: ' + (err.message || 'Xəta'));
    } finally {
      setLoading(false);
    }
  };

  const handlePrint = () => {
    if (!reportData) return;
    try {
      printDailySalesReport(reportData, businessInfo, printFormat, activeOptions);
      toast.success(
        reportMode === 'products_only'
          ? 'Satılan məhsullar siyahısı (qiymətsiz) çap pəncərəsi açıldı'
          : 'Ətraflı satış hesabatı çap / PDF pəncərəsi açıldı'
      );
    } catch (err: any) {
      toast.error('Çap zamanı xəta: ' + err.message);
    }
  };

  const handleSaveReportOpeningCash = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!profile?.id) return;
    const raw = String(openingCashInput || '').trim().replace(',', '.');
    const parsed = raw === '' ? 0 : parseFloat(raw);
    if (isNaN(parsed) || parsed < 0) {
      toast.error('Düzgün məbləğ daxil edin');
      return;
    }
    setSavingOpeningCash(true);
    try {
      const targetWhId = warehouseId || activeWarehouse?.id || (() => {
        try { return localStorage.getItem('warehouse_active_id'); } catch (ex) { return null; }
      })();
      await saveOpeningCash(supabase, {
        userId: profile.id,
        warehouseId: targetWhId,
        dateStr: selectedDate,
        amount: parsed,
        staffName: businessInfo.cashierName
      });
      toast.success(`Səhər açılış kassa qalığı saxlanıldı: ₼${parsed.toFixed(2)}`);
      setEditingOpeningCash(false);
      await loadReport();
    } catch (err: any) {
      toast.error('Saxlanılarkən xəta: ' + (err.message || 'Xəta'));
    } finally {
      setSavingOpeningCash(false);
    }
  };

  const handleDownloadPDF = async () => {
    if (!reportData) return;
    setIsExportingPDF(true);
    try {
      await downloadDailySalesReportPDF(reportData, businessInfo, activeOptions);
      toast.success(
        reportMode === 'products_only'
          ? 'Satılan məhsullar siyahısı PDF uğurla yükləndi!'
          : 'Ətraflı maliyyə hesabatı PDF uğurla yükləndi!'
      );
    } catch (err: any) {
      toast.error('PDF hazırlanarkən xəta: ' + err.message);
    } finally {
      setIsExportingPDF(false);
    }
  };

  const handleDownloadExcel = async () => {
    if (!reportData) return;
    setIsExportingExcel(true);
    try {
      await downloadDailySalesReportExcel(reportData, businessInfo, activeOptions);
      toast.success('Excel (.xlsx) faylı uğurla yükləndi!');
    } catch (err: any) {
      console.error('Excel download error:', err);
      toast.error('Excel hazırlanarkən xəta: ' + (err?.message || err));
    } finally {
      setIsExportingExcel(false);
    }
  };

  // Filtered products by search
  const filteredProducts = useMemo(() => {
    if (!reportData?.products) return [];
    if (!searchProductQuery.trim()) return reportData.products;
    const q = searchProductQuery.toLowerCase();
    return reportData.products.filter(
      (p: any) =>
        p.name.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        (p.category && p.category.toLowerCase().includes(q))
    );
  }, [reportData?.products, searchProductQuery]);

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div 
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[99999] flex items-center justify-center p-2 sm:p-4 overflow-y-auto animate-in fade-in duration-200"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="bg-white rounded-3xl shadow-2xl border border-gray-100 max-w-5xl w-full flex flex-col max-h-[95vh] overflow-hidden animate-in zoom-in-95 duration-200 my-auto">
          
          {/* Header Bar */}
          <div className="p-5 sm:p-6 bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white shrink-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-blue-600/30 border border-blue-400/30 flex items-center justify-center text-blue-400 shadow-inner">
                  {reportMode === 'products_only' ? (
                    <ClipboardList className="w-6 h-6 text-sky-400" />
                  ) : (
                    <Receipt className="w-6 h-6 text-blue-400" />
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                      {reportMode === 'products_only' 
                        ? 'Satılan Məhsullar Siyahısı' 
                        : 'Gün Sonu Satış Hesabatı'}
                    </h2>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wider uppercase border ${
                      reportMode === 'products_only'
                        ? 'bg-sky-500/20 text-sky-300 border-sky-400/30'
                        : 'bg-blue-500/20 text-blue-300 border-blue-400/30'
                    }`}>
                      {reportMode === 'products_only' ? 'Anbar & Sayım' : 'Z-Hesabat'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 font-medium mt-0.5 flex items-center gap-2">
                    <Building2 className="w-3.5 h-3.5 text-blue-400" />
                    <span className="font-semibold text-white">{businessInfo.businessName}</span>
                    {businessInfo.address ? (
                      <span className="text-slate-400 text-[11px] font-normal">• {businessInfo.address}</span>
                    ) : null}
                  </p>
                </div>
              </div>

              {/* Date Selector & Close Button */}
              <div className="flex items-center gap-2.5 self-end sm:self-center">
                <div className="flex items-center bg-slate-800/80 p-1 rounded-2xl border border-slate-700/60 shadow-sm">
                  <button
                    onClick={() => setSelectedDate(getTodayStr())}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      selectedDate === getTodayStr()
                        ? 'bg-blue-600 text-white shadow-md'
                        : 'text-slate-300 hover:text-white hover:bg-slate-700/50'
                    }`}
                  >
                    Bugün
                  </button>
                  <button
                    onClick={() => setSelectedDate(getYesterdayStr())}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      selectedDate === getYesterdayStr()
                        ? 'bg-blue-600 text-white shadow-md'
                        : 'text-slate-300 hover:text-white hover:bg-slate-700/50'
                    }`}
                  >
                    Dünən
                  </button>
                  <div className="pl-1 pr-0.5">
                    <DatePicker
                      value={selectedDate}
                      onChange={(newDate) => {
                        if (newDate) setSelectedDate(newDate);
                      }}
                      className="inline-block"
                      customTrigger={({ isOpen, toggle, value }) => {
                        const [y, m, d] = (value || '').split('-');
                        const formattedDisplay = y && m && d ? `${d}.${m}.${y}` : value;
                        const isCustom = value !== getTodayStr() && value !== getYesterdayStr();

                        return (
                          <button
                            type="button"
                            onClick={toggle}
                            className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                              isOpen || isCustom
                                ? 'bg-slate-900 text-white border-blue-500 shadow-md ring-2 ring-blue-500/20'
                                : 'bg-slate-900/80 text-slate-200 border-slate-700/80 hover:text-white hover:border-slate-500'
                            }`}
                            title="Təqvimdən tarix seçin"
                          >
                            <Calendar className={`w-3.5 h-3.5 transition-colors ${isOpen ? 'text-blue-400' : 'text-slate-400'}`} />
                            <span className="font-mono tracking-tight font-black">{formattedDisplay}</span>
                          </button>
                        );
                      }}
                    />
                  </div>
                </div>

                <button
                  onClick={loadReport}
                  disabled={loading}
                  className="p-2.5 rounded-2xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700/60 transition-all"
                  title="Yenilə"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-400' : ''}`} />
                </button>

                <button
                  onClick={onClose}
                  className="p-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white transition-all ml-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* 2 VARIANT MODE SELECTOR (User Requirement) */}
            <div className="mt-5 p-1.5 bg-slate-950/70 rounded-2xl border border-slate-700/60 flex flex-col sm:flex-row items-center gap-2">
              <button
                onClick={() => handleModeChange('products_only')}
                className={`flex-1 w-full py-2.5 px-4 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2.5 ${
                  reportMode === 'products_only'
                    ? 'bg-gradient-to-r from-sky-600 to-blue-600 text-white shadow-lg shadow-sky-500/25 ring-2 ring-sky-400/40'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <ClipboardList className="w-4 h-4" />
                <div className="flex flex-col text-left">
                  <span className="leading-tight">Variant 1: Yalnız Satılan Məhsullar və Sayı (Qiymətsiz)</span>
                  <span className="text-[10px] font-medium opacity-80 leading-none mt-0.5">Anbar sayımı və təhvil-təslim üçün çıxarış</span>
                </div>
              </button>

              <button
                onClick={() => handleModeChange('detailed')}
                className={`flex-1 w-full py-2.5 px-4 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2.5 ${
                  reportMode === 'detailed'
                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-500/25 ring-2 ring-blue-400/40'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <TrendingUp className="w-4 h-4" />
                <div className="flex flex-col text-left">
                  <span className="leading-tight">Variant 2: Ətraflı Maliyyə Hesabatı (Tam)</span>
                  <span className="text-[10px] font-medium opacity-80 leading-none mt-0.5">Dövriyyə, kassa, nağd/kart, qiymətlər və mənfəət</span>
                </div>
              </button>
            </div>

            {/* Navigation Tabs, Format Switcher & Options Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-3 mt-4 pt-3 border-t border-slate-700/50">
              <div className="flex items-center gap-1.5 bg-slate-800/60 p-1 rounded-2xl border border-slate-700/40">
                {reportMode === 'detailed' && (
                  <button
                    onClick={() => setActiveTab('summary')}
                    className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      activeTab === 'summary'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-300 hover:text-white hover:bg-slate-700/40'
                    }`}
                  >
                    <TrendingUp className="w-3.5 h-3.5" />
                    Maliyyə Xülasəsi
                  </button>
                )}
                
                <button
                  onClick={() => setActiveTab('products')}
                  className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    activeTab === 'products'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-slate-700/40'
                  }`}
                >
                  <Package className="w-3.5 h-3.5" />
                  Satılan Məhsullar
                  {reportData?.products && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white/20">
                      {reportData.products.length}
                    </span>
                  )}
                </button>

                {reportMode === 'detailed' && (
                  <button
                    onClick={() => setActiveTab('transactions')}
                    className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      activeTab === 'transactions'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-300 hover:text-white hover:bg-slate-700/40'
                    }`}
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    Çeklərin Reyestri
                    {reportData?.transactions && (
                      <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white/20">
                        {reportData.transactions.length}
                      </span>
                    )}
                  </button>
                )}

                {/* Independent Cancellations Audit Tab */}
                <button
                  onClick={() => setActiveTab('cancelled')}
                  className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    activeTab === 'cancelled'
                      ? 'bg-rose-600 text-white shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-slate-700/40'
                  }`}
                >
                  <Ban className="w-3.5 h-3.5" />
                  Ləğv Edilmişlər (Audit)
                  {reportData?.cancelledCount > 0 ? (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-rose-500 text-white font-black animate-pulse">
                      {reportData.cancelledCount}
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white/20">
                      0
                    </span>
                  )}
                </button>

                <button
                  onClick={() => setActiveTab('preview')}
                  className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    activeTab === 'preview'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-slate-700/40'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  Çap Önbaxışı
                </button>
              </div>

              <div className="flex items-center gap-2">
                {/* Custom Sections Settings Button */}
                <button
                  onClick={() => setShowSettingsDrawer(!showSettingsDrawer)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                    showSettingsDrawer
                      ? 'bg-blue-500/20 border-blue-400 text-blue-300'
                      : 'bg-slate-800/60 border-slate-700/40 text-slate-300 hover:text-white'
                  }`}
                  title="Çap olunacaq sahələri fərdi seçin"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-blue-400" />
                  <span>Bölmələri Seçin</span>
                  {showSettingsDrawer ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>

                {/* Print Format Toggle */}
                <div className="flex items-center gap-1.5 bg-slate-800/60 p-1 rounded-2xl border border-slate-700/40">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 px-1.5">Format:</span>
                  <button
                    onClick={() => setPrintFormat('a4')}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold transition-all ${
                      printFormat === 'a4'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                    title="A4 Standart Sənəd (Mühasibat və Anbar üçün)"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    A4
                  </button>
                  <button
                    onClick={() => setPrintFormat('thermal')}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold transition-all ${
                      printFormat === 'thermal'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                    title="80mm Kassa Çeki (POS Termal Printer üçün)"
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    80mm Çek
                  </button>
                </div>
              </div>
            </div>

            {/* EXPANDABLE FINE-GRAINED SETTINGS DRAWER */}
            {showSettingsDrawer && (
              <div className="mt-3 p-4 bg-slate-950/80 rounded-2xl border border-slate-700/70 animate-in fade-in slide-in-from-top-2">
                <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-800">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-300 flex items-center gap-2">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-blue-400" />
                    Çap və PDF üçün göstəriləcək məlumatları seçin:
                  </span>
                  <span className="text-[10px] text-slate-400 font-medium">İstədiyiniz bəndləri aktivləşdirin və ya gizlədin</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer select-none text-slate-300 hover:text-white">
                    <input
                      type="checkbox"
                      checked={customSections.showPrices}
                      onChange={() => toggleSection('showPrices')}
                      className="rounded accent-blue-600 cursor-pointer"
                    />
                    <span className={customSections.showPrices ? 'font-bold text-white' : ''}>Qiymətlər və Məbləğlər</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer select-none text-slate-300 hover:text-white">
                    <input
                      type="checkbox"
                      checked={customSections.showFinancialSummary}
                      onChange={() => toggleSection('showFinancialSummary')}
                      className="rounded accent-blue-600 cursor-pointer"
                    />
                    <span className={customSections.showFinancialSummary ? 'font-bold text-white' : ''}>Maliyyə Xülasəsi</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer select-none text-slate-300 hover:text-white">
                    <input
                      type="checkbox"
                      checked={customSections.showPaymentBreakdown}
                      onChange={() => toggleSection('showPaymentBreakdown')}
                      className="rounded accent-blue-600 cursor-pointer"
                    />
                    <span className={customSections.showPaymentBreakdown ? 'font-bold text-white' : ''}>Nağd / Kart Bölgüsü</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer select-none text-slate-300 hover:text-white">
                    <input
                      type="checkbox"
                      checked={customSections.showReceipts}
                      onChange={() => toggleSection('showReceipts')}
                      className="rounded accent-blue-600 cursor-pointer"
                    />
                    <span className={customSections.showReceipts ? 'font-bold text-white' : ''}>Çeklərin Reyestri</span>
                  </label>

                  {canViewCost && (
                    <label className="flex items-center gap-2 cursor-pointer select-none text-slate-300 hover:text-white">
                      <input
                        type="checkbox"
                        checked={customSections.showProfit}
                        onChange={() => toggleSection('showProfit')}
                        className="rounded accent-blue-600 cursor-pointer"
                      />
                      <span className={customSections.showProfit ? 'font-bold text-white' : ''}>Maya Dəyəri və Qazanc</span>
                    </label>
                  )}

                  <label className="flex items-center gap-2 cursor-pointer select-none text-slate-300 hover:text-white">
                    <input
                      type="checkbox"
                      checked={customSections.showBarcodes}
                      onChange={() => toggleSection('showBarcodes')}
                      className="rounded accent-blue-600 cursor-pointer"
                    />
                    <span className={customSections.showBarcodes ? 'font-bold text-white' : ''}>Barkodlar</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer select-none text-slate-300 hover:text-white">
                    <input
                      type="checkbox"
                      checked={customSections.showCategories}
                      onChange={() => toggleSection('showCategories')}
                      className="rounded accent-blue-600 cursor-pointer"
                    />
                    <span className={customSections.showCategories ? 'font-bold text-white' : ''}>Kateqoriyalar</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer select-none text-slate-300 hover:text-white">
                    <input
                      type="checkbox"
                      checked={customSections.showSignatures}
                      onChange={() => toggleSection('showSignatures')}
                      className="rounded accent-blue-600 cursor-pointer"
                    />
                    <span className={customSections.showSignatures ? 'font-bold text-white' : ''}>İmza və Təsdiq Bölməsi</span>
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Modal Content Body */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-slate-50/70 custom-scrollbar">
            {loading ? (
              <div className="space-y-5 animate-pulse">
                <div className="bg-white p-4 rounded-2xl border border-gray-100 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-slate-200" />
                    <div className="space-y-2">
                      <div className="h-3.5 w-44 bg-slate-200 rounded" />
                      <div className="h-2.5 w-28 bg-slate-100 rounded" />
                    </div>
                  </div>
                  <div className="h-8 w-36 bg-slate-100 rounded-xl" />
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="bg-white p-4 rounded-2xl border border-gray-100 space-y-3">
                      <div className="h-3 w-24 bg-slate-200 rounded" />
                      <div className="h-7 w-28 bg-slate-200 rounded-lg" />
                      <div className="h-2.5 w-20 bg-slate-100 rounded" />
                    </div>
                  ))}
                </div>
                <div className="bg-white p-5 rounded-2xl border border-gray-100 space-y-3">
                  <div className="h-4 w-48 bg-slate-200 rounded mb-4" />
                  {[0, 1, 2, 3, 4].map((i) => (
                    <div key={i} className="flex items-center justify-between py-2 border-b border-slate-50">
                      <div className="h-3.5 w-1/2 bg-slate-200 rounded" />
                      <div className="h-3.5 w-24 bg-slate-100 rounded" />
                    </div>
                  ))}
                </div>
              </div>
            ) : !reportData ? (
              <div className="text-center py-20">
                <p className="text-gray-500 font-bold">Məlumat tapılmadı</p>
              </div>
            ) : (
              <>
                {/* Top Quick Status Ribbon */}
                <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-gray-100 shadow-sm mb-6">
                  <div className="flex items-center gap-3">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold ${
                      reportMode === 'products_only' ? 'bg-sky-50 text-sky-600' : 'bg-blue-50 text-blue-600'
                    }`}>
                      <CalendarDays className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-gray-400 uppercase tracking-widest leading-none mb-1">Hesabat Tarixi</div>
                      <div className="text-sm font-black text-gray-900 leading-none">
                        {reportData.formattedDate} ({selectedDate})
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-6">
                    <div>
                      <div className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-none mb-1">Dövr (İş Saatları)</div>
                      <div className="text-xs font-black text-gray-800 leading-none">
                        {reportData.shiftStartTime} — {reportData.shiftEndTime}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-none mb-1">Tərtib Edildi</div>
                      <div className="text-xs font-black text-gray-800 leading-none">
                        {reportData.generatedAt}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-none mb-1">Məsul Şəxs (Satıcı)</div>
                      <input
                        type="text"
                        value={customCashierName !== '' ? customCashierName : businessInfo.cashierName}
                        onChange={(e) => setCustomCashierName(e.target.value)}
                        placeholder="Satıcı adı"
                        className="text-xs font-black text-gray-800 leading-none bg-gray-50 border border-gray-200 rounded-lg px-2 py-1 focus:bg-white focus:border-merkez-blue focus:outline-none transition-all shadow-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* VARIANT 1: PRODUCTS ONLY SUMMARY (No Prices) */}
                {reportMode === 'products_only' && (
                  <div className="mb-6 p-5 rounded-3xl bg-gradient-to-r from-sky-50 via-blue-50 to-indigo-50 border border-sky-100 shadow-sm">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-sky-100 text-sky-800">
                          Sadələşdirilmiş Anbar və Sayım Çıxarışı
                        </span>
                        <h3 className="text-lg font-black text-slate-900 mt-1">
                          Yalnız Satılan Məhsullar və Onların Sayı (Qiymətlərsiz)
                        </h3>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Bu rejimdə maliyyə məbləğləri, qiymətlər və kassa qalıqları gizlədilir. Yalnız fiziki məhsul təhvili üçün nəzərdə tutulub.
                        </p>
                      </div>

                      <div className="flex items-center gap-4 bg-white/80 p-3 rounded-2xl border border-sky-100 shadow-sm shrink-0">
                        <div>
                          <div className="text-[10px] font-black uppercase tracking-wider text-sky-800">Cəmi Çeşid</div>
                          <div className="text-xl font-black text-slate-900">{reportData.products.length} çeşid</div>
                        </div>
                        <div className="h-8 w-px bg-sky-200" />
                        <div>
                          <div className="text-[10px] font-black uppercase tracking-wider text-sky-800">Cəmi Satılan Miqdar</div>
                          <div className="text-xl font-black text-sky-700">{reportData.totalItemsCount} ədəd</div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 1: SUMMARY & FINANCIAL METRICS (Only in detailed mode) */}
                {activeTab === 'summary' && reportMode === 'detailed' && (
                  <div className="space-y-6">
                    {/* Cancellations Audit Banner */}
                    {reportData.cancelledCount > 0 && (
                      <div className="p-4 rounded-2xl bg-gradient-to-r from-rose-50 via-red-50 to-orange-50 border border-rose-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                            <Ban className="w-5 h-5" />
                          </div>
                          <div>
                            <h4 className="text-sm font-black text-rose-950 flex items-center gap-2">
                              <span>Audit Qeydi: {reportData.cancelledCount} çek ləğv edilmişdir</span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] bg-rose-200 text-rose-800 font-bold">Dövriyyədən çıxarılıb</span>
                            </h4>
                            <p className="text-xs text-rose-700 mt-0.5">
                              Ləğv edilən məbləğ: <strong>{reportData.cancelledRevenue.toFixed(2)} ₼</strong> ({reportData.cancelledItemsCount} məhsul). Bu məbləğ kassa dövriyyəsinə və yekun balansa təsir etmir.
                            </p>
                          </div>
                        </div>
                        <button
                          onClick={() => setActiveTab('cancelled')}
                          className="px-3.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 transition-all shadow-sm shrink-0 flex items-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Ləğv Edilənlərə Bax
                        </button>
                      </div>
                    )}

                    {/* Primary KPI Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      {/* Total Revenue */}
                      <div className="bg-gradient-to-br from-blue-600 to-indigo-700 text-white p-5 rounded-3xl shadow-lg shadow-blue-500/15 relative overflow-hidden group">
                        <div className="absolute -right-4 -bottom-4 w-24 h-24 bg-white/10 rounded-full blur-xl group-hover:scale-125 transition-transform" />
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-[11px] font-black uppercase tracking-wider text-blue-100">
                            Cəmi Dövriyyə
                          </span>
                          <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center">
                            <DollarSign className="w-4 h-4 text-white" />
                          </div>
                        </div>
                        <div className="text-2xl sm:text-3xl font-black tracking-tight">
                          {reportData.totalRevenue.toFixed(2)} ₼
                        </div>
                        <p className="text-[11px] text-blue-100/90 font-medium mt-1">
                          Günün ümumi satış həcmi
                        </p>
                      </div>

                      {/* Cash Payments */}
                      <div className="bg-white p-5 rounded-3xl border border-gray-100 shadow-sm relative overflow-hidden group hover:shadow-md transition-shadow">
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-[11px] font-black uppercase tracking-wider text-gray-400">
                            Nağd Kassa
                          </span>
                          <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                            <Banknote className="w-4 h-4" />
                          </div>
                        </div>
                        <div className="text-2xl sm:text-3xl font-black text-gray-900 tracking-tight">
                          {reportData.totalCash.toFixed(2)} ₼
                        </div>
                        <p className="text-[11px] text-emerald-600 font-bold mt-1">
                          {reportData.totalRevenue > 0 ? ((reportData.totalCash / reportData.totalRevenue) * 100).toFixed(0) : 0}% pay
                        </p>
                      </div>

                      {/* Card Payments */}
                      <div className="bg-white p-5 rounded-3xl border border-gray-100 shadow-sm relative overflow-hidden group hover:shadow-md transition-shadow">
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-[11px] font-black uppercase tracking-wider text-gray-400">
                            Kart / Terminal
                          </span>
                          <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
                            <CreditCard className="w-4 h-4" />
                          </div>
                        </div>
                        <div className="text-2xl sm:text-3xl font-black text-gray-900 tracking-tight">
                          {reportData.totalCard.toFixed(2)} ₼
                        </div>
                        <p className="text-[11px] text-purple-600 font-bold mt-1">
                          {reportData.totalRevenue > 0 ? ((reportData.totalCard / reportData.totalRevenue) * 100).toFixed(0) : 0}% pay
                        </p>
                      </div>

                      {/* Receipts & Avg Check */}
                      <div className="bg-white p-5 rounded-3xl border border-gray-100 shadow-sm relative overflow-hidden group hover:shadow-md transition-shadow">
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-[11px] font-black uppercase tracking-wider text-gray-400">
                            Çek Sayı & Səbət
                          </span>
                          <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
                            <ShoppingCart className="w-4 h-4" />
                          </div>
                        </div>
                        <div className="text-2xl sm:text-3xl font-black text-gray-900 tracking-tight">
                          {reportData.salesCount} <span className="text-sm font-bold text-gray-400">çek</span>
                        </div>
                        <p className="text-[11px] text-amber-600 font-bold mt-1">
                          Orta çek: {reportData.averageTicket.toFixed(2)} ₼
                        </p>
                      </div>
                    </div>

                    {/* Secondary Metrics Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="bg-white p-4 rounded-2xl border border-gray-100 flex items-center justify-between">
                        <div>
                          <div className="text-[10px] font-black uppercase tracking-wider text-gray-400">Bölünmüş Satış</div>
                          <div className="text-base font-black text-gray-900 mt-0.5">{reportData.totalSplit.toFixed(2)} ₼</div>
                        </div>
                        <Layers className="w-5 h-5 text-gray-300" />
                      </div>

                      <div className="bg-white p-4 rounded-2xl border border-gray-100 flex items-center justify-between">
                        <div>
                          <div className="text-[10px] font-black uppercase tracking-wider text-gray-400">Nisyə / Kredit</div>
                          <div className="text-base font-black text-gray-900 mt-0.5">{reportData.totalCredit.toFixed(2)} ₼</div>
                        </div>
                        <CreditCard className="w-5 h-5 text-gray-300" />
                      </div>

                      <div className="bg-white p-4 rounded-2xl border border-gray-100 flex items-center justify-between">
                        <div>
                          <div className="text-[10px] font-black uppercase tracking-wider text-gray-400">Verilən Endirim</div>
                          <div className="text-base font-black text-red-500 mt-0.5">-{reportData.totalDiscounts.toFixed(2)} ₼</div>
                        </div>
                        <Percent className="w-5 h-5 text-red-300" />
                      </div>

                      <div className="bg-white p-4 rounded-2xl border border-gray-100 flex items-center justify-between">
                        <div>
                          <div className="text-[10px] font-black uppercase tracking-wider text-gray-400">Məhsul Sayı</div>
                          <div className="text-base font-black text-gray-900 mt-0.5">{reportData.totalItemsCount} vahid</div>
                        </div>
                        <Package className="w-5 h-5 text-gray-300" />
                      </div>
                    </div>

                    {/* Cash-only Register Balance Card (Opening Cash + Cash Sales - Cash Expenses = Net End Cash) */}
                    <div className="bg-gradient-to-br from-emerald-50 via-teal-50/60 to-sky-50/70 border border-emerald-200/80 rounded-3xl p-5 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
                            <Banknote className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="text-xs font-black uppercase tracking-wider text-emerald-950 flex flex-wrap items-center gap-2">
                              <span>Nağd Kassa Balansı (Yalnız Nağd Pul)</span>
                              {Number(reportData.totalRentalFee || 0) > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 border border-teal-200 text-[10px] font-black">
                                  İcarə Haqqı: +{Number(reportData.totalRentalFee || 0).toFixed(2)} ₼
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-emerald-700 font-medium">
                              Səhər açılış qalığı + Nağd (Satış + İcarə) − Müştəri qaytarışı = Gün sonu nağd kassa
                              {reportData.openingCashUpdatedBy ? ` • Qeyd edən: ${reportData.openingCashUpdatedBy}` : ''}
                            </div>
                          </div>
                        </div>

                        {!editingOpeningCash ? (
                          <button
                            type="button"
                            onClick={() => {
                              setOpeningCashInput(String(reportData.openingCash || 0));
                              setEditingOpeningCash(true);
                            }}
                            className="px-3.5 py-1.5 rounded-xl bg-white hover:bg-sky-50 text-sky-700 border border-sky-200 text-xs font-black transition-colors shadow-2xs"
                          >
                            {reportData.openingCashSet ? 'Səhər qalığını düzəlt' : '+ Səhər qalığını daxil et'}
                          </button>
                        ) : (
                          <form onSubmit={handleSaveReportOpeningCash} className="flex items-center gap-2">
                            <div className="relative w-36">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-black text-sky-700">₼</span>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                autoFocus
                                value={openingCashInput}
                                onChange={(e) => setOpeningCashInput(e.target.value)}
                                placeholder="0.00"
                                className="w-full pl-7 pr-2.5 py-1.5 bg-white border border-sky-300 rounded-xl text-sm font-black text-slate-900 focus:outline-none focus:border-sky-600"
                              />
                            </div>
                            <button
                              type="submit"
                              disabled={savingOpeningCash}
                              className="px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black transition-colors disabled:opacity-50"
                            >
                              {savingOpeningCash ? '...' : 'Saxla'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingOpeningCash(false)}
                              className="px-2.5 py-1.5 rounded-xl bg-white border border-gray-200 text-gray-500 hover:text-gray-700 text-xs font-bold"
                            >
                              Ləğv
                            </button>
                          </form>
                        )}
                      </div>

                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="bg-white/90 rounded-2xl p-3.5 border border-sky-100">
                          <div className="text-[10px] font-black uppercase tracking-wider text-sky-700">Səhər Açılış (Nağd)</div>
                          <div className="text-lg font-black text-sky-950 mt-0.5">{Number(reportData.openingCash || 0).toFixed(2)} ₼</div>
                        </div>
                        <div className="bg-white/90 rounded-2xl p-3.5 border border-emerald-100">
                          <div className="text-[10px] font-black uppercase tracking-wider text-emerald-700">+ Nağd Daxilolma</div>
                          <div className="text-lg font-black text-emerald-700 mt-0.5">
                            +{(Number(reportData.totalCash || 0) + Number(reportData.cashRentalFee || 0)).toFixed(2)} ₼
                          </div>
                          {Number(reportData.cashRentalFee || 0) > 0 && (
                            <div className="text-[10px] font-bold text-emerald-600/80 mt-0.5">
                              Satış: {Number(reportData.totalCash || 0).toFixed(2)} + İcarə: {Number(reportData.cashRentalFee || 0).toFixed(2)}
                            </div>
                          )}
                        </div>
                        <div className="bg-white/90 rounded-2xl p-3.5 border border-rose-100">
                          <div className="text-[10px] font-black uppercase tracking-wider text-rose-700">− Müştəri Qaytarışı (Nağd)</div>
                          <div className="text-lg font-black text-rose-600 mt-0.5">
                            −{Number(reportData.cashDeductionsTotal ?? reportData.storeCashExpenses ?? 0).toFixed(2)} ₼
                          </div>
                        </div>
                        <div className="bg-emerald-600 text-white rounded-2xl p-3.5 shadow-sm">
                          <div className="text-[10px] font-black uppercase tracking-wider text-emerald-100">= Gün Sonu Nağd Kassa</div>
                          <div className="text-xl font-black text-white mt-0.5">{Number(reportData.netCashInHand ?? 0).toFixed(2)} ₼</div>
                        </div>
                      </div>
                    </div>

                    {/* Cost & Profit Section (Only for Admin / Owner) */}
                    {canViewCost && customSections.showProfit && reportData.totalCostPrice > 0 && (
                      <div className="bg-emerald-50/70 border border-emerald-100 rounded-3xl p-5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div>
                            <span className="text-[10px] font-black uppercase tracking-widest text-emerald-800 bg-emerald-100/70 px-2 py-0.5 rounded-md">
                              Mənfəət Göstəriciləri (Admin)
                            </span>
                            <h3 className="text-lg font-black text-emerald-950 mt-1">
                              Təxmini Xalis Qazanc: {reportData.grossProfit?.toFixed(2)} ₼
                            </h3>
                            <p className="text-xs text-emerald-700 mt-0.5">
                              Məhsul maya dəyəri çıxıldıqdan sonra qalan ümumi gəlir (Rentabellik: {reportData.marginPercent}%)
                            </p>
                          </div>
                          <div className="flex items-center gap-6 self-start sm:self-auto">
                            <div>
                              <div className="text-[10px] font-black uppercase tracking-wider text-emerald-700">Ümumi Maya</div>
                              <div className="text-base font-black text-emerald-900">{reportData.totalCostPrice?.toFixed(2)} ₼</div>
                            </div>
                            <div className="h-8 w-px bg-emerald-200" />
                            <div>
                              <div className="text-[10px] font-black uppercase tracking-wider text-emerald-700">Xalis Marja</div>
                              <div className="text-base font-black text-emerald-900">{reportData.marginPercent}%</div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Payment Breakdown Bar & Visuals: 5 Separate Categories */}
                    {customSections.showPaymentBreakdown && (
                      <div className="bg-white p-5 rounded-3xl border border-gray-100 shadow-sm">
                        <h4 className="text-xs font-black uppercase tracking-wider text-gray-800 mb-4 flex items-center justify-between">
                          <span>Ödəniş Metodları Üzrə Dövriyyə Bölgüsü (6 Növ Ödəniş)</span>
                          <span className="text-blue-600 font-black">Cəmi: {reportData.totalRevenue.toFixed(2)} ₼</span>
                        </h4>

                        {/* 6-Color Segmented Visual Bar */}
                        <div className="h-4 w-full bg-gray-100 rounded-full overflow-hidden flex mb-4">
                          {reportData.totalCash > 0 && (
                            <div 
                              style={{ width: `${(reportData.totalCash / reportData.totalRevenue) * 100}%` }}
                              className="bg-emerald-500 h-full transition-all"
                              title={`Nağd: ${reportData.totalCash.toFixed(2)} ₼`}
                            />
                          )}
                          {reportData.totalCard > 0 && (
                            <div 
                              style={{ width: `${(reportData.totalCard / reportData.totalRevenue) * 100}%` }}
                              className="bg-purple-600 h-full transition-all"
                              title={`Karta / POS: ${reportData.totalCard.toFixed(2)} ₼`}
                            />
                          )}
                          {reportData.totalCredit > 0 && (
                            <div 
                              style={{ width: `${(reportData.totalCredit / reportData.totalRevenue) * 100}%` }}
                              className="bg-blue-500 h-full transition-all"
                              title={`Kredit: ${reportData.totalCredit.toFixed(2)} ₼`}
                            />
                          )}
                          {reportData.totalDebt > 0 && (
                            <div 
                              style={{ width: `${(reportData.totalDebt / reportData.totalRevenue) * 100}%` }}
                              className="bg-amber-500 h-full transition-all"
                              title={`Nisyə: ${reportData.totalDebt.toFixed(2)} ₼`}
                            />
                          )}
                          {reportData.totalDeposit > 0 && (
                            <div 
                              style={{ width: `${(reportData.totalDeposit / reportData.totalRevenue) * 100}%` }}
                              className="bg-teal-500 h-full transition-all"
                              title={`Beh: ${reportData.totalDeposit.toFixed(2)} ₼`}
                            />
                          )}
                          {(reportData.totalExpense || 0) > 0 && (
                            <div 
                              style={{ width: `${((reportData.totalExpense || 0) / reportData.totalRevenue) * 100}%` }}
                              className="bg-orange-500 h-full transition-all"
                              title={`Digər xərclər: ${(reportData.totalExpense || 0).toFixed(2)} ₼`}
                            />
                          )}
                        </div>

                        {/* 6 Distinct Payment Method Cards Grid */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                          {/* 1. Cash */}
                          <div className="p-3 rounded-2xl bg-emerald-50/50 border border-emerald-100/80 flex items-center gap-2.5">
                            <div className="w-3 h-3 rounded-full bg-emerald-500 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-[10px] font-bold text-gray-500 uppercase truncate">1. Nağd</div>
                              <div className="text-sm font-black text-gray-900 truncate">{reportData.totalCash.toFixed(2)} ₼</div>
                            </div>
                          </div>

                          {/* 2. Card / POS */}
                          <div className="p-3 rounded-2xl bg-purple-50/50 border border-purple-100/80 flex items-center gap-2.5">
                            <div className="w-3 h-3 rounded-full bg-purple-600 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-[10px] font-bold text-gray-500 uppercase truncate">2. Kart / Terminal</div>
                              <div className="text-sm font-black text-gray-900 truncate">{reportData.totalCard.toFixed(2)} ₼</div>
                            </div>
                          </div>

                          {/* 3. Credit */}
                          <div className="p-3 rounded-2xl bg-blue-50/50 border border-blue-100/80 flex items-center gap-2.5">
                            <div className="w-3 h-3 rounded-full bg-blue-500 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-[10px] font-bold text-gray-500 uppercase truncate">3. Kredit</div>
                              <div className="text-sm font-black text-gray-900 truncate">{reportData.totalCredit.toFixed(2)} ₼</div>
                            </div>
                          </div>

                          {/* 4. Debt / Nisye */}
                          <div className="p-3 rounded-2xl bg-amber-50/50 border border-amber-100/80 flex items-center gap-2.5">
                            <div className="w-3 h-3 rounded-full bg-amber-500 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-[10px] font-bold text-gray-500 uppercase truncate">4. Nisyə (Borc)</div>
                              <div className="text-sm font-black text-gray-900 truncate">{reportData.totalDebt.toFixed(2)} ₼</div>
                            </div>
                          </div>

                          {/* 5. Deposit / Beh */}
                          <div className="p-3 rounded-2xl bg-teal-50/50 border border-teal-100/80 flex items-center gap-2.5">
                            <div className="w-3 h-3 rounded-full bg-teal-500 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-[10px] font-bold text-gray-500 uppercase truncate">5. Beh (Avans)</div>
                              <div className="text-sm font-black text-gray-900 truncate">{reportData.totalDeposit.toFixed(2)} ₼</div>
                            </div>
                          </div>

                          {/* 6. Digər xərclər */}
                          <div className="p-3 rounded-2xl bg-orange-50/50 border border-orange-100/80 flex items-center gap-2.5">
                            <div className="w-3 h-3 rounded-full bg-orange-500 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-[10px] font-bold text-gray-500 uppercase truncate">6. Digər xərclər</div>
                              <div className="text-sm font-black text-gray-900 truncate">{(reportData.totalExpense || 0).toFixed(2)} ₼</div>
                            </div>
                          </div>
                        </div>

                        {/* Mathematical Integrity Verification Bar */}
                        <div className="mt-3.5 pt-3 border-t border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between text-xs gap-2">
                          <span className="flex items-center gap-1.5 text-emerald-600 font-bold">
                            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
                            <span>Riyazi Dəqiqlik: Cəmi Dövriyyə = Nağd + Karta + Kredit + Nisyə + Beh + Digər xərclər</span>
                          </span>
                          <span className="text-gray-600 font-bold font-mono">
                            {(reportData.totalCash + reportData.totalCard + reportData.totalCredit + reportData.totalDebt + reportData.totalDeposit + (reportData.totalExpense || 0)).toFixed(2)} ₼ ≡ {reportData.totalRevenue.toFixed(2)} ₼
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: SOLD PRODUCTS LIST (Adapts to reportMode) */}
                {activeTab === 'products' && (
                  <div className="space-y-4">
                    {/* Search & Stats Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-gray-100">
                      <div className="relative w-full sm:w-80">
                        <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          placeholder="Məhsul adı və ya barkod ilə axtarış..."
                          value={searchProductQuery}
                          onChange={(e) => setSearchProductQuery(e.target.value)}
                          className="w-full pl-9 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div className="text-xs font-bold text-gray-500 flex items-center gap-2">
                        <span>Cəmi {filteredProducts.length} çeşid məhsul</span>
                        {reportMode === 'products_only' && (
                          <span className="px-2 py-0.5 rounded-md bg-sky-100 text-sky-800 text-[10px] font-black uppercase">
                            Qiymətsiz Sayım Rejimi
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Products Table */}
                    <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden shadow-sm">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-gray-50 border-b border-gray-100 text-gray-500 font-bold uppercase text-[10px] tracking-wider">
                            <tr>
                              <th className="py-3 px-4 text-center w-12">№</th>
                              <th className="py-3 px-4">Məhsulun Adı</th>
                              {customSections.showBarcodes && <th className="py-3 px-4">Barkod</th>}
                              {customSections.showCategories && <th className="py-3 px-4">Kateqoriya</th>}
                              <th className="py-3 px-4 text-center">Satılan Miqdar</th>
                              
                              {/* Price columns only in detailed mode or if showPrices is true */}
                              {customSections.showPrices && (
                                <>
                                  <th className="py-3 px-4 text-right">Orta Qiymət</th>
                                  <th className="py-3 px-4 text-right">Cəmi Məbləğ</th>
                                </>
                              )}

                              {reportMode === 'products_only' && (
                                <th className="py-3 px-4 text-center w-20">Yoxlama [✓]</th>
                              )}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {filteredProducts.length === 0 ? (
                              <tr>
                                <td colSpan={customSections.showPrices ? 7 : 5} className="py-12 text-center text-gray-400 font-medium">
                                  Heç bir satılan məhsul tapılmadı.
                                </td>
                              </tr>
                            ) : (
                              filteredProducts.map((p: any, idx: number) => (
                                <tr key={p.id || idx} className="hover:bg-blue-50/30 transition-colors">
                                  <td className="py-3 px-4 text-center font-bold text-gray-400">{idx + 1}</td>
                                  <td className="py-3 px-4 font-bold text-gray-900">{p.name}</td>
                                  {customSections.showBarcodes && (
                                    <td className="py-3 px-4 text-gray-400 font-mono text-[11px]">{p.barcode || '-'}</td>
                                  )}
                                  {customSections.showCategories && (
                                    <td className="py-3 px-4 text-gray-500">
                                      <span className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-600 text-[10px] font-bold">
                                        {p.category}
                                      </span>
                                    </td>
                                  )}
                                  <td className="py-3 px-4 text-center font-black text-gray-900 text-sm">
                                    {p.quantity} <span className="text-xs font-normal text-gray-500">{p.unit || ''}</span>
                                  </td>

                                  {customSections.showPrices && (
                                    <>
                                      <td className="py-3 px-4 text-right font-medium text-gray-600">
                                        {p.avgPrice.toFixed(2)} ₼
                                      </td>
                                      <td className="py-3 px-4 text-right font-black text-blue-600">
                                        {p.totalRevenue.toFixed(2)} ₼
                                      </td>
                                    </>
                                  )}

                                  {reportMode === 'products_only' && (
                                    <td className="py-3 px-4 text-center">
                                      <span className="inline-block w-4 h-4 border border-gray-300 rounded" />
                                    </td>
                                  )}
                                </tr>
                              ))
                            )}
                          </tbody>
                          {filteredProducts.length > 0 && (
                            <tfoot className="bg-gray-50/80 border-t border-gray-200 font-black text-gray-900">
                              <tr>
                                <td colSpan={(customSections.showBarcodes ? 1 : 0) + (customSections.showCategories ? 1 : 0) + 2} className="py-3.5 px-4 text-right uppercase text-[10px] tracking-wider text-gray-500">
                                  Yekun Cəmi Miqdar:
                                </td>
                                <td className="py-3.5 px-4 text-center text-gray-900 text-sm">
                                  {reportData.totalItemsCount}
                                </td>
                                {customSections.showPrices && (
                                  <>
                                    <td className="py-3.5 px-4"></td>
                                    <td className="py-3.5 px-4 text-right text-sm text-blue-600">
                                      {reportData.totalRevenue.toFixed(2)} ₼
                                    </td>
                                  </>
                                )}
                                {reportMode === 'products_only' && <td></td>}
                              </tr>
                            </tfoot>
                          )}
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 3: TRANSACTIONS / RECEIPTS (Only in detailed mode) */}
                {activeTab === 'transactions' && reportMode === 'detailed' && (
                  <div className="space-y-4">
                    <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden shadow-sm">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-gray-50 border-b border-gray-100 text-gray-500 font-bold uppercase text-[10px] tracking-wider">
                            <tr>
                              <th className="py-3 px-4 text-center">Çek №</th>
                              <th className="py-3 px-4">Saat</th>
                              <th className="py-3 px-4">Məhsullar</th>
                              <th className="py-3 px-4">Ödəniş Növü</th>
                              <th className="py-3 px-4 text-center">Məhsul Sayı</th>
                              <th className="py-3 px-4 text-right">Endirim</th>
                              <th className="py-3 px-4 text-right">Yekun Məbləğ</th>
                              <th className="py-3 px-4 text-center">Baxış</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {reportData.transactions.length === 0 ? (
                              <tr>
                                <td colSpan={7} className="py-12 text-center text-gray-400 font-medium">
                                  Bu gün heç bir çek qeydə alınmayıb.
                                </td>
                              </tr>
                            ) : (
                              reportData.transactions.map((t: any) => (
                                <tr 
                                  key={t.id} 
                                  onClick={() => setSelectedReceipt(t)}
                                  className="hover:bg-blue-50/50 cursor-pointer transition-colors group"
                                >
                                  <td className="py-3 px-4 text-center font-bold text-blue-600 font-mono group-hover:underline">
                                    {t.receiptNumber}
                                  </td>
                                  <td className="py-3 px-4 text-gray-500 font-medium">
                                    <div className="flex items-center gap-1.5">
                                      <Clock className="w-3.5 h-3.5 text-gray-400" />
                                      {t.time}
                                    </div>
                                  </td>
                                  <td className="py-3 px-4 text-gray-700 max-w-xs truncate" title={t.itemsSummary}>
                                    {t.itemsSummary || '-'}
                                  </td>
                                  <td className="py-3 px-4">
                                    <div className="flex flex-col gap-1 items-start">
                                      <div className="flex flex-wrap items-center gap-1">
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-700">
                                          {t.paymentMethod}
                                        </span>
                                        {(t.creditBank || t.creditMonths) && (
                                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/70">
                                            {[t.creditBank, t.creditMonths ? `${t.creditMonths} ay` : null].filter(Boolean).join(' · ')}
                                          </span>
                                        )}
                                      </div>
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200/70">
                                        Kanal: {t.channel || 'Mağaza'}
                                      </span>
                                      {t.advanceAmount && (
                                        <div className="text-[10px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200/60">
                                          Avans: <span className="font-bold">₼{Number(t.advanceAmount).toFixed(2)}</span>
                                          {t.advanceRecipient && <span className="text-gray-600 block text-[9px] mt-0.5">Alan: {t.advanceRecipient}</span>}
                                        </div>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-3 px-4 text-center font-bold text-gray-800">
                                    {t.itemsCount}
                                  </td>
                                  <td className="py-3 px-4 text-right text-red-500 font-bold">
                                    {t.discount > 0 ? `-${t.discount.toFixed(2)} ₼` : '-'}
                                  </td>
                                  <td className="py-3 px-4 text-right font-black text-gray-900">
                                    {t.total.toFixed(2)} ₼
                                  </td>
                                  <td className="py-3 px-4 text-center">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedReceipt(t);
                                      }}
                                      className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 hover:text-blue-800 transition-colors inline-flex items-center gap-1 text-xs font-bold"
                                      title="Çekə bax"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>Bax</span>
                                    </button>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB: CANCELLED TRANSACTIONS AUDIT */}
                {activeTab === 'cancelled' && (
                  <div className="space-y-6">
                    {/* Cancellation KPI Header */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="bg-gradient-to-br from-rose-600 to-red-700 text-white p-5 rounded-3xl shadow-lg shadow-rose-500/15">
                        <div className="text-[11px] font-black uppercase tracking-wider text-rose-100 mb-1">
                          Ləğv Edilən Çek Sayı
                        </div>
                        <div className="text-3xl font-black">{reportData.cancelledCount || 0} çek</div>
                        <p className="text-[11px] text-rose-100/90 font-medium mt-1">Dövriyyəyə daxil edilməyib</p>
                      </div>

                      <div className="bg-white p-5 rounded-3xl border border-rose-100 shadow-sm">
                        <div className="text-[11px] font-black uppercase tracking-wider text-gray-400 mb-1">
                          Ləğv Edilmiş Məhsul Sayı
                        </div>
                        <div className="text-3xl font-black text-rose-700">{reportData.cancelledItemsCount || 0} ədəd</div>
                        <p className="text-[11px] text-gray-500 font-medium mt-1">Geri qaytarılan / silinən mallar</p>
                      </div>

                      <div className="bg-white p-5 rounded-3xl border border-rose-100 shadow-sm">
                        <div className="text-[11px] font-black uppercase tracking-wider text-gray-400 mb-1">
                          Ləğv Edilmiş Cəmi Məbləğ
                        </div>
                        <div className="text-3xl font-black text-rose-700">{(reportData.cancelledRevenue || 0).toFixed(2)} ₼</div>
                        <p className="text-[11px] text-emerald-600 font-bold mt-1">Kassa balansından tam çıxarılıb</p>
                      </div>
                    </div>

                    {/* Notice */}
                    <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-3">
                      <div className="p-1 rounded-lg bg-amber-200/60 text-amber-800 shrink-0">
                        <ShieldCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <strong>Müstəqil Audit Bölməsi:</strong> Bu bölmədə gün ərzində silinmiş və ya ləğv edilmiş əməliyyatlar audit və nəzarət məqsədilə saxlanılır. Bu əməliyyatlar gün sonu Z-hesabatın ümumi dövriyyəsinə, qazancına və kassa təhvil məbləğinə qətiyyən təsir etmir.
                      </div>
                    </div>

                    {/* Cancelled Transactions Table */}
                    <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
                      <div className="p-5 border-b border-gray-100 flex items-center justify-between">
                        <h4 className="text-base font-black text-gray-900 flex items-center gap-2">
                          <Ban className="w-5 h-5 text-rose-600" />
                          Ləğv Edilmiş Çeklər Siyahısı ({reportData.cancelledCount || 0})
                        </h4>
                        <span className="text-xs font-bold text-gray-400">
                          Cəmi: {(reportData.cancelledRevenue || 0).toFixed(2)} ₼
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="bg-rose-50/70 text-rose-900 border-b border-rose-100">
                              <th className="py-3 px-4 font-black">Ləğv Çek №</th>
                              <th className="py-3 px-4 font-black">Saat</th>
                              <th className="py-3 px-4 font-black">Məhsullar</th>
                              <th className="py-3 px-4 font-black">Ödəniş Üsulu</th>
                              <th className="py-3 px-4 font-black text-center">Say</th>
                              <th className="py-3 px-4 font-black text-right">Ləğv Məbləği</th>
                              <th className="py-3 px-4 font-black text-center">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {(!reportData.cancelledTransactions || reportData.cancelledTransactions.length === 0) ? (
                              <tr>
                                <td colSpan={7} className="py-12 text-center text-gray-400 font-bold">
                                  Bu gün üçün ləğv edilmiş heç bir əməliyyat yoxdur. Bütün satışlar uğurludur.
                                </td>
                              </tr>
                            ) : (
                              reportData.cancelledTransactions.map((t: any) => (
                                <tr key={t.id || t.receiptNumber} className="hover:bg-rose-50/30 transition-colors">
                                  <td className="py-3 px-4 font-black text-rose-600">{t.receiptNumber}</td>
                                  <td className="py-3 px-4 text-gray-500 font-medium">{t.time}</td>
                                  <td className="py-3 px-4 text-gray-800 font-medium max-w-xs truncate" title={t.itemsSummary}>
                                    {t.itemsSummary || '-'}
                                  </td>
                                  <td className="py-3 px-4 text-gray-600">{t.paymentMethod}</td>
                                  <td className="py-3 px-4 text-center font-bold text-gray-800">{t.itemsCount}</td>
                                  <td className="py-3 px-4 text-right font-black text-rose-600">
                                    {Number(t.total || 0).toFixed(2)} ₼
                                  </td>
                                  <td className="py-3 px-4 text-center">
                                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 uppercase">
                                      {t.status}
                                    </span>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 4: LIVE PRINT PREVIEW */}
                {activeTab === 'preview' && (
                  <div className="bg-white p-4 rounded-3xl border border-gray-100 shadow-sm flex flex-col items-center">
                    <div className="w-full flex items-center justify-between pb-3 border-b border-gray-100 mb-4">
                      <div className="flex items-center gap-2 text-xs font-bold text-gray-600">
                        <Eye className="w-4 h-4 text-blue-600" />
                        <span>
                          {reportMode === 'products_only' 
                            ? 'Önbaxış: Yalnız Satılan Məhsullar və Sayı (Qiymətsiz)' 
                            : 'Önbaxış: Ətraflı Maliyyə Hesabatı'}
                          {' • '}{printFormat === 'a4' ? 'A4 Sənəd' : '80mm Termal Çek'}
                        </span>
                      </div>
                      <button
                        onClick={handlePrint}
                        className="px-3.5 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 transition-all flex items-center gap-1.5 shadow-sm"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Bu Hesabatı Çap Et
                      </button>
                    </div>

                    <div className="w-full overflow-x-auto flex justify-center bg-gray-100/70 p-4 rounded-2xl border border-gray-200">
                      <iframe
                        srcDoc={generateDailySalesReportHTML(reportData, businessInfo, printFormat, activeOptions)}
                        className={`bg-white shadow-xl rounded-xl border border-gray-200 ${
                          printFormat === 'a4' ? 'w-[794px] h-[900px]' : 'w-[360px] h-[750px]'
                        }`}
                        title="Print Preview"
                      />
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Modal Footer Controls */}
          <div className="p-4 sm:p-5 bg-white border-t border-gray-100 shrink-0 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-xs text-gray-500 font-medium flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                {reportMode === 'products_only' 
                  ? 'Rejim: Yalnız satılmış məhsullar və onların sayı (Qiymətsiz anbar siyahısı)' 
                  : 'Rejim: Bütün kassa məbləğləri və dövriyyə ilə ətraflı maliyyə hesabatı'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto justify-end">
              {/* Excel Download */}
              <button
                onClick={handleDownloadExcel}
                disabled={loading || !reportData || isExportingExcel}
                className="px-4 py-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-bold transition-all flex items-center gap-2 disabled:opacity-50"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>{isExportingExcel ? 'Yüklənir...' : 'Excel (.xlsx)'}</span>
              </button>

              {/* PDF Download */}
              <button
                onClick={handleDownloadPDF}
                disabled={loading || !reportData || isExportingPDF}
                className="px-4 py-2.5 rounded-2xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-bold transition-all flex items-center gap-2 shadow-sm disabled:opacity-50"
              >
                <Download className="w-4 h-4 text-blue-600" />
                <span>{isExportingPDF ? 'Yüklənir...' : 'PDF Yüklə (.pdf)'}</span>
              </button>

              {/* Print / Save to PDF Primary CTA */}
              <button
                onClick={handlePrint}
                disabled={loading || !reportData}
                className={`px-6 py-2.5 rounded-2xl text-white text-xs font-black transition-all flex items-center gap-2 shadow-lg active:scale-95 disabled:opacity-50 ${
                  reportMode === 'products_only'
                    ? 'bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-700 hover:to-blue-700 shadow-sky-500/25'
                    : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 shadow-blue-500/25'
                }`}
              >
                <Printer className="w-4 h-4" />
                <span>
                  {reportMode === 'products_only' ? 'Siyahını Çap Et / PDF' : 'Hesabatı Çap Et / PDF'}
                </span>
              </button>
            </div>
          </div>

        </div>
      </div>

      {/* INDIVIDUAL SALE RECEIPT DETAIL MODAL */}
      {selectedReceipt && (() => {
        const noteInfo = parseReceiptNoteDetails(selectedReceipt.notes);
        return (
        <div 
          className="fixed inset-0 z-[100005] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setSelectedReceipt(null)}
        >
          <div 
            className="bg-white rounded-3xl shadow-2xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-100 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-6 py-4 bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-white/10 flex items-center justify-center backdrop-blur-sm border border-white/10">
                  <Receipt className="w-5 h-5 text-blue-300" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-base font-black tracking-tight">{selectedReceipt.receiptNumber}</span>
                    {selectedReceipt.saleRef && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] bg-blue-500/20 text-blue-200 border border-blue-400/30 font-bold">
                        {selectedReceipt.saleRef}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {selectedReceipt.dateTime || selectedReceipt.time}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedReceipt(null)}
                className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Meta Tags Bar */}
            <div className="px-6 py-3 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-500">Ödəniş:</span>
                <span className="px-2.5 py-0.5 rounded-full font-bold bg-blue-100 text-blue-800">
                  {selectedReceipt.paymentMethod}
                </span>
                {(selectedReceipt.creditBank || selectedReceipt.creditMonths) && (
                  <span className="px-2.5 py-0.5 rounded-full font-bold bg-indigo-100 text-indigo-800">
                    {[selectedReceipt.creditBank, selectedReceipt.creditMonths ? `${selectedReceipt.creditMonths} ay` : null].filter(Boolean).join(' · ')}
                  </span>
                )}
                <span className="px-2.5 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800">
                  Kanal: {selectedReceipt.channel || 'Mağaza'}
                </span>
              </div>
              {selectedReceipt.customerName && (
                <div className="text-xs text-slate-600">
                  <span className="text-slate-400">Müştəri: </span>
                  <span className="font-bold text-slate-800">{selectedReceipt.customerName}</span>
                  {selectedReceipt.customerPhone && <span className="text-slate-500"> ({selectedReceipt.customerPhone})</span>}
                </div>
              )}
            </div>

            {/* Items List */}
            <div className="p-6 overflow-y-auto flex-1 space-y-3">
              <div className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-2">
                Satılan Məhsullar ({selectedReceipt.itemsCount} ədəd)
              </div>

              <div className="divide-y divide-slate-100 border border-slate-100 rounded-2xl overflow-hidden">
                {(selectedReceipt.items || []).length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-400">
                    {selectedReceipt.itemsSummary || 'Məhsul detalları qeydə alınmayıb'}
                  </div>
                ) : (
                  (selectedReceipt.items || []).map((it: any, iIdx: number) => (
                    <div key={iIdx} className="p-3 bg-white hover:bg-slate-50/50 flex items-center justify-between gap-3 text-xs">
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-slate-900 truncate">{it.name}</div>
                        {it.barcode && it.barcode !== '-' && (
                          <div className="text-[10px] text-slate-400 font-mono mt-0.5">Barkod: {it.barcode}</div>
                        )}
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {it.quantity} {it.unit || 'ədəd'} × {Number(it.price || 0).toFixed(2)} ₼
                          {it.discount > 0 && (
                            <span className="text-rose-500 ml-1.5 font-bold">(Endirim: -{Number(it.discount).toFixed(2)} ₼)</span>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-black text-slate-900 text-sm">{Number(it.total || 0).toFixed(2)} ₼</div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Financial Summary */}
              <div className="bg-slate-50 rounded-2xl p-4 space-y-2 border border-slate-100 text-xs mt-4">
                <div className="flex justify-between text-slate-500">
                  <span>Cəmi məbləğ:</span>
                  <span className="font-semibold text-slate-800">
                    {(Number(selectedReceipt.total || 0) + Number(selectedReceipt.discount || 0)).toFixed(2)} ₼
                  </span>
                </div>
                {selectedReceipt.discount > 0 && (
                  <div className="flex justify-between text-rose-600 font-bold">
                    <span>Tətbiq edilən endirim:</span>
                    <span>-{Number(selectedReceipt.discount).toFixed(2)} ₼</span>
                  </div>
                )}
                <div className="pt-2 border-t border-slate-200 flex justify-between items-center text-sm">
                  <span className="font-black text-slate-900">Yekun Ödəniş:</span>
                  <span className="font-black text-emerald-600 text-base">{Number(selectedReceipt.total || 0).toFixed(2)} ₼</span>
                </div>

                {selectedReceipt.advanceAmount && (
                  <div className="pt-2 border-t border-slate-200 text-amber-800 text-[11px]">
                    Beh / Avans: <strong>{Number(selectedReceipt.advanceAmount).toFixed(2)} ₼</strong>
                    {selectedReceipt.advanceRecipient && <span> (Qəbul edən: {selectedReceipt.advanceRecipient})</span>}
                  </div>
                )}

                {noteInfo.isExchanged && (
                  <div className="pt-2.5 border-t border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 text-[10px] font-black uppercase tracking-wider">
                        Dəyişdirmə / Обмен
                      </span>
                      {noteInfo.eventDate && (
                        <span className="text-[10px] font-semibold text-slate-400">{noteInfo.eventDate}</span>
                      )}
                    </div>
                    <div className="bg-white rounded-xl border border-blue-100 p-2.5 space-y-1 text-[11px]">
                      {noteInfo.oldProduct && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400 shrink-0">Qaytarılan:</span>
                          <span className="font-bold text-rose-700 text-right">
                            {noteInfo.oldProduct.replace(/\s*\([^)]*\)\s*$/, '')}
                            {noteInfo.oldQty ? ` (${noteInfo.oldQty} əd` : ''}
                            {noteInfo.oldAmount ? `${noteInfo.oldQty ? ' · ' : ' ('}${noteInfo.oldAmount})` : (noteInfo.oldQty ? ')' : '')}
                          </span>
                        </div>
                      )}
                      {noteInfo.newProduct && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400 shrink-0">Əvəzinə:</span>
                          <span className="font-bold text-emerald-700 text-right">{noteInfo.newProduct}</span>
                        </div>
                      )}
                      {noteInfo.diffText && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400 shrink-0">Fərq:</span>
                          <span className="font-black text-slate-800 text-right">{noteInfo.diffText}</span>
                        </div>
                      )}
                      {noteInfo.reason && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400 shrink-0">Səbəb:</span>
                          <span className="font-medium text-slate-700 text-right">{noteInfo.reason}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {!noteInfo.isExchanged && noteInfo.isRefunded && (
                  <div className="pt-2.5 border-t border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[10px] font-black uppercase tracking-wider">
                        Qaytarılma / Возврат
                      </span>
                      {noteInfo.eventDate && (
                        <span className="text-[10px] font-semibold text-slate-400">{noteInfo.eventDate}</span>
                      )}
                    </div>
                    <div className="bg-white rounded-xl border border-rose-100 p-2.5 space-y-1 text-[11px]">
                      {noteInfo.refundSummary && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400 shrink-0">Qaytarılıb:</span>
                          <span className="font-bold text-rose-700 text-right">{noteInfo.refundSummary}</span>
                        </div>
                      )}
                      {noteInfo.refundMethod && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400 shrink-0">Üsul:</span>
                          <span className="font-bold text-slate-800 text-right">{noteInfo.refundMethod}</span>
                        </div>
                      )}
                      {noteInfo.reason && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400 shrink-0">Səbəb:</span>
                          <span className="font-medium text-slate-700 text-right">{noteInfo.reason}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {noteInfo.cleanComment && (
                  <div className="pt-2 border-t border-slate-200 text-slate-600 text-[11px]">
                    <span className="font-bold text-slate-500">Qeyd: </span>
                    <span>{noteInfo.cleanComment}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Footer Actions */}
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2 shrink-0">
              <button
                onClick={() => {
                  navigator.clipboard.writeText(
                    `Çek: ${selectedReceipt.receiptNumber}\nTarix: ${selectedReceipt.dateTime || selectedReceipt.time}\nMəbləğ: ${Number(selectedReceipt.total).toFixed(2)} ₼\nÖdəniş: ${selectedReceipt.paymentMethod}\nMəhsullar:\n` +
                    (selectedReceipt.items || []).map((it: any) => `- ${it.name} (${it.quantity} x ${it.price} = ${it.total} ₼)`).join('\n')
                  );
                  toast.success('Çek məlumatları kopyalandı');
                }}
                className="px-4 py-2 bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 shadow-sm"
              >
                <Copy className="w-3.5 h-3.5" />
                Kopyala
              </button>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    printThermalReceipt57mm({
                      receiptNumber: selectedReceipt.receiptNumber,
                      date: selectedReceipt.dateTime || new Date(),
                      customerName: selectedReceipt.customerName || '',
                      customerPhone: selectedReceipt.customerPhone || '',
                      paymentMethod: selectedReceipt.paymentMethod || 'Nağd',
                      items: (selectedReceipt.items || []).map((it: any) => ({
                        name: it.name,
                        barcode: it.barcode,
                        quantity: it.quantity,
                        price: it.price,
                        total: it.total,
                        discount: it.discount
                      })),
                      subtotal: Number(selectedReceipt.total || 0) + Number(selectedReceipt.discount || 0),
                      discountAmount: Number(selectedReceipt.discount || 0),
                      total: Number(selectedReceipt.total || 0),
                      notes: noteInfo.cleanComment || '',
                      paperWidth: '80mm'
                    });
                  }}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-blue-500/20 flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Çap Et (80mm)
                </button>
                <button
                  onClick={() => setSelectedReceipt(null)}
                  className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-bold transition-colors"
                >
                  Bağla
                </button>
              </div>
            </div>
          </div>
        </div>
        );
      })()}
    </ModalPortal>
  );
};

export default DailySalesReportModal;
