import React, { useState, useEffect, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Alert,
  ActivityIndicator,
  Switch,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  X,
  RotateCcw,
  RefreshCw,
  DollarSign,
  Package,
  Search,
  Plus,
  Minus,
  Trash2,
  AlertTriangle,
  Printer,
  Check,
  User,
} from 'lucide-react-native';
import { Product, StockSaleItem } from '../types';
import { supabase } from '../config/supabase';
import { productService, getActiveUserId } from '../services/productService';
import { movementService } from '../services/movementService';
import { receiptService, SaleReceiptData } from '../services/receiptService';
import { parseSaleNote } from '../utils/saleUtils';
import { formatYMD } from './DateFilterModal';
import { useAuth } from '../context/AuthContext';

interface ReturnReasonOption {
  id: string;
  label: string;
}

const RETURN_REASONS: ReturnReasonOption[] = [
  { id: 'defect', label: 'Zavod qüsuru / Zədəli məhsul' },
  { id: 'size_mismatch', label: 'Ölçü / Model uyğun gəlmədi' },
  { id: 'customer_changed_mind', label: 'Müştəri fikrini dəyişdi' },
  { id: 'wrong_item', label: 'Yanlış məhsul verilib' },
  { id: 'other', label: 'Digər səbəb' },
];

type MethodOption = 'cash' | 'card_transfer' | 'card' | 'debt';

interface ExchangeCartItem {
  product: Product;
  quantity: number;
}

export interface ProductReturnModalProps {
  visible: boolean;
  sale: StockSaleItem | null;
  warehouseId?: string | null;
  warehouseName?: string;
  onClose: () => void;
  onSuccess?: () => void;
}

const getProdPrice = (p?: Partial<Product> | null): number => {
  if (!p) return 0;
  const val = p.sale_price !== undefined && p.sale_price !== null ? p.sale_price : p.price;
  return Number(val || 0);
};

const formatUnitName = (unit?: string): string => {
  if (!unit) return 'əd.';
  const u = String(unit).toLowerCase().trim();
  if (u === 'əd' || u === 'ədəd' || u === 'pcs' || u === 'шт') return 'əd.';
  return unit;
};

export const ProductReturnModal: React.FC<ProductReturnModalProps> = ({
  visible,
  sale,
  warehouseId,
  warehouseName,
  onClose,
  onSuccess,
}) => {
  const insets = useSafeAreaInsets();
  const { currentStaff, user } = useAuth();

  const [operationType, setOperationType] = useState<'refund' | 'exchange'>('refund');
  const [returnQuantity, setReturnQuantity] = useState(1);
  const [selectedReasonId, setSelectedReasonId] = useState('customer_changed_mind');
  const [customReasonText, setCustomReasonText] = useState('');
  const [markAsDamaged, setMarkAsDamaged] = useState(false);
  const [restoreToStock, setRestoreToStock] = useState(true);
  const [refundMethod, setRefundMethod] = useState<MethodOption>('cash');
  const [diffPaymentMethod, setDiffPaymentMethod] = useState<MethodOption>('cash');
  const [diffRefundMethod, setDiffRefundMethod] = useState<MethodOption>('cash');
  const [staffNote, setStaffNote] = useState('');
  const [printAfterSubmit, setPrintAfterSubmit] = useState(false);

  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [exchangeSearch, setExchangeSearch] = useState('');
  const [exchangeItems, setExchangeItems] = useState<ExchangeCartItem[]>([]);
  const [customerData, setCustomerData] = useState<{ id: string; name: string; phone?: string; debt_balance?: number } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const prod = sale?.product || null;
  const soldQty = useMemo(
    () => Math.max(1, Math.abs(Number(sale?.quantity || 1))),
    [sale?.quantity]
  );

  const saleInfo = useMemo(
    () => parseSaleNote(sale?.notes || '', prod, soldQty),
    [sale?.notes, prod, soldQty]
  );

  const netPaidPerUnit = useMemo(() => {
    if (soldQty <= 0) return saleInfo.unitPrice;
    return Math.round((saleInfo.totalAmount / soldQty) * 100) / 100;
  }, [saleInfo.totalAmount, saleInfo.unitPrice, soldQty]);

  const returnValue = useMemo(() => {
    if (returnQuantity >= soldQty) {
      return Math.round(saleInfo.totalAmount * 100) / 100;
    }
    return Math.round(netPaidPerUnit * returnQuantity * 100) / 100;
  }, [returnQuantity, soldQty, saleInfo.totalAmount, netPaidPerUnit]);

  const newProductTotal = useMemo(() => {
    const raw = exchangeItems.reduce((sum, item) => {
      return sum + getProdPrice(item.product) * Math.max(1, item.quantity);
    }, 0);
    return Math.round(raw * 100) / 100;
  }, [exchangeItems]);

  const priceDifference = useMemo(
    () => Math.round((newProductTotal - returnValue) * 100) / 100,
    [newProductTotal, returnValue]
  );

  // Initialize state whenever modal opens for a sale
  useEffect(() => {
    if (!visible || !sale) return;

    const qty = Math.max(1, Math.abs(Number(sale.quantity || 1)));
    setOperationType('refund');
    setReturnQuantity(qty);
    setSelectedReasonId('customer_changed_mind');
    setCustomReasonText('');
    setMarkAsDamaged(false);
    setRestoreToStock(true);
    setExchangeSearch('');
    setExchangeItems([]);
    setStaffNote('');
    setSubmitting(false);

    const parsed = parseSaleNote(sale.notes || '', sale.product || null, qty);
    const pmLower = String(parsed.paymentMethod || '').toLowerCase();
    const origMethod: MethodOption = pmLower.includes('nisyə') || pmLower.includes('borc')
      ? 'debt'
      : pmLower.includes('kartdan') || pmLower.includes('transfer')
      ? 'card_transfer'
      : pmLower.includes('kart') || pmLower.includes('terminal') || pmLower.includes('pos')
      ? 'card'
      : 'cash';

    setRefundMethod(origMethod);
    setDiffPaymentMethod('cash');
    setDiffRefundMethod('cash');

    let isMounted = true;
    const loadAuxiliary = async () => {
      try {
        const targetWh = warehouseId || (sale as any).warehouse_id || sale.product?.warehouse_id;
        setLoadingProducts(true);
        const prods = await productService.getProducts(false, targetWh || undefined);
        if (isMounted) {
          setAllProducts(prods || []);
        }
      } catch (e) {
        console.warn('Could not load products for exchange:', e);
      } finally {
        if (isMounted) setLoadingProducts(false);
      }

      // Lookup linked customer for debt deductions/additions
      if (parsed.customerPhone || parsed.customerName) {
        try {
          const userId = await getActiveUserId();
          if (userId) {
            let query = supabase
              .from('customers')
              .select('id, name, phone, debt_balance')
              .eq('user_id', userId);
            if (parsed.customerPhone) {
              query = query.ilike('phone', `%${parsed.customerPhone.trim()}%`);
            } else if (parsed.customerName) {
              query = query.ilike('name', `%${parsed.customerName.trim()}%`);
            }
            const { data } = await query.limit(1).maybeSingle();
            if (isMounted) setCustomerData(data || null);
          }
        } catch (err) {
          if (isMounted) setCustomerData(null);
        }
      } else {
        setCustomerData(null);
      }
    };

    loadAuxiliary();
    return () => {
      isMounted = false;
    };
  }, [visible, sale, warehouseId]);

  const filteredExchangeProducts = useMemo(() => {
    const q = exchangeSearch.trim().toLowerCase();
    const list = allProducts.filter((p) => {
      if (Number(p.stock_quantity || 0) <= 0) return false;
      if (!q) return true;
      return (
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.barcode || '').toLowerCase().includes(q) ||
        String(p.article_number || '').toLowerCase().includes(q)
      );
    });
    return list.slice(0, 30);
  }, [allProducts, exchangeSearch]);

  const addExchangeProduct = (p: Product) => {
    setExchangeItems((prev) => {
      const existingIdx = prev.findIndex((it) => it.product.id === p.id);
      if (existingIdx >= 0) {
        const next = [...prev];
        const maxStock = Number(p.stock_quantity || 999);
        if (next[existingIdx].quantity < maxStock) {
          next[existingIdx] = {
            ...next[existingIdx],
            quantity: next[existingIdx].quantity + 1,
          };
        } else {
          Alert.alert('Stok limiti', `${p.name} üçün anbarda maksimum ${maxStock} ədəd mövcuddur.`);
        }
        return next;
      }
      return [...prev, { product: p, quantity: 1 }];
    });
  };

  const updateExchangeItemQty = (productId: string, delta: number) => {
    setExchangeItems((prev) =>
      prev
        .map((it) => {
          if (it.product.id !== productId) return it;
          const nextQty = it.quantity + delta;
          if (nextQty <= 0) return null;
          const maxStock = Number(it.product.stock_quantity || 999);
          if (nextQty > maxStock) {
            Alert.alert('Stok limiti', `Maksimum stok: ${maxStock}`);
            return it;
          }
          return { ...it, quantity: nextQty };
        })
        .filter(Boolean) as ExchangeCartItem[]
    );
  };

  const getReasonText = () => {
    if (selectedReasonId === 'other') {
      return customReasonText.trim() || 'Digər səbəb';
    }
    return RETURN_REASONS.find((r) => r.id === selectedReasonId)?.label || 'Müştəri qaytarışı';
  };

  const getMethodLabel = (method: MethodOption, isDebtDeduct = false) => {
    if (method === 'cash') return 'Nağd Kassa';
    if (method === 'card_transfer') return 'Kartdan-karta';
    if (method === 'card') return 'POS / Kart';
    return isDebtDeduct ? 'Borcdan silinmə' : 'Nisyə / Borc';
  };

  const toDispatchPayLabel = (m: MethodOption, isRefundSide = false) => {
    if (m === 'cash') return 'Nağd';
    if (m === 'card_transfer') return 'Kartdan karta';
    if (m === 'card') return 'Kart';
    return isRefundSide ? 'Borc' : 'Nisyə';
  };

  const buildReceiptPayload = (
    opType: 'refund' | 'exchange',
    cashierIdentifier: string,
    reasonText: string
  ): SaleReceiptData => {
    const oldName = sale?.product_name || prod?.name || 'Məhsul';
    const baseNote =
      opType === 'refund'
        ? `QAYTARMA ÇEKİ | Əsas: #${sale?.id.slice(0, 8).toUpperCase()} | Səbəb: ${reasonText} | Üsul: ${getMethodLabel(refundMethod, true)}`
        : `DƏYİŞDİRMƏ ÇEKİ | Qaytarılan: ${oldName} (${returnQuantity} əd, ₼${returnValue.toFixed(2)}) | Fərq: ₼${priceDifference.toFixed(2)} | Səbəb: ${reasonText}`;

    const items =
      opType === 'refund'
        ? [
            {
              name: `[QAYTARILDI] ${oldName}`,
              quantity: returnQuantity,
              price: netPaidPerUnit,
              total: -returnValue,
              unit: formatUnitName(prod?.unit),
              barcode: sale?.barcode || prod?.barcode || undefined,
            },
          ]
        : exchangeItems.map((ex) => {
            const pr = getProdPrice(ex.product);
            return {
              name: ex.product.name,
              quantity: ex.quantity,
              price: pr,
              total: Math.round(pr * ex.quantity * 100) / 100,
              unit: formatUnitName(ex.product.unit),
              barcode: ex.product.barcode || undefined,
            };
          });

    return {
      saleId: sale?.id || Date.now().toString(),
      receiptNumber: `RET-${Date.now().toString().slice(-6)}`,
      date: new Date(),
      warehouseName: warehouseName || 'Rast Musiqi Alətləri',
      cashierName: cashierIdentifier,
      clientName: saleInfo.customerName || customerData?.name || undefined,
      clientPhone: saleInfo.customerPhone || customerData?.phone || undefined,
      salesChannel: saleInfo.channel || 'Mağaza',
      paymentMethod:
        opType === 'refund'
          ? toDispatchPayLabel(refundMethod, true)
          : priceDifference > 0
          ? toDispatchPayLabel(diffPaymentMethod, false)
          : priceDifference < 0
          ? toDispatchPayLabel(diffRefundMethod, true)
          : 'Fərqsiz Dəyişmə',
      items,
      subtotal: opType === 'refund' ? returnValue : newProductTotal,
      discountAmount: 0,
      total: opType === 'refund' ? -returnValue : priceDifference,
      notes: staffNote.trim() ? `${baseNote} | ${staffNote.trim()}` : baseNote,
    };
  };

  const handleConfirmSubmit = async () => {
    if (!sale) return;

    if (operationType === 'exchange' && exchangeItems.length === 0) {
      Alert.alert('Diqqət', 'Zəhmət olmasa əvəzinə veriləcək yeni məhsulu seçin');
      return;
    }

    if (returnQuantity <= 0 || returnQuantity > soldQty) {
      Alert.alert('Xəta', 'Qaytarılan miqdar düzgün deyil');
      return;
    }

    setSubmitting(true);

    try {
      const reasonText = getReasonText();
      const nowIso = new Date().toISOString();
      const todayStr = formatYMD(new Date());
      const saleDateStr = formatYMD(new Date(sale.issued_at || sale.created_at || Date.now()));
      const isOriginalSaleToday = saleDateStr === todayStr;
      const origPayLower = String(saleInfo.paymentMethod || '').toLowerCase();
      const originalWasCash =
        origPayLower === 'nağd' || origPayLower === 'nəqd' || origPayLower === 'cash';

      const currentUserId =
        (sale as any).user_id || user?.id || (await getActiveUserId());
      const targetWarehouseId =
        warehouseId || (sale as any).warehouse_id || sale.product?.warehouse_id || null;
      const cashierIdentifier =
        currentStaff === 'owner'
          ? 'Direktor'
          : currentStaff?.name || 'Kassir';
      const oldName = sale.product_name || prod?.name || 'Məhsul';

      const logCashboxRefundExpenseIfNeeded = async (
        amount: number,
        method: MethodOption,
        summaryText: string
      ) => {
        const amt = Number(amount || 0);
        if (amt <= 0 || method === 'debt' || !currentUserId) return;

        const shouldRecordCashExpense =
          method === 'cash' && (!isOriginalSaleToday || !originalWasCash);
        const shouldRecordBankExpense =
          (method === 'card_transfer' || method === 'card') &&
          (!isOriginalSaleToday || originalWasCash);

        if (!shouldRecordCashExpense && !shouldRecordBankExpense) return;

        const sourceTag = method === 'cash' ? 'Nağd Kassa' : 'Bank / Kart hesabı';
        const partyLabel = saleInfo.customerName || customerData?.name || cashierIdentifier;
        try {
          const { error: expErr } = await supabase
            .from('business_expenses')
            .insert([
              {
                user_id: currentUserId,
                category: 'Müştəri qaytarışı',
                amount: Number(amt.toFixed(2)),
                expense_date: todayStr,
                description: `${summaryText} [Xərcləyən: ${partyLabel}] [Mənbə: ${sourceTag}]`,
              },
            ]);
          if (expErr) throw expErr;
        } catch (err) {
          console.warn('Could not log refund expense in cashbox:', err);
        }
      };

      const findLinkedSaleId = async (): Promise<string | null> => {
        const saleIdMatch = (sale.notes || '').match(/\[SaleID:\s*([a-zA-Z0-9_-]+)\]/i);
        if (saleIdMatch?.[1]) return saleIdMatch[1];

        if (!sale.product_id || !currentUserId) return null;
        try {
          const saleDate = new Date(sale.issued_at || sale.created_at || Date.now());
          const wStart = new Date(saleDate.getTime() - 15 * 60 * 1000).toISOString();
          const wEnd = new Date(saleDate.getTime() + 15 * 60 * 1000).toISOString();
          const { data: candidates } = await supabase
            .from('retail_sales')
            .select('id, retail_sale_items(product_id)')
            .eq('user_id', currentUserId)
            .gte('created_at', wStart)
            .lte('created_at', wEnd);

          const matched = (candidates || []).find((c: any) =>
            (c.retail_sale_items || []).some((it: any) => it.product_id === sale.product_id)
          );
          return matched?.id || null;
        } catch {
          return null;
        }
      };

      if (operationType === 'refund') {
        // 1. Restore stock if not damaged & toggle is on
        if (!markAsDamaged && restoreToStock && sale.product_id) {
          const { data: currentP } = await supabase
            .from('products')
            .select('stock_quantity')
            .eq('id', sale.product_id)
            .single();
          const curStock = currentP
            ? Number(currentP.stock_quantity || 0)
            : Number(prod?.stock_quantity || 0);
          const { error: updProdErr } = await supabase
            .from('products')
            .update({ stock_quantity: curStock + returnQuantity })
            .eq('id', sale.product_id);
          if (updProdErr) throw updProdErr;
        }

        // 2. Log inbound stock receipt
        const refundMethodLabel = getMethodLabel(refundMethod, false);
        if (sale.product_id) {
          const receiptNote =
            `[Müştəri Qaytarışı] Səbəb: ${reasonText} | Qaytarılan məbləğ: ₼${returnValue.toFixed(2)} (${refundMethodLabel}) | Satıcı: ${cashierIdentifier} | Əlaqəli satış: #${sale.id.slice(0, 8).toUpperCase()}` +
            (staffNote.trim() ? ` | Qeyd: ${staffNote.trim()}` : '');

          const { error: recErr } = await supabase.from('stock_receipts').insert([
            {
              product_id: sale.product_id,
              quantity: returnQuantity,
              unit_price: netPaidPerUnit,
              received_at: nowIso,
              notes: receiptNote,
              user_id: currentUserId,
              warehouse_id: targetWarehouseId,
            },
          ]);
          if (recErr) throw recErr;
        }

        // 3. Log damaged write-off if damaged
        if (markAsDamaged && sale.product_id) {
          await supabase.from('stock_dispatches').insert([
            {
              product_id: sale.product_id,
              quantity: returnQuantity,
              issued_at: nowIso,
              reason: 'damaged',
              notes: `[Zədəli/Qüsurlu Qaytarış] Müştəridən qəbul edilib və zədələrə yazıldı. Səbəb: ${reasonText} | Satış: #${sale.id.slice(0, 8).toUpperCase()}`,
              user_id: currentUserId,
              warehouse_id: targetWarehouseId,
            },
          ]);
        }

        // 4. Update original stock_dispatches
        const isFullReturn = returnQuantity === soldQty;
        let updatedNotes = sale.notes || '';

        if (isFullReturn) {
          const returnMeta =
            `[STATUS: REFUNDED] [Qaytarılma: ${refundMethodLabel}] [Qaytarılan Məbləğ: ₼${returnValue.toFixed(2)}] [Qaytarılma Səbəbi: ${reasonText}] [Qaytarılma Tarixi: ${nowIso}] [Kassir: ${cashierIdentifier}]` +
            (staffNote.trim() ? ` | Qeyd: ${staffNote.trim()}` : '');
          updatedNotes = `${updatedNotes} ${returnMeta}`.trim();
          const { error: dispUpdErr } = await supabase
            .from('stock_dispatches')
            .update({ notes: updatedNotes })
            .eq('id', sale.id);
          if (dispUpdErr) throw dispUpdErr;
        } else {
          const newSaleQty = soldQty - returnQuantity;
          const newTotalAmount = Math.max(0, newSaleQty * netPaidPerUnit);
          const partialMeta = `[Qismən Qaytarıldı: ${returnQuantity} əd, ₼${returnValue.toFixed(2)}] [Qaytarılan Məhsul: ${oldName}] [Səbəb: ${reasonText}] [Üsul: ${refundMethodLabel}] [Tarix: ${nowIso}] [Kassir: ${cashierIdentifier}]`;
          if (/\[Məbləğ:\s*₼?[0-9.,]+\]/i.test(updatedNotes)) {
            updatedNotes = updatedNotes.replace(
              /\[Məbləğ:\s*₼?[0-9.,]+\]/i,
              `[Məbləğ: ₼${newTotalAmount.toFixed(2)}]`
            );
          }
          updatedNotes = `${updatedNotes} ${partialMeta}`.trim();

          const { error: dispUpdErr } = await supabase
            .from('stock_dispatches')
            .update({ quantity: newSaleQty, notes: updatedNotes })
            .eq('id', sale.id);
          if (dispUpdErr) throw dispUpdErr;
        }

        // 5. Update retail_sales & retail_sale_items if linked
        try {
          const linkedSaleId = await findLinkedSaleId();
          if (linkedSaleId) {
            if (isFullReturn) {
              if (sale.product_id) {
                await supabase
                  .from('retail_sale_items')
                  .delete()
                  .eq('sale_id', linkedSaleId)
                  .eq('product_id', sale.product_id);
              }
              const { data: remItems } = await supabase
                .from('retail_sale_items')
                .select('id, total')
                .eq('sale_id', linkedSaleId);
              if (!remItems || remItems.length === 0) {
                await supabase
                  .from('retail_sales')
                  .update({ is_hidden: true })
                  .eq('id', linkedSaleId);
              } else {
                const newTotal = remItems.reduce((sum, it) => sum + Number(it.total || 0), 0);
                await supabase
                  .from('retail_sales')
                  .update({ total_amount: Number(newTotal.toFixed(2)) })
                  .eq('id', linkedSaleId);
              }
            } else {
              const newSaleQty = soldQty - returnQuantity;
              const newTotalAmount = Math.max(0, newSaleQty * netPaidPerUnit);
              if (sale.product_id) {
                await supabase
                  .from('retail_sale_items')
                  .update({
                    quantity: newSaleQty,
                    total: Number(newTotalAmount.toFixed(2)),
                  })
                  .eq('sale_id', linkedSaleId)
                  .eq('product_id', sale.product_id);
              }
              const { data: remItems } = await supabase
                .from('retail_sale_items')
                .select('id, total')
                .eq('sale_id', linkedSaleId);
              if (remItems && remItems.length > 0) {
                const newTotal = remItems.reduce((sum, it) => sum + Number(it.total || 0), 0);
                await supabase
                  .from('retail_sales')
                  .update({ total_amount: Number(newTotal.toFixed(2)) })
                  .eq('id', linkedSaleId);
              }
            }
          }
        } catch (rErr) {
          console.warn('Could not sync retail_sales refund:', rErr);
        }

        // 6. Customer debt deduction
        if (refundMethod === 'debt' && customerData?.id) {
          const currentDebt = Number(customerData.debt_balance || 0);
          await supabase
            .from('customers')
            .update({ debt_balance: Math.max(0, currentDebt - returnValue) })
            .eq('id', customerData.id);
          await supabase.from('customer_debts').insert([
            {
              user_id: currentUserId,
              customer_id: customerData.id,
              type: 'payment',
              amount: returnValue,
              description: `Məhsul qaytarışı (${oldName} x${returnQuantity}): Borcdan silindi`,
            },
          ]);
        }

        // 7. Cashbox deduction for past-day or non-cash original sales
        await logCashboxRefundExpenseIfNeeded(
          returnValue,
          refundMethod,
          `Müştəri qaytarışı (${oldName} ×${returnQuantity}) — ${getMethodLabel(refundMethod, true)} | Satış: ${saleDateStr} #${sale.id.slice(0, 8).toUpperCase()}`
        );

        const receiptPayload = buildReceiptPayload('refund', cashierIdentifier, reasonText);
        if (printAfterSubmit) {
          await receiptService.printReceipt(receiptPayload);
        }

        movementService.invalidateCache();
        onSuccess?.();
        onClose();

        if (!printAfterSubmit) {
          Alert.alert(
            'Qaytarma Tamamlandı',
            `${oldName} (${returnQuantity} əd) qaytarıldı. Məbləğ: ₼${returnValue.toFixed(2)}`,
            [
              { text: 'Bağla', style: 'cancel' },
              {
                text: 'Çeki çap et',
                onPress: () => {
                  receiptService.printReceipt(receiptPayload).catch(() => {});
                },
              },
            ]
          );
        } else {
          Alert.alert('Uğurlu', `Məhsul uğurla qaytarıldı! Məbləğ: ₼${returnValue.toFixed(2)}`);
        }
      } else {
        // ==========================================
        // EXCHANGE FLOW (Məhsulu Dəyişdirmək)
        // ==========================================
        const allNewNamesSummary = exchangeItems
          .map((it) => `${it.product.name}${it.quantity > 1 ? ` ×${it.quantity}` : ''}`)
          .join(', ');

        // 1. Restore old product stock (unless damaged)
        if (!markAsDamaged && sale.product_id) {
          const { data: currentOldP } = await supabase
            .from('products')
            .select('stock_quantity')
            .eq('id', sale.product_id)
            .single();
          const curOldStock = currentOldP
            ? Number(currentOldP.stock_quantity || 0)
            : Number(prod?.stock_quantity || 0);
          await supabase
            .from('products')
            .update({ stock_quantity: curOldStock + returnQuantity })
            .eq('id', sale.product_id);
        }

        // 2. Log inbound receipt for old product
        if (sale.product_id) {
          await supabase.from('stock_receipts').insert([
            {
              product_id: sale.product_id,
              quantity: returnQuantity,
              unit_price: netPaidPerUnit,
              received_at: nowIso,
              notes: `[Məhsul Dəyişdirmə - Qayıdan] Köhnə: ${oldName} -> Yeni: ${allNewNamesSummary} | Səbəb: ${reasonText} | Fərq: ₼${priceDifference.toFixed(2)} | Satıcı: ${cashierIdentifier}`,
              user_id: currentUserId,
              warehouse_id: targetWarehouseId,
            },
          ]);
        }

        // 3. Log damaged write-off if damaged
        if (markAsDamaged && sale.product_id) {
          await supabase.from('stock_dispatches').insert([
            {
              product_id: sale.product_id,
              quantity: returnQuantity,
              issued_at: nowIso,
              reason: 'damaged',
              notes: `[Zədəli Dəyişdirmə] Müştəridən qaytarılan qüsurlu məhsul zədələrə yazıldı. Yeni: ${allNewNamesSummary}`,
              user_id: currentUserId,
              warehouse_id: targetWarehouseId,
            },
          ]);
        }

        // 4. Deduct stock for all replacement items
        for (const exItem of exchangeItems) {
          const { data: currentNewP } = await supabase
            .from('products')
            .select('stock_quantity')
            .eq('id', exItem.product.id)
            .single();
          const curNewStock = currentNewP
            ? Number(currentNewP.stock_quantity || 0)
            : Number(exItem.product.stock_quantity || 0);
          await supabase
            .from('products')
            .update({ stock_quantity: Math.max(0, curNewStock - exItem.quantity) })
            .eq('id', exItem.product.id);
        }

        // 5. Build replacement dispatch notes & update/insert stock_dispatches
        const payLabel =
          priceDifference > 0
            ? toDispatchPayLabel(diffPaymentMethod, false)
            : priceDifference < 0
            ? toDispatchPayLabel(diffRefundMethod, true)
            : saleInfo.paymentMethod || 'Nağd';

        const diffText =
          priceDifference > 0
            ? `+₼${priceDifference.toFixed(2)} (Müştəri əlavə ödədi - ${payLabel})`
            : priceDifference < 0
            ? `-₼${Math.abs(priceDifference).toFixed(2)} (Müştəriyə qaytarıldı - ${payLabel})`
            : '₼0.00 (Fərqsiz)';

        const existingSaleIdMatch = (sale.notes || '').match(/\[SaleID:\s*([a-zA-Z0-9_-]+)\]/i);
        const existingSaleRefMatch = (sale.notes || '').match(/#SALE-([0-9A-Za-z]+)/i);
        const linkedSaleId = existingSaleIdMatch?.[1] || null;
        const exchangeRefCode = existingSaleRefMatch
          ? existingSaleRefMatch[0]
          : exchangeItems.length > 1
          ? `#SALE-EX${sale.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase()}`
          : '';

        const buildExchangeDispatchNote = (exItem: ExchangeCartItem) => {
          const itemPrice = getProdPrice(exItem.product);
          const itemTotal = Math.round(itemPrice * exItem.quantity * 100) / 100;
          return (
            `[Kanal: ${saleInfo.channel || 'Mağaza'}] ${exchangeRefCode ? `POS Satış ${exchangeRefCode}` : 'Məhsul Satışı'} (Ödəniş: ${payLabel}) [Qiymət: ₼${itemPrice.toFixed(2)}] [Məbləğ: ₼${itemTotal.toFixed(2)}] [STATUS: EXCHANGED] [Dəyişdirilib: ${oldName} ➔ ${allNewNamesSummary}] [Köhnə Məhsul: ${oldName} (${sale.barcode || prod?.barcode || 'Barkodsuz'})] [Köhnə Qiymət: ₼${netPaidPerUnit.toFixed(2)}] [Köhnə Miqdar: ${returnQuantity}] [Köhnə Məbləğ: ₼${returnValue.toFixed(2)}] [Yeni Məhsul: ${allNewNamesSummary}] [Yeni Qiymət: ₼${itemPrice.toFixed(2)}] [Yeni Miqdar: ${exItem.quantity}] [Yeni Məbləğ: ₼${itemTotal.toFixed(2)}] [Fərq: ₼${priceDifference.toFixed(2)}] [Fərq İzahı: ${diffText}] [Səbəb: ${reasonText}] [Dəyişdirilmə Tarixi: ${nowIso}] [Kassir: ${cashierIdentifier}]` +
            (saleInfo.customerName
              ? ` [Müştəri: ${saleInfo.customerName}${saleInfo.customerPhone ? ` (${saleInfo.customerPhone})` : ''}]`
              : '') +
            (linkedSaleId ? ` [SaleID: ${linkedSaleId}]` : '') +
            (staffNote.trim() ? ` | Qeyd: ${staffNote.trim()}` : '')
          );
        };

        const firstEx = exchangeItems[0];
        const { error: exUpdErr } = await supabase
          .from('stock_dispatches')
          .update({
            product_id: firstEx.product.id,
            quantity: firstEx.quantity,
            notes: buildExchangeDispatchNote(firstEx),
          })
          .eq('id', sale.id);
        if (exUpdErr) throw exUpdErr;

        if (exchangeItems.length > 1) {
          const extraRows = exchangeItems.slice(1).map((exItem) => ({
            product_id: exItem.product.id,
            quantity: exItem.quantity,
            issued_at: sale.issued_at || sale.created_at || nowIso,
            reason: 'sale',
            notes: buildExchangeDispatchNote(exItem),
            user_id: currentUserId,
            warehouse_id: targetWarehouseId,
          }));
          const { error: extraErr } = await supabase
            .from('stock_dispatches')
            .insert(extraRows);
          if (extraErr) throw extraErr;
        }

        // 6. Sync linked retail_sales if present
        try {
          if (linkedSaleId) {
            if (sale.product_id) {
              await supabase
                .from('retail_sale_items')
                .delete()
                .eq('sale_id', linkedSaleId)
                .eq('product_id', sale.product_id);
            }
            const newRetailItems = exchangeItems.map((exItem) => {
              const pPrice = getProdPrice(exItem.product);
              return {
                sale_id: linkedSaleId,
                product_id: exItem.product.id,
                product_name: exItem.product.name,
                quantity: exItem.quantity,
                price_at_sale: pPrice,
                total: Math.round(pPrice * exItem.quantity * 100) / 100,
              };
            });
            await supabase.from('retail_sale_items').insert(newRetailItems);

            const { data: remItems } = await supabase
              .from('retail_sale_items')
              .select('id, total')
              .eq('sale_id', linkedSaleId);
            const updatedSaleTotal =
              remItems && remItems.length > 0
                ? remItems.reduce((sum, it) => sum + Number(it.total || 0), 0)
                : newProductTotal;

            await supabase
              .from('retail_sales')
              .update({
                total_amount: Number(updatedSaleTotal.toFixed(2)),
                notes: `[STATUS: EXCHANGED] Dəyişdirildi: ${oldName} ➔ ${allNewNamesSummary} (Fərq: ₼${priceDifference.toFixed(2)})`,
              })
              .eq('id', linkedSaleId);
          }
        } catch (rErr) {
          console.warn('Could not sync retail_sales exchange:', rErr);
        }

        // 7. Debt update
        if (customerData?.id) {
          if (priceDifference > 0 && diffPaymentMethod === 'debt') {
            const currentDebt = Number(customerData.debt_balance || 0);
            await supabase
              .from('customers')
              .update({ debt_balance: currentDebt + priceDifference })
              .eq('id', customerData.id);
            await supabase.from('customer_debts').insert([
              {
                user_id: currentUserId,
                customer_id: customerData.id,
                type: 'debt',
                amount: priceDifference,
                description: `Məhsul dəyişdirmə fərqi (${oldName} -> ${allNewNamesSummary}): Borca əlavə edildi`,
              },
            ]);
          } else if (priceDifference < 0 && diffRefundMethod === 'debt') {
            const currentDebt = Number(customerData.debt_balance || 0);
            const deductAmt = Math.abs(priceDifference);
            await supabase
              .from('customers')
              .update({ debt_balance: Math.max(0, currentDebt - deductAmt) })
              .eq('id', customerData.id);
            await supabase.from('customer_debts').insert([
              {
                user_id: currentUserId,
                customer_id: customerData.id,
                type: 'payment',
                amount: deductAmt,
                description: `Məhsul dəyişdirmə qalığı (${oldName} -> ${allNewNamesSummary}): Borcdan silindi`,
              },
            ]);
          }
        }

        // 8. Cashbox deduction if difference refunded
        if (priceDifference < 0) {
          await logCashboxRefundExpenseIfNeeded(
            Math.abs(priceDifference),
            diffRefundMethod,
            `Dəyişdirmə fərqi qaytarışı (${oldName} ➔ ${allNewNamesSummary}) — ${getMethodLabel(diffRefundMethod, true)} | Satış: ${saleDateStr} #${sale.id.slice(0, 8).toUpperCase()}`
          );
        }

        const receiptPayload = buildReceiptPayload('exchange', cashierIdentifier, reasonText);
        if (printAfterSubmit) {
          await receiptService.printReceipt(receiptPayload);
        }

        movementService.invalidateCache();
        onSuccess?.();
        onClose();

        if (!printAfterSubmit) {
          Alert.alert(
            'Dəyişdirmə Tamamlandı',
            `Yeni məhsul: ${allNewNamesSummary}`,
            [
              { text: 'Bağla', style: 'cancel' },
              {
                text: 'Çeki çap et',
                onPress: () => {
                  receiptService.printReceipt(receiptPayload).catch(() => {});
                },
              },
            ]
          );
        } else {
          Alert.alert('Uğurlu', `Məhsul uğurla dəyişdirildi! (${allNewNamesSummary})`);
        }
      }
    } catch (err: any) {
      console.error('Return/Exchange error:', err);
      Alert.alert('Xəta', err?.message || 'Əməliyyat zamanı xəta baş verdi');
    } finally {
      setSubmitting(false);
    }
  };

  if (!sale) return null;

  const methodButtons: Array<{ id: MethodOption; label: string; hideIfNoCustomer?: boolean }> = [
    { id: 'cash', label: 'Nağd' },
    { id: 'card_transfer', label: 'Kartdan-karta' },
    { id: 'card', label: 'POS / Kart' },
    { id: 'debt', label: 'Borcdan sil', hideIfNoCustomer: true },
  ];

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.iconCircle}>
                <RotateCcw size={20} color="#F59E0B" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.headerTitle} numberOfLines={1}>
                  Qaytarma / Dəyişdirmə
                </Text>
                <Text style={styles.headerSub} numberOfLines={1}>
                  {sale.product_name || prod?.name || 'Məhsul'} • #{sale.id.slice(0, 8).toUpperCase()}
                </Text>
              </View>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <X size={20} color="#D1D5DB" />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scrollBody} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
            {/* Operation Segmented Switch */}
            <View style={styles.modeSwitchRow}>
              <TouchableOpacity
                style={[styles.modeBtn, operationType === 'refund' && styles.modeBtnRefundActive]}
                onPress={() => setOperationType('refund')}
                activeOpacity={0.8}
              >
                <DollarSign size={16} color={operationType === 'refund' ? '#FFFFFF' : '#B45309'} />
                <Text style={[styles.modeBtnText, operationType === 'refund' && styles.modeBtnTextActive]}>
                  Pulu Qaytar
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modeBtn, operationType === 'exchange' && styles.modeBtnExchangeActive]}
                onPress={() => setOperationType('exchange')}
                activeOpacity={0.8}
              >
                <RefreshCw size={16} color={operationType === 'exchange' ? '#FFFFFF' : '#1D4ED8'} />
                <Text style={[styles.modeBtnText, operationType === 'exchange' && styles.modeBtnTextActive]}>
                  Dəyişdir
                </Text>
              </TouchableOpacity>
            </View>

            {/* Sold Product Summary Card */}
            <View style={styles.summaryCard}>
              <View style={styles.summaryRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.summaryLabel}>SATILAN MƏHSUL</Text>
                  <Text style={styles.summaryName}>{sale.product_name || prod?.name}</Text>
                  {saleInfo.customerName ? (
                    <View style={styles.customerBadge}>
                      <User size={11} color="#4B5563" />
                      <Text style={styles.customerBadgeText}>
                        {saleInfo.customerName}
                        {saleInfo.customerPhone ? ` (${saleInfo.customerPhone})` : ''}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.summaryLabel}>ÖDƏNİLƏN</Text>
                  <Text style={styles.summaryTotal}>₼{saleInfo.totalAmount.toFixed(2)}</Text>
                  <Text style={styles.summaryMeta}>
                    {soldQty} əd × ₼{netPaidPerUnit.toFixed(2)}
                  </Text>
                </View>
              </View>

              {/* Quantity Stepper */}
              <View style={styles.qtyControlRow}>
                <Text style={styles.qtyControlLabel}>Qaytarılan miqdar (maks. {soldQty}):</Text>
                <View style={styles.stepper}>
                  <TouchableOpacity
                    style={[styles.stepBtn, returnQuantity <= 1 && styles.stepBtnDisabled]}
                    onPress={() => setReturnQuantity((q) => Math.max(1, q - 1))}
                    disabled={returnQuantity <= 1}
                  >
                    <Minus size={15} color={returnQuantity <= 1 ? '#CBD5E1' : '#111827'} />
                  </TouchableOpacity>
                  <Text style={styles.stepValue}>{returnQuantity}</Text>
                  <TouchableOpacity
                    style={[styles.stepBtn, returnQuantity >= soldQty && styles.stepBtnDisabled]}
                    onPress={() => setReturnQuantity((q) => Math.min(soldQty, q + 1))}
                    disabled={returnQuantity >= soldQty}
                  >
                    <Plus size={15} color={returnQuantity >= soldQty ? '#CBD5E1' : '#111827'} />
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.returnValBar}>
                <Text style={styles.returnValLabel}>Qaytarma dəyəri:</Text>
                <Text style={styles.returnValAmount}>₼{returnValue.toFixed(2)}</Text>
              </View>
            </View>

            {/* Exchange Replacement Section */}
            {operationType === 'exchange' && (
              <View style={styles.sectionCard}>
                <View style={styles.sectionTitleRow}>
                  <Package size={15} color="#2563EB" />
                  <Text style={styles.sectionTitle}>Əvəzinə veriləcək yeni məhsul</Text>
                </View>

                <View style={styles.searchWrap}>
                  <Search size={15} color="#9CA3AF" />
                  <TextInput
                    style={styles.searchInput}
                    placeholder="Məhsul adı və ya barkod axtar..."
                    placeholderTextColor="#9CA3AF"
                    value={exchangeSearch}
                    onChangeText={setExchangeSearch}
                  />
                  {exchangeSearch.length > 0 && (
                    <TouchableOpacity onPress={() => setExchangeSearch('')}>
                      <X size={15} color="#9CA3AF" />
                    </TouchableOpacity>
                  )}
                </View>

                {/* Selected replacement items */}
                {exchangeItems.length > 0 && (
                  <View style={styles.selectedExList}>
                    {exchangeItems.map((ex) => {
                      const pr = getProdPrice(ex.product);
                      return (
                        <View key={ex.product.id} style={styles.selectedExRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.selectedExName} numberOfLines={1}>
                              {ex.product.name}
                            </Text>
                            <Text style={styles.selectedExPrice}>
                              ₼{pr.toFixed(2)} × {ex.quantity} = ₼{(pr * ex.quantity).toFixed(2)}
                            </Text>
                          </View>
                          <View style={styles.miniStepper}>
                            <TouchableOpacity
                              style={styles.miniStepBtn}
                              onPress={() => updateExchangeItemQty(ex.product.id, -1)}
                            >
                              <Minus size={13} color="#111827" />
                            </TouchableOpacity>
                            <Text style={styles.miniStepVal}>{ex.quantity}</Text>
                            <TouchableOpacity
                              style={styles.miniStepBtn}
                              onPress={() => updateExchangeItemQty(ex.product.id, 1)}
                            >
                              <Plus size={13} color="#111827" />
                            </TouchableOpacity>
                          </View>
                          <TouchableOpacity
                            style={styles.removeExBtn}
                            onPress={() =>
                              setExchangeItems((prev) =>
                                prev.filter((it) => it.product.id !== ex.product.id)
                              )
                            }
                          >
                            <Trash2 size={14} color="#EF4444" />
                          </TouchableOpacity>
                        </View>
                      );
                    })}
                  </View>
                )}

                {/* Product picker list */}
                {loadingProducts ? (
                  <ActivityIndicator size="small" color="#2563EB" style={{ marginVertical: 12 }} />
                ) : (
                  <View style={styles.pickerList}>
                    {filteredExchangeProducts.length === 0 ? (
                      <Text style={styles.emptyText}>Uyğun stokda məhsul tapılmadı</Text>
                    ) : (
                      filteredExchangeProducts.slice(0, exchangeSearch ? 15 : 6).map((p) => {
                        const pr = getProdPrice(p);
                        return (
                          <TouchableOpacity
                            key={p.id}
                            style={styles.pickerItem}
                            onPress={() => addExchangeProduct(p)}
                            activeOpacity={0.7}
                          >
                            <View style={{ flex: 1 }}>
                              <Text style={styles.pickerName} numberOfLines={1}>
                                {p.name}
                              </Text>
                              <Text style={styles.pickerMeta}>
                                {p.barcode || 'Barkodsuz'} • Stok: {p.stock_quantity}
                              </Text>
                            </View>
                            <Text style={styles.pickerPrice}>₼{pr.toFixed(2)}</Text>
                            <View style={styles.pickerAddBadge}>
                              <Plus size={14} color="#2563EB" />
                            </View>
                          </TouchableOpacity>
                        );
                      })
                    )}
                  </View>
                )}

                {/* Price difference box */}
                {exchangeItems.length > 0 && (
                  <View
                    style={[
                      styles.diffBanner,
                      priceDifference > 0
                        ? styles.diffBannerPay
                        : priceDifference < 0
                        ? styles.diffBannerRefund
                        : styles.diffBannerEven,
                    ]}
                  >
                    <Text style={styles.diffTitle}>
                      {priceDifference > 0
                        ? `Müştəri əlavə ödəyir: +₼${priceDifference.toFixed(2)}`
                        : priceDifference < 0
                        ? `Müştəriyə qaytarılır: ₼${Math.abs(priceDifference).toFixed(2)}`
                        : 'Qiymət fərqi yoxdur (₼0.00)'}
                    </Text>
                    <Text style={styles.diffSub}>
                      Yeni cəm: ₼{newProductTotal.toFixed(2)} — Qaytarılan: ₼{returnValue.toFixed(2)}
                    </Text>
                  </View>
                )}
              </View>
            )}

            {/* Reason Picker */}
            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Qaytarma / Dəyişdirmə səbəbi</Text>
              <View style={styles.chipsWrap}>
                {RETURN_REASONS.map((r) => {
                  const active = selectedReasonId === r.id;
                  return (
                    <TouchableOpacity
                      key={r.id}
                      style={[styles.reasonChip, active && styles.reasonChipActive]}
                      onPress={() => setSelectedReasonId(r.id)}
                    >
                      <Text style={[styles.reasonChipText, active && styles.reasonChipTextActive]}>
                        {r.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              {selectedReasonId === 'other' && (
                <TextInput
                  style={styles.textInput}
                  placeholder="Səbəbi qısa yazın..."
                  placeholderTextColor="#9CA3AF"
                  value={customReasonText}
                  onChangeText={setCustomReasonText}
                />
              )}
            </View>

            {/* Payment / Refund Method */}
            {(operationType === 'refund' || (operationType === 'exchange' && priceDifference !== 0)) && (
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>
                  {operationType === 'refund'
                    ? 'Pulun qaytarılma üsulu'
                    : priceDifference > 0
                    ? 'Əlavə ödəniş üsulu'
                    : 'Fərqin qaytarılma üsulu'}
                </Text>
                <View style={styles.chipsWrap}>
                  {methodButtons
                    .filter((m) => !m.hideIfNoCustomer || Boolean(customerData?.id))
                    .map((m) => {
                      const currentVal =
                        operationType === 'refund'
                          ? refundMethod
                          : priceDifference > 0
                          ? diffPaymentMethod
                          : diffRefundMethod;
                      const active = currentVal === m.id;
                      const displayLabel =
                        m.id === 'debt' && operationType === 'exchange' && priceDifference > 0
                          ? 'Borca əlavə et'
                          : m.label;

                      return (
                        <TouchableOpacity
                          key={m.id}
                          style={[styles.methodChip, active && styles.methodChipActive]}
                          onPress={() => {
                            if (operationType === 'refund') setRefundMethod(m.id);
                            else if (priceDifference > 0) setDiffPaymentMethod(m.id);
                            else setDiffRefundMethod(m.id);
                          }}
                        >
                          <Text style={[styles.methodChipText, active && styles.methodChipTextActive]}>
                            {displayLabel}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                </View>
              </View>
            )}

            {/* Stock / Condition / Print Switches */}
            <View style={styles.sectionCard}>
              <View style={styles.switchRow}>
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <AlertTriangle size={16} color="#DC2626" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.switchTitle}>Məhsul zədəlidir / Qüsurludur</Text>
                    <Text style={styles.switchSub}>Stoka qaytarılmır, zədələrə yazılır</Text>
                  </View>
                </View>
                <Switch
                  value={markAsDamaged}
                  onValueChange={(v) => {
                    setMarkAsDamaged(v);
                    if (v) setRestoreToStock(false);
                    else setRestoreToStock(true);
                  }}
                  trackColor={{ false: '#E5E7EB', true: '#FCA5A5' }}
                  thumbColor={markAsDamaged ? '#DC2626' : '#FFFFFF'}
                />
              </View>

              {operationType === 'refund' && !markAsDamaged && (
                <View style={[styles.switchRow, styles.switchRowBorder]}>
                  <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Package size={16} color="#059669" />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.switchTitle}>Anbar stokuna qaytar</Text>
                      <Text style={styles.switchSub}>+{returnQuantity} ədəd anbara əlavə ediləcək</Text>
                    </View>
                  </View>
                  <Switch
                    value={restoreToStock}
                    onValueChange={setRestoreToStock}
                    trackColor={{ false: '#E5E7EB', true: '#6EE7B7' }}
                    thumbColor={restoreToStock ? '#059669' : '#FFFFFF'}
                  />
                </View>
              )}

              <View style={[styles.switchRow, styles.switchRowBorder]}>
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Printer size={16} color="#2563EB" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.switchTitle}>Çeki dərhal çap et</Text>
                    <Text style={styles.switchSub}>Termal printerə avtomatik göndəriləcək</Text>
                  </View>
                </View>
                <Switch
                  value={printAfterSubmit}
                  onValueChange={setPrintAfterSubmit}
                  trackColor={{ false: '#E5E7EB', true: '#93C5FD' }}
                  thumbColor={printAfterSubmit ? '#2563EB' : '#FFFFFF'}
                />
              </View>
            </View>

            {/* Optional Note */}
            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Əlavə qeyd (istəyə bağlı)</Text>
              <TextInput
                style={styles.textInput}
                placeholder="Məs: Müştəri ilə razılaşdırıldı..."
                placeholderTextColor="#9CA3AF"
                value={staffNote}
                onChangeText={setStaffNote}
              />
            </View>
          </ScrollView>

          {/* Footer */}
          <View
            style={[
              styles.footer,
              { paddingBottom: Math.max(insets.bottom + 10, Platform.OS === 'android' ? 48 : 16) },
            ]}
          >
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose} disabled={submitting}>
              <Text style={styles.cancelBtnText}>Ləğv et</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.submitBtn,
                operationType === 'refund' ? styles.submitBtnRefund : styles.submitBtnExchange,
                submitting && { opacity: 0.65 },
              ]}
              onPress={handleConfirmSubmit}
              disabled={submitting}
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Check size={17} color="#FFFFFF" />
                  <Text style={styles.submitBtnText}>
                    {operationType === 'refund' ? 'Qaytarmanı Təsdiqlə' : 'Dəyişdirməni Təsdiqlə'}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#F3F4F6',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '92%',
    overflow: 'hidden',
  },
  header: {
    backgroundColor: '#111827',
    paddingHorizontal: 18,
    paddingVertical: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    marginRight: 10,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  headerSub: {
    fontSize: 12,
    color: '#9CA3AF',
    marginTop: 2,
    fontWeight: '600',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    flexGrow: 0,
  },
  scrollContent: {
    padding: 14,
    gap: 12,
  },
  modeSwitchRow: {
    flexDirection: 'row',
    backgroundColor: '#E5E7EB',
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
  },
  modeBtnRefundActive: {
    backgroundColor: '#D97706',
  },
  modeBtnExchangeActive: {
    backgroundColor: '#2563EB',
  },
  modeBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#374151',
  },
  modeBtnTextActive: {
    color: '#FFFFFF',
  },
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    gap: 10,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  summaryLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#6B7280',
    letterSpacing: 0.4,
  },
  summaryName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#111827',
    marginTop: 2,
  },
  customerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 5,
    backgroundColor: '#F3F4F6',
    alignSelf: 'flex-start',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  customerBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#374151',
  },
  summaryTotal: {
    fontSize: 17,
    fontWeight: '900',
    color: '#059669',
    marginTop: 2,
  },
  summaryMeta: {
    fontSize: 11,
    color: '#6B7280',
    fontWeight: '600',
  },
  qtyControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: 10,
  },
  qtyControlLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#374151',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    borderRadius: 10,
    padding: 3,
    gap: 10,
  },
  stepBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnDisabled: {
    backgroundColor: '#F9FAFB',
  },
  stepValue: {
    fontSize: 15,
    fontWeight: '900',
    color: '#111827',
    minWidth: 22,
    textAlign: 'center',
  },
  returnValBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  returnValLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#92400E',
  },
  returnValAmount: {
    fontSize: 15,
    fontWeight: '900',
    color: '#B45309',
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    gap: 10,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#111827',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 40,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: '#111827',
    paddingVertical: 0,
  },
  selectedExList: {
    gap: 6,
  },
  selectedExRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 10,
    padding: 8,
  },
  selectedExName: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1E3A8A',
  },
  selectedExPrice: {
    fontSize: 11,
    color: '#2563EB',
    fontWeight: '700',
    marginTop: 1,
  },
  miniStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 2,
    gap: 6,
  },
  miniStepBtn: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniStepVal: {
    fontSize: 13,
    fontWeight: '800',
    color: '#111827',
    minWidth: 16,
    textAlign: 'center',
  },
  removeExBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerList: {
    gap: 6,
  },
  pickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#F3F4F6',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  pickerName: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#111827',
  },
  pickerMeta: {
    fontSize: 11,
    color: '#6B7280',
    marginTop: 1,
  },
  pickerPrice: {
    fontSize: 13,
    fontWeight: '800',
    color: '#059669',
  },
  pickerAddBadge: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: 12,
    color: '#9CA3AF',
    textAlign: 'center',
    paddingVertical: 8,
  },
  diffBanner: {
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
  },
  diffBannerPay: {
    backgroundColor: '#EFF6FF',
    borderColor: '#93C5FD',
  },
  diffBannerRefund: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FCD34D',
  },
  diffBannerEven: {
    backgroundColor: '#ECFDF5',
    borderColor: '#6EE7B7',
  },
  diffTitle: {
    fontSize: 13,
    fontWeight: '900',
    color: '#111827',
  },
  diffSub: {
    fontSize: 11,
    color: '#4B5563',
    marginTop: 2,
    fontWeight: '600',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  reasonChip: {
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  reasonChipActive: {
    backgroundColor: '#FEF3C7',
    borderColor: '#F59E0B',
  },
  reasonChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#374151',
  },
  reasonChipTextActive: {
    color: '#92400E',
    fontWeight: '800',
  },
  methodChip: {
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  methodChipActive: {
    backgroundColor: '#111827',
    borderColor: '#111827',
  },
  methodChipText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#374151',
  },
  methodChipTextActive: {
    color: '#FFFFFF',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  switchRowBorder: {
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: 10,
  },
  switchTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#111827',
  },
  switchSub: {
    fontSize: 11,
    color: '#6B7280',
  },
  textInput: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: '#111827',
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#374151',
  },
  submitBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    borderRadius: 12,
  },
  submitBtnRefund: {
    backgroundColor: '#D97706',
  },
  submitBtnExchange: {
    backgroundColor: '#2563EB',
  },
  submitBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
