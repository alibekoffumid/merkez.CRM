import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Linking,
  Platform,
  Alert,
  ActivityIndicator,
  TextInput,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  X,
  Receipt,
  CheckCircle2,
  Calendar,
  Clock,
  DollarSign,
  Package,
  CreditCard,
  TrendingUp,
  User,
  Phone,
  Barcode as BarcodeIcon,
  Tag,
  Building,
  FileText,
  Trash2,
  Printer,
  Edit2,
  Check,
  RotateCcw,
} from 'lucide-react-native';
import { StockSaleItem, StaffPermissions, Product } from '../types';
import { productService } from '../services/productService';
import { movementService } from '../services/movementService';
import {
  parseSaleNote,
  getChannelBadge,
  EDITABLE_PAYMENT_OPTIONS,
  DEFAULT_EDITABLE_CHANNELS,
  detectSalePaymentMeta,
  rewriteSaleNotePaymentAndChannel,
} from '../utils/saleUtils';
import {
  BankTariffSetting,
  calculateCredit,
  getAvailableMonths,
  getMergedCreditBanks,
} from '../utils/creditCalculator';
import { receiptService, SaleReceiptData } from '../services/receiptService';
import { supabase } from '../config/supabase';

interface SaleDetailModalProps {
  visible: boolean;
  sale: StockSaleItem | null;
  onClose: () => void;
  onDelete?: (sale: StockSaleItem) => void;
  canDelete?: boolean;
  permissions: StaffPermissions;
  onUpdateSale?: (sale: StockSaleItem) => void;
  onReturnOrExchange?: (sale: StockSaleItem) => void;
}

export const SaleDetailModal: React.FC<SaleDetailModalProps> = ({
  visible,
  sale,
  onClose,
  onDelete,
  canDelete = false,
  permissions,
  onUpdateSale,
  onReturnOrExchange,
}) => {
  const insets = useSafeAreaInsets();
  const [currentSale, setCurrentSale] = useState<StockSaleItem | null>(sale);
  const [isEditingDiscount, setIsEditingDiscount] = useState(false);
  const [discountType, setDiscountType] = useState<'amount' | 'percent'>('amount');
  const [discountInput, setDiscountInput] = useState('');
  const [savingDiscount, setSavingDiscount] = useState(false);
  const [reprinting, setReprinting] = React.useState(false);

  // Payment & Channel editor state
  const [editingMetaMode, setEditingMetaMode] = useState<'channel' | 'payment' | null>(null);
  const [editChannel, setEditChannel] = useState('Mağaza');
  const [customChannelInput, setCustomChannelInput] = useState('');
  const [editPaymentKey, setEditPaymentKey] = useState('cash');
  const [editBank, setEditBank] = useState<string>('Birkart');
  const [editMonths, setEditMonths] = useState<number>(12);
  const [editDownpayment, setEditDownpayment] = useState('');
  const [editDownpaymentMethod, setEditDownpaymentMethod] = useState<'cash' | 'terminal' | 'card'>('cash');
  const [editBirmarketCategory, setEditBirmarketCategory] = useState<'Alətlər' | 'Aksesuarlar'>('Alətlər');
  const [editBirmarketNoCommission, setEditBirmarketNoCommission] = useState(false);
  const [editSplitCash, setEditSplitCash] = useState('');
  const [editSplitCard, setEditSplitCard] = useState('');
  const [editSplitTerminal, setEditSplitTerminal] = useState('');
  const [editSplitCredit, setEditSplitCredit] = useState('');
  const [editSplitCreditBank, setEditSplitCreditBank] = useState('Birkart');
  const [editSplitCreditMonths, setEditSplitCreditMonths] = useState(12);
  const [savingMeta, setSavingMeta] = useState(false);
  const [bankTariffs, setBankTariffs] = useState<BankTariffSetting[]>([]);

  useEffect(() => {
    if (!visible) return;
    supabase
      .from('bank_credit_tariffs')
      .select('bank_name, months, bank_percent, tax_percent, store_percent')
      .then(({ data }) => {
        if (Array.isArray(data)) setBankTariffs(data as BankTariffSetting[]);
      });
  }, [visible]);

  const bankList = React.useMemo(() => getMergedCreditBanks(bankTariffs), [bankTariffs]);

  useEffect(() => {
    setCurrentSale(sale);
    setIsEditingDiscount(false);
    setDiscountInput('');
    setEditingMetaMode(null);
  }, [sale]);

  const activeSale = currentSale || sale;
  if (!activeSale) return null;

  // Resolve full product data
  const cachedProducts = productService.getCachedProducts() || [];
  const prod: Product | undefined =
    activeSale.product || cachedProducts.find((p) => p.id === activeSale.product_id);

  const quantity = Math.abs(Number(activeSale.quantity) || 1);
  const saleInfo = parseSaleNote(activeSale.notes, prod, quantity);
  const unitLabel = prod?.unit || 'əd.';
  const channelBadge = getChannelBadge(saleInfo.channel);

  // Access rights
  const isAdmin = permissions.isOwnerOrAdmin;
  const canViewCost = permissions.canViewCostPrices;
  const canViewSupplier = permissions.canViewSupplier;
  const canViewStock = permissions.canViewStockStats;
  const canEditSaleMeta = Boolean(permissions.canEditSalePaymentAndChannel || permissions.isOwnerOrAdmin);

  const openMetaEditor = (mode: 'channel' | 'payment') => {
    const ch = saleInfo.channel || 'Mağaza';
    if (DEFAULT_EDITABLE_CHANNELS.includes(ch)) {
      setEditChannel(ch);
      setCustomChannelInput('');
    } else {
      setEditChannel('__custom__');
      setCustomChannelInput(ch);
    }

    const detected = detectSalePaymentMeta(saleInfo, activeSale.notes || '');
    setEditPaymentKey(detected.paymentKey === '__keep__' ? 'cash' : detected.paymentKey);
    setEditBank(detected.bank || 'Birkart');
    setEditMonths(detected.months || 12);
    setEditDownpayment(detected.downpaymentAmount || '');
    setEditDownpaymentMethod(detected.downpaymentMethod || 'cash');
    setEditBirmarketCategory(detected.birmarketCategory);
    setEditBirmarketNoCommission(detected.birmarketNoCommission);
    setEditSplitCash(detected.splitCash > 0 ? String(detected.splitCash) : '');
    setEditSplitCard(detected.splitCard > 0 ? String(detected.splitCard) : '');
    setEditSplitTerminal(detected.splitTerminal > 0 ? String(detected.splitTerminal) : '');
    setEditSplitCredit(detected.splitCredit > 0 ? String(detected.splitCredit) : '');
    setEditSplitCreditBank(detected.splitCreditBank || 'Birkart');
    setEditSplitCreditMonths(detected.splitCreditMonths || 12);
    setEditingMetaMode(mode);
  };

  const handleSaveMeta = async () => {
    if (!canEditSaleMeta || !editingMetaMode) return;

    const effectiveChannel =
      editingMetaMode === 'payment'
        ? (saleInfo.channel || 'Mağaza')
        : (editChannel === '__custom__' ? customChannelInput : editChannel).trim();

    if (editingMetaMode === 'channel' && !effectiveChannel) {
      Alert.alert('Xəta', 'Satış kanalını daxil edin');
      return;
    }

    const effectivePaymentKey = editingMetaMode === 'channel' ? '__keep__' : editPaymentKey;
    const sCash = Math.max(0, parseFloat(editSplitCash.replace(',', '.')) || 0);
    const sCard = Math.max(0, parseFloat(editSplitCard.replace(',', '.')) || 0);
    const sTerminal = Math.max(0, parseFloat(editSplitTerminal.replace(',', '.')) || 0);
    const sCredit = Math.max(0, parseFloat(editSplitCredit.replace(',', '.')) || 0);
    const expectedTotal = Number(saleInfo.totalAmount || 0);

    if (effectivePaymentKey === 'split') {
      const splitSum = Number((sCash + sCard + sTerminal + sCredit).toFixed(2));
      if (splitSum <= 0) {
        Alert.alert('Xəta', 'Qarışıq ödəniş məbləğlərini daxil edin');
        return;
      }
      if (expectedTotal > 0 && Math.abs(splitSum - expectedTotal) > 0.05) {
        Alert.alert(
          'Xəta',
          `Qarışıq ödənişlərin cəmi (₼${splitSum.toFixed(2)}) çek məbləğinə (₼${expectedTotal.toFixed(2)}) bərabər olmalıdır`
        );
        return;
      }
    }

    const numDown = Math.max(0, parseFloat(editDownpayment.replace(',', '.')) || 0);
    if (effectivePaymentKey === 'credit' && numDown > expectedTotal) {
      Alert.alert('Xəta', 'İlkin ödəniş məhsul dəyərindən çox ola bilməz');
      return;
    }

    setSavingMeta(true);
    try {
      const rawNotes = activeSale.notes || '';
      const saleIdMatch = rawNotes.match(/\[SaleID:\s*([a-zA-Z0-9_-]+)\]/i);
      const linkedSaleId = saleIdMatch ? saleIdMatch[1] : null;

      const netPrincipal = Math.max(0, expectedTotal - numDown);
      const creditCalc = calculateCredit(netPrincipal, editBank as any, editMonths, false, bankTariffs);
      const splitCreditCalc = calculateCredit(sCredit, editSplitCreditBank as any, editSplitCreditMonths, false, bankTariffs);
      const birmRate = editBirmarketNoCommission ? 0 : editBirmarketCategory === 'Aksesuarlar' ? 0.14 : 0.11;
      const birmGross = Number((expectedTotal / (1 - birmRate)).toFixed(2));

      const rewriteOpts = {
        channel: effectiveChannel,
        paymentKey: effectivePaymentKey,
        bank: editBank,
        months: editMonths,
        downpaymentAmount: numDown,
        downpaymentMethod: editDownpaymentMethod,
        creditContractTotal: creditCalc.contractTotal,
        creditMonthlyPayment: creditCalc.monthlyPayment,
        creditGrossAmount: creditCalc.grossAmount,
        creditPureProfit: netPrincipal,
        creditNetAmount: netPrincipal,
        birmarketCategory: editBirmarketCategory,
        birmarketNoCommission: editBirmarketNoCommission,
        birmarketGrossAmount: birmGross,
        birmarketPureProfit: expectedTotal,
        splitCash: sCash,
        splitCard: sCard,
        splitTerminal: sTerminal,
        splitCredit: sCredit,
        splitCreditBank: editSplitCreditBank,
        splitCreditMonths: editSplitCreditMonths,
        splitCreditContract: splitCreditCalc.contractTotal,
      };

      const ownerId = (activeSale as any).user_id;
      let targetRows: Array<{ id: string; notes?: string }> = [activeSale];
      if (linkedSaleId && ownerId) {
        const { data: siblingRows, error: sibErr } = await supabase
          .from('stock_dispatches')
          .select('id, notes')
          .eq('user_id', ownerId)
          .ilike('notes', `%[SaleID: ${linkedSaleId}]%`);
        if (!sibErr && Array.isArray(siblingRows) && siblingRows.length > 0) {
          targetRows = siblingRows;
        }
      }

      let refreshedActive: StockSaleItem | null = null;
      for (const row of targetRows) {
        const updatedNotes = rewriteSaleNotePaymentAndChannel(row.notes || '', rewriteOpts);
        const { error: updErr } = await supabase
          .from('stock_dispatches')
          .update({ notes: updatedNotes })
          .eq('id', row.id);
        if (updErr) throw updErr;
        if (row.id === activeSale.id) {
          refreshedActive = { ...activeSale, notes: updatedNotes };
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
        notes: rewriteSaleNotePaymentAndChannel(rawNotes, rewriteOpts),
      };

      movementService.invalidateCache();
      setCurrentSale(finalSaleObj);
      setEditingMetaMode(null);
      Alert.alert(
        'Uğur',
        editingMetaMode === 'channel'
          ? 'Satış kanalı yeniləndi!'
          : 'Ödəniş üsulu yeniləndi! Kassa və hesabatlar yeniləndi.'
      );
      onUpdateSale?.(finalSaleObj);
    } catch (err: any) {
      Alert.alert('Xəta', err?.message || 'Yeniləmə zamanı xəta baş verdi');
    } finally {
      setSavingMeta(false);
    }
  };

  // Format date and time matching web exactly
  const createdDate = activeSale.created_at ? new Date(activeSale.created_at) : null;
  const issuedDate = activeSale.issued_at ? new Date(activeSale.issued_at) : null;
  const primaryDate = createdDate && !isNaN(createdDate.getTime()) ? createdDate : (issuedDate || new Date());

  const dateStr = !isNaN(primaryDate.getTime())
    ? primaryDate.toLocaleDateString('ru-RU')
    : (activeSale.issued_at || '—');

  const timeStr = createdDate && !isNaN(createdDate.getTime())
    ? createdDate.toLocaleTimeString('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : (issuedDate && !isNaN(issuedDate.getTime()) && (activeSale.issued_at?.includes('T') || activeSale.issued_at?.includes(':'))
        ? issuedDate.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
        : '');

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
      Alert.alert('Xəta', 'Düzgün endirim daxil edin');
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
        .select('*')
        .single();

      if (dispError) throw dispError;

      // 4. Update linked retail_sales if present
      const saleIdMatch = rawNotes.match(/\[SaleID:\s*([a-zA-Z0-9_-]+)\]/i);
      const linkedSaleId = saleIdMatch ? saleIdMatch[1] : null;

      if (linkedSaleId) {
        try {
          await supabase
            .from('retail_sale_items')
            .update({
              total: previewNewTotal,
              discount_amount: calculatedDiscountAmount,
              price_at_sale: quantity > 0 ? (previewNewTotal / quantity) : previewNewTotal
            })
            .eq('sale_id', linkedSaleId)
            .eq('product_id', activeSale.product_id);

          // Sum across ALL line items of the receipt so multi-item sales stay accurate
          const { data: allItems } = await supabase
            .from('retail_sale_items')
            .select('total, discount_amount')
            .eq('sale_id', linkedSaleId);

          if (Array.isArray(allItems) && allItems.length > 0) {
            const receiptNewTotal = allItems.reduce((sum, it) => sum + Number(it.total || 0), 0);
            const receiptNewDisc = allItems.reduce((sum, it) => sum + Number(it.discount_amount || 0), 0);
            await supabase
              .from('retail_sales')
              .update({
                total_amount: Number(receiptNewTotal.toFixed(2)),
                discount_amount: Number(receiptNewDisc.toFixed(2))
              })
              .eq('id', linkedSaleId);
          } else {
            await supabase
              .from('retail_sales')
              .update({
                total_amount: previewNewTotal,
                discount_amount: calculatedDiscountAmount
              })
              .eq('id', linkedSaleId);
          }
        } catch (rErr) {
          console.warn('Could not update linked retail_sales:', rErr);
        }
      }

      const refreshedSale: StockSaleItem = {
        ...activeSale,
        notes: updatedNotes,
        ...(updatedRecord || {})
      };
      setCurrentSale(refreshedSale);
      setIsEditingDiscount(false);
      Alert.alert('Uğur', 'Endirim uğurla tətbiq edildi! Çek və hesabat məbləği yeniləndi.');

      if (onUpdateSale) {
        onUpdateSale(refreshedSale);
      }
    } catch (err: any) {
      console.error('Error updating discount in mobile:', err);
      Alert.alert('Xəta', err.message || 'Xəta baş verdi');
    } finally {
      setSavingDiscount(false);
    }
  };

  const handleCall = (phone: string) => {
    const cleanPhone = phone.replace(/[^\d+]/g, '');
    if (!cleanPhone) return;
    Linking.openURL(`tel:${cleanPhone}`).catch(() => {
      Alert.alert('Zəng xətası', `Telefon nömrəsi: ${phone}`);
    });
  };

  const handleReprint = async () => {
    setReprinting(true);
    try {
      const receiptData: SaleReceiptData = {
        saleId: activeSale.id,
        receiptNumber: activeSale.id ? `D${activeSale.id.replace(/-/g, '').slice(0, 7).toUpperCase()}` : undefined,
        transactionId: activeSale.id,
        date: primaryDate,
        warehouseName: (activeSale as any).warehouse_name || 'DÜKKAN - ƏHMƏDLİ',
        cashierName: 'Kassir',
        items: [
          {
            name: prod?.name || saleInfo.cleanNote || 'Məhsul',
            quantity,
            price: saleInfo.unitPrice,
            total: saleInfo.totalAmount,
            unit: unitLabel,
          },
        ],
        subtotal: saleInfo.unitPrice * quantity,
        discountAmount:
          saleInfo.discount && saleInfo.discount > 0
            ? Math.max(0, saleInfo.unitPrice * quantity - saleInfo.totalAmount)
            : 0,
        total: saleInfo.totalAmount,
        paymentMethod: saleInfo.paymentMethod || 'Nağd',
        notes: saleInfo.cleanNote || `POS Satış #${activeSale.id.slice(0, 8).toUpperCase()}`,
        creditDetails: saleInfo.months ? {
          bank: saleInfo.bank || 'Birkart',
          months: saleInfo.months,
          monthlyPayment: saleInfo.totalAmount / (saleInfo.months || 1),
          contractTotal: saleInfo.totalAmount,
        } : undefined,
        splitDetails: saleInfo.splitDetails?.hasSplit ? {
          cash: saleInfo.splitDetails.cash,
          card: saleInfo.splitDetails.cardTransfer,
          terminal: saleInfo.splitDetails.terminal,
          credit: saleInfo.splitDetails.credit,
          creditBank: saleInfo.bank || undefined,
          creditMonths: saleInfo.months || undefined,
        } : undefined,
        birmarketDetails: saleInfo.birmarketCategory ? {
          category: saleInfo.birmarketCategory === 'Aksesuarlar' ? 'Aksesuarlar' : 'Alətlər',
          grossAmount: saleInfo.kassaAmount ?? saleInfo.totalAmount,
          pureProfit: saleInfo.profit ?? 0,
          noCommission: /komissiyas[ıi]z/i.test(saleInfo.rawNotes || ''),
        } : undefined,
        depositDetails: saleInfo.advanceAmount ? {
          advanceAmount: saleInfo.advanceAmount,
          advanceRecipient: saleInfo.advanceRecipient || undefined,
          remainingBalance: Math.max(0, saleInfo.totalAmount - saleInfo.advanceAmount)
        } : undefined,
        salesChannel: saleInfo.channel || undefined,
        clientName: saleInfo.customerName || undefined,
        clientPhone: saleInfo.customerPhone || undefined,
      };

      await receiptService.printReceipt(receiptData);
    } catch (e: any) {
      Alert.alert('Çap Xətası', e.message || 'Çek çap edilə bilmədi');
    } finally {
      setReprinting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.iconCircle}>
                <Receipt size={22} color="#60A5FA" />
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.titleRow}>
                  <Text style={styles.headerTitle} numberOfLines={1}>
                    Satış Haqqında Məlumat
                  </Text>
                  <View style={styles.completedBadge}>
                    <CheckCircle2 size={11} color="#34D399" />
                    <Text style={styles.completedBadgeText}>Tamamlandı</Text>
                  </View>
                </View>
                <View style={styles.headerSubRow}>
                  <Text style={styles.codeText}>
                    #{activeSale.id.slice(0, 8).toUpperCase()}
                  </Text>
                  <Text style={styles.dotSeparator}>•</Text>
                  <Calendar size={12} color="#9CA3AF" />
                  <Text style={styles.dateSubText}>
                    {dateStr} {timeStr}
                  </Text>
                </View>
              </View>
            </View>
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <X size={20} color="#D1D5DB" />
            </TouchableOpacity>
          </View>

          {/* Content */}
          <ScrollView
            style={styles.scrollBody}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* 1. Financial KPI Cards — Admin Only */}
            {isAdmin && (
              <View style={styles.kpiGrid}>
                {/* Total Sale */}
                <View style={[styles.kpiCard, styles.kpiCardGreen]}>
                  <View style={styles.kpiTop}>
                    <Text style={[styles.kpiLabel, { color: '#059669' }]}>
                      CƏMİ MƏBLƏĞ
                    </Text>
                    <DollarSign size={14} color="#059669" />
                  </View>
                  <Text style={[styles.kpiVal, { color: '#047857' }]}>
                    ₼{saleInfo.totalAmount.toFixed(2)}
                  </Text>
                  <View style={styles.kpiSubRow}>
                    <Text style={[styles.kpiSubText, { color: '#059669' }]}>
                      ₼{saleInfo.unitPrice.toFixed(2)} / {unitLabel}
                    </Text>
                    {saleInfo.discount > 0 && (
                      <Text style={styles.discountPill}>
                        -{saleInfo.discount.toFixed(2)} ₼
                      </Text>
                    )}
                  </View>
                </View>

                {/* Quantity */}
                <View style={[styles.kpiCard, styles.kpiCardBlue]}>
                  <View style={styles.kpiTop}>
                    <Text style={[styles.kpiLabel, { color: '#2563EB' }]}>
                      MİQDAR
                    </Text>
                    <Package size={14} color="#2563EB" />
                  </View>
                  <Text style={[styles.kpiVal, { color: '#1D4ED8' }]}>
                    {quantity} <Text style={{ fontSize: 13, fontWeight: '700' }}>{unitLabel}</Text>
                  </Text>
                  <Text style={[styles.kpiSubText, { color: '#3B82F6' }]} numberOfLines={1}>
                    {canViewStock && prod?.stock_quantity != null
                      ? `Qalıq: ${prod.stock_quantity} ${unitLabel}`
                      : 'Satış qeydə alındı'}
                  </Text>
                </View>

                {/* Payment Method */}
                <View style={[styles.kpiCard, styles.kpiCardPurple]}>
                  <View style={styles.kpiTop}>
                    <Text style={[styles.kpiLabel, { color: '#9333EA' }]}>
                      ÖDƏNİŞ
                    </Text>
                    <CreditCard size={14} color="#9333EA" />
                  </View>
                  <Text style={[styles.kpiVal, { color: '#7E22CE', fontSize: 15 }]} numberOfLines={1}>
                    {saleInfo.paymentMethod}
                  </Text>
                  <Text style={[styles.kpiSubText, { color: '#A855F7' }]} numberOfLines={1}>
                    {saleInfo.channel}
                  </Text>
                </View>

                {/* Profit & Cost */}
                <View style={[styles.kpiCard, styles.kpiCardAmber]}>
                  <View style={styles.kpiTop}>
                    <Text style={[styles.kpiLabel, { color: '#D97706' }]}>
                      MƏNFƏƏT
                    </Text>
                    <TrendingUp size={14} color="#D97706" />
                  </View>
                  <Text style={[styles.kpiVal, { color: '#B45309' }]}>
                    +₼
                    {saleInfo.profit !== null
                      ? saleInfo.profit.toFixed(2)
                      : (saleInfo.totalAmount - saleInfo.totalCost).toFixed(2)}
                  </Text>
                  <Text style={[styles.kpiSubText, { color: '#D97706' }]} numberOfLines={1}>
                    {canViewCost ? `Maya: ₼${saleInfo.totalCost.toFixed(2)}` : 'Gəlir'}
                  </Text>
                </View>
              </View>
            )}

            {/* 2. Product Box */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeaderRow}>
                <View style={styles.sectionTitleWrap}>
                  <Package size={15} color="#2563EB" />
                  <Text style={styles.sectionTitle}>MƏHSUL MƏLUMATI</Text>
                </View>
                {prod?.category ? (
                  <View style={styles.catBadge}>
                    <Text style={styles.catBadgeText}>{prod.category}</Text>
                  </View>
                ) : null}
              </View>

              <Text style={styles.productNameText}>
                {activeSale.product_name || prod?.name || 'Məhsul'}
              </Text>

              <View style={styles.badgesRow}>
                {activeSale.barcode || prod?.barcode ? (
                  <View style={styles.barcodeBadge}>
                    <BarcodeIcon size={12} color="#4B5563" />
                    <Text style={styles.barcodeBadgeText}>
                      {activeSale.barcode || prod?.barcode}
                    </Text>
                  </View>
                ) : null}

                {canViewSupplier && prod?.supplier_name ? (
                  <View style={styles.supplierBadge}>
                    <Building size={11} color="#059669" />
                    <Text style={styles.supplierBadgeText} numberOfLines={1}>
                      {prod.supplier_name}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.unitBadge}>
                  <Text style={styles.unitBadgeText}>
                    {quantity} {unitLabel}
                  </Text>
                </View>
              </View>
            </View>

            {/* 3. Customer Info */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeaderRow}>
                <View style={styles.sectionTitleWrap}>
                  <User size={15} color="#4F46E5" />
                  <Text style={styles.sectionTitle}>MÜŞTƏRİ MƏLUMATI</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={[styles.channelPill, { backgroundColor: channelBadge.bg, borderColor: channelBadge.border }]}>
                    <Text style={[styles.channelPillText, { color: channelBadge.text }]}>
                      {channelBadge.label}
                    </Text>
                  </View>
                  {canEditSaleMeta && (
                    <TouchableOpacity
                      style={styles.metaPencilBtn}
                      onPress={() => openMetaEditor('channel')}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Edit2 size={13} color="#7C3AED" />
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              {editingMetaMode === 'channel' && (
                <View style={styles.metaEditBox}>
                  <Text style={styles.metaEditTitle}>Satış Kanalını Dəyiş</Text>
                  <View style={styles.metaChipsWrap}>
                    {DEFAULT_EDITABLE_CHANNELS.map((ch) => {
                      const active = editChannel === ch;
                      return (
                        <TouchableOpacity
                          key={ch}
                          style={[styles.metaChip, active && styles.metaChipActive]}
                          onPress={() => setEditChannel(ch)}
                        >
                          <Text style={[styles.metaChipText, active && styles.metaChipTextActive]}>{ch}</Text>
                        </TouchableOpacity>
                      );
                    })}
                    <TouchableOpacity
                      style={[styles.metaChip, editChannel === '__custom__' && styles.metaChipActive]}
                      onPress={() => setEditChannel('__custom__')}
                    >
                      <Text style={[styles.metaChipText, editChannel === '__custom__' && styles.metaChipTextActive]}>
                        Digər...
                      </Text>
                    </TouchableOpacity>
                  </View>
                  {editChannel === '__custom__' && (
                    <TextInput
                      style={styles.metaInput}
                      placeholder="Kanal adını yazın..."
                      placeholderTextColor="#9CA3AF"
                      value={customChannelInput}
                      onChangeText={setCustomChannelInput}
                    />
                  )}
                  <View style={styles.metaActionsRow}>
                    <TouchableOpacity style={styles.metaCancelBtn} onPress={() => setEditingMetaMode(null)}>
                      <Text style={styles.metaCancelBtnText}>Ləğv et</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.metaSaveBtn}
                      onPress={handleSaveMeta}
                      disabled={savingMeta}
                    >
                      {savingMeta ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <Text style={styles.metaSaveBtnText}>Yadda saxla</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {saleInfo.customerName ? (
                <View style={styles.customerBox}>
                  <Text style={styles.customerName}>{saleInfo.customerName}</Text>
                  {saleInfo.customerPhone && (
                    <TouchableOpacity
                      style={styles.phoneBtn}
                      onPress={() => handleCall(saleInfo.customerPhone!)}
                      activeOpacity={0.8}
                    >
                      <Phone size={14} color="#2563EB" />
                      <Text style={styles.phoneText}>{saleInfo.customerPhone}</Text>
                      <Text style={styles.callHint}>(Zəng et)</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ) : (
                <Text style={styles.standardCustomerText}>
                  Standart / Qeydiyyatsız alıcı (Anonim satış)
                </Text>
              )}
            </View>

            {/* 4. Payment & Financial Details */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeaderRow}>
                <View style={styles.sectionTitleWrap}>
                  <CreditCard size={15} color="#9333EA" />
                  <Text style={styles.sectionTitle}>ÖDƏNİŞ VƏ QİYMƏT</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={styles.payMethodBadge}>
                    <Text style={styles.payMethodText}>{saleInfo.paymentMethod}</Text>
                  </View>
                  {canEditSaleMeta && (
                    <TouchableOpacity
                      style={styles.metaPencilBtn}
                      onPress={() => openMetaEditor('payment')}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Edit2 size={13} color="#7C3AED" />
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              {editingMetaMode === 'payment' && (
                <View style={styles.metaEditBox}>
                  <Text style={styles.metaEditTitle}>Ödəniş Üsulunu Dəyiş</Text>
                  <View style={styles.metaChipsWrap}>
                    {EDITABLE_PAYMENT_OPTIONS.map((opt) => {
                      const active = editPaymentKey === opt.key;
                      return (
                        <TouchableOpacity
                          key={opt.key}
                          style={[styles.metaChip, active && styles.metaChipActive]}
                          onPress={() => setEditPaymentKey(opt.key)}
                        >
                          <Text style={[styles.metaChipText, active && styles.metaChipTextActive]}>{opt.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {editPaymentKey === 'credit' && (
                    <View style={styles.metaSubBlock}>
                      <Text style={styles.smallMetaLabel}>Bank</Text>
                      <View style={styles.metaChipsWrap}>
                        {bankList.map((b) => (
                          <TouchableOpacity
                            key={b}
                            style={[styles.metaChip, editBank === b && styles.metaChipActive]}
                            onPress={() => {
                              setEditBank(b);
                              const mList = getAvailableMonths(b, bankTariffs);
                              if (mList.length > 0 && !mList.includes(editMonths)) {
                                setEditMonths(mList[0]);
                              }
                            }}
                          >
                            <Text style={[styles.metaChipText, editBank === b && styles.metaChipTextActive]}>{b}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>

                      <Text style={[styles.smallMetaLabel, { marginTop: 6 }]}>Müddət (Ay)</Text>
                      <View style={styles.metaChipsWrap}>
                        {getAvailableMonths(editBank, bankTariffs).map((mNum) => {
                          return (
                            <TouchableOpacity
                              key={mNum}
                              style={[styles.metaChip, editMonths === mNum && styles.metaChipActive]}
                              onPress={() => setEditMonths(mNum)}
                            >
                              <Text style={[styles.metaChipText, editMonths === mNum && styles.metaChipTextActive]}>
                                {mNum} ay
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>

                      <Text style={[styles.smallMetaLabel, { marginTop: 6 }]}>İlkin ödəniş (₼, istəyə bağlı)</Text>
                      <TextInput
                        style={styles.metaInput}
                        keyboardType="decimal-pad"
                        placeholder="0.00"
                        placeholderTextColor="#9CA3AF"
                        value={editDownpayment}
                        onChangeText={setEditDownpayment}
                      />
                    </View>
                  )}

                  {editPaymentKey === 'split' && (
                    <View style={styles.metaSubBlock}>
                      <Text style={styles.smallMetaLabel}>Qarışıq Ödəniş Bölgüsü (Cəmi: ₼{saleInfo.totalAmount.toFixed(2)})</Text>
                      <View style={styles.splitInputsGrid}>
                        <View style={styles.splitInputCell}>
                          <Text style={styles.splitInputLabel}>Nağd (₼)</Text>
                          <TextInput
                            style={styles.metaInput}
                            keyboardType="decimal-pad"
                            placeholder="0"
                            placeholderTextColor="#9CA3AF"
                            value={editSplitCash}
                            onChangeText={setEditSplitCash}
                          />
                        </View>
                        <View style={styles.splitInputCell}>
                          <Text style={styles.splitInputLabel}>Kartdan karta (₼)</Text>
                          <TextInput
                            style={styles.metaInput}
                            keyboardType="decimal-pad"
                            placeholder="0"
                            placeholderTextColor="#9CA3AF"
                            value={editSplitCard}
                            onChangeText={setEditSplitCard}
                          />
                        </View>
                        <View style={styles.splitInputCell}>
                          <Text style={styles.splitInputLabel}>POS Terminal (₼)</Text>
                          <TextInput
                            style={styles.metaInput}
                            keyboardType="decimal-pad"
                            placeholder="0"
                            placeholderTextColor="#9CA3AF"
                            value={editSplitTerminal}
                            onChangeText={setEditSplitTerminal}
                          />
                        </View>
                        <View style={styles.splitInputCell}>
                          <Text style={styles.splitInputLabel}>Kredit (₼)</Text>
                          <TextInput
                            style={styles.metaInput}
                            keyboardType="decimal-pad"
                            placeholder="0"
                            placeholderTextColor="#9CA3AF"
                            value={editSplitCredit}
                            onChangeText={setEditSplitCredit}
                          />
                        </View>
                      </View>
                    </View>
                  )}

                  {editPaymentKey === 'birmarket' && (
                    <View style={styles.metaSubBlock}>
                      <View style={styles.metaChipsWrap}>
                        {(['Alətlər', 'Aksesuarlar'] as const).map((cat) => (
                          <TouchableOpacity
                            key={cat}
                            style={[styles.metaChip, editBirmarketCategory === cat && styles.metaChipActive]}
                            onPress={() => setEditBirmarketCategory(cat)}
                          >
                            <Text style={[styles.metaChipText, editBirmarketCategory === cat && styles.metaChipTextActive]}>
                              {cat}
                            </Text>
                          </TouchableOpacity>
                        ))}
                        <TouchableOpacity
                          style={[styles.metaChip, editBirmarketNoCommission && styles.metaChipActive]}
                          onPress={() => setEditBirmarketNoCommission(!editBirmarketNoCommission)}
                        >
                          <Text style={[styles.metaChipText, editBirmarketNoCommission && styles.metaChipTextActive]}>
                            Komissiyasız
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}

                  <View style={styles.metaActionsRow}>
                    <TouchableOpacity style={styles.metaCancelBtn} onPress={() => setEditingMetaMode(null)}>
                      <Text style={styles.metaCancelBtnText}>Ləğv et</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.metaSaveBtn}
                      onPress={handleSaveMeta}
                      disabled={savingMeta}
                    >
                      {savingMeta ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <Text style={styles.metaSaveBtnText}>Yadda saxla</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              <View style={styles.dataRows}>
                <View style={styles.dataRow}>
                  <Text style={styles.dataLabel}>Vahid satış qiyməti:</Text>
                  <Text style={styles.dataValBold}>₼{saleInfo.unitPrice.toFixed(2)}</Text>
                </View>

                <View style={styles.dataRow}>
                  <Text style={styles.dataLabel}>Satılan miqdar:</Text>
                  <Text style={styles.dataValBold}>
                    {quantity} {unitLabel}
                  </Text>
                </View>

                {saleInfo.discount > 0 && (
                  <>
                    <View style={styles.dataRow}>
                      <Text style={styles.dataLabel}>Endirimsiz məbləğ:</Text>
                      <Text style={styles.dataValStrikethrough}>
                        ₼{saleInfo.originalGross.toFixed(2)}
                      </Text>
                    </View>

                    <View style={[styles.dataRow, styles.discountRow]}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Tag size={13} color="#DC2626" />
                        <Text style={styles.discountLabel}>Tətbiq edilmiş endirim:</Text>
                      </View>
                      <Text style={styles.discountVal}>-₼{saleInfo.discount.toFixed(2)}</Text>
                    </View>
                  </>
                )}

                {saleInfo.months && (
                  <View style={styles.dataRow}>
                    <Text style={styles.dataLabel}>Kredit müddəti:</Text>
                    <Text style={styles.dataValBold}>{saleInfo.months} ay</Text>
                  </View>
                )}

                {canViewCost && (
                  <View style={styles.dataRow}>
                    <Text style={styles.dataLabel}>Vahid maya qiyməti:</Text>
                    <Text style={styles.dataValMaya}>
                      ₼{saleInfo.costPrice.toFixed(2)}
                    </Text>
                  </View>
                )}

                <View style={styles.divider} />

                <View style={styles.dataRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.totalLabel}>Yekun ödənən məbləğ:</Text>
                    <TouchableOpacity
                      onPress={handleStartEditDiscount}
                      style={styles.editDiscountBtnMini}
                    >
                      <Edit2 size={10} color="#2563EB" />
                      <Text style={styles.editDiscountBtnMiniText}>
                        {saleInfo.discount > 0 ? 'Endirimi dəyiş' : '+ Endirim'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.totalVal}>₼{saleInfo.totalAmount.toFixed(2)}</Text>
                </View>

                {saleInfo.advanceAmount ? (
                  <>
                    <View style={styles.divider} />
                    <View style={styles.dataRow}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#D97706' }}>Ödənilən Avans:</Text>
                      <Text style={{ fontSize: 13, fontWeight: '900', color: '#D97706' }}>₼{saleInfo.advanceAmount.toFixed(2)}</Text>
                    </View>
                    {saleInfo.advanceRecipient ? (
                      <View style={styles.dataRow}>
                        <Text style={styles.dataLabel}>Avans alan (İşçi/Usta):</Text>
                        <Text style={styles.dataValBold}>{saleInfo.advanceRecipient}</Text>
                      </View>
                    ) : null}
                    <View style={styles.dataRow}>
                      <Text style={styles.dataLabel}>Qalıq borc:</Text>
                      <Text style={{ fontSize: 13, fontWeight: '900', color: '#2563EB' }}>
                        ₼{Math.max(0, saleInfo.totalAmount - saleInfo.advanceAmount).toFixed(2)}
                      </Text>
                    </View>
                  </>
                ) : null}
              </View>
            </View>

            {/* Inline Discount Editor */}
            {isEditingDiscount ? (
              <View style={styles.editDiscountCard}>
                <View style={styles.editDiscountHeader}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Tag size={14} color="#1D4ED8" />
                    <Text style={styles.editDiscountTitle}>Endirimi redaktə et</Text>
                  </View>
                  <View style={styles.toggleRow}>
                    <TouchableOpacity
                      onPress={() => setDiscountType('amount')}
                      style={[styles.toggleBtn, discountType === 'amount' && styles.toggleBtnActive]}
                    >
                      <Text style={[styles.toggleBtnText, discountType === 'amount' && styles.toggleBtnTextActive]}>
                        ₼ Məbləğ
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => setDiscountType('percent')}
                      style={[styles.toggleBtn, discountType === 'percent' && styles.toggleBtnActive]}
                    >
                      <Text style={[styles.toggleBtnText, discountType === 'percent' && styles.toggleBtnTextActive]}>
                        % Faiz
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.editDiscountInputsRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.smallMetaLabel}>İlkin Məbləğ</Text>
                    <Text style={styles.grossText}>₼{originalGross.toFixed(2)}</Text>
                  </View>

                  <View style={{ flex: 1.4 }}>
                    <Text style={styles.smallMetaLabel}>
                      {discountType === 'amount' ? 'Endirim (₼)' : 'Endirim (%)'}
                    </Text>
                    <View style={styles.discInputWrap}>
                      <Text style={styles.discInputPrefix}>
                        {discountType === 'amount' ? '₼' : '%'}
                      </Text>
                      <TextInput
                        style={styles.discTextInput}
                        value={discountInput}
                        onChangeText={setDiscountInput}
                        keyboardType="decimal-pad"
                        placeholder="0.00"
                      />
                    </View>
                  </View>

                  <View style={{ flex: 1.2, alignItems: 'flex-end' }}>
                    <Text style={styles.smallMetaLabel}>Yeni Yekun</Text>
                    <Text style={styles.newTotalText}>₼{previewNewTotal.toFixed(2)}</Text>
                  </View>
                </View>

                <Text style={styles.editDiscountNotice}>
                  ℹ️ Çekin tarixi ({dateStr}, {timeStr}) dəyişməyəcək, hesabatlarda və kassada məbləğ yenilənəcək.
                </Text>

                <View style={styles.editDiscountActions}>
                  <TouchableOpacity
                    style={styles.cancelEditBtn}
                    onPress={() => setIsEditingDiscount(false)}
                  >
                    <Text style={styles.cancelEditBtnText}>Ləğv et</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.saveEditBtn}
                    onPress={handleSaveDiscount}
                    disabled={savingDiscount}
                  >
                    {savingDiscount ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <>
                        <Check size={14} color="#fff" />
                        <Text style={styles.saveEditBtnText}>Yadda saxla</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            {/* 5. Custom Notes */}
            {saleInfo.cleanNote ? (
              <View style={styles.noteCard}>
                <View style={styles.noteHeader}>
                  <FileText size={14} color="#B45309" />
                  <Text style={styles.noteTitle}>QEYD / AÇIQLAMA</Text>
                </View>
                <Text style={styles.noteBody}>{saleInfo.cleanNote}</Text>
              </View>
            ) : null}

            {/* 6. System Log Preview */}
            {activeSale.notes ? (
              <View style={styles.logCard}>
                <Text style={styles.logLabel}>SİSTEM JURNALI:</Text>
                <Text style={styles.logText}>{activeSale.notes}</Text>
              </View>
            ) : null}
          </ScrollView>

          {/* Footer (clean 1-row action bar, no Bağla button) */}
          <View
            style={[
              styles.footer,
              { paddingBottom: Math.max(insets.bottom + 10, Platform.OS === 'android' ? 48 : 16) },
            ]}
          >
            {canDelete && permissions.canDeleteHistory && onDelete ? (
              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={() => {
                  onClose();
                  onDelete(activeSale);
                }}
                activeOpacity={0.8}
              >
                <Trash2 size={15} color="#DC2626" />
                <Text style={styles.deleteBtnText}>Sil</Text>
              </TouchableOpacity>
            ) : null}

            <View style={styles.footerRightGroup}>
              {onReturnOrExchange &&
                !String(activeSale.notes || '').includes('[STATUS: REFUNDED]') &&
                !String(activeSale.notes || '').includes('[STATUS: EXCHANGED]') && (
                  <TouchableOpacity
                    style={styles.returnActionBtn}
                    onPress={() => {
                      onClose();
                      onReturnOrExchange(activeSale);
                    }}
                    activeOpacity={0.8}
                  >
                    <RotateCcw size={14} color="#D97706" />
                    <Text style={styles.returnActionBtnText}>Qaytar</Text>
                  </TouchableOpacity>
                )}

              <TouchableOpacity
                style={styles.editDiscountBtn}
                onPress={handleStartEditDiscount}
                activeOpacity={0.8}
              >
                <Edit2 size={14} color="#2563EB" />
                <Text style={styles.editDiscountBtnText}>Endirim</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.reprintBtn}
                onPress={handleReprint}
                disabled={reprinting}
                activeOpacity={0.8}
              >
                {reprinting ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <>
                    <Printer size={14} color="#fff" />
                    <Text style={styles.reprintBtnText}>Çap et</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#F9FAFB',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '92%',
    overflow: 'hidden',
  },
  header: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    marginRight: 10,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  completedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
  },
  completedBadgeText: {
    color: '#34D399',
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  headerSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  codeText: {
    fontSize: 11,
    fontWeight: '800',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    color: '#93C5FD',
  },
  dotSeparator: {
    color: '#64748B',
    fontSize: 12,
  },
  dateSubText: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '500',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollBody: {
    flexGrow: 0,
  },
  scrollContent: {
    padding: 16,
    gap: 12,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  kpiCard: {
    flexBasis: '48%',
    flexGrow: 1,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: 'space-between',
  },
  kpiCardGreen: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  kpiCardBlue: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  kpiCardPurple: {
    backgroundColor: '#FAF5FF',
    borderColor: '#E9D5FF',
  },
  kpiCardAmber: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  kpiTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  kpiLabel: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  kpiVal: {
    fontSize: 18,
    fontWeight: '900',
  },
  kpiSubRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  kpiSubText: {
    fontSize: 10,
    fontWeight: '700',
  },
  discountPill: {
    fontSize: 9,
    fontWeight: '800',
    color: '#B91C1C',
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontSize: 10,
    fontWeight: '900',
    color: '#6B7280',
    letterSpacing: 0.5,
  },
  catBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  catBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#2563EB',
  },
  productNameText: {
    fontSize: 15,
    fontWeight: '900',
    color: '#111827',
    lineHeight: 20,
    marginBottom: 8,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'center',
  },
  barcodeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  barcodeBadgeText: {
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontWeight: '700',
    color: '#374151',
  },
  supplierBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  supplierBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#059669',
  },
  unitBadge: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  unitBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4B5563',
  },
  channelPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  channelPillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  customerBox: {
    gap: 6,
  },
  customerName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#111827',
  },
  phoneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  phoneText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#2563EB',
  },
  callHint: {
    fontSize: 10,
    color: '#60A5FA',
    fontWeight: '600',
  },
  standardCustomerText: {
    fontSize: 12,
    color: '#6B7280',
    fontStyle: 'italic',
  },
  payMethodBadge: {
    backgroundColor: '#FAF5FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E9D5FF',
  },
  payMethodText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#9333EA',
  },
  dataRows: {
    gap: 8,
  },
  dataRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dataLabel: {
    fontSize: 12,
    color: '#6B7280',
    fontWeight: '500',
  },
  dataValBold: {
    fontSize: 13,
    fontWeight: '800',
    color: '#111827',
  },
  dataValMaya: {
    fontSize: 12,
    fontWeight: '700',
    color: '#D97706',
  },
  dataValStrikethrough: {
    fontSize: 12,
    fontWeight: '700',
    color: '#9CA3AF',
    textDecorationLine: 'line-through',
  },
  discountRow: {
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FEE2E2',
  },
  discountLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#DC2626',
  },
  discountVal: {
    fontSize: 12,
    fontWeight: '900',
    color: '#DC2626',
  },
  divider: {
    height: 1,
    backgroundColor: '#F3F4F6',
    marginVertical: 4,
  },
  totalLabel: {
    fontSize: 13,
    fontWeight: '900',
    color: '#111827',
  },
  totalVal: {
    fontSize: 17,
    fontWeight: '900',
    color: '#059669',
  },
  noteCard: {
    backgroundColor: '#FFFBEB',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  noteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  noteTitle: {
    fontSize: 10,
    fontWeight: '900',
    color: '#B45309',
    letterSpacing: 0.5,
  },
  noteBody: {
    fontSize: 12,
    color: '#92400E',
    fontWeight: '600',
    lineHeight: 18,
  },
  logCard: {
    backgroundColor: '#F3F4F6',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  logLabel: {
    fontSize: 9,
    fontWeight: '900',
    color: '#6B7280',
    letterSpacing: 0.5,
    marginBottom: 3,
  },
  logText: {
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    color: '#4B5563',
    lineHeight: 16,
  },
  footer: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  footerRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
    flex: 1,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 12,
    height: 44,
    borderRadius: 12,
  },
  deleteBtnText: {
    color: '#DC2626',
    fontSize: 12.5,
    fontWeight: '800',
  },
  reprintBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#10B981',
    paddingHorizontal: 13,
    height: 44,
    borderRadius: 12,
  },
  reprintBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  editDiscountBtnMini: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  editDiscountBtnMiniText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#2563EB',
  },
  editDiscountBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 11,
    height: 44,
    borderRadius: 12,
  },
  editDiscountBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#2563EB',
  },
  returnActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 11,
    height: 44,
    borderRadius: 12,
  },
  returnActionBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#D97706',
  },
  metaPencilBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaEditBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    marginBottom: 10,
    gap: 8,
  },
  metaEditTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#4C1D95',
  },
  metaChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  metaChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  metaChipActive: {
    backgroundColor: '#7C3AED',
    borderColor: '#7C3AED',
  },
  metaChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#374151',
  },
  metaChipTextActive: {
    color: '#FFFFFF',
  },
  metaSubBlock: {
    gap: 6,
    paddingTop: 4,
  },
  splitInputsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  splitInputCell: {
    width: '48%',
    gap: 3,
  },
  splitInputLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#4B5563',
  },
  metaInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
    fontWeight: '700',
    color: '#111827',
  },
  metaActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 4,
  },
  metaCancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#E5E7EB',
  },
  metaCancelBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#374151',
  },
  metaSaveBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#7C3AED',
  },
  metaSaveBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  editDiscountCard: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderColor: '#93C5FD',
    borderRadius: 16,
    padding: 14,
    marginTop: 12,
    gap: 10,
  },
  editDiscountHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#BFDBFE',
    paddingBottom: 8,
  },
  editDiscountTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1E40AF',
    textTransform: 'uppercase',
  },
  toggleRow: {
    flexDirection: 'row',
    backgroundColor: '#DBEAFE',
    borderRadius: 8,
    padding: 2,
  },
  toggleBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  toggleBtnActive: {
    backgroundColor: '#2563EB',
  },
  toggleBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1E40AF',
  },
  toggleBtnTextActive: {
    color: '#FFFFFF',
  },
  editDiscountInputsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  smallMetaLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: '#6B7280',
    textTransform: 'uppercase',
    marginBottom: 3,
  },
  grossText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#374151',
  },
  discInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#93C5FD',
    borderRadius: 10,
    paddingHorizontal: 8,
  },
  discInputPrefix: {
    fontSize: 13,
    fontWeight: '900',
    color: '#9CA3AF',
    marginRight: 4,
  },
  discTextInput: {
    flex: 1,
    paddingVertical: 6,
    fontSize: 14,
    fontWeight: '800',
    color: '#111827',
  },
  newTotalText: {
    fontSize: 14,
    fontWeight: '900',
    color: '#059669',
  },
  editDiscountNotice: {
    fontSize: 10,
    color: '#1E40AF',
    lineHeight: 14,
    fontWeight: '500',
  },
  editDiscountActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: '#BFDBFE',
    paddingTop: 8,
  },
  cancelEditBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#E5E7EB',
  },
  cancelEditBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4B5563',
  },
  saveEditBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#2563EB',
  },
  saveEditBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
