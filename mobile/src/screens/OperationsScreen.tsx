import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  TextInput,
  ScrollView,
  Platform,
  Alert,
  ActivityIndicator,
} from 'react-native';
import {
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  Package,
  ArrowRightLeft,
  Search,
  ShoppingCart,
  Trash2,
  Building,
  Tag,
  FileText,
  ChevronRight,
  ChevronUp,
  Calendar as CalendarIcon,
  RotateCcw,
  X,
  Store,
  ChevronDown,
  Printer,
  Eye,
} from 'lucide-react-native';
import {
  StockReceiptItem,
  StockSaleItem,
  StockDispatchItem,
  StockTransferItem,
  Warehouse,
} from '../types';
import { productService } from '../services/productService';
import { WarehousePickerModal } from '../components/WarehousePickerModal';
import { movementService } from '../services/movementService';
import { useAuth } from '../context/AuthContext';
import { DeleteHistoryModal, HistoryItemToDelete } from '../components/DeleteHistoryModal';
import { ListCardsSkeleton } from '../components/SkeletonLoader';
import { SaleDetailModal } from '../components/SaleDetailModal';
import { ProductReturnModal } from '../components/ProductReturnModal';
import { DailySalesReportModal } from '../components/DailySalesReportModal';
import { receiptService, SaleReceiptData } from '../services/receiptService';
import { parseSaleNote } from '../utils/saleUtils';
import {
  DateFilterModal,
  DateFilterRange,
  DatePreset,
  getPresetRange,
  formatDisplayDate,
  formatYMD,
} from '../components/DateFilterModal';

type OperationTab = 'receipts' | 'sales' | 'dispatches' | 'transfers';

interface TabDef {
  id: OperationTab;
  label: string;
  activeColor: string;
  badgeBg: string;
}

const TABS: TabDef[] = [
  {
    id: 'receipts',
    label: 'QƏBULLAR',
    activeColor: '#2563EB',
    badgeBg: '#EFF6FF',
  },
  {
    id: 'sales',
    label: 'SATIŞ TARİXÇƏSİ',
    activeColor: '#059669',
    badgeBg: '#ECFDF5',
  },
  {
    id: 'dispatches',
    label: 'SİLİNMƏLƏR',
    activeColor: '#DC2626',
    badgeBg: '#FEF2F2',
  },
  {
    id: 'transfers',
    label: 'YERDƏYİŞMƏLƏR',
    activeColor: '#4F46E5',
    badgeBg: '#EEF2FF',
  },
];

export const OperationsScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState<OperationTab>('receipts');
  const [searchTerm, setSearchTerm] = useState('');

  const cachedData = movementService.getCachedData();
  const [loading, setLoading] = useState(!cachedData.receipts && !cachedData.dispatchesSales);
  const [refreshing, setRefreshing] = useState(false);

  const [receipts, setReceipts] = useState<StockReceiptItem[]>(cachedData.receipts || []);
  const [sales, setSales] = useState<StockSaleItem[]>(cachedData.dispatchesSales?.sales || []);
  const [dispatches, setDispatches] = useState<StockDispatchItem[]>(cachedData.dispatchesSales?.dispatches || []);
  const [transfers, setTransfers] = useState<StockTransferItem[]>(cachedData.transfers || []);

  const { permissions } = useAuth();
  const canDeleteHistory = permissions.canDeleteHistory;
  const [itemToDelete, setItemToDelete] = useState<HistoryItemToDelete | null>(null);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [selectedSaleDetail, setSelectedSaleDetail] = useState<StockSaleItem | null>(null);
  const [returnTargetSale, setReturnTargetSale] = useState<StockSaleItem | null>(null);
  const [printingGroupKey, setPrintingGroupKey] = useState<string | null>(null);
  const [dateRange, setDateRange] = useState<DateFilterRange>({
    startDate: '',
    endDate: '',
    preset: 'all',
  });
  const [dateModalVisible, setDateModalVisible] = useState(false);
  const [zReportModalVisible, setZReportModalVisible] = useState(false);
  const [expandedSaleGroups, setExpandedSaleGroups] = useState<Record<string, boolean>>({});

  const isDateFiltered = dateRange.preset !== 'all' || !!dateRange.startDate || !!dateRange.endDate;

  const handleQuickPreset = (preset: DatePreset) => {
    if (preset === 'all') {
      setDateRange({ startDate: '', endDate: '', preset: 'all' });
      return;
    }
    const range = getPresetRange(preset);
    setDateRange({
      startDate: range.startDate,
      endDate: range.endDate,
      preset,
    });
  };

  const getItemYMD = (dateVal?: string | null, createdAtVal?: string | null): string => {
    const target = dateVal || createdAtVal;
    if (!target) return '';
    try {
      const d = new Date(target);
      if (isNaN(d.getTime())) {
        return target.substring(0, 10);
      }
      return formatYMD(d);
    } catch {
      return target.substring(0, 10);
    }
  };

  const isWithinRange = (dateVal?: string | null, createdAtVal?: string | null) => {
    if (!dateRange.startDate && !dateRange.endDate) return true;
    if (!dateVal && !createdAtVal) return false;
    const ymd = getItemYMD(dateVal, createdAtVal);
    if (!ymd) return false;
    if (dateRange.startDate && ymd < dateRange.startDate) return false;
    if (dateRange.endDate && ymd > dateRange.endDate) return false;
    return true;
  };

  const handleOpenDelete = (item: any, type: 'sale' | 'dispatch' | 'receipt') => {
    setItemToDelete({
      id: item.id,
      product_id: item.product_id,
      product_name: item.product_name,
      barcode: item.barcode,
      quantity: item.quantity,
      type,
      notes: item.notes,
    });
    setDeleteModalVisible(true);
  };

  const handleDeleteSuccess = (msg: string) => {
    if (itemToDelete) {
      if (itemToDelete.type === 'sale') {
        setSales((prev) => prev.filter((s) => s.id !== itemToDelete.id));
      } else if (itemToDelete.type === 'dispatch') {
        setDispatches((prev) => prev.filter((d) => d.id !== itemToDelete.id));
      } else if (itemToDelete.type === 'receipt') {
        setReceipts((prev) => prev.filter((r) => r.id !== itemToDelete.id));
      }
    }
    Alert.alert('Uğurlu', msg);
    loadAllData(true);
  };

  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [activeWarehouseId, setActiveWarehouseId] = useState<string>('');
  const [warehousePickerVisible, setWarehousePickerVisible] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const init = async () => {
      try {
        const [whs, activeWId] = await Promise.all([
          productService.getWarehouses(),
          productService.getActiveWarehouseId(),
        ]);
        if (isMounted) {
          setWarehouses(whs || []);
          const targetId = activeWId || (whs?.[0]?.id || '');
          setActiveWarehouseId(targetId);
          loadAllData(false, targetId);
        }
      } catch (err) {
        console.warn('init in OperationsScreen error:', err);
      }
    };
    init();
    return () => {
      isMounted = false;
    };
  }, []);

  const loadAllData = async (forceRefresh = false, targetWId?: string) => {
    try {
      const wId = targetWId || activeWarehouseId || (await productService.getActiveWarehouseId());
      const hasCached = !!movementService.getCachedData().receipts;
      if (!hasCached || forceRefresh) {
        setLoading(true);
      }
      const [receiptsData, dispatchesData, transfersData] = await Promise.all([
        movementService.getReceipts(forceRefresh, wId),
        movementService.getDispatchesAndSales(forceRefresh, wId),
        movementService.getTransfers(forceRefresh, wId),
      ]);

      setReceipts(receiptsData || []);
      setSales(dispatchesData?.sales || []);
      setDispatches(dispatchesData?.dispatches || []);
      setTransfers(transfersData || []);
    } catch (e) {
      console.error('loadAllData error:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectWarehouse = async (wId: string) => {
    setActiveWarehouseId(wId);
    await productService.setActiveWarehouseId(wId);
    setWarehousePickerVisible(false);
    movementService.invalidateCache();
    await loadAllData(true, wId);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadAllData(true);
    setRefreshing(false);
  };

  const formatHistoryDateTime = (dateVal?: string | null, createdAtVal?: string | null) => {
    let dateObj: Date | null = null;
    let timeStr = '';

    if (createdAtVal) {
      const cDate = new Date(createdAtVal);
      if (!isNaN(cDate.getTime())) {
        dateObj = cDate;
        timeStr = cDate.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
      }
    }

    if (dateVal) {
      const dDate = new Date(dateVal);
      if (!isNaN(dDate.getTime())) {
        if (!dateObj) {
          dateObj = dDate;
        } else {
          const dDateOnly = typeof dateVal === 'string' ? dateVal.split('T')[0] : '';
          const cDateOnly = dateObj.toISOString().split('T')[0];
          if (dDateOnly && dDateOnly !== cDateOnly) {
            dateObj = dDate;
          }
        }
        if (!timeStr && typeof dateVal === 'string' && (dateVal.includes('T') || dateVal.includes(':'))) {
          timeStr = dDate.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
        }
      }
    }

    if (!dateObj) return '—';

    const dateStr = dateObj.toLocaleDateString('ru-RU');
    return timeStr ? `${dateStr} ${timeStr}` : dateStr;
  };

  // Filtered lists based on search term & date range
  const filteredReceipts = useMemo(() => {
    let result = receipts;
    if (dateRange.startDate || dateRange.endDate) {
      result = result.filter((r) => isWithinRange(r.received_at, (r as any).created_at));
    }
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      result = result.filter(
        (r) =>
          r.product_name.toLowerCase().includes(q) ||
          (r.barcode && r.barcode.includes(q)) ||
          (permissions.canViewSupplier && r.supplier_name && r.supplier_name.toLowerCase().includes(q)) ||
          (r.notes && r.notes.toLowerCase().includes(q))
      );
    }
    return result;
  }, [receipts, searchTerm, permissions.canViewSupplier, dateRange]);

  const filteredSales = useMemo(() => {
    let result = sales;
    if (dateRange.startDate || dateRange.endDate) {
      result = result.filter((s) => isWithinRange(s.issued_at, s.created_at));
    }
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      result = result.filter(
        (s) =>
          s.product_name.toLowerCase().includes(q) ||
          (s.barcode && s.barcode.includes(q)) ||
          (s.notes && s.notes.toLowerCase().includes(q))
      );
    }
    return result;
  }, [sales, searchTerm, dateRange]);

  const groupedSales = useMemo(() => {
    if (filteredSales.length === 0) return [];
    const cachedProducts = productService.getCachedProducts() || [];
    const groupsMap = new Map<string, StockSaleItem[]>();

    filteredSales.forEach((s) => {
      const notes = String(s.notes || '');
      const saleIdMatch = notes.match(/\[SaleID:\s*([^\]]+)\]/i);
      const saleRefMatch = notes.match(/#SALE-([0-9A-Za-z]+)/i);
      const custMatch = notes.match(/\[Müştəri:\s*([^\]]+)\]/i);
      const chanMatch = notes.match(/\[Kanal:\s*([^\]]+)\]/i);
      const rawDate = s.issued_at || s.created_at || '';
      const dayKey = rawDate ? String(rawDate).slice(0, 10) : '0000-00-00';

      let gKey = '';
      if (saleIdMatch) {
        gKey = 'ID:' + saleIdMatch[1].trim();
      } else if (saleRefMatch) {
        gKey = 'REF:' + saleRefMatch[0].toUpperCase();
      } else if (custMatch) {
        gKey = `CUST:${dayKey}_${chanMatch ? chanMatch[1] : ''}_${custMatch[1].trim()}`;
      } else {
        const minute = s.created_at ? new Date(s.created_at).toISOString().substring(0, 16) : '0000';
        gKey = `NOTE:${minute}_${notes.substring(0, 40)}`;
      }

      if (!groupsMap.has(gKey)) groupsMap.set(gKey, []);
      groupsMap.get(gKey)!.push(s);
    });

    const result: Array<{
      groupKey: string;
      receiptRef: string;
      items: Array<{
        sale: StockSaleItem;
        qty: number;
        saleInfo: ReturnType<typeof parseSaleNote>;
        isGift: boolean;
      }>;
      primarySale: StockSaleItem;
      primaryInfo: ReturnType<typeof parseSaleNote>;
      totalQty: number;
      totalDiscount: number;
      totalAmount: number;
    }> = [];

    groupsMap.forEach((saleRows, groupKey) => {
      const parsedItems = saleRows.map((sale) => {
        const prod = sale.product || cachedProducts.find((p) => p.id === sale.product_id);
        const qty = Math.abs(Number(sale.quantity) || 1);
        const saleInfo = parseSaleNote(sale.notes, prod, qty);
        const noteStr = String(sale.notes || '');
        const rawDiscTag = (noteStr.match(/\[(?:Endirim|Скидка|Discount):[^\]]+\]/i)?.[0] || '').trim().toLowerCase();
        const hasTotalTag = /\[(?:Məbləğ|Cəmi):[^\]]+\]/i.test(noteStr);
        const isGift = Boolean(saleInfo.isGift);
        const gross = isGift ? 0 : saleInfo.unitPrice * qty;
        const isGrossNotNet = !isGift && saleInfo.discount > 0 && saleInfo.unitPrice > 0 && Math.abs(saleInfo.totalAmount - gross) < 0.02;
        return { sale, qty, saleInfo: { ...saleInfo }, isGift, rawDiscTag, hasTotalTag, gross, isGrossNotNet };
      });

      const discRows = parsedItems.filter((r) => !r.isGift && r.saleInfo.discount > 0);
      if (discRows.length > 0 && discRows.every((r) => r.isGrossNotNet || !r.hasTotalTag)) {
        const uniqueTags = new Set(discRows.map((r) => r.rawDiscTag).filter(Boolean));
        const sharedTag = uniqueTags.size === 1 ? Array.from(uniqueTags)[0] : '';
        const isPercentagePerItem = sharedTag.includes('%') && !/\(-?₼?[0-9.,]+\)/.test(sharedTag);
        if (discRows.length === 1 || (uniqueTags.size === 1 && !isPercentagePerItem)) {
          const totalReceiptDiscount = discRows[0].saleInfo.discount;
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
            r.saleInfo.discount = itemDisc;
            r.saleInfo.totalAmount = Math.max(0, Number((r.gross - itemDisc).toFixed(2)));
          });
        }
      }

      parsedItems.sort((a, b) => (a.isGift === b.isGift ? 0 : a.isGift ? 1 : -1));

      const primarySale = parsedItems[0].sale;
      const primaryInfo = parsedItems[0].saleInfo;
      const totalQty = parsedItems.reduce((s, it) => s + it.qty, 0);
      const totalDiscount = parsedItems.reduce((s, it) => s + (it.saleInfo.discount || 0), 0);
      const totalAmount = parsedItems.reduce((s, it) => s + (it.saleInfo.totalAmount || 0), 0);
      const combinedNotes = parsedItems.map((it) => it.sale.notes || '').join(' | ');
      const saleRefMatch = combinedNotes.match(/#SALE-[0-9A-Za-z]+/i);
      const receiptRef = saleRefMatch
        ? saleRefMatch[0].toUpperCase()
        : `№${String(primarySale.id || '').slice(0, 8).toUpperCase()}`;

      result.push({
        groupKey,
        receiptRef,
        items: parsedItems.map(({ sale, qty, saleInfo, isGift }) => ({ sale, qty, saleInfo, isGift })),
        primarySale,
        primaryInfo,
        totalQty,
        totalDiscount: Number(totalDiscount.toFixed(2)),
        totalAmount: Number(totalAmount.toFixed(2)),
      });
    });

    return result;
  }, [filteredSales]);

  const filteredDispatches = useMemo(() => {
    let result = dispatches;
    if (dateRange.startDate || dateRange.endDate) {
      result = result.filter((d) => isWithinRange(d.issued_at, d.created_at));
    }
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      result = result.filter(
        (d) =>
          d.product_name.toLowerCase().includes(q) ||
          (d.barcode && d.barcode.includes(q)) ||
          (d.reason && d.reason.toLowerCase().includes(q)) ||
          (d.notes && d.notes.toLowerCase().includes(q))
      );
    }
    return result;
  }, [dispatches, searchTerm, dateRange]);

  const filteredTransfers = useMemo(() => {
    let result = transfers;
    if (dateRange.startDate || dateRange.endDate) {
      result = result.filter((t) => isWithinRange(t.created_at));
    }
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      result = result.filter(
        (t) =>
          (t.notes && t.notes.toLowerCase().includes(q)) ||
          t.items?.some((i) => i.product_name.toLowerCase().includes(q))
      );
    }
    return result;
  }, [transfers, searchTerm, dateRange]);

  const getTabCount = (tab: OperationTab) => {
    switch (tab) {
      case 'receipts':
        return filteredReceipts.length;
      case 'sales':
        return groupedSales.length;
      case 'dispatches':
        return filteredDispatches.length;
      case 'transfers':
        return filteredTransfers.length;
    }
  };

  // Render individual cards
  const renderReceiptItem = ({ item }: { item: StockReceiptItem }) => (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.cardLeft}>
          <View style={[styles.typeIconBox, { backgroundColor: '#EFF6FF' }]}>
            <ArrowDownRight size={18} color="#2563EB" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.productTitle} numberOfLines={2}>
              {item.product_name}
            </Text>
            <View style={styles.metaRow}>
              {item.barcode ? (
                <View style={styles.barcodeChip}>
                  <Text style={styles.barcodeChipText}>{item.barcode}</Text>
                </View>
              ) : null}
              {permissions.canViewSupplier && item.supplier_name ? (
                <View style={styles.supplierChip}>
                  <Building size={11} color="#4B5563" />
                  <Text style={styles.supplierChipText} numberOfLines={1}>
                    {item.supplier_name}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>

        <View style={styles.cardRight}>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <View style={[styles.qtyBadge, { backgroundColor: '#ECFDF5' }]}>
              <Text style={[styles.qtyText, { color: '#059669' }]}>
                +{item.quantity}
              </Text>
            </View>
            {permissions.canViewCostPrices && item.unit_price ? (
              <Text style={styles.subPriceText}>
                {item.unit_price.toFixed(2)} ₼ / əd.
              </Text>
            ) : null}
          </View>

          {canDeleteHistory && (
            <TouchableOpacity
              style={styles.deleteActionBtn}
              onPress={() => handleOpenDelete(item, 'receipt')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Trash2 size={16} color="#EF4444" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={styles.cardFooter}>
        <View style={styles.dateRow}>
          <Clock size={12} color="#9CA3AF" />
          <Text style={styles.dateText}>{formatHistoryDateTime(item.received_at, (item as any).created_at)}</Text>
        </View>
        {item.notes ? (
          <Text style={styles.notesText} numberOfLines={1}>
            {item.notes}
          </Text>
        ) : null}
      </View>
    </View>
  );

  const handlePrintReceiptGroup = async (group: (typeof groupedSales)[number]) => {
    if (printingGroupKey) return;
    setPrintingGroupKey(group.groupKey);
    try {
      const primary = group.primarySale;
      const pInfo = group.primaryInfo;
      const activeWhName =
        warehouses.find((w) => w.id === activeWarehouseId)?.name || 'Rast Musiqi Alətləri';

      const receiptItems = group.items.map((sub) => {
        const uPrice = sub.isGift ? 0 : sub.saleInfo.unitPrice;
        const itemTotal = sub.isGift ? 0 : sub.saleInfo.totalAmount;
        return {
          name: sub.sale.product_name || sub.sale.product?.name || 'Məhsul',
          quantity: sub.qty,
          price: uPrice,
          total: itemTotal,
          unit: sub.sale.product?.unit || 'əd.',
          barcode: sub.sale.barcode || sub.sale.product?.barcode || undefined,
          isGift: sub.isGift,
        };
      });

      const subtotal = group.items.reduce(
        (sum, sub) => sum + (sub.isGift ? 0 : sub.saleInfo.originalGross),
        0
      );

      const receiptData: SaleReceiptData = {
        saleId: primary.id,
        receiptNumber: group.receiptRef.replace(/^#/, '') || primary.id.slice(0, 8).toUpperCase(),
        transactionId: primary.id,
        date: primary.issued_at || primary.created_at || new Date(),
        warehouseName: activeWhName,
        cashierName: pInfo.sellerName || 'Kassir',
        salesChannel: pInfo.channel || 'Mağaza',
        items: receiptItems,
        subtotal,
        discountAmount: group.totalDiscount,
        total: group.totalAmount,
        paymentMethod: pInfo.paymentMethod || 'Nağd',
        notes: pInfo.cleanNote || `POS Satış ${group.receiptRef}`,
        splitDetails: pInfo.splitDetails?.hasSplit
          ? {
              cash: pInfo.splitDetails.cash,
              card: pInfo.splitDetails.cardTransfer,
              terminal: pInfo.splitDetails.terminal,
              credit: pInfo.splitDetails.credit,
              creditBank: pInfo.bank || undefined,
              creditMonths: pInfo.months || undefined,
            }
          : undefined,
        depositDetails: pInfo.advanceAmount
          ? {
              advanceAmount: pInfo.advanceAmount,
              advanceRecipient: pInfo.advanceRecipient || undefined,
              remainingBalance: Math.max(0, group.totalAmount - pInfo.advanceAmount),
            }
          : undefined,
        clientName: pInfo.customerName || undefined,
        clientPhone: pInfo.customerPhone || undefined,
      };

      await receiptService.printReceipt(receiptData);
    } catch (e: any) {
      Alert.alert('Çap Xətası', e?.message || 'Çek çap edilə bilmədi');
    } finally {
      setPrintingGroupKey(null);
    }
  };

  const renderSaleItem = ({ item: group }: { item: (typeof groupedSales)[number] }) => {
    const item = group.primarySale;
    const saleInfo = group.primaryInfo;
    const isMulti = group.items.length > 1;
    const isExpanded = Boolean(expandedSaleGroups[group.groupKey]);
    const channel = (saleInfo.channel || 'MAĞAZA').toUpperCase();
    const isPrinting = printingGroupKey === group.groupKey;
    const isRefunded = String(item.notes || '').includes('[STATUS: REFUNDED]');
    const isExchanged = String(item.notes || '').includes('[STATUS: EXCHANGED]');
    const displayPrice =
      !isMulti && group.items[0].isGift
        ? 'Hədiyyə'
        : `${group.totalAmount.toFixed(2)} ₼`;

    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.75}
        onPress={() => {
          if (isMulti) {
            setExpandedSaleGroups((prev) => ({
              ...prev,
              [group.groupKey]: !prev[group.groupKey],
            }));
          } else {
            setSelectedSaleDetail(item);
          }
        }}
      >
        <View style={styles.cardHeader}>
          <View style={styles.cardLeft}>
            <View style={[styles.typeIconBox, { backgroundColor: '#ECFDF5' }]}>
              <ShoppingCart size={18} color="#059669" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.productTitle} numberOfLines={2}>
                {item.product_name}
              </Text>
              <View style={styles.metaRow}>
                <View style={styles.barcodeChip}>
                  <Text style={styles.barcodeChipText}>{group.receiptRef}</Text>
                </View>
                {!isMulti && item.barcode ? (
                  <View style={styles.barcodeChip}>
                    <Text style={styles.barcodeChipText}>{item.barcode}</Text>
                  </View>
                ) : null}
                {isMulti && (
                  <View style={styles.groupCountChip}>
                    <Text style={styles.groupCountChipText}>
                      +{group.items.length - 1} məhsul {isExpanded ? '▴' : '▾'}
                    </Text>
                  </View>
                )}
                {!isMulti && isRefunded && (
                  <View style={styles.refundedBadge}>
                    <Text style={styles.refundedBadgeText}>QAYTARILIB</Text>
                  </View>
                )}
                {!isMulti && isExchanged && (
                  <View style={styles.exchangedBadge}>
                    <Text style={styles.exchangedBadgeText}>DƏYİŞDİRİLİB</Text>
                  </View>
                )}
                <View style={[styles.channelChip, { backgroundColor: '#F0FDF4' }]}>
                  <Tag size={10} color="#16A34A" />
                  <Text style={styles.channelChipText}>{channel}</Text>
                </View>
                {saleInfo.paymentMethod ? (
                  <View style={styles.paymentChip}>
                    <Text style={styles.paymentChipText}>{saleInfo.paymentMethod}</Text>
                  </View>
                ) : null}
                {group.totalDiscount > 0 ? (
                  <View style={styles.discountChip}>
                    <Tag size={10} color="#059669" />
                    <Text style={styles.discountChipText}>-{group.totalDiscount.toFixed(2)} ₼</Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>

          <View style={styles.cardRight}>
            <View style={{ alignItems: 'flex-end', gap: 3 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={[styles.qtyBadge, { backgroundColor: '#FEF2F2' }]}>
                  <Text style={[styles.qtyText, { color: '#DC2626' }]}>
                    -{group.totalQty}
                  </Text>
                </View>
                {isMulti ? (
                  isExpanded ? <ChevronUp size={16} color="#2563EB" /> : <ChevronDown size={16} color="#2563EB" />
                ) : (
                  <ChevronRight size={16} color="#9CA3AF" />
                )}
              </View>
              <Text style={!isMulti && group.items[0].isGift ? styles.saleGiftPriceText : styles.salePriceText}>
                {displayPrice}
              </Text>
            </View>
          </View>
        </View>

        {/* Compact preview of other items when collapsed */}
        {isMulti && !isExpanded && (
          <Text style={styles.groupPreviewText} numberOfLines={1}>
            + {group.items.slice(1).map((sub) => (sub.isGift ? '🎁 ' : '') + sub.sale.product_name).join(', ')}
          </Text>
        )}

        {/* Expanded itemized rows inside receipt */}
        {isMulti && isExpanded && (
          <View style={styles.groupItemsList}>
            {group.items.map((sub, subIdx) => {
              const subNotes = String(sub.sale.notes || '');
              const subDone =
                subNotes.includes('[STATUS: REFUNDED]') || subNotes.includes('[STATUS: EXCHANGED]');
              return (
                <TouchableOpacity
                  key={sub.sale.id}
                  style={styles.groupSubRow}
                  activeOpacity={0.7}
                  onPress={() => setSelectedSaleDetail(sub.sale)}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.groupSubName} numberOfLines={1}>
                      {subIdx + 1}. {sub.isGift ? '🎁 ' : ''}{sub.sale.product_name}
                    </Text>
                    <Text style={styles.groupSubMeta}>
                      {sub.qty} əd × {sub.saleInfo.unitPrice.toFixed(2)} ₼
                    </Text>
                  </View>
                  <Text style={sub.isGift ? styles.saleGiftPriceText : styles.groupSubPrice}>
                    {sub.isGift ? 'Hədiyyə' : `${sub.saleInfo.totalAmount.toFixed(2)} ₼`}
                  </Text>
                  {!subDone && (
                    <TouchableOpacity
                      style={styles.subReturnBtn}
                      onPress={() => setReturnTargetSale(sub.sale)}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <RotateCcw size={13.5} color="#D97706" />
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={styles.subEyeBtn}
                    onPress={() => setSelectedSaleDetail(sub.sale)}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Eye size={13.5} color="#2563EB" />
                  </TouchableOpacity>
                  {canDeleteHistory && (
                    <TouchableOpacity
                      style={styles.subDeleteBtn}
                      onPress={() => handleOpenDelete(sub.sale, 'sale')}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <Trash2 size={14} color="#EF4444" />
                    </TouchableOpacity>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        <View style={styles.cardFooter}>
          <View style={styles.dateRow}>
            <Clock size={12} color="#9CA3AF" />
            <Text style={styles.dateText}>{formatHistoryDateTime(item.issued_at, item.created_at)}</Text>
            {saleInfo.sellerName ? (
              <Text style={styles.footerSellerText} numberOfLines={1}>
                • {saleInfo.sellerName}
              </Text>
            ) : null}
          </View>

          <View style={styles.saleFooterActions}>
            {(!isMulti && !isRefunded && !isExchanged) || isMulti ? (
              <TouchableOpacity
                style={styles.footerReturnBtn}
                onPress={() => {
                  if (isMulti) {
                    setExpandedSaleGroups((prev) => ({
                      ...prev,
                      [group.groupKey]: true,
                    }));
                  } else {
                    setReturnTargetSale(item);
                  }
                }}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <RotateCcw size={14} color="#D97706" />
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={styles.footerPrintBtn}
              onPress={() => handlePrintReceiptGroup(group)}
              disabled={isPrinting}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              {isPrinting ? (
                <ActivityIndicator size={13} color="#374151" />
              ) : (
                <Printer size={14} color="#374151" />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.footerEyeBtn}
              onPress={() => setSelectedSaleDetail(item)}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <Eye size={14} color="#2563EB" />
            </TouchableOpacity>

            {canDeleteHistory && !isMulti && (
              <TouchableOpacity
                style={styles.footerDeleteBtn}
                onPress={() => handleOpenDelete(item, 'sale')}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <Trash2 size={14} color="#EF4444" />
              </TouchableOpacity>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderDispatchItem = ({ item }: { item: StockDispatchItem }) => (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.cardLeft}>
          <View style={[styles.typeIconBox, { backgroundColor: '#FEF2F2' }]}>
            <ArrowUpRight size={18} color="#DC2626" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.productTitle} numberOfLines={2}>
              {item.product_name}
            </Text>
            <View style={styles.metaRow}>
              {item.barcode ? (
                <View style={styles.barcodeChip}>
                  <Text style={styles.barcodeChipText}>{item.barcode}</Text>
                </View>
              ) : null}
              <View style={[styles.reasonChip, { backgroundColor: '#FEF2F2' }]}>
                <Text style={styles.reasonChipText} numberOfLines={1}>
                  {item.reason}
                </Text>
              </View>
            </View>
          </View>
        </View>

        <View style={styles.cardRight}>
          <View style={[styles.qtyBadge, { backgroundColor: '#FEF2F2' }]}>
            <Text style={[styles.qtyText, { color: '#DC2626' }]}>
              -{item.quantity}
            </Text>
          </View>

          {canDeleteHistory && (
            <TouchableOpacity
              style={styles.deleteActionBtn}
              onPress={() => handleOpenDelete(item, 'dispatch')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Trash2 size={16} color="#EF4444" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={styles.cardFooter}>
        <View style={styles.dateRow}>
          <Clock size={12} color="#9CA3AF" />
          <Text style={styles.dateText}>{formatHistoryDateTime(item.issued_at, item.created_at)}</Text>
        </View>
        {item.notes ? (
          <Text style={styles.notesText} numberOfLines={1}>
            {item.notes}
          </Text>
        ) : null}
      </View>
    </View>
  );

  const renderTransferItem = ({ item }: { item: StockTransferItem }) => (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.cardLeft}>
          <View style={[styles.typeIconBox, { backgroundColor: '#EEF2FF' }]}>
            <ArrowRightLeft size={18} color="#4F46E5" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.productTitle} numberOfLines={1}>
              {item.from_warehouse_name || 'Əsas Anbar'} ➔ {item.to_warehouse_name || 'Anbar 2'}
            </Text>
            <Text style={styles.transferItemsCount}>
              Say: {item.items?.length || 0}
            </Text>
          </View>
        </View>
      </View>

      {item.items && item.items.length > 0 && (
        <View style={styles.transferItemsList}>
          {item.items.slice(0, 3).map((sub, idx) => (
            <View key={idx} style={styles.transferItemRow}>
              <Text style={styles.transferItemName} numberOfLines={1}>
                • {sub.product_name}
              </Text>
              <Text style={styles.transferItemQty}>{sub.quantity} əd.</Text>
            </View>
          ))}
          {item.items.length > 3 && (
            <Text style={styles.moreItemsText}>
              + daha {item.items.length - 3} sayda
            </Text>
          )}
        </View>
      )}

      <View style={styles.cardFooter}>
        <View style={styles.dateRow}>
          <Clock size={12} color="#9CA3AF" />
          <Text style={styles.dateText}>{formatHistoryDateTime(item.created_at)}</Text>
        </View>
        {item.notes ? (
          <Text style={styles.notesText} numberOfLines={1}>
            {item.notes}
          </Text>
        ) : null}
      </View>
    </View>
  );

  // Render current tab list
  const renderCurrentList = () => {
    let data: any[] = [];
    let emptyMessage = '';

    switch (activeTab) {
      case 'receipts':
        data = filteredReceipts;
        emptyMessage = 'Qəbul qeydi tapılmadı';
        break;
      case 'sales':
        data = groupedSales;
        emptyMessage = 'Satış qeydi tapılmadı';
        break;
      case 'dispatches':
        data = filteredDispatches;
        emptyMessage = 'Silinmə qeydi tapılmadı';
        break;
      case 'transfers':
        data = filteredTransfers;
        emptyMessage = 'Yerdəyişmə tarixi boşdur';
        break;
    }

    if (data.length === 0) {
      return (
        <View style={styles.emptyContainer}>
          <Package size={50} color="#D1D5DB" />
          <Text style={styles.emptyTitle}>{emptyMessage}</Text>
          <Text style={styles.emptySub}>
            Yeni əməliyyatlar avtomatik olaraq burada görünəcək
          </Text>
        </View>
      );
    }

    return (
      <FlatList
        data={data}
        keyExtractor={(item, index) => `${item.groupKey || item.id}-${index}`}
        renderItem={({ item }) => {
          switch (activeTab) {
            case 'receipts':
              return renderReceiptItem({ item });
            case 'sales':
              return renderSaleItem({ item });
            case 'dispatches':
              return renderDispatchItem({ item });
            case 'transfers':
              return renderTransferItem({ item });
          }
        }}
        contentContainerStyle={styles.listContent}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        updateCellsBatchingPeriod={50}
        removeClippedSubviews={Platform.OS === 'android'}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={['#10B981']}
          />
        }
      />
    );
  };

  return (
    <View style={styles.safeArea}>
      <View style={styles.container}>
        {/* Top Header with Warehouse Selector */}
        <View style={styles.header}>
          <View style={styles.headerTopRow}>
            <TouchableOpacity
              style={styles.warehouseDropdownBtn}
              onPress={() => setWarehousePickerVisible(true)}
              activeOpacity={0.8}
            >
              <View style={styles.warehouseDropdownLeft}>
                <Store size={15} color="#2563EB" />
                <Text style={styles.warehouseDropdownText} numberOfLines={1}>
                  {warehouses.find((w) => w.id === activeWarehouseId)?.name || 'DÜKKAN - ƏHMƏDLİ'}
                </Text>
              </View>
              <ChevronDown size={14} color="#2563EB" />
            </TouchableOpacity>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {permissions?.canViewDailyZReport && (
                <TouchableOpacity
                  style={styles.zReportHeaderPill}
                  onPress={() => setZReportModalVisible(true)}
                  activeOpacity={0.85}
                >
                  <FileText size={12} color="#FFFFFF" />
                  <Text style={styles.zReportHeaderPillText}>Z-Hesabat</Text>
                </TouchableOpacity>
              )}
              <View style={styles.historyBadge}>
                <Clock size={12} color="#059669" />
                <Text style={styles.historyBadgeText}>Tarixçə</Text>
              </View>
            </View>
          </View>
          <Text style={styles.sub}>
            {warehouses.find((w) => w.id === activeWarehouseId)?.name || 'Cari anbar'} üçün qəbullar, satışlar və silinmələr
          </Text>
        </View>

        {/* 4 Tabs matching Web Version: QƏBULLAR | SATIŞ TARİXÇƏSİ | SİLİNMƏLƏR | YERDƏYİŞMƏLƏR */}
        <View style={styles.tabsWrapper}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabsContainer}
          >
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              const count = getTabCount(tab.id);

              return (
                <TouchableOpacity
                  key={tab.id}
                  style={[
                    styles.tabButton,
                    isActive && styles.tabButtonActive,
                  ]}
                  onPress={() => setActiveTab(tab.id)}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.tabButtonText,
                      isActive && { color: tab.activeColor, fontWeight: '900' },
                    ]}
                  >
                    {tab.label}
                  </Text>
                  <View
                    style={[
                      styles.countBadge,
                      isActive && { backgroundColor: tab.badgeBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.countBadgeText,
                        isActive && { color: tab.activeColor },
                      ]}
                    >
                      {count}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Search & Date Filter Bar */}
        <View style={styles.searchFilterRow}>
          <View style={styles.searchBar}>
            <Search size={16} color="#9CA3AF" />
            <TextInput
              style={styles.searchInput}
              placeholder="Ada, barkoda, qeydə görə axtarış..."
              placeholderTextColor="#9CA3AF"
              value={searchTerm}
              onChangeText={setSearchTerm}
              clearButtonMode="while-editing"
            />
            {searchTerm ? (
              <TouchableOpacity onPress={() => setSearchTerm('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <X size={15} color="#9CA3AF" />
              </TouchableOpacity>
            ) : null}
          </View>
          <TouchableOpacity
            style={[
              styles.dateTriggerBtn,
              isDateFiltered && styles.dateTriggerBtnActive,
            ]}
            onPress={() => setDateModalVisible(true)}
            activeOpacity={0.8}
          >
            <CalendarIcon size={18} color={isDateFiltered ? '#059669' : '#4B5563'} />
            {isDateFiltered && <View style={styles.dateFilterDot} />}
          </TouchableOpacity>
        </View>

        {/* Quick Date Presets Row */}
        <View style={styles.dateChipsWrapper}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.dateChipsContainer}
          >
            <TouchableOpacity
              style={[
                styles.dateChip,
                dateRange.preset === 'all' && styles.dateChipActive,
              ]}
              onPress={() => handleQuickPreset('all')}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.dateChipText,
                  dateRange.preset === 'all' && styles.dateChipTextActive,
                ]}
              >
                Hamısı
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.dateChip,
                dateRange.preset === 'today' && styles.dateChipActive,
              ]}
              onPress={() => handleQuickPreset('today')}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.dateChipText,
                  dateRange.preset === 'today' && styles.dateChipTextActive,
                ]}
              >
                Bu gün
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.dateChip,
                dateRange.preset === 'yesterday' && styles.dateChipActive,
              ]}
              onPress={() => handleQuickPreset('yesterday')}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.dateChipText,
                  dateRange.preset === 'yesterday' && styles.dateChipTextActive,
                ]}
              >
                Dünən
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.dateChip,
                dateRange.preset === 'week' && styles.dateChipActive,
              ]}
              onPress={() => handleQuickPreset('week')}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.dateChipText,
                  dateRange.preset === 'week' && styles.dateChipTextActive,
                ]}
              >
                Son 7 gün
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.dateChip,
                dateRange.preset === 'month' && styles.dateChipActive,
              ]}
              onPress={() => handleQuickPreset('month')}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.dateChipText,
                  dateRange.preset === 'month' && styles.dateChipTextActive,
                ]}
              >
                Bu ay
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.dateChip,
                dateRange.preset === 'custom' && styles.dateChipActive,
                isDateFiltered && dateRange.preset === 'custom' && styles.dateChipCustomActive,
              ]}
              onPress={() => setDateModalVisible(true)}
              activeOpacity={0.7}
            >
              <CalendarIcon
                size={12}
                color={dateRange.preset === 'custom' ? '#0284C7' : '#6B7280'}
              />
              <Text
                style={[
                  styles.dateChipText,
                  dateRange.preset === 'custom' && { color: '#0284C7', fontWeight: '700' },
                ]}
              >
                {dateRange.preset === 'custom' && dateRange.startDate
                  ? `${formatDisplayDate(dateRange.startDate)}${
                      dateRange.endDate && dateRange.endDate !== dateRange.startDate
                        ? ` - ${formatDisplayDate(dateRange.endDate)}`
                        : ''
                    }`
                  : 'Fərdi...'}
              </Text>
            </TouchableOpacity>

            {isDateFiltered ? (
              <TouchableOpacity
                style={styles.clearDateBtn}
                onPress={() => handleQuickPreset('all')}
                activeOpacity={0.7}
              >
                <RotateCcw size={11} color="#DC2626" />
                <Text style={styles.clearDateBtnText}>Sıfırla</Text>
              </TouchableOpacity>
            ) : null}
          </ScrollView>
        </View>

        {/* Content */}
        {loading ? (
          <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
            <ListCardsSkeleton variant="history" count={6} />
          </ScrollView>
        ) : (
          renderCurrentList()
        )}

        <WarehousePickerModal
          visible={warehousePickerVisible}
          warehouses={warehouses}
          activeWarehouseId={activeWarehouseId}
          onSelectWarehouse={handleSelectWarehouse}
          onClose={() => setWarehousePickerVisible(false)}
        />

        <DeleteHistoryModal
          visible={deleteModalVisible}
          item={itemToDelete}
          onClose={() => setDeleteModalVisible(false)}
          onSuccess={handleDeleteSuccess}
        />

        <SaleDetailModal
          visible={!!selectedSaleDetail}
          sale={selectedSaleDetail}
          onClose={() => setSelectedSaleDetail(null)}
          onDelete={(sale) => handleOpenDelete(sale, 'sale')}
          onUpdateSale={() => { loadAllData(true); }}
          onReturnOrExchange={(sale) => setReturnTargetSale(sale)}
          canDelete={canDeleteHistory}
          permissions={permissions}
        />

        <ProductReturnModal
          visible={!!returnTargetSale}
          sale={returnTargetSale}
          warehouseId={activeWarehouseId}
          warehouseName={warehouses.find((w) => w.id === activeWarehouseId)?.name}
          onClose={() => setReturnTargetSale(null)}
          onSuccess={() => { loadAllData(true); }}
        />

        <DateFilterModal
          visible={dateModalVisible}
          currentRange={dateRange}
          onClose={() => setDateModalVisible(false)}
          onApply={(newRange) => {
            setDateRange(newRange);
            setDateModalVisible(false);
          }}
        />

        {permissions?.canViewDailyZReport && (
          <DailySalesReportModal
            visible={zReportModalVisible}
            onClose={() => setZReportModalVisible(false)}
            warehouseId={activeWarehouseId}
            warehouseName={warehouses.find((w) => w.id === activeWarehouseId)?.name}
            warehouseAddress={warehouses.find((w) => w.id === activeWarehouseId)?.address}
          />
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 6,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  warehouseDropdownBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    maxWidth: '56%',
    gap: 8,
  },
  zReportHeaderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#2563EB',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  zReportHeaderPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  warehouseDropdownLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  warehouseDropdownText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1E40AF',
  },
  historyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  historyBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#065F46',
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    color: '#111827',
    letterSpacing: -0.5,
  },
  sub: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
    fontWeight: '500',
  },
  tabsWrapper: {
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  tabsContainer: {
    backgroundColor: '#F3F4F6',
    borderRadius: 14,
    padding: 3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  tabButton: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tabButtonActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  tabButtonText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#6B7280',
    letterSpacing: 0.4,
  },
  countBadge: {
    backgroundColor: '#E5E7EB',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  countBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#4B5563',
  },
  searchFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginVertical: 5,
    gap: 8,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    height: 42,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: '#111827',
  },
  dateTriggerBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  dateTriggerBtnActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
  },
  dateFilterDot: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  dateChipsWrapper: {
    marginBottom: 6,
  },
  dateChipsContainer: {
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  dateChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dateChipActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
  },
  dateChipCustomActive: {
    backgroundColor: '#E0F2FE',
    borderColor: '#0284C7',
  },
  dateChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#4B5563',
  },
  dateChipTextActive: {
    color: '#059669',
    fontWeight: '700',
  },
  clearDateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  clearDateBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#DC2626',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 40,
    gap: 8,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  cardLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  typeIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  productTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111827',
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  barcodeChip: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  barcodeChipText: {
    fontSize: 10,
    fontFamily: 'monospace',
    color: '#4B5563',
    fontWeight: '600',
  },
  supplierChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  supplierChipText: {
    fontSize: 10,
    color: '#4B5563',
    fontWeight: '600',
    maxWidth: 120,
  },
  channelChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  channelChipText: {
    fontSize: 10,
    color: '#16A34A',
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  discountChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  discountChipText: {
    fontSize: 10,
    color: '#059669',
    fontWeight: '800',
  },
  reasonChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  reasonChipText: {
    fontSize: 10,
    color: '#DC2626',
    fontWeight: '700',
  },
  cardRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  deleteActionBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  qtyText: {
    fontSize: 14,
    fontWeight: '900',
  },
  subPriceText: {
    fontSize: 11,
    color: '#6B7280',
    fontWeight: '600',
  },
  salePriceText: {
    fontSize: 13,
    color: '#059669',
    fontWeight: '800',
  },
  saleGiftPriceText: {
    fontSize: 11,
    color: '#7C3AED',
    fontWeight: '800',
  },
  groupCountChip: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  groupCountChipText: {
    fontSize: 10,
    color: '#1D4ED8',
    fontWeight: '800',
  },
  paymentChip: {
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  paymentChipText: {
    fontSize: 10,
    color: '#6D28D9',
    fontWeight: '700',
  },
  groupPreviewText: {
    fontSize: 11,
    color: '#6B7280',
    fontWeight: '600',
    marginTop: 8,
  },
  groupItemsList: {
    marginTop: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 8,
    gap: 6,
  },
  groupSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 5,
    paddingHorizontal: 6,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  groupSubName: {
    fontSize: 12,
    fontWeight: '700',
    color: '#111827',
  },
  groupSubMeta: {
    fontSize: 10.5,
    color: '#64748B',
    marginTop: 1,
  },
  groupSubPrice: {
    fontSize: 12,
    fontWeight: '800',
    color: '#059669',
  },
  subDeleteBtn: {
    width: 28,
    height: 28,
    borderRadius: 7,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  subReturnBtn: {
    width: 28,
    height: 28,
    borderRadius: 7,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  subEyeBtn: {
    width: 28,
    height: 28,
    borderRadius: 7,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  refundedBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  refundedBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#B45309',
  },
  exchangedBadge: {
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  exchangedBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  footerSellerText: {
    fontSize: 11,
    color: '#6B7280',
    fontWeight: '600',
    flexShrink: 1,
    minWidth: 0,
  },
  saleFooterActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  footerReturnBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerPrintBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerEyeBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerDeleteBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: 8,
    marginTop: 10,
    gap: 8,
  },
  dateRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dateText: {
    fontSize: 10.5,
    color: '#9CA3AF',
    fontWeight: '500',
    flexShrink: 0,
  },
  notesText: {
    flex: 1,
    textAlign: 'right',
    fontSize: 11,
    color: '#6B7280',
    fontStyle: 'italic',
  },
  transferItemsCount: {
    fontSize: 11,
    color: '#6366F1',
    fontWeight: '700',
    marginTop: 2,
  },
  transferItemsList: {
    backgroundColor: '#F9FAFB',
    borderRadius: 8,
    padding: 8,
    marginTop: 8,
    gap: 4,
  },
  transferItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  transferItemName: {
    fontSize: 12,
    color: '#374151',
    flex: 1,
  },
  transferItemQty: {
    fontSize: 12,
    fontWeight: '700',
    color: '#111827',
  },
  moreItemsText: {
    fontSize: 10,
    color: '#6B7280',
    marginTop: 2,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 13,
    color: '#6B7280',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
    gap: 10,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#4B5563',
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 12,
    color: '#9CA3AF',
    textAlign: 'center',
  },
});
