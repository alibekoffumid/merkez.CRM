import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  TextInput,
  Alert,
  Switch,
  Platform,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  X,
  Receipt,
  ClipboardList,
  TrendingUp,
  Package,
  Ban,
  Calendar,
  RefreshCw,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Search,
  Eye,
  Clock,
  FileSpreadsheet,
  FileText,
  Printer,
  CheckCircle2,
  Check,
  Building2,
  ShieldCheck,
} from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { getActiveUserId } from '../services/productService';
import { getLocalDateStr, openingCashService } from '../services/openingCashService';
import { DateRangePickerModal } from './DateRangePickerModal';
import { OpeningCashModal } from './OpeningCashModal';
import { ZReportSkeleton } from './SkeletonLoader';
import {
  exportDailyZReportXlsx,
  fetchMobileDailyZReportData,
  MobileDailyZReportData,
  printDailyZReportPdfOrA4,
  printDailyZReportThermal80mm,
  ReportSectionOptions,
  ZReportBusinessInfo,
  ZReportTransaction,
} from '../services/dailyZReportService';

interface DailySalesReportModalProps {
  visible: boolean;
  onClose: () => void;
  warehouseId?: string | null;
  warehouseName?: string;
  warehouseAddress?: string;
  initialDate?: string;
}

type ZReportTab = 'summary' | 'products' | 'transactions' | 'cancelled';

function getYesterdayStr(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const DailySalesReportModal: React.FC<DailySalesReportModalProps> = ({
  visible,
  onClose,
  warehouseId,
  warehouseName,
  warehouseAddress,
  initialDate,
}) => {
  const insets = useSafeAreaInsets();
  const topInset = Math.max(insets.top, Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 0);
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 14 : 0);

  const { profile, currentStaff, permissions } = useAuth();
  const canViewDailyZReport = Boolean(permissions?.canViewDailyZReport);
  const canSeeCostPrices = Boolean(permissions?.canViewCostPrices);
  const canEditOpeningCash = Boolean(permissions?.canAccessCashbox || permissions?.isOwnerOrAdmin);

  const [dateRange, setDateRange] = useState<{ startDate: string; endDate: string }>({
    startDate: initialDate || getLocalDateStr(),
    endDate: initialDate || getLocalDateStr(),
  });
  const selectedDate = dateRange.startDate;
  const isSingleDay = dateRange.startDate === dateRange.endDate;
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [tabDropdownVisible, setTabDropdownVisible] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reportData, setReportData] = useState<MobileDailyZReportData | null>(null);
  const [activeTab, setActiveTab] = useState<ZReportTab>('summary');
  const [reportMode, setReportMode] = useState<'detailed' | 'products_only'>('detailed');
  const [printFormat, setPrintFormat] = useState<'a4' | 'thermal'>('a4');
  const [showSettings, setShowSettings] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedReceipt, setSelectedReceipt] = useState<ZReportTransaction | null>(null);
  const [openingCashModalVisible, setOpeningCashModalVisible] = useState(false);
  const [exportingType, setExportingType] = useState<'xlsx' | 'pdf' | 'thermal' | null>(null);

  const [customSections, setCustomSections] = useState<Omit<ReportSectionOptions, 'mode'>>({
    showPrices: true,
    showFinancialSummary: true,
    showPaymentBreakdown: true,
    showReceipts: true,
    showProfit: canSeeCostPrices,
    showBarcodes: true,
    showCategories: true,
    showSignatures: true,
    showNotesColumn: true,
  });

  useEffect(() => {
    setCustomSections((prev) => ({
      ...prev,
      showProfit: canSeeCostPrices ? prev.showProfit : false,
    }));
  }, [canSeeCostPrices]);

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
        showNotesColumn: true,
      });
      if (activeTab === 'summary' || activeTab === 'transactions') {
        setActiveTab('products');
      }
    } else {
      setCustomSections({
        showPrices: true,
        showFinancialSummary: true,
        showPaymentBreakdown: true,
        showReceipts: true,
        showProfit: canSeeCostPrices,
        showBarcodes: true,
        showCategories: true,
        showSignatures: true,
        showNotesColumn: true,
      });
    }
  };

  const toggleSection = (key: keyof Omit<ReportSectionOptions, 'mode'>) => {
    if (key === 'showProfit' && !canSeeCostPrices) return;
    setCustomSections((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!next.showPrices && !next.showFinancialSummary && !next.showReceipts) {
        setReportMode('products_only');
      } else if (next.showPrices) {
        setReportMode('detailed');
      }
      return next;
    });
  };

  const activeOptions: ReportSectionOptions = useMemo(
    () => ({
      mode: reportMode,
      ...customSections,
      showProfit: canSeeCostPrices && customSections.showProfit,
    }),
    [reportMode, customSections, canSeeCostPrices]
  );

  const businessInfo: ZReportBusinessInfo = useMemo(() => {
    const whName = warehouseName || reportData?.warehouseName || 'DÜKKAN - ƏHMƏDLİ';
    const cashier =
      (currentStaff && currentStaff !== 'owner' ? currentStaff.name : '') ||
      profile?.full_name ||
      'Məsul Şəxs';
    return {
      businessName: whName,
      warehouseName: whName,
      address: warehouseAddress || reportData?.warehouseAddress || '',
      cashierName: cashier,
    };
  }, [warehouseName, warehouseAddress, reportData, currentStaff, profile]);

  const loadReport = useCallback(async () => {
    if (!visible || !canViewDailyZReport) return;
    setLoading(true);
    try {
      const userId = await getActiveUserId();
      const targetWh = warehouseId && warehouseId !== 'ALL' ? warehouseId : null;
      const data = await fetchMobileDailyZReportData({
        userId,
        dateStr: dateRange.startDate,
        endDateStr: dateRange.endDate,
        warehouseId: targetWh,
        canViewCostPrices: canSeeCostPrices,
      });
      setReportData(data);
    } catch (err: any) {
      Alert.alert('Xəta', err?.message || 'Günlük hesabat yüklənə bilmədi');
    } finally {
      setLoading(false);
    }
  }, [visible, canViewDailyZReport, warehouseId, dateRange.startDate, dateRange.endDate, canSeeCostPrices]);

  useEffect(() => {
    if (visible && canViewDailyZReport) {
      loadReport();
    }
  }, [visible, canViewDailyZReport, loadReport]);

  const filteredProducts = useMemo(() => {
    if (!reportData?.products) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return reportData.products;
    return reportData.products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        (p.category && p.category.toLowerCase().includes(q))
    );
  }, [reportData?.products, searchQuery]);

  const tabOptions = useMemo(() => {
    const items: Array<{
      key: ZReportTab;
      label: string;
      subtitle: string;
      count: number | null;
      isDanger?: boolean;
    }> = [];

    if (reportMode === 'detailed') {
      items.push({
        key: 'summary',
        label: 'Maliyyə Xülasəsi',
        subtitle: 'Dövriyyə, kassa və ödəniş bölgüsü',
        count: null,
      });
    }

    items.push({
      key: 'products',
      label: 'Satılan Məhsullar',
      subtitle: 'Məhsul siyahısı və ədəd sayı',
      count: reportData?.products?.length || 0,
    });

    if (reportMode === 'detailed') {
      items.push({
        key: 'transactions',
        label: 'Çeklərin Reyestri',
        subtitle: 'Bütün satış çekləri və detalları',
        count: reportData?.transactions?.length || 0,
      });
    }

    items.push({
      key: 'cancelled',
      label: 'Ləğv Edilmişlər',
      subtitle: 'Ləğv və qaytarılma auditi',
      count: reportData?.cancelledCount || 0,
      isDanger: true,
    });

    return items;
  }, [reportMode, reportData]);

  const activeTabMeta = useMemo(
    () => tabOptions.find((t) => t.key === activeTab) || tabOptions[0],
    [tabOptions, activeTab]
  );

  if (!visible || !canViewDailyZReport) return null;

  const todayStr = getLocalDateStr();
  const yesterdayStr = getYesterdayStr();
  const fmtDot = (s: string) => {
    const [yy, mm, dd] = (s || '').split('-');
    return yy && mm && dd ? `${dd}.${mm}.${yy}` : s;
  };
  const displayDateStr = isSingleDay
    ? fmtDot(dateRange.startDate)
    : `${fmtDot(dateRange.startDate)} - ${fmtDot(dateRange.endDate)}`;

  const handleExportExcel = async () => {
    if (!reportData) return;
    try {
      setExportingType('xlsx');
      await exportDailyZReportXlsx(reportData, businessInfo, activeOptions);
    } catch (err: any) {
      Alert.alert('Excel Xətası', err?.message || 'Excel faylı yaradılmadı');
    } finally {
      setExportingType(null);
    }
  };

  const handleExportPdf = async () => {
    if (!reportData) return;
    try {
      setExportingType('pdf');
      await printDailyZReportPdfOrA4(reportData, businessInfo, printFormat, activeOptions);
    } catch (err: any) {
      Alert.alert('PDF / Çap Xətası', err?.message || 'PDF hazırlanmadı');
    } finally {
      setExportingType(null);
    }
  };

  const handlePrintThermal = async () => {
    if (!reportData) return;
    try {
      setExportingType('thermal');
      await printDailyZReportThermal80mm(reportData, businessInfo, activeOptions);
      Alert.alert('Uğurlu', '80mm Z-Hesabat printerə göndərildi');
    } catch (err: any) {
      Alert.alert('Printer Xətası', err?.message || '80mm printerə qoşulmaq olmadı');
    } finally {
      setExportingType(null);
    }
  };

  const renderTabIcon = (key: ZReportTab, color: string, size = 16) => {
    switch (key) {
      case 'summary':
        return <TrendingUp size={size} color={color} />;
      case 'products':
        return <Package size={size} color={color} />;
      case 'transactions':
        return <Receipt size={size} color={color} />;
      case 'cancelled':
        return <Ban size={size} color={color} />;
    }
  };

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        {visible && <StatusBar barStyle="light-content" backgroundColor="#0F172A" />}
        {/* Dark Indigo Header matching Web DailySalesReportModal */}
        <View style={[styles.header, { paddingTop: topInset + 10 }]}>
          <View style={styles.headerTopRow}>
            <View style={styles.headerTitleGroup}>
              <View style={styles.headerIconBox}>
                {reportMode === 'products_only' ? (
                  <ClipboardList size={21} color="#38BDF8" />
                ) : (
                  <Receipt size={21} color="#60A5FA" />
                )}
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.titleBadgeRow}>
                  <Text style={styles.headerTitle} numberOfLines={1}>
                    {reportMode === 'products_only' ? 'Satılan Məhsullar' : 'Gün Sonu Satış Hesabatı'}
                  </Text>
                  <View style={styles.zBadge}>
                    <Text style={styles.zBadgeText}>
                      {reportMode === 'products_only' ? 'Anbar' : 'Z-Hesabat'}
                    </Text>
                  </View>
                </View>
                <View style={styles.branchLine}>
                  <Building2 size={12} color="#60A5FA" />
                  <Text style={styles.branchText} numberOfLines={1}>
                    {businessInfo.businessName}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.headerRightBtns}>
              <TouchableOpacity style={styles.iconBtn} onPress={loadReport} disabled={loading} activeOpacity={0.75}>
                <RefreshCw size={18} color="#E2E8F0" />
              </TouchableOpacity>
              <TouchableOpacity style={[styles.iconBtn, styles.closeIconBtn]} onPress={onClose} activeOpacity={0.75}>
                <X size={20} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>

          {/* Date Selector Row */}
          <View style={styles.dateRow}>
            <TouchableOpacity
              style={[styles.datePill, isSingleDay && dateRange.startDate === todayStr && styles.datePillActive]}
              onPress={() => setDateRange({ startDate: todayStr, endDate: todayStr })}
              activeOpacity={0.8}
            >
              <Text style={[styles.datePillText, isSingleDay && dateRange.startDate === todayStr && styles.datePillTextActive]}>
                Bugün
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.datePill, isSingleDay && dateRange.startDate === yesterdayStr && styles.datePillActive]}
              onPress={() => setDateRange({ startDate: yesterdayStr, endDate: yesterdayStr })}
              activeOpacity={0.8}
            >
              <Text style={[styles.datePillText, isSingleDay && dateRange.startDate === yesterdayStr && styles.datePillTextActive]}>
                Dünən
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.datePill,
                styles.calendarPill,
                !(isSingleDay && (dateRange.startDate === todayStr || dateRange.startDate === yesterdayStr)) && styles.datePillActive,
              ]}
              onPress={() => setCalendarVisible(true)}
              activeOpacity={0.8}
            >
              <Calendar size={14} color="#93C5FD" />
              <Text style={styles.calendarPillText} numberOfLines={1}>{displayDateStr}</Text>
            </TouchableOpacity>
          </View>

          {/* 2 Variant Selector */}
          <View style={styles.variantRow}>
            <TouchableOpacity
              style={[styles.variantBtn, reportMode === 'products_only' && styles.variantBtnActiveSky]}
              onPress={() => handleModeChange('products_only')}
              activeOpacity={0.85}
            >
              <Text style={[styles.variantTitle, reportMode === 'products_only' && styles.variantTitleActive]} numberOfLines={1}>
                Variant 1: Yalnız Məhsullar
              </Text>
              <Text style={styles.variantSub} numberOfLines={1}>
                Anbar sayımı (qiymətsiz)
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.variantBtn, reportMode === 'detailed' && styles.variantBtnActiveBlue]}
              onPress={() => handleModeChange('detailed')}
              activeOpacity={0.85}
            >
              <Text style={[styles.variantTitle, reportMode === 'detailed' && styles.variantTitleActive]} numberOfLines={1}>
                Variant 2: Tam Z-Hesabat
              </Text>
              <Text style={styles.variantSub} numberOfLines={1}>
                {canSeeCostPrices ? 'Dövriyyə, kassa, qazanc' : 'Dövriyyə, kassa, çeklər'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Section Dropdown Trigger + Format Row */}
          <TouchableOpacity
            style={[
              styles.dropdownTriggerBtn,
              activeTab === 'cancelled' && styles.dropdownTriggerBtnDanger,
            ]}
            onPress={() => setTabDropdownVisible(true)}
            activeOpacity={0.82}
          >
            <View style={styles.dropdownTriggerLeft}>
              <View
                style={[
                  styles.dropdownIconBox,
                  activeTab === 'cancelled' && styles.dropdownIconBoxDanger,
                ]}
              >
                {renderTabIcon(
                  activeTabMeta.key,
                  activeTab === 'cancelled' ? '#FDA4AF' : '#60A5FA',
                  17
                )}
              </View>
              <Text style={styles.dropdownTriggerText} numberOfLines={1}>
                {activeTabMeta.label}
              </Text>
              {activeTabMeta.count !== null && (
                <View
                  style={[
                    styles.dropdownCountBadge,
                    activeTab === 'cancelled' && styles.dropdownCountBadgeDanger,
                  ]}
                >
                  <Text style={styles.dropdownCountText}>{activeTabMeta.count}</Text>
                </View>
              )}
            </View>
            <View style={styles.dropdownChevronWrap}>
              <ChevronDown size={18} color="#93C5FD" />
            </View>
          </TouchableOpacity>

          {/* Sections & Format Row */}
          <View style={styles.toolsRow}>
            <TouchableOpacity
              style={[styles.settingsToggleBtn, showSettings && styles.settingsToggleBtnActive]}
              onPress={() => setShowSettings((v) => !v)}
              activeOpacity={0.8}
            >
              <SlidersHorizontal size={15} color="#60A5FA" />
              <Text style={styles.settingsToggleText}>Bölmələri Seçin</Text>
              {showSettings ? <ChevronUp size={15} color="#94A3B8" /> : <ChevronDown size={15} color="#94A3B8" />}
            </TouchableOpacity>

            <View style={styles.formatSwitchBox}>
              <TouchableOpacity
                style={[styles.formatBtn, printFormat === 'a4' && styles.formatBtnActive]}
                onPress={() => setPrintFormat('a4')}
                activeOpacity={0.8}
              >
                <Text style={[styles.formatBtnText, printFormat === 'a4' && styles.formatBtnTextActive]}>A4</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.formatBtn, printFormat === 'thermal' && styles.formatBtnActive]}
                onPress={() => setPrintFormat('thermal')}
                activeOpacity={0.8}
              >
                <Text style={[styles.formatBtnText, printFormat === 'thermal' && styles.formatBtnTextActive]}>
                  80mm Çek
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Expandable Sections Options Drawer */}
          {showSettings && (
            <View style={styles.settingsDrawer}>
              {(
                [
                  ['showPrices', 'Qiymətlər və Məbləğlər'],
                  ['showFinancialSummary', 'Maliyyə Xülasəsi'],
                  ['showPaymentBreakdown', 'Nağd / Kart Bölgüsü'],
                  ['showReceipts', 'Çeklərin Reyestri'],
                  ...(canSeeCostPrices ? [['showProfit', 'Maya Dəyəri və Qazanc']] : []),
                  ['showBarcodes', 'Barkodlar'],
                  ['showCategories', 'Kateqoriyalar'],
                ] as Array<[keyof Omit<ReportSectionOptions, 'mode'>, string]>
              ).map(([key, label]) => (
                <View key={key} style={styles.settingRow}>
                  <Text style={styles.settingLabel}>{label}</Text>
                  <Switch
                    value={Boolean(customSections[key])}
                    onValueChange={() => toggleSection(key)}
                    trackColor={{ false: '#334155', true: '#2563EB' }}
                    thumbColor="#fff"
                  />
                </View>
              ))}
            </View>
          )}
        </View>

        {/* Body Content */}
        {loading || !reportData ? (
          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            <ZReportSkeleton />
          </ScrollView>
        ) : (
          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
            {/* Metadata Info Strip */}
            <View style={styles.metaStrip}>
              <View style={styles.metaItem}>
                <Text style={styles.metaLabel}>HESABAT TARİXİ</Text>
                <Text style={styles.metaVal}>{reportData.formattedDate}</Text>
              </View>
              <View style={styles.metaItem}>
                <Text style={styles.metaLabel}>İŞ SAATLARI</Text>
                <Text style={styles.metaVal}>{reportData.shiftStartTime} — {reportData.shiftEndTime}</Text>
              </View>
              <View style={styles.metaItem}>
                <Text style={styles.metaLabel}>MƏSUL ŞƏXS</Text>
                <Text style={styles.metaVal} numberOfLines={1}>{businessInfo.cashierName}</Text>
              </View>
            </View>

            {/* TAB 1: SUMMARY */}
            {activeTab === 'summary' && reportMode === 'detailed' && (
              <View style={{ gap: 12 }}>
                {/* Primary KPI Cards */}
                <View style={styles.kpiRow}>
                  <View style={[styles.kpiCard, { borderColor: '#BBF7D0', backgroundColor: '#F0FDF4' }]}>
                    <Text style={[styles.kpiLbl, { color: '#15803D' }]}>CƏMİ DÖVRİYYƏ</Text>
                    <Text style={[styles.kpiNum, { color: '#166534' }]}>{reportData.totalRevenue.toFixed(2)} ₼</Text>
                    <Text style={styles.kpiSub}>{reportData.salesCount} çek • {reportData.totalItemsCount} əd</Text>
                  </View>
                  <View style={[styles.kpiCard, { borderColor: '#DBEAFE', backgroundColor: '#EFF6FF' }]}>
                    <Text style={[styles.kpiLbl, { color: '#1D4ED8' }]}>ORTA ÇEK & ENDİRİM</Text>
                    <Text style={[styles.kpiNum, { color: '#1E3A8A' }]}>{reportData.averageTicket.toFixed(2)} ₼</Text>
                    <Text style={styles.kpiSub}>Endirim: −{reportData.totalDiscounts.toFixed(2)} ₼</Text>
                  </View>
                </View>

                {/* Cashbox Balance Card */}
                <View style={styles.cashboxCard}>
                  <View style={styles.cashboxHeader}>
                    <Text style={styles.cashboxTitle}>Nağd Kassa Balansı (Gün Sonu)</Text>
                    {canEditOpeningCash && warehouseId && warehouseId !== 'ALL' && (
                      <TouchableOpacity
                        style={styles.openingBtn}
                        onPress={() => setOpeningCashModalVisible(true)}
                      >
                        <Text style={styles.openingBtnText}>
                          {reportData.openingCashSet ? 'Düzəlt' : '+ Açılış daxil et'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {reportData.openingCashUpdatedBy ? (
                    <Text style={styles.openingByText}>Qeyd edən: {reportData.openingCashUpdatedBy}</Text>
                  ) : null}

                  <View style={styles.cashGrid}>
                    <View style={styles.cashMini}>
                      <Text style={styles.cashMiniLbl}>SƏHƏR AÇILIŞ</Text>
                      <Text style={styles.cashMiniVal}>{reportData.openingCash.toFixed(2)} ₼</Text>
                    </View>
                    <View style={styles.cashMini}>
                      <Text style={[styles.cashMiniLbl, { color: '#059669' }]}>+ NAĞD DAXİLOLMA</Text>
                      <Text style={[styles.cashMiniVal, { color: '#059669' }]}>
                        +{(reportData.totalCash + reportData.cashRentalFee).toFixed(2)} ₼
                      </Text>
                    </View>
                    <View style={styles.cashMini}>
                      <Text style={[styles.cashMiniLbl, { color: '#E11D48' }]}>− QAYTARIŞ</Text>
                      <Text style={[styles.cashMiniVal, { color: '#E11D48' }]}>
                        −{reportData.cashDeductionsTotal.toFixed(2)} ₼
                      </Text>
                    </View>
                    <View style={[styles.cashMini, styles.cashMiniFinal]}>
                      <Text style={[styles.cashMiniLbl, { color: '#D1FAE5' }]}>= KASSADA NAĞD</Text>
                      <Text style={[styles.cashMiniVal, { color: '#FFFFFF', fontSize: 16 }]}>
                        {reportData.netCashInHand.toFixed(2)} ₼
                      </Text>
                    </View>
                  </View>
                </View>

                {/* Cost & Profit Section — STRICTLY gated by canSeeCostPrices */}
                {canSeeCostPrices && activeOptions.showProfit && reportData.totalCostPrice !== null && (
                  <View style={styles.profitCard}>
                    <Text style={styles.profitBadge}>MƏNFƏƏT GÖSTƏRİCİLƏRİ</Text>
                    <Text style={styles.profitBig}>
                      Təxmini Xalis Qazanc: {(reportData.grossProfit || 0).toFixed(2)} ₼
                    </Text>
                    <View style={styles.profitSubRow}>
                      <Text style={styles.profitSubItem}>Ümumi Maya: {(reportData.totalCostPrice || 0).toFixed(2)} ₼</Text>
                      <Text style={styles.profitSubItem}>Xalis Marja: {reportData.marginPercent ?? 0}%</Text>
                    </View>
                  </View>
                )}

                {/* Payment Breakdown Card */}
                {activeOptions.showPaymentBreakdown && (
                  <View style={styles.sectionCard}>
                    <View style={styles.sectionHeader}>
                      <Text style={styles.sectionTitle}>Ödəniş Metodları Üzrə Bölgü</Text>
                      <Text style={styles.sectionRight}>{reportData.totalRevenue.toFixed(2)} ₼</Text>
                    </View>

                    {(
                      [
                        ['1. Nağd', reportData.totalCash, '#10B981'],
                        ['2. Kart / Terminal', reportData.totalCard, '#7C3AED'],
                        ['3. Kredit', reportData.totalCredit, '#3B82F6'],
                        ['4. Nisyə (Borc)', reportData.totalDebt, '#F59E0B'],
                        ['5. Beh (Avans)', reportData.totalDeposit, '#14B8A6'],
                        ['6. Digər xərclər', reportData.totalExpense, '#F97316'],
                        ...(reportData.totalRentalFee > 0
                          ? [['İcarə Haqqı (Nağd+Kart)', reportData.totalRentalFee, '#0D9488']]
                          : []),
                      ] as Array<[string, number, string]>
                    ).map(([label, val, color]) => (
                      <View key={label} style={styles.payLine}>
                        <View style={styles.payLeft}>
                          <View style={[styles.payDot, { backgroundColor: color }]} />
                          <Text style={styles.payLabel}>{label}</Text>
                        </View>
                        <Text style={styles.payAmount}>{Number(val || 0).toFixed(2)} ₼</Text>
                      </View>
                    ))}

                    <View style={styles.mathCheckRow}>
                      <CheckCircle2 size={14} color="#059669" />
                      <Text style={styles.mathCheckText}>
                        Dövriyyə Cəmi: {(reportData.totalCash + reportData.totalCard + reportData.totalCredit + reportData.totalDebt + reportData.totalDeposit + reportData.totalExpense).toFixed(2)} ₼
                      </Text>
                    </View>
                  </View>
                )}
              </View>
            )}

            {/* TAB 2: SOLD PRODUCTS */}
            {activeTab === 'products' && (
              <View style={{ gap: 10 }}>
                <View style={styles.searchWrap}>
                  <Search size={15} color="#94A3B8" />
                  <TextInput
                    style={styles.searchInput}
                    placeholder="Məhsul adı, barkod və ya kateqoriya..."
                    placeholderTextColor="#94A3B8"
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                  />
                  {searchQuery ? (
                    <TouchableOpacity onPress={() => setSearchQuery('')}>
                      <X size={15} color="#94A3B8" />
                    </TouchableOpacity>
                  ) : null}
                </View>

                {filteredProducts.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyText}>Bu tarixdə satılan məhsul tapılmadı.</Text>
                  </View>
                ) : (
                  filteredProducts.map((p, idx) => (
                    <View key={p.id || idx} style={styles.rowCard}>
                      <View style={styles.rowCardTop}>
                        <Text style={styles.rowNum}>#{idx + 1}</Text>
                        <Text style={styles.rowName} numberOfLines={2}>{p.name}</Text>
                        <Text style={styles.rowQty}>{p.quantity} {p.unit}</Text>
                      </View>
                      <View style={styles.rowCardMeta}>
                        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', flex: 1 }}>
                          {activeOptions.showBarcodes && p.barcode && p.barcode !== '-' && (
                            <Text style={styles.metaBadge}>{p.barcode}</Text>
                          )}
                          {activeOptions.showCategories && (
                            <Text style={styles.catBadge}>{p.category}</Text>
                          )}
                        </View>
                        {activeOptions.showPrices && (
                          <Text style={styles.rowPrice}>{p.totalRevenue.toFixed(2)} ₼</Text>
                        )}
                      </View>
                    </View>
                  ))
                )}
              </View>
            )}

            {/* TAB 3: TRANSACTIONS / RECEIPTS REGISTRY */}
            {activeTab === 'transactions' && reportMode === 'detailed' && (
              <View style={{ gap: 10 }}>
                {reportData.transactions.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyText}>Bu gün heç bir çek qeydə alınmayıb.</Text>
                  </View>
                ) : (
                  reportData.transactions.map((tx) => (
                    <TouchableOpacity
                      key={tx.id}
                      style={styles.rowCard}
                      activeOpacity={0.75}
                      onPress={() => setSelectedReceipt(tx)}
                    >
                      <View style={styles.txHeader}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <Text style={styles.txNum}>{tx.receiptNumber}</Text>
                          <View style={styles.timeRow}>
                            <Clock size={12} color="#64748B" />
                            <Text style={styles.txTime}>{tx.time}</Text>
                          </View>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <Text style={styles.txTotal}>{tx.total.toFixed(2)} ₼</Text>
                          <View style={styles.viewChip}>
                            <Eye size={12} color="#2563EB" />
                            <Text style={styles.viewChipText}>Bax</Text>
                          </View>
                        </View>
                      </View>

                      <Text style={styles.txItems} numberOfLines={2}>
                        {tx.itemsSummary || '-'}
                      </Text>

                      <View style={styles.txBadgesRow}>
                        <Text style={styles.payChip}>{tx.paymentMethod}</Text>
                        {(tx.creditBank || tx.creditMonths) && (
                          <Text style={styles.bankChip}>
                            {[tx.creditBank, tx.creditMonths ? `${tx.creditMonths} ay` : null].filter(Boolean).join(' · ')}
                          </Text>
                        )}
                        <Text style={styles.chanChip}>Kanal: {tx.channel || 'Mağaza'}</Text>
                        <Text style={styles.qtySmallChip}>{tx.itemsCount} əd</Text>
                        {tx.discount > 0 && (
                          <Text style={styles.discChip}>−{tx.discount.toFixed(2)} ₼</Text>
                        )}
                      </View>
                    </TouchableOpacity>
                  ))
                )}
              </View>
            )}

            {/* TAB 4: CANCELLED AUDIT */}
            {activeTab === 'cancelled' && (
              <View style={{ gap: 10 }}>
                <View style={styles.auditBanner}>
                  <ShieldCheck size={16} color="#92400E" />
                  <Text style={styles.auditBannerText}>
                    Müstəqil Audit: Ləğv edilmiş əməliyyatlar ({reportData.cancelledCount} çek / {reportData.cancelledRevenue.toFixed(2)} ₼) ümumi dövriyyəyə və kassaya təsir etmir.
                  </Text>
                </View>

                {reportData.cancelledTransactions.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyText}>Bu gün ləğv edilmiş əməliyyat yoxdur.</Text>
                  </View>
                ) : (
                  reportData.cancelledTransactions.map((c) => (
                    <View key={c.id} style={[styles.rowCard, { borderColor: '#FECDD3' }]}>
                      <View style={styles.txHeader}>
                        <Text style={[styles.txNum, { color: '#E11D48' }]}>{c.receiptNumber}</Text>
                        <Text style={styles.txTime}>{c.time}</Text>
                        <Text style={[styles.txTotal, { color: '#E11D48' }]}>{c.total.toFixed(2)} ₼</Text>
                      </View>
                      <Text style={styles.txItems} numberOfLines={2}>{c.itemsSummary}</Text>
                      <Text style={styles.payChip}>{c.paymentMethod} • {c.status}</Text>
                    </View>
                  ))
                )}
              </View>
            )}
          </ScrollView>
        )}

        {/* Sticky Bottom Action Footer */}
        <View style={[styles.footer, { paddingBottom: bottomInset + 12 }]}>
          <TouchableOpacity
            style={[styles.actionBtn, styles.excelBtn]}
            onPress={handleExportExcel}
            disabled={!reportData || loading || exportingType !== null}
            activeOpacity={0.8}
          >
            {exportingType === 'xlsx' ? (
              <ActivityIndicator size="small" color="#15803D" />
            ) : (
              <FileSpreadsheet size={18} color="#15803D" />
            )}
            <Text style={styles.excelBtnText}>Excel</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionBtn, styles.pdfBtn]}
            onPress={handleExportPdf}
            disabled={!reportData || loading || exportingType !== null}
            activeOpacity={0.8}
          >
            {exportingType === 'pdf' ? (
              <ActivityIndicator size="small" color="#1D4ED8" />
            ) : (
              <FileText size={18} color="#1D4ED8" />
            )}
            <Text style={styles.pdfBtnText}>PDF / A4</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionBtn, styles.printBtn]}
            onPress={handlePrintThermal}
            disabled={!reportData || loading || exportingType !== null}
            activeOpacity={0.8}
          >
            {exportingType === 'thermal' ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Printer size={18} color="#FFFFFF" />
            )}
            <Text style={styles.printBtnText}>80mm Çap</Text>
          </TouchableOpacity>
        </View>

        {/* Styled Tab / Section Selector Dropdown Sheet */}
        <Modal
          visible={tabDropdownVisible}
          transparent
          statusBarTranslucent
          animationType="fade"
          onRequestClose={() => setTabDropdownVisible(false)}
        >
          <View style={styles.sheetOverlay}>
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              onPress={() => setTabDropdownVisible(false)}
            />
            <View style={[styles.sheetContent, { paddingBottom: Math.max(bottomInset, 20) }]}>
              <View style={styles.sheetHeader}>
                <View style={styles.sheetHeaderLeft}>
                  <View style={styles.sheetHeaderIconBox}>
                    <ClipboardList size={20} color="#2563EB" />
                  </View>
                  <View>
                    <Text style={styles.sheetTitle}>Hesabat Bölməsi</Text>
                    <Text style={styles.sheetSubtitle}>Görmək istədiyiniz bölməni seçin</Text>
                  </View>
                </View>
                <TouchableOpacity
                  style={styles.sheetCloseBtn}
                  onPress={() => setTabDropdownVisible(false)}
                  activeOpacity={0.75}
                >
                  <X size={20} color="#475569" />
                </TouchableOpacity>
              </View>

              <View style={styles.sheetList}>
                {tabOptions.map((opt) => {
                  const isSelected = opt.key === activeTab;
                  const accentColor = opt.isDanger ? '#E11D48' : '#2563EB';
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      style={[
                        styles.sheetOption,
                        isSelected && (opt.isDanger ? styles.sheetOptionDangerActive : styles.sheetOptionActive),
                      ]}
                      activeOpacity={0.75}
                      onPress={() => {
                        setActiveTab(opt.key);
                        setTabDropdownVisible(false);
                      }}
                    >
                      <View
                        style={[
                          styles.sheetOptIconBox,
                          {
                            backgroundColor: isSelected
                              ? opt.isDanger
                                ? '#FFE4E6'
                                : '#DBEAFE'
                              : '#F1F5F9',
                          },
                        ]}
                      >
                        {renderTabIcon(opt.key, isSelected ? accentColor : '#64748B', 19)}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            styles.sheetOptTitle,
                            isSelected && { color: opt.isDanger ? '#BE123C' : '#1D4ED8' },
                          ]}
                        >
                          {opt.label}
                        </Text>
                        <Text style={styles.sheetOptSub}>{opt.subtitle}</Text>
                      </View>
                      {opt.count !== null && (
                        <View
                          style={[
                            styles.sheetOptBadge,
                            opt.isDanger && { backgroundColor: '#FFE4E6' },
                          ]}
                        >
                          <Text
                            style={[
                              styles.sheetOptBadgeText,
                              opt.isDanger && { color: '#BE123C' },
                            ]}
                          >
                            {opt.count}
                          </Text>
                        </View>
                      )}
                      {isSelected && (
                        <View
                          style={[
                            styles.sheetCheckCircle,
                            { backgroundColor: accentColor },
                          ]}
                        >
                          <Check size={14} color="#FFFFFF" strokeWidth={3} />
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>
        </Modal>

        {/* Calendar Date Range Picker */}
        <DateRangePickerModal
          visible={calendarVisible}
          startDate={dateRange.startDate}
          endDate={dateRange.endDate}
          onClose={() => setCalendarVisible(false)}
          onApply={(s, e) => {
            if (s) {
              setDateRange({ startDate: s, endDate: e || s });
            }
            setCalendarVisible(false);
          }}
        />

        {/* Opening Cash Modal */}
        {warehouseId && warehouseId !== 'ALL' && (
          <OpeningCashModal
            visible={openingCashModalVisible}
            warehouseId={warehouseId}
            warehouseName={businessInfo.businessName}
            dateStr={selectedDate}
            initialAmount={reportData?.openingCash || 0}
            updatedBy={reportData?.openingCashUpdatedBy || null}
            onClose={() => setOpeningCashModalVisible(false)}
            onSaved={() => {
              setOpeningCashModalVisible(false);
              loadReport();
            }}
          />
        )}

        {/* Receipt Detail Popup */}
        <Modal
          visible={!!selectedReceipt}
          transparent
          animationType="fade"
          onRequestClose={() => setSelectedReceipt(null)}
        >
          <View style={styles.receiptOverlay}>
            <View style={styles.receiptBox}>
              <View style={styles.receiptBoxHdr}>
                <Text style={styles.receiptBoxTitle}>
                  Çek {selectedReceipt?.receiptNumber} • {selectedReceipt?.time}
                </Text>
                <TouchableOpacity onPress={() => setSelectedReceipt(null)}>
                  <X size={20} color="#475569" />
                </TouchableOpacity>
              </View>
              <ScrollView style={{ maxHeight: 360 }}>
                <View style={{ gap: 6, marginBottom: 10 }}>
                  <Text style={styles.receiptMeta}>Ödəniş: {selectedReceipt?.paymentMethod}</Text>
                  <Text style={styles.receiptMeta}>Kanal: {selectedReceipt?.channel || 'Mağaza'}</Text>
                  {selectedReceipt?.creditBank ? (
                    <Text style={styles.receiptMeta}>
                      Bank: {selectedReceipt.creditBank} {selectedReceipt.creditMonths ? `(${selectedReceipt.creditMonths} ay)` : ''}
                    </Text>
                  ) : null}
                  {selectedReceipt?.customerName ? (
                    <Text style={styles.receiptMeta}>Müştəri: {selectedReceipt.customerName}</Text>
                  ) : null}
                  {selectedReceipt?.sellerName ? (
                    <Text style={styles.receiptMeta}>Satıcı: {selectedReceipt.sellerName}</Text>
                  ) : null}
                </View>

                {(selectedReceipt?.items || []).map((it, i) => (
                  <View key={it.id || i} style={styles.receiptItemRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.receiptItemName}>{it.name}</Text>
                      <Text style={styles.receiptItemSub}>
                        {it.quantity} {it.unit} × {it.price.toFixed(2)} ₼
                        {it.discount > 0 ? ` (−${it.discount.toFixed(2)} ₼)` : ''}
                      </Text>
                    </View>
                    <Text style={styles.receiptItemTotal}>{it.total.toFixed(2)} ₼</Text>
                  </View>
                ))}
              </ScrollView>

              <View style={styles.receiptTotalFooter}>
                <Text style={styles.receiptTotalLbl}>YEKUN MƏBLƏĞ:</Text>
                <Text style={styles.receiptTotalNum}>
                  {Number(selectedReceipt?.total || 0).toFixed(2)} ₼
                </Text>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    backgroundColor: '#0F172A',
    paddingTop: 14,
    paddingHorizontal: 14,
    paddingBottom: 12,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  headerIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(37, 99, 235, 0.25)',
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headerTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '900', flexShrink: 1 },
  zBadge: {
    backgroundColor: 'rgba(59, 130, 246, 0.25)',
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.4)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 99,
  },
  zBadgeText: { color: '#93C5FD', fontSize: 9, fontWeight: '800', textTransform: 'uppercase' },
  branchLine: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  branchText: { color: '#CBD5E1', fontSize: 11, fontWeight: '700' },
  headerRightBtns: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(30, 41, 59, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(71, 85, 105, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeIconBtn: { backgroundColor: 'rgba(255, 255, 255, 0.14)' },

  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    backgroundColor: 'rgba(30, 41, 59, 0.85)',
    padding: 5,
    borderRadius: 13,
  },
  datePill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    minHeight: 38,
    justifyContent: 'center',
    borderRadius: 10,
  },
  datePillActive: { backgroundColor: '#2563EB' },
  datePillText: { color: '#CBD5E1', fontSize: 13, fontWeight: '700' },
  datePillTextActive: { color: '#FFFFFF', fontWeight: '800' },
  calendarPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
  },
  calendarPillText: { color: '#F8FAFC', fontSize: 13, fontWeight: '800' },

  variantRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  variantBtn: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 13,
    paddingHorizontal: 11,
    paddingVertical: 10,
  },
  variantBtnActiveSky: {
    backgroundColor: '#0284C7',
    borderColor: '#38BDF8',
  },
  variantBtnActiveBlue: {
    backgroundColor: '#2563EB',
    borderColor: '#60A5FA',
  },
  variantTitle: { color: '#CBD5E1', fontSize: 12, fontWeight: '800' },
  variantTitleActive: { color: '#FFFFFF' },
  variantSub: { color: '#E2E8F0', fontSize: 10.5, opacity: 0.85, marginTop: 2 },

  dropdownTriggerBtn: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 13,
    backgroundColor: 'rgba(30, 41, 59, 0.92)',
    borderWidth: 1.5,
    borderColor: '#334155',
    gap: 8,
  },
  dropdownTriggerBtnDanger: {
    borderColor: '#9F1239',
    backgroundColor: 'rgba(76, 5, 25, 0.5)',
  },
  dropdownTriggerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
  },
  dropdownIconBox: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: 'rgba(37, 99, 235, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropdownIconBoxDanger: {
    backgroundColor: 'rgba(225, 29, 72, 0.22)',
  },
  dropdownTriggerText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
    flexShrink: 1,
  },
  dropdownCountBadge: {
    backgroundColor: '#2563EB',
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  dropdownCountBadgeDanger: {
    backgroundColor: '#E11D48',
  },
  dropdownCountText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  dropdownChevronWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  toolsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    gap: 8,
  },
  settingsToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 13,
    paddingVertical: 9,
    minHeight: 40,
    borderRadius: 11,
    backgroundColor: 'rgba(30, 41, 59, 0.8)',
    borderWidth: 1,
    borderColor: '#334155',
  },
  settingsToggleBtnActive: { borderColor: '#60A5FA', backgroundColor: 'rgba(37, 99, 235, 0.2)' },
  settingsToggleText: { color: '#E2E8F0', fontSize: 12.5, fontWeight: '700' },
  formatSwitchBox: {
    flexDirection: 'row',
    backgroundColor: 'rgba(30, 41, 59, 0.8)',
    padding: 4,
    borderRadius: 11,
    gap: 4,
  },
  formatBtn: { paddingHorizontal: 13, paddingVertical: 7, minHeight: 34, justifyContent: 'center', borderRadius: 8 },
  formatBtnActive: { backgroundColor: '#059669' },
  formatBtnText: { color: '#CBD5E1', fontSize: 12.5, fontWeight: '700' },
  formatBtnTextActive: { color: '#FFFFFF', fontWeight: '800' },

  settingsDrawer: {
    marginTop: 8,
    backgroundColor: '#020617',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  settingLabel: { color: '#E2E8F0', fontSize: 12, fontWeight: '600' },

  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  loadingText: { color: '#64748B', fontSize: 13, fontWeight: '600' },
  body: { flex: 1 },
  bodyContent: { padding: 14, paddingBottom: 24, gap: 12 },

  metaStrip: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  metaItem: { flex: 1 },
  metaLabel: { fontSize: 9, fontWeight: '800', color: '#94A3B8' },
  metaVal: { fontSize: 11, fontWeight: '800', color: '#0F172A', marginTop: 2 },

  kpiRow: { flexDirection: 'row', gap: 10 },
  kpiCard: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
  },
  kpiLbl: { fontSize: 9.5, fontWeight: '800' },
  kpiNum: { fontSize: 18, fontWeight: '900', marginTop: 4 },
  kpiSub: { fontSize: 10.5, color: '#64748B', fontWeight: '600', marginTop: 2 },

  cashboxCard: {
    backgroundColor: '#F0F9FF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    padding: 12,
  },
  cashboxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  cashboxTitle: { fontSize: 13, fontWeight: '900', color: '#0C4A6E' },
  openingBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#7DD3FC',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  openingBtnText: { fontSize: 11, fontWeight: '800', color: '#0369A1' },
  openingByText: { fontSize: 10.5, color: '#0369A1', fontWeight: '600', marginBottom: 8 },
  cashGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  cashMini: {
    width: '48.5%',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E0F2FE',
  },
  cashMiniFinal: { backgroundColor: '#059669', borderColor: '#059669' },
  cashMiniLbl: { fontSize: 9, fontWeight: '800', color: '#0369A1' },
  cashMiniVal: { fontSize: 14, fontWeight: '900', color: '#0F172A', marginTop: 2 },

  profitCard: {
    backgroundColor: '#ECFDF5',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    padding: 12,
  },
  profitBadge: { fontSize: 9.5, fontWeight: '900', color: '#065F46' },
  profitBig: { fontSize: 15, fontWeight: '900', color: '#064E3B', marginTop: 4 },
  profitSubRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  profitSubItem: { fontSize: 11.5, fontWeight: '700', color: '#047857' },

  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    gap: 8,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  sectionTitle: { fontSize: 12.5, fontWeight: '900', color: '#0F172A' },
  sectionRight: { fontSize: 13, fontWeight: '900', color: '#2563EB' },
  payLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  payLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  payDot: { width: 9, height: 9, borderRadius: 5 },
  payLabel: { fontSize: 12, fontWeight: '700', color: '#334155' },
  payAmount: { fontSize: 12.5, fontWeight: '800', color: '#0F172A' },
  mathCheckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 4,
  },
  mathCheckText: { fontSize: 11, fontWeight: '700', color: '#059669' },

  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  searchInput: { flex: 1, fontSize: 13, color: '#0F172A', padding: 0 },

  rowCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    gap: 6,
  },
  rowCardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  rowNum: { fontSize: 11, fontWeight: '800', color: '#94A3B8', marginTop: 2 },
  rowName: { flex: 1, fontSize: 13, fontWeight: '800', color: '#0F172A' },
  rowQty: { fontSize: 13, fontWeight: '900', color: '#0F172A' },
  rowCardMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  metaBadge: {
    backgroundColor: '#F1F5F9',
    color: '#475569',
    fontSize: 10,
    fontFamily: 'monospace',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  catBadge: {
    backgroundColor: '#EFF6FF',
    color: '#1D4ED8',
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  rowPrice: { fontSize: 13.5, fontWeight: '900', color: '#2563EB' },

  txHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  txNum: { fontSize: 13, fontWeight: '900', color: '#2563EB', fontFamily: 'monospace' },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  txTime: { fontSize: 11.5, fontWeight: '600', color: '#64748B' },
  txTotal: { fontSize: 14, fontWeight: '900', color: '#0F172A' },
  viewChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  viewChipText: { fontSize: 11, fontWeight: '800', color: '#2563EB' },
  txItems: { fontSize: 12, color: '#334155', fontWeight: '600' },
  txBadgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  payChip: {
    backgroundColor: '#F1F5F9',
    color: '#334155',
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  bankChip: {
    backgroundColor: '#EEF2FF',
    color: '#4338CA',
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  chanChip: {
    backgroundColor: '#FFFBEB',
    color: '#B45309',
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  qtySmallChip: {
    backgroundColor: '#ECFDF5',
    color: '#047857',
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  discChip: {
    backgroundColor: '#FEF2F2',
    color: '#DC2626',
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },

  auditBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    padding: 10,
  },
  auditBannerText: { flex: 1, fontSize: 11, color: '#92400E', fontWeight: '600' },
  emptyBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyText: { color: '#94A3B8', fontSize: 13, fontWeight: '600' },

  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 13,
    minHeight: 46,
    borderRadius: 13,
  },
  excelBtn: { backgroundColor: '#ECFDF5', borderWidth: 1, borderColor: '#BBF7D0' },
  excelBtnText: { color: '#15803D', fontSize: 13.5, fontWeight: '800' },
  pdfBtn: { backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE' },
  pdfBtnText: { color: '#1D4ED8', fontSize: 13.5, fontWeight: '800' },
  printBtn: { backgroundColor: '#2563EB' },
  printBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },

  sheetOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  sheetContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 18,
    paddingHorizontal: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 20,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  sheetHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sheetHeaderIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  sheetSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  sheetCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetList: {
    marginTop: 14,
    gap: 10,
  },
  sheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  sheetOptionActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#3B82F6',
  },
  sheetOptionDangerActive: {
    backgroundColor: '#FFF1F2',
    borderColor: '#E11D48',
  },
  sheetOptIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetOptTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  sheetOptSub: {
    fontSize: 11.5,
    color: '#64748B',
    fontWeight: '600',
    marginTop: 1,
  },
  sheetOptBadge: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 99,
  },
  sheetOptBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#334155',
  },
  sheetCheckCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },

  receiptOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    padding: 16,
  },
  receiptBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
  },
  receiptBoxHdr: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingBottom: 10,
    marginBottom: 10,
  },
  receiptBoxTitle: { fontSize: 15, fontWeight: '900', color: '#0F172A' },
  receiptMeta: { fontSize: 12, color: '#475569', fontWeight: '600' },
  receiptItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 8,
  },
  receiptItemName: { fontSize: 12.5, fontWeight: '800', color: '#0F172A' },
  receiptItemSub: { fontSize: 11, color: '#64748B', marginTop: 1 },
  receiptItemTotal: { fontSize: 13, fontWeight: '900', color: '#0F172A' },
  receiptTotalFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1.5,
    borderTopColor: '#0F172A',
  },
  receiptTotalLbl: { fontSize: 13, fontWeight: '900', color: '#0F172A' },
  receiptTotalNum: { fontSize: 16, fontWeight: '900', color: '#2563EB' },
});
