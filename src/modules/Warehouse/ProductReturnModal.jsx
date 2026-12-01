import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  X, 
  RotateCcw, 
  ArrowLeftRight, 
  CheckCircle2, 
  AlertTriangle, 
  Package, 
  DollarSign, 
  CreditCard, 
  User, 
  Tag, 
  Calendar, 
  FileText, 
  Search, 
  Printer, 
  ShieldCheck, 
  ChevronDown, 
  Check, 
  Coins, 
  Banknote, 
  Repeat,
  Loader2,
  Sparkles,
  Info,
  Camera,
  Trash2,
  Plus
} from 'lucide-react';
import ModalPortal from '../../components/Common/ModalPortal';
import CameraScannerModal from '../../components/Common/CameraScannerModal';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-hot-toast';
import { supabase } from '../../supabaseClient';
import { parseSaleNote, formatUnitName } from './SaleDetailModal';
import { printThermalReturnReceipt57mm } from './thermalReceiptService';

const getLocalDateStr = (input = new Date()) => {
  const dt = input instanceof Date ? input : new Date(input);
  if (isNaN(dt.getTime())) return getLocalDateStr(new Date());
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const RETURN_REASONS = [
  { id: 'wrong_product', labelAz: 'Müştəri səhv mal seçib / Yanlış alınıb', labelRu: 'Клиент ошибся с выбором / Куплен не тот товар' },
  { id: 'not_suitable', labelAz: 'Məhsul uyğun gəlmədi (ölçü, model, rəng)', labelRu: 'Не подошло (размер, модель, цвет)' },
  { id: 'defective', labelAz: 'Qüsur / Zavod defekti aşkarlandı', labelRu: 'Брак / Заводской дефект' },
  { id: 'changed_mind', labelAz: 'Müştəri imtina etdi / Fikrini dəyişdi', labelRu: 'Клиент отказался / Передумал' },
  { id: 'other', labelAz: 'Digər səbəb (qeyd edin)', labelRu: 'Другая причина (укажите вручную)' }
];

const ProductReturnModal = ({
  isOpen,
  onClose,
  sale,
  warehouseId,
  currentStaff,
  onReturnComplete,
  availableProducts = []
}) => {
  const { t, i18n } = useTranslation();

  // Operation Type: 'refund' (Pulu qaytarmaq) | 'exchange' (Məhsulu dəyişdirmək)
  const [operationType, setOperationType] = useState('refund');
  
  // Return details
  const [returnQuantity, setReturnQuantity] = useState(1);
  const [selectedReasonId, setSelectedReasonId] = useState('wrong_product');
  const [customReasonText, setCustomReasonText] = useState('');
  const [refundMethod, setRefundMethod] = useState('cash'); // 'cash' | 'card' | 'debt'
  const [restoreStock, setRestoreStock] = useState(true);
  const [markAsDamaged, setMarkAsDamaged] = useState(false);
  const [staffNote, setStaffNote] = useState('');

  // Exchange details (supports 1 or multiple replacement items)
  const [exchangeSearch, setExchangeSearch] = useState('');
  const [warehouseProducts, setWarehouseProducts] = useState(availableProducts);
  const [exchangeItems, setExchangeItems] = useState([]); // [{ product, quantity }]
  const [diffPaymentMethod, setDiffPaymentMethod] = useState('cash'); // when customer pays extra
  const [diffRefundMethod, setDiffRefundMethod] = useState('cash');   // when customer receives change

  // Customer info & debts
  const [customerData, setCustomerData] = useState(null);

  // States
  const [loading, setLoading] = useState(false);
  const [searchingProducts, setSearchingProducts] = useState(false);

  // Barcode Scanner Mode State & Refs
  const barcodeInputRef = useRef(null);
  const [barcodeMode, setBarcodeMode] = useState(() => {
    try {
      return localStorage.getItem('crm_exchange_scanner_mode') !== 'false';
    } catch (e) {
      return true;
    }
  });
  const [showCameraScanner, setShowCameraScanner] = useState(false);

  // POS Beep sound on successful scan
  const playBeep = () => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1760, ctx.currentTime);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.08);
    } catch (e) {}
  };

  const addExchangeProduct = (productObj) => {
    if (!productObj?.id) return;
    setExchangeItems(prev => {
      const existingIdx = prev.findIndex(it => it.product.id === productObj.id);
      if (existingIdx >= 0) {
        return prev.map((it, idx) =>
          idx === existingIdx ? { ...it, quantity: it.quantity + 1 } : it
        );
      }
      return [...prev, { product: productObj, quantity: 1 }];
    });
  };

  const updateExchangeItemQty = (productId, nextQty) => {
    const qty = Math.max(1, parseInt(nextQty, 10) || 1);
    setExchangeItems(prev =>
      prev.map(it => (it.product.id === productId ? { ...it, quantity: qty } : it))
    );
  };

  const removeExchangeItem = (productId) => {
    setExchangeItems(prev => prev.filter(it => it.product.id !== productId));
  };

  // Barcode scan handler for replacement product
  const handleBarcodeScan = async (scannedCode) => {
    const code = String(scannedCode || '').trim();
    if (!code) return;

    // 1. Search in local warehouseProducts
    let matched = warehouseProducts.find(p => 
      String(p.barcode || '').trim().toLowerCase() === code.toLowerCase()
    );

    // 2. Direct Supabase query fallback if product is beyond initial 300
    if (!matched) {
      try {
        setSearchingProducts(true);
        const targetWId = warehouseId || sale?.warehouse_id;
        let q = supabase
          .from('products')
          .select('id, name, barcode, price, purchase_price, stock_quantity, unit, category_id, is_deleted')
          .eq('is_deleted', false)
          .eq('barcode', code);
        if (targetWId) q = q.eq('warehouse_id', targetWId);

        const { data: dbMatches } = await q.limit(1);
        if (dbMatches && dbMatches.length > 0) {
          matched = dbMatches[0];
          setWarehouseProducts(prev => [matched, ...prev.filter(p => p.id !== matched.id)]);
        }
      } catch (err) {
        console.warn('Barcode DB lookup error:', err);
      } finally {
        setSearchingProducts(false);
      }
    }

    if (matched) {
      playBeep();
      addExchangeProduct(matched);
      setExchangeSearch('');
      toast.success(
        i18n.language === 'az' 
          ? `Əlavə edildi: ${matched.name}` 
          : `Добавлен товар: ${matched.name}`
      );
      if (barcodeMode) {
        setTimeout(() => barcodeInputRef.current?.focus(), 80);
      }
    } else {
      toast.error(
        i18n.language === 'az'
          ? `Barkod tapılmadı: ${code}`
          : `Штрихкод не найден: ${code}`
      );
    }
  };

  const handleBarcodeSubmit = (e) => {
    e.preventDefault();
    if (exchangeSearch.trim()) {
      handleBarcodeScan(exchangeSearch.trim());
    }
  };

  // Focus barcode input when in exchange mode
  useEffect(() => {
    if (operationType === 'exchange' && barcodeMode) {
      setTimeout(() => barcodeInputRef.current?.focus(), 150);
    }
  }, [operationType, barcodeMode]);

  // Parse original sale
  const prod = sale?.products;
  const soldQty = Math.max(1, Math.abs(parseFloat(sale?.quantity) || 1));
  const saleInfo = useMemo(() => {
    return parseSaleNote(sale?.notes || '', prod, soldQty, true);
  }, [sale, prod, soldQty]);

  // Unit price and net amount paid per piece
  const unitPrice = saleInfo.unitPrice || Number(prod?.price) || 0;
  const itemDiscount = (saleInfo.discount || 0) / soldQty;
  const netPaidPerUnit = Math.max(0, unitPrice - itemDiscount);

  // Return value based on chosen returnQuantity
  const returnValue = Math.max(0, returnQuantity * netPaidPerUnit);

  // Initialize or reset when sale changes
  useEffect(() => {
    if (isOpen && sale) {
      setReturnQuantity(soldQty);
      setOperationType('refund');
      setSelectedReasonId('wrong_product');
      setCustomReasonText('');
      const origPay = String(saleInfo.paymentMethod || '').toLowerCase();
      setRefundMethod(
        origPay.includes('kartdan karta') ? 'card_transfer'
          : (origPay.includes('kart') || origPay.includes('terminal')) ? 'card'
          : 'cash'
      );
      setRestoreStock(true);
      setMarkAsDamaged(false);
      setStaffNote('');
      setExchangeItems([]);
      setDiffPaymentMethod('cash');
      setDiffRefundMethod('cash');
      setExchangeSearch('');

      // Fetch warehouse products if needed
      fetchWarehouseProducts();

      // Check customer info from note or DB
      if (saleInfo.customerName || saleInfo.customerPhone) {
        fetchCustomerDetails();
      }
    }
  }, [isOpen, sale]);

  const fetchWarehouseProducts = async () => {
    const targetWId = warehouseId || sale?.warehouse_id;
    if (!targetWId) return;
    try {
      setSearchingProducts(true);
      const { data, error } = await supabase
        .from('products')
        .select('id, name, barcode, price, purchase_price, stock_quantity, unit, category_id, is_deleted')
        .eq('warehouse_id', targetWId)
        .eq('is_deleted', false)
        .order('name', { ascending: true })
        .limit(300);

      if (!error && data) {
        setWarehouseProducts(data);
      }
    } catch (err) {
      console.warn('Error fetching products for exchange:', err);
    } finally {
      setSearchingProducts(false);
    }
  };

  const fetchCustomerDetails = async () => {
    try {
      if (!saleInfo.customerPhone && !saleInfo.customerName) return;
      let query = supabase.from('customers').select('*');
      if (saleInfo.customerPhone) {
        query = query.eq('phone', saleInfo.customerPhone);
      } else {
        query = query.ilike('name', `%${saleInfo.customerName}%`);
      }
      const { data } = await query.maybeSingle();
      if (data) {
        setCustomerData(data);
      }
    } catch (err) {
      console.warn('Error fetching customer details:', err);
    }
  };

  // Filter products for exchange
  const filteredNewProducts = useMemo(() => {
    if (!exchangeSearch.trim()) return warehouseProducts.slice(0, 15);
    const q = exchangeSearch.toLowerCase().trim();
    return warehouseProducts.filter(p => 
      (p.name || '').toLowerCase().includes(q) ||
      (p.barcode || '').toLowerCase().includes(q)
    ).slice(0, 25);
  }, [warehouseProducts, exchangeSearch]);

  // Financial calculations for exchange (sum of all selected replacement items)
  const newProductTotal = useMemo(() => {
    const raw = exchangeItems.reduce((sum, item) => {
      const price = Number(item.product?.price || 0);
      const qty = Math.max(1, Number(item.quantity || 1));
      return sum + price * qty;
    }, 0);
    return Math.round(raw * 100) / 100;
  }, [exchangeItems]);

  const totalExchangeQty = useMemo(() => {
    return exchangeItems.reduce((sum, item) => sum + Math.max(1, Number(item.quantity || 1)), 0);
  }, [exchangeItems]);

  const priceDifference = Math.round((newProductTotal - returnValue) * 100) / 100; // positive = customer pays extra, negative = refund to customer

  // Reason text
  const getReasonText = () => {
    if (selectedReasonId === 'other') {
      return customReasonText.trim() || (i18n.language === 'az' ? 'Digər səbəb' : 'Другая причина');
    }
    const found = RETURN_REASONS.find(r => r.id === selectedReasonId);
    return i18n.language === 'az' ? found?.labelAz : found?.labelRu || found?.labelAz || '';
  };

  if (!isOpen || !sale) return null;

  // Execute Return or Exchange
  const handleConfirmSubmit = async () => {
    if (operationType === 'exchange' && exchangeItems.length === 0) {
      toast.error(i18n.language === 'az' ? 'Zəhmət olmasa əvəzinə veriləcək yeni məhsulu (və ya məhsulları) seçin' : 'Пожалуйста, выберите новый товар (или товары) для обмена');
      return;
    }

    if (returnQuantity <= 0 || returnQuantity > soldQty) {
      toast.error(i18n.language === 'az' ? 'Qaytarılan miqdar düzgün deyil' : 'Некорректное количество возвращаемого товара');
      return;
    }

    if (operationType === 'exchange' && exchangeItems.some(it => !it.quantity || it.quantity <= 0)) {
      toast.error(i18n.language === 'az' ? 'Yeni məhsulun miqdarı düzgün deyil' : 'Некорректное количество нового товара');
      return;
    }

    setLoading(true);

    try {
      const reasonText = getReasonText();
      const nowIso = new Date().toISOString();
      const todayStr = getLocalDateStr(new Date());
      const saleDateStr = getLocalDateStr(sale.issued_at || sale.created_at || new Date());
      const isOriginalSaleToday = saleDateStr === todayStr;
      const origPayLower = String(saleInfo.paymentMethod || '').toLowerCase();
      const originalWasCash = origPayLower === 'nağd' || origPayLower === 'nəqd' || origPayLower === 'cash';

      const currentUserId = sale.user_id || (await supabase.auth.getUser()).data?.user?.id;
      const targetWarehouseId = warehouseId || sale.warehouse_id;
      const cashierIdentifier = currentStaff?.name || currentStaff?.username || 'Kassir';

      const getMethodLabel = (method, isDebtDeduct = false) => {
        if (method === 'cash') return 'Nağd Kassa';
        if (method === 'card_transfer') return 'Kartdan-karta';
        if (method === 'card') return 'POS / Kart';
        return isDebtDeduct ? 'Borcdan silinmə' : 'Nisyə/Borc';
      };

      const logCashboxRefundExpenseIfNeeded = async ({ amount, method, summaryText }) => {
        const amt = Number(amount || 0);
        if (amt <= 0 || method === 'debt') return;

        // Same-day cash sale refund is already excluded from `todayCashSalesTotal` via `stock_dispatches`.
        // Only write to `business_expenses` when cash comes out today for a past-day sale or non-cash original sale,
        // or when a card/card-to-card refund is issued for a past-day (or originally cash) sale.
        const shouldRecordCashExpense = method === 'cash' && (!isOriginalSaleToday || !originalWasCash);
        const shouldRecordBankExpense = (method === 'card_transfer' || method === 'card') && (!isOriginalSaleToday || originalWasCash);

        if (!shouldRecordCashExpense && !shouldRecordBankExpense) return;

        const sourceTag = method === 'cash' ? 'Nağd Kassa' : 'Bank / Kart hesabı';
        const partyLabel = saleInfo.customerName || customerData?.name || cashierIdentifier;
        try {
          const { error: expErr } = await supabase
            .from('business_expenses')
            .insert([{
              user_id: currentUserId,
              category: 'Müştəri qaytarışı',
              amount: Number(amt.toFixed(2)),
              expense_date: todayStr,
              description: `${summaryText} [Xərcləyən: ${partyLabel}] [Mənbə: ${sourceTag}]`
            }]);
          if (expErr) throw expErr;
        } catch (expErr) {
          console.warn('Could not log refund expense in cashbox:', expErr);
        }
      };

      // ==========================================
      // FLOW 1: REFUND (Pulu Geri Qaytarmaq)
      // ==========================================
      if (operationType === 'refund') {
        // 1. Restore product stock in warehouse (if restoreStock is checked and not marked as damaged)
        if (restoreStock && !markAsDamaged && sale.product_id) {
          const { data: currentP } = await supabase
            .from('products')
            .select('stock_quantity')
            .eq('id', sale.product_id)
            .single();

          const currentStock = currentP ? Number(currentP.stock_quantity || 0) : Number(prod?.stock_quantity || 0);
          const updatedStock = currentStock + returnQuantity;

          await supabase
            .from('products')
            .update({ stock_quantity: updatedStock })
            .eq('id', sale.product_id);
        }

        // 2. Log Inbound Receipt (stock_receipts) for accounting audit
        const refundMethodLabel = getMethodLabel(refundMethod, false);
        const receiptNote = `[Müştəri Qaytarışı / Возврат от клиента] Səbəb: ${reasonText} | Qaytarılan məbləğ: ₼${returnValue.toFixed(2)} (${refundMethodLabel}) | Satıcı: ${cashierIdentifier} | Əlaqəli satış: #${sale.id.slice(0, 8).toUpperCase()}` + (staffNote ? ` | Qeyd: ${staffNote}` : '');

        await supabase
          .from('stock_receipts')
          .insert([{
            product_id: sale.product_id,
            quantity: returnQuantity,
            unit_price: netPaidPerUnit,
            received_at: nowIso,
            notes: receiptNote,
            user_id: currentUserId,
            warehouse_id: targetWarehouseId
          }]);

        // 3. If marked as damaged/defective, record damaged dispatch write-off
        if (markAsDamaged && sale.product_id) {
          await supabase
            .from('stock_dispatches')
            .insert([{
              product_id: sale.product_id,
              quantity: returnQuantity,
              issued_at: nowIso,
              reason: 'damaged',
              notes: `[Zədəli/Qüsurlu Qaytarış] Müştəridən qəbul edilib və zədələrə yazıldı. Səbəb: ${reasonText} | Satış: #${sale.id.slice(0, 8).toUpperCase()}`,
              user_id: currentUserId,
              warehouse_id: targetWarehouseId
            }]);
        }

        // 4. Update the original sale dispatch record in stock_dispatches
        let updatedNotes = sale.notes || '';
        const isFullReturn = returnQuantity === soldQty;

        const returnMeta = `[STATUS: REFUNDED] [Qaytarıldı: ${returnQuantity} əd, ₼${returnValue.toFixed(2)}] [Qaytarılan Məhsul: ${prod?.name || 'Məhsul'} (${prod?.barcode || 'Barkodsuz'})] [Qaytarılan Miqdar: ${returnQuantity}] [Qaytarılan Məbləğ: ₼${returnValue.toFixed(2)}] [Səbəb: ${reasonText}] [Üsul: ${refundMethodLabel}] [Qaytarılma Tarixi: ${nowIso}] [Kassir: ${cashierIdentifier}]`;

        if (isFullReturn) {
          updatedNotes = `${updatedNotes} ${returnMeta}`.trim();
          await supabase
            .from('stock_dispatches')
            .update({ notes: updatedNotes })
            .eq('id', sale.id);
        } else {
          // Partial return
          const newSaleQty = soldQty - returnQuantity;
          const newTotalAmount = Math.max(0, newSaleQty * netPaidPerUnit);
          const partialMeta = `[Qismən Qaytarıldı: ${returnQuantity} əd, ₼${returnValue.toFixed(2)}] [Qaytarılan Məhsul: ${prod?.name || 'Məhsul'}] [Səbəb: ${reasonText}] [Üsul: ${refundMethodLabel}] [Tarix: ${nowIso}] [Kassir: ${cashierIdentifier}]`;
          if (/\[Məbləğ:\s*₼?[0-9.,]+\]/i.test(updatedNotes)) {
            updatedNotes = updatedNotes.replace(/\[Məbləğ:\s*₼?[0-9.,]+\]/i, `[Məbləğ: ₼${newTotalAmount.toFixed(2)}]`);
          }
          updatedNotes = `${updatedNotes} ${partialMeta}`.trim();

          await supabase
            .from('stock_dispatches')
            .update({ 
              quantity: newSaleQty,
              notes: updatedNotes 
            })
            .eq('id', sale.id);
        }

        // 5. If linked retail_sales exists, update/hide it cleanly
        try {
          const saleIdMatch = (sale.notes || '').match(/\[SaleID:\s*([a-zA-Z0-9_-]+)\]/i);
          let linkedSaleId = saleIdMatch ? saleIdMatch[1] : null;

          if (!linkedSaleId && sale.product_id) {
            const saleDate = new Date(sale.issued_at || sale.created_at || Date.now());
            const wStart = new Date(saleDate.getTime() - 15 * 60 * 1000).toISOString();
            const wEnd = new Date(saleDate.getTime() + 15 * 60 * 1000).toISOString();
            const { data: candidates } = await supabase
              .from('retail_sales')
              .select('id, retail_sale_items(product_id)')
              .eq('user_id', currentUserId)
              .gte('created_at', wStart)
              .lte('created_at', wEnd);
            const matched = (candidates || []).find(c =>
              (c.retail_sale_items || []).some(it => it.product_id === sale.product_id)
            );
            if (matched) linkedSaleId = matched.id;
          }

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
                    total: Number(newTotalAmount.toFixed(2))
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
          console.warn('Could not update retail_sales status:', rErr);
        }

        // 6. If refundMethod is customer debt deduction, reduce debt
        if (refundMethod === 'debt' && customerData?.id) {
          const currentDebt = Number(customerData.debt_balance || 0);
          const newDebt = Math.max(0, currentDebt - returnValue);

          await supabase
            .from('customers')
            .update({ debt_balance: newDebt })
            .eq('id', customerData.id);

          await supabase
            .from('customer_debts')
            .insert([{
              user_id: currentUserId,
              customer_id: customerData.id,
              type: 'payment',
              amount: returnValue,
              description: `Məhsul qaytarışı (${prod?.name || 'Məhsul'} - ${returnQuantity} əd): Borcdan silindi. Səbəb: ${reasonText}`
            }]);
        }

        // 6.5. Log refund payout into today's cashbox/bank expenses when applicable (no double deduction on same-day cash sales)
        await logCashboxRefundExpenseIfNeeded({
          amount: returnValue,
          method: refundMethod,
          summaryText: `Müştəri qaytarışı: ${prod?.name || 'Məhsul'} (${returnQuantity} əd) — ${refundMethodLabel} | Satış: ${saleDateStr} #${sale.id.slice(0, 8).toUpperCase()}`
        });

        toast.success(
          i18n.language === 'az' 
            ? `Məhsul uğurla qaytarıldı (₼${returnValue.toFixed(2)} qaytarıldı)` 
            : `Товар успешно возвращен (возвращено ₼${returnValue.toFixed(2)})`
        );

        // Print thermal receipt for refund
        printThermalReturnReceipt57mm({
          receiptNumber: Date.now().toString().slice(-6),
          originalReceiptNumber: sale.id,
          date: new Date(),
          storeName: 'Rast musiqi alətləri mağazası',
          customerName: saleInfo.customerName || customerData?.name || '',
          customerPhone: saleInfo.customerPhone || customerData?.phone || '',
          cashierName: cashierIdentifier,
          operationType: 'refund',
          reason: reasonText,
          returnedItem: {
            name: prod?.name || 'Məhsul',
            barcode: prod?.barcode || '',
            quantity: returnQuantity,
            unit: formatUnitName(prod?.unit, i18n.language),
            price: netPaidPerUnit,
            total: returnValue
          },
          refundAmount: returnValue,
          refundMethod: getMethodLabel(refundMethod, true),
          notes: staffNote,
          transactionId: sale.id
        });
      }

      // ==========================================
      // FLOW 2: EXCHANGE (Məhsulu Dəyişdirmək - 1 və ya bir neçə məhsulla)
      // ==========================================
      if (operationType === 'exchange') {
        const oldName = prod?.name || 'Məhsul';
        const allNewNamesSummary = exchangeItems
          .map(it => `${it.product.name}${it.quantity > 1 ? ` (x${it.quantity})` : ''}`)
          .join(' + ');

        // 1. Return old product stock to warehouse
        if (sale.product_id) {
          const { data: currentOldP } = await supabase
            .from('products')
            .select('stock_quantity')
            .eq('id', sale.product_id)
            .single();

          const curOldStock = currentOldP ? Number(currentOldP.stock_quantity || 0) : Number(prod?.stock_quantity || 0);
          await supabase
            .from('products')
            .update({ stock_quantity: curOldStock + returnQuantity })
            .eq('id', sale.product_id);
        }

        // 2. Decrement replacement products stock in warehouse
        for (const exItem of exchangeItems) {
          const { data: currentNewP } = await supabase
            .from('products')
            .select('stock_quantity')
            .eq('id', exItem.product.id)
            .single();

          const curNewStock = currentNewP ? Number(currentNewP.stock_quantity || 0) : Number(exItem.product.stock_quantity || 0);
          await supabase
            .from('products')
            .update({ stock_quantity: curNewStock - exItem.quantity })
            .eq('id', exItem.product.id);
        }

        // 3. Log Inbound Receipt (stock_receipts) for the returned item
        const exchangeReceiptNote = `[Dəyişdirmə - Geri qəbul] Səbəb: ${reasonText} | Əvəzinə verilən məhsul(lar): ${allNewNamesSummary} | Fərq: ₼${priceDifference.toFixed(2)} | Əlaqəli satış: #${sale.id.slice(0, 8).toUpperCase()}`;

        await supabase
          .from('stock_receipts')
          .insert([{
            product_id: sale.product_id,
            quantity: returnQuantity,
            unit_price: netPaidPerUnit,
            received_at: nowIso,
            notes: exchangeReceiptNote,
            user_id: currentUserId,
            warehouse_id: targetWarehouseId
          }]);

        // 4. Update primary dispatch row (sale.id) with first item & insert extra dispatch rows if > 1 item
        const toDispatchPayLabel = (m, isRefundSide = false) => {
          if (m === 'cash') return 'Nağd';
          if (m === 'card_transfer') return 'Kartdan karta';
          if (m === 'card') return 'Kart';
          return isRefundSide ? 'Borc' : 'Nisyə';
        };
        const payLabel = priceDifference > 0
          ? toDispatchPayLabel(diffPaymentMethod, false)
          : priceDifference < 0
          ? toDispatchPayLabel(diffRefundMethod, true)
          : (saleInfo.paymentMethod || 'Nağd');

        const diffText = priceDifference > 0
          ? `+₼${priceDifference.toFixed(2)} (Müştəri əlavə ödədi - ${payLabel})`
          : priceDifference < 0
          ? `-₼${Math.abs(priceDifference).toFixed(2)} (Müştəriyə qaytarıldı - ${payLabel})`
          : `₼0.00 (Fərqsiz)`;

        const existingSaleIdMatch = (sale.notes || '').match(/\[SaleID:\s*([a-zA-Z0-9_-]+)\]/i);
        const existingSaleRefMatch = (sale.notes || '').match(/#SALE-([0-9A-Za-z]+)/i);
        const linkedSaleId = existingSaleIdMatch?.[1] || null;
        const exchangeRefCode = existingSaleRefMatch
          ? existingSaleRefMatch[0]
          : (exchangeItems.length > 1 ? `#SALE-EX${sale.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase()}` : '');

        const buildExchangeDispatchNote = (exItem) => {
          const itemPrice = Number(exItem.product?.price || 0);
          const itemTotal = Math.round(itemPrice * exItem.quantity * 100) / 100;
          return `[Kanal: ${saleInfo.channel || 'Mağaza'}] ${exchangeRefCode ? `POS Satış ${exchangeRefCode}` : 'Məhsul Satışı'} (Ödəniş: ${payLabel}) [Qiymət: ₼${itemPrice.toFixed(2)}] [Məbləğ: ₼${itemTotal.toFixed(2)}] [STATUS: EXCHANGED] [Dəyişdirilib: ${oldName} ➔ ${allNewNamesSummary}] [Köhnə Məhsul: ${oldName} (${prod?.barcode || 'Barkodsuz'})] [Köhnə Qiymət: ₼${unitPrice.toFixed(2)}] [Köhnə Miqdar: ${returnQuantity}] [Köhnə Məbləğ: ₼${returnValue.toFixed(2)}] [Yeni Məhsul: ${allNewNamesSummary}] [Yeni Qiymət: ₼${itemPrice.toFixed(2)}] [Yeni Miqdar: ${exItem.quantity}] [Yeni Məbləğ: ₼${itemTotal.toFixed(2)}] [Fərq: ₼${priceDifference.toFixed(2)}] [Fərq İzahı: ${diffText}] [Səbəb: ${reasonText}] [Dəyişdirilmə Tarixi: ${nowIso}] [Kassir: ${cashierIdentifier}]`
            + (saleInfo.customerName ? ` [Müştəri: ${saleInfo.customerName}${saleInfo.customerPhone ? ` (${saleInfo.customerPhone})` : ''}]` : '')
            + (linkedSaleId ? ` [SaleID: ${linkedSaleId}]` : '')
            + (staffNote ? ` | Qeyd: ${staffNote}` : '');
        };

        const firstEx = exchangeItems[0];
        await supabase
          .from('stock_dispatches')
          .update({
            product_id: firstEx.product.id,
            quantity: firstEx.quantity,
            notes: buildExchangeDispatchNote(firstEx)
          })
          .eq('id', sale.id);

        if (exchangeItems.length > 1) {
          const extraRows = exchangeItems.slice(1).map((exItem) => ({
            product_id: exItem.product.id,
            quantity: exItem.quantity,
            issued_at: sale.issued_at || sale.created_at || nowIso,
            reason: 'sale',
            notes: buildExchangeDispatchNote(exItem),
            user_id: currentUserId,
            warehouse_id: targetWarehouseId
          }));

          const { error: extraInsErr } = await supabase
            .from('stock_dispatches')
            .insert(extraRows);
          if (extraInsErr) throw extraInsErr;
        }

        // 5. If linked retail_sales exists, update its items & total_amount cleanly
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
              const pPrice = Number(exItem.product?.price || 0);
              return {
                sale_id: linkedSaleId,
                product_id: exItem.product.id,
                product_name: exItem.product.name,
                quantity: exItem.quantity,
                price_at_sale: pPrice,
                total: Math.round(pPrice * exItem.quantity * 100) / 100
              };
            });
            await supabase.from('retail_sale_items').insert(newRetailItems);

            const { data: remItems } = await supabase
              .from('retail_sale_items')
              .select('id, total')
              .eq('sale_id', linkedSaleId);
            const updatedSaleTotal = (remItems && remItems.length > 0)
              ? remItems.reduce((sum, it) => sum + Number(it.total || 0), 0)
              : newProductTotal;

            await supabase
              .from('retail_sales')
              .update({
                total_amount: Number(updatedSaleTotal.toFixed(2)),
                notes: `[STATUS: EXCHANGED] Dəyişdirildi: ${oldName} ➔ ${allNewNamesSummary} (Fərq: ₼${priceDifference.toFixed(2)})`
              })
              .eq('id', linkedSaleId);
          }
        } catch (rErr) {
          console.warn('Could not update retail_sales exchange status:', rErr);
        }

        // 6. Handle Debt if priceDifference !== 0 and customer is involved
        if (customerData?.id) {
          if (priceDifference > 0 && diffPaymentMethod === 'debt') {
            const currentDebt = Number(customerData.debt_balance || 0);
            await supabase
              .from('customers')
              .update({ debt_balance: currentDebt + priceDifference })
              .eq('id', customerData.id);

            await supabase
              .from('customer_debts')
              .insert([{
                user_id: currentUserId,
                customer_id: customerData.id,
                type: 'debt',
                amount: priceDifference,
                description: `Məhsul dəyişdirmə fərqi (${oldName} -> ${allNewNamesSummary}): Borca əlavə edildi`
              }]);
          } else if (priceDifference < 0 && diffRefundMethod === 'debt') {
            const currentDebt = Number(customerData.debt_balance || 0);
            const deductAmt = Math.abs(priceDifference);
            await supabase
              .from('customers')
              .update({ debt_balance: Math.max(0, currentDebt - deductAmt) })
              .eq('id', customerData.id);

            await supabase
              .from('customer_debts')
              .insert([{
                user_id: currentUserId,
                customer_id: customerData.id,
                type: 'payment',
                amount: deductAmt,
                description: `Məhsul dəyişdirmə qalığı (${oldName} -> ${allNewNamesSummary}): Borcdan silindi`
              }]);
          }
        }

        // 6.5. Log cash/card change refund when priceDifference < 0 for past-day or non-cash sales
        if (priceDifference < 0) {
          await logCashboxRefundExpenseIfNeeded({
            amount: Math.abs(priceDifference),
            method: diffRefundMethod,
            summaryText: `Dəyişdirmə fərqi qaytarışı (${oldName} ➔ ${allNewNamesSummary}) — ${getMethodLabel(diffRefundMethod, true)} | Satış: ${saleDateStr} #${sale.id.slice(0, 8).toUpperCase()}`
          });
        }

        toast.success(
          i18n.language === 'az'
            ? `Məhsul uğurla dəyişdirildi! (Yeni: ${allNewNamesSummary})`
            : `Товар успешно обменен! (Новый: ${allNewNamesSummary})`
        );

        const mappedExchangeReceiptItems = exchangeItems.map((exItem) => {
          const pr = Number(exItem.product?.price || 0);
          return {
            name: exItem.product.name,
            barcode: exItem.product.barcode || '',
            quantity: exItem.quantity,
            unit: formatUnitName(exItem.product.unit, i18n.language),
            price: pr,
            total: Math.round(pr * exItem.quantity * 100) / 100
          };
        });

        // Print thermal receipt for exchange
        printThermalReturnReceipt57mm({
          receiptNumber: Date.now().toString().slice(-6),
          originalReceiptNumber: sale.id,
          date: new Date(),
          storeName: 'Rast musiqi alətləri mağazası',
          customerName: saleInfo.customerName || customerData?.name || '',
          customerPhone: saleInfo.customerPhone || customerData?.phone || '',
          cashierName: cashierIdentifier,
          operationType: 'exchange',
          reason: reasonText,
          returnedItem: {
            name: oldName,
            barcode: prod?.barcode || '',
            quantity: returnQuantity,
            unit: formatUnitName(prod?.unit, i18n.language),
            price: netPaidPerUnit,
            total: returnValue
          },
          exchangeItem: mappedExchangeReceiptItems[0],
          exchangeItems: mappedExchangeReceiptItems,
          priceDifference: priceDifference,
          diffPaymentMethod: priceDifference > 0
            ? getMethodLabel(diffPaymentMethod, false)
            : getMethodLabel(diffRefundMethod, true),
          notes: staffNote,
          transactionId: sale.id
        });
      }

      onReturnComplete?.();
      onClose();
    } catch (err) {
      console.error('Error during product return / exchange:', err);
      toast.error(err.message || (i18n.language === 'az' ? 'Əməliyyat zamanı xəta baş verdi' : 'Произошла ошибка при выполнении операции'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalPortal>
      <div 
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[99999] flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-200"
        onClick={(e) => {
          if (e.target === e.currentTarget && !loading) onClose();
        }}
      >
        <div className="bg-white rounded-2xl shadow-2xl max-w-6xl w-full border border-gray-100 overflow-hidden flex flex-col my-auto animate-in zoom-in-95 duration-200 max-h-[94vh] lg:h-[90vh] lg:max-h-[840px]">
          
          {/* Header */}
          <div className="bg-gradient-to-r from-[#0d1326] via-[#161f3d] to-[#1e2a52] text-white px-5 py-4 relative shrink-0">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500/20 to-orange-500/20 border border-amber-400/30 flex items-center justify-center text-amber-400 shadow-inner shrink-0">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base sm:text-lg font-black tracking-tight text-white">
                      {i18n.language === 'az' ? 'Məhsulun Qaytarılması və Dəyişdirilməsi' : 
                       i18n.language === 'ru' ? 'Возврат и обмен товара' : 
                       'Product Return & Exchange'}
                    </h2>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30">
                      #{sale.id.slice(0, 8).toUpperCase()}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-0.5 text-xs text-gray-300 font-medium flex-wrap">
                    <span>
                      {i18n.language === 'az' ? 'İlkin Satış Tarixi' : 'Дата продажи'}: {new Date(sale.issued_at || sale.created_at || Date.now()).toLocaleDateString()}
                    </span>
                    {saleInfo.customerName && (
                      <>
                        <span>•</span>
                        <span className="text-amber-200 font-bold">{saleInfo.customerName}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                disabled={loading}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-gray-300 hover:text-white flex items-center justify-center transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Modal Body: Split Two-Column Layout on Desktop */}
          <div className="flex-1 overflow-y-auto lg:overflow-hidden p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 bg-slate-50/40">

            {/* LEFT COLUMN: Operation Mode, Returned Product, Reason & Notes */}
            <div className="lg:col-span-5 lg:overflow-y-auto lg:pr-1 space-y-3.5">
              {/* 1. Operation Mode Selection Cards */}
              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-gray-500 mb-1.5 block">
                  {i18n.language === 'az' ? '1. Əməliyyat Növünü Seçin' : '1. Выберите тип операции'}
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {/* Mode A: Refund */}
                  <button
                    type="button"
                    onClick={() => setOperationType('refund')}
                    className={`p-3 rounded-xl border-2 text-left transition-all flex items-start gap-2.5 relative ${
                      operationType === 'refund'
                        ? 'border-amber-500 bg-amber-50/70 shadow-sm shadow-amber-500/10'
                        : 'border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50/50'
                    }`}
                  >
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      operationType === 'refund' ? 'bg-amber-500 text-white shadow-sm' : 'bg-gray-100 text-gray-500'
                    }`}>
                      <Coins className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-black text-xs text-gray-900 leading-tight">
                          {i18n.language === 'az' ? 'Pulu Geri Qaytarmaq' : 'Возврат денег'}
                        </span>
                        {operationType === 'refund' && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-gray-500 mt-0.5 leading-snug">
                        {i18n.language === 'az' 
                          ? 'Müştəri malı qaytarıb pulunu alır' 
                          : 'Клиент возвращает товар за деньги'}
                      </p>
                    </div>
                  </button>

                  {/* Mode B: Exchange */}
                  <button
                    type="button"
                    onClick={() => setOperationType('exchange')}
                    className={`p-3 rounded-xl border-2 text-left transition-all flex items-start gap-2.5 relative ${
                      operationType === 'exchange'
                        ? 'border-blue-600 bg-blue-50/70 shadow-sm shadow-blue-500/10'
                        : 'border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50/50'
                    }`}
                  >
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      operationType === 'exchange' ? 'bg-blue-600 text-white shadow-sm' : 'bg-gray-100 text-gray-500'
                    }`}>
                      <ArrowLeftRight className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-black text-xs text-gray-900 leading-tight">
                          {i18n.language === 'az' ? 'Məhsulu Dəyişdirmək' : 'Обмен товара'}
                        </span>
                        {operationType === 'exchange' && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-gray-500 mt-0.5 leading-snug">
                        {i18n.language === 'az' 
                          ? 'Yerinə başqa məhsul(lar) götürür' 
                          : 'Меняет на один или несколько товаров'}
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              {/* 2. Original Sold Product Card & Return Quantity */}
              <div className="bg-white rounded-xl p-3 border border-gray-200 shadow-2xs">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-black text-gray-500 uppercase tracking-wider flex items-center gap-1">
                    <Package className="w-3.5 h-3.5 text-gray-400" />
                    {i18n.language === 'az' ? 'Qaytarılan Məhsul Məlumatı' : 'Возвращаемый товар'}
                  </span>
                  <span className="text-[11px] font-bold text-gray-600">
                    {i18n.language === 'az' ? 'Satış qiyməti' : 'Цена'}: <strong>₼{netPaidPerUnit.toFixed(2)}</strong> / {formatUnitName(prod?.unit, i18n.language)}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-gray-50/80 p-2.5 rounded-lg border border-gray-200/80">
                  <div className="min-w-0">
                    <h4 className="font-bold text-xs sm:text-sm text-gray-900 truncate">{prod?.name || 'Məhsul'}</h4>
                    <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-gray-500 font-mono flex-wrap">
                      <span>Barkod: {prod?.barcode || '—'}</span>
                      <span>•</span>
                      <span>Satılıb: {soldQty} {formatUnitName(prod?.unit, i18n.language)}</span>
                      {saleInfo.discount > 0 && (
                        <>
                          <span>•</span>
                          <span className="text-rose-600 font-sans font-bold">Endirim: -₼{saleInfo.discount.toFixed(2)}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-gray-200">
                    <div className="flex flex-col items-end">
                      <span className="text-[9px] font-bold text-gray-400 uppercase">
                        {i18n.language === 'az' ? 'Qaytarılan say' : 'Кол-во'}
                      </span>
                      {soldQty > 1 ? (
                        <div className="flex items-center gap-1 mt-0.5">
                          <button
                            type="button"
                            onClick={() => setReturnQuantity(Math.max(1, returnQuantity - 1))}
                            className="w-6 h-6 rounded border border-gray-300 bg-white hover:bg-gray-100 font-bold text-xs flex items-center justify-center"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min={1}
                            max={soldQty}
                            value={returnQuantity}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10);
                              if (!isNaN(val)) {
                                setReturnQuantity(Math.max(1, Math.min(soldQty, val)));
                              }
                            }}
                            className="w-10 h-6 text-center font-black text-xs border border-gray-300 rounded bg-white focus:outline-none focus:border-blue-500"
                          />
                          <button
                            type="button"
                            onClick={() => setReturnQuantity(Math.min(soldQty, returnQuantity + 1))}
                            className="w-6 h-6 rounded border border-gray-300 bg-white hover:bg-gray-100 font-bold text-xs flex items-center justify-center"
                          >
                            +
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs font-black text-gray-800">
                          1 {formatUnitName(prod?.unit, i18n.language)}
                        </span>
                      )}
                    </div>

                    <div className="pl-2.5 border-l border-gray-200 text-right">
                      <span className="text-[9px] font-bold text-gray-400 uppercase">
                        {i18n.language === 'az' ? 'Dəyər' : 'Сумма'}
                      </span>
                      <div className="text-sm font-black text-amber-700">
                        ₼{returnValue.toFixed(2)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. Reason Selection */}
              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-gray-500 mb-1.5 block">
                  {i18n.language === 'az' ? '2. Qaytarılma Səbəbini Seçin' : '2. Причина возврата / обмена'}
                </label>

                <div className="space-y-1">
                  {RETURN_REASONS.map((r) => (
                    <label 
                      key={r.id}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border transition-all cursor-pointer text-xs font-bold ${
                        selectedReasonId === r.id 
                          ? 'bg-amber-50/80 border-amber-400 text-amber-950 shadow-2xs' 
                          : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="returnReason"
                        value={r.id}
                        checked={selectedReasonId === r.id}
                        onChange={() => setSelectedReasonId(r.id)}
                        className="text-amber-600 focus:ring-amber-500"
                      />
                      <span>{i18n.language === 'az' ? r.labelAz : r.labelRu}</span>
                    </label>
                  ))}
                </div>

                {selectedReasonId === 'other' && (
                  <div className="mt-2 animate-in fade-in duration-200">
                    <input
                      type="text"
                      placeholder={i18n.language === 'az' ? 'Səbəbi dəqiq qeyd edin...' : 'Укажите точную причину...'}
                      value={customReasonText}
                      onChange={(e) => setCustomReasonText(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-amber-300 rounded-xl text-xs focus:outline-none focus:border-amber-500 transition-all font-medium"
                      autoFocus
                    />
                  </div>
                )}
              </div>

              {/* Staff Notes */}
              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1 flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5" />
                  {i18n.language === 'az' ? 'Əlavə qeyd və ya şərh (isteğe bağlı)' : 'Примечание (необязательно)'}
                </label>
                <textarea
                  rows={2}
                  value={staffNote}
                  onChange={(e) => setStaffNote(e.target.value)}
                  placeholder={i18n.language === 'az' ? 'Qaytarılma ilə bağlı daxili qeydlər...' : 'Внутренние заметки к возврату...'}
                  className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs focus:outline-none focus:border-blue-500 transition-all font-medium"
                />
              </div>
            </div>

            {/* RIGHT COLUMN: Dynamic Action Panel (Refund Options OR Exchange Product Picker + Settlement) */}
            <div className="lg:col-span-7 flex flex-col lg:overflow-y-auto lg:pr-1 bg-white rounded-2xl border border-gray-200/80 p-4 shadow-2xs">
              {operationType === 'refund' ? (
                <div className="space-y-4">
                  <label className="text-[11px] font-black uppercase tracking-wider text-gray-500 block pb-2 border-b border-gray-100">
                    {i18n.language === 'az' ? '3. Pulun Qaytarılma Üsulu və Anbar Hərəkəti' : '3. Способ возврата денег и склад'}
                  </label>

                  {/* Refund Method Radio Buttons */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <label className={`p-3 rounded-xl border text-center cursor-pointer transition-all ${
                      refundMethod === 'cash' ? 'border-amber-500 bg-amber-50 font-bold text-amber-900 shadow-sm' : 'border-gray-200 hover:bg-gray-50 text-gray-700'
                    }`}>
                      <input
                        type="radio"
                        name="refundMethod"
                        value="cash"
                        checked={refundMethod === 'cash'}
                        onChange={() => setRefundMethod('cash')}
                        className="sr-only"
                      />
                      <Coins className="w-5 h-5 mx-auto mb-1 text-amber-600" />
                      <span className="text-xs block leading-tight">{i18n.language === 'az' ? 'Nağd Kassa' : 'Наличные'}</span>
                    </label>

                    <label className={`p-3 rounded-xl border text-center cursor-pointer transition-all ${
                      refundMethod === 'card_transfer' ? 'border-amber-500 bg-amber-50 font-bold text-amber-900 shadow-sm' : 'border-gray-200 hover:bg-gray-50 text-gray-700'
                    }`}>
                      <input
                        type="radio"
                        name="refundMethod"
                        value="card_transfer"
                        checked={refundMethod === 'card_transfer'}
                        onChange={() => setRefundMethod('card_transfer')}
                        className="sr-only"
                      />
                      <ArrowLeftRight className="w-5 h-5 mx-auto mb-1 text-indigo-600" />
                      <span className="text-xs block leading-tight">{i18n.language === 'az' ? 'Kartdan-karta' : 'С карты на карту'}</span>
                    </label>

                    <label className={`p-3 rounded-xl border text-center cursor-pointer transition-all ${
                      refundMethod === 'card' ? 'border-amber-500 bg-amber-50 font-bold text-amber-900 shadow-sm' : 'border-gray-200 hover:bg-gray-50 text-gray-700'
                    }`}>
                      <input
                        type="radio"
                        name="refundMethod"
                        value="card"
                        checked={refundMethod === 'card'}
                        onChange={() => setRefundMethod('card')}
                        className="sr-only"
                      />
                      <CreditCard className="w-5 h-5 mx-auto mb-1 text-blue-600" />
                      <span className="text-xs block leading-tight">{i18n.language === 'az' ? 'POS / Bank' : 'POS / Банк'}</span>
                    </label>

                    <label className={`p-3 rounded-xl border text-center cursor-pointer transition-all ${
                      refundMethod === 'debt' ? 'border-amber-500 bg-amber-50 font-bold text-amber-900 shadow-sm' : 'border-gray-200 hover:bg-gray-50 text-gray-700'
                    }`}>
                      <input
                        type="radio"
                        name="refundMethod"
                        value="debt"
                        checked={refundMethod === 'debt'}
                        onChange={() => setRefundMethod('debt')}
                        className="sr-only"
                      />
                      <User className="w-5 h-5 mx-auto mb-1 text-purple-600" />
                      <span className="text-xs block leading-tight">{i18n.language === 'az' ? 'Borcdan sil' : 'С долга'}</span>
                    </label>
                  </div>

                  {/* Warehouse Stock Checkboxes */}
                  <div className="bg-amber-50/50 rounded-xl p-3.5 border border-amber-200/60 space-y-2.5">
                    <label className="flex items-center gap-2.5 cursor-pointer text-xs font-bold text-gray-800">
                      <input
                        type="checkbox"
                        checked={restoreStock}
                        onChange={(e) => setRestoreStock(e.target.checked)}
                        className="rounded text-amber-600 focus:ring-amber-500 w-4 h-4"
                      />
                      <span>
                        {i18n.language === 'az' 
                          ? `Məhsulu yenidən anbar qalığına qaytar (+${returnQuantity} ${formatUnitName(prod?.unit, i18n.language)})` 
                          : `Вернуть товар на склад (+${returnQuantity} ${formatUnitName(prod?.unit, i18n.language)})`}
                      </span>
                    </label>

                    {selectedReasonId === 'defective' && (
                      <label className="flex items-center gap-2.5 cursor-pointer text-xs font-bold text-red-700 pt-2 border-t border-amber-200/50">
                        <input
                          type="checkbox"
                          checked={markAsDamaged}
                          onChange={(e) => setMarkAsDamaged(e.target.checked)}
                          className="rounded text-red-600 focus:ring-red-500 w-4 h-4"
                        />
                        <span>
                          {i18n.language === 'az' 
                            ? 'Məhsulu zədəli/yararsız kimi qeyd et və silinmələrə yaz (Damaged write-off)' 
                            : 'Списать как дефектный/бракованный товар (Damaged)'}
                        </span>
                      </label>
                    )}
                  </div>

                  {/* Refund Summary Banner */}
                  <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/40 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-black text-amber-900">
                        {i18n.language === 'az' ? 'Müştəriyə Qaytarılacaq Yekun Məbləğ:' : 'Итоговая сумма возврата:'}
                      </div>
                      <span className="text-[11px] text-amber-700 font-medium block mt-0.5">
                        {refundMethod === 'cash'
                          ? (i18n.language === 'az'
                              ? 'Bugünkü nağd kassadan (Kassa Xərcləri / Z-Hesabat) avtomatik çıxılacaq'
                              : 'Автоматически спишется из сегодняшней наличной кассы')
                          : refundMethod === 'card_transfer'
                          ? (i18n.language === 'az'
                              ? 'Kartdan-karta köçürmə (Bank / Kart hesabı) kimi qeydə alınacaq'
                              : 'Запишется как перевод с карты на карту (счёт/карта)')
                          : refundMethod === 'card'
                          ? (i18n.language === 'az' ? 'POS Terminal / Bank hesabından qaytarılacaq' : 'Возврат через POS / банковский счёт')
                          : (i18n.language === 'az' ? 'Müştərinin borcundan silinəcək' : 'Будет списано с долга клиента')}
                      </span>
                    </div>
                    <div className="text-2xl font-black text-amber-700 shrink-0">
                      -₼{returnValue.toFixed(2)}
                    </div>
                  </div>
                </div>
              ) : (
                /* EXCHANGE INTERFACE */
                <div className="space-y-3 flex-1 flex flex-col">
                  {/* Section Header with Scanner Mode Toggle & Mobile Camera */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-blue-100/80">
                    <label className="text-[11px] font-black uppercase tracking-wider text-blue-700 flex items-center gap-1.5">
                      <Repeat className="w-3.5 h-3.5 text-blue-600" />
                      <span>{i18n.language === 'az' ? '3. Əvəzinə Götürüləcək Yeni Məhsulları Seçin' : '3. Выберите новый товар (или товары) взамен'}</span>
                    </label>

                    <div className="flex items-center gap-2.5 self-end sm:self-auto">
                      {/* Mobile Camera Scan Button */}
                      <button
                        type="button"
                        onClick={() => setShowCameraScanner(true)}
                        className="flex items-center gap-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 px-2.5 py-1 rounded-lg text-xs font-bold transition-all shadow-2xs"
                        title={i18n.language === 'az' ? 'Kamera ilə skan et' : 'Сканировать камерой'}
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>{i18n.language === 'az' ? 'Kamera' : 'Камера'}</span>
                      </button>

                      {/* Skaner rejimi toggle switch */}
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <span className="text-xs font-bold text-gray-600">
                          {i18n.language === 'az' ? 'Skaner rejimi' : 'Режим сканера'}
                        </span>
                        <div className="relative">
                          <input 
                            type="checkbox"
                            checked={barcodeMode}
                            onChange={(e) => {
                              const isChecked = e.target.checked;
                              setBarcodeMode(isChecked);
                              try {
                                localStorage.setItem('crm_exchange_scanner_mode', String(isChecked));
                              } catch (err) {}
                              if (isChecked) {
                                const isMobile = typeof window !== 'undefined' && (window.innerWidth <= 768 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent));
                                if (isMobile) {
                                  setShowCameraScanner(true);
                                }
                                setTimeout(() => barcodeInputRef.current?.focus(), 100);
                              }
                            }}
                            className="sr-only peer"
                          />
                          <div className="w-8 h-4 bg-gray-200 rounded-full peer peer-checked:bg-blue-600 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:after:translate-x-4"></div>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* Search / Scan Bar for Exchange */}
                  {barcodeMode ? (
                    <form onSubmit={handleBarcodeSubmit} className="space-y-1">
                      <div className="relative">
                        <Search className="w-4 h-4 text-blue-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          ref={barcodeInputRef}
                          type="text"
                          value={exchangeSearch}
                          onChange={(e) => setExchangeSearch(e.target.value)}
                          placeholder={i18n.language === 'az' ? 'Skan edin və ya məhsul adı / barkod yazın (Enter)...' : 'Отсканируйте штрихкод или введите название (Enter)...'}
                          className="w-full pl-10 pr-10 py-2.5 bg-blue-50/50 border-2 border-blue-400 focus:border-blue-600 rounded-xl text-xs font-bold text-gray-900 placeholder:text-gray-400 focus:outline-none focus:bg-white shadow-2xs transition-all"
                          autoFocus
                        />
                        {searchingProducts && (
                          <Loader2 className="w-4 h-4 text-blue-600 animate-spin absolute right-3.5 top-1/2 -translate-y-1/2" />
                        )}
                      </div>
                    </form>
                  ) : (
                    <div className="relative">
                      <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder={i18n.language === 'az' ? 'Yeni məhsulun adı və ya barkodu ilə axtarın...' : 'Поиск нового товара по названию или штрихкоду...'}
                        value={exchangeSearch}
                        onChange={(e) => setExchangeSearch(e.target.value)}
                        className="w-full pl-9 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:outline-none focus:border-blue-500 focus:bg-white transition-all font-medium"
                      />
                      {searchingProducts && (
                        <Loader2 className="w-4 h-4 text-blue-600 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
                      )}
                    </div>
                  )}

                  {/* Product Search Results Dropdown List (always available to add 1 or multiple products) */}
                  <div className="border border-gray-200 rounded-xl max-h-40 overflow-y-auto divide-y divide-gray-100 bg-white shadow-inner">
                    {filteredNewProducts.length === 0 ? (
                      <div className="p-4 text-center text-xs text-gray-400 font-medium">
                        {i18n.language === 'az' ? 'Məhsul tapılmadı' : 'Товары не найдены'}
                      </div>
                    ) : (
                      filteredNewProducts.map(p => {
                        const existingEntry = exchangeItems.find(it => it.product.id === p.id);
                        return (
                          <div
                            key={p.id}
                            onClick={() => {
                              addExchangeProduct(p);
                              setExchangeSearch('');
                              if (barcodeMode) {
                                setTimeout(() => barcodeInputRef.current?.focus(), 60);
                              }
                            }}
                            className={`p-2 px-3 cursor-pointer flex items-center justify-between transition-colors group ${
                              existingEntry ? 'bg-blue-50/60 hover:bg-blue-100/60' : 'hover:bg-blue-50/70'
                            }`}
                          >
                            <div className="min-w-0 pr-2">
                              <div className="font-bold text-xs text-gray-900 group-hover:text-blue-700 flex items-center gap-1.5 flex-wrap">
                                <span className="truncate">{p.name}</span>
                                {existingEntry && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-600 text-white text-[9px] font-black">
                                    x{existingEntry.quantity}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-gray-400 font-mono flex items-center gap-2">
                                <span>Barkod: {p.barcode || '—'}</span>
                                <span>•</span>
                                <span>Qalıq: {Number(p.stock_quantity || 0).toFixed(0)} {formatUnitName(p.unit, i18n.language)}</span>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <div className="text-right font-black text-xs text-gray-900 group-hover:text-blue-700">
                                ₼{Number(p.price || 0).toFixed(2)}
                              </div>
                              <span className="w-6 h-6 rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white flex items-center justify-center transition-colors">
                                <Plus className="w-3.5 h-3.5" />
                              </span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Selected Replacement Products Cart */}
                  {exchangeItems.length > 0 && (
                    <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3 space-y-2 animate-in fade-in duration-200">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black text-blue-700 uppercase tracking-wider">
                          {i18n.language === 'az'
                            ? `Seçilmiş Yeni Məhsullar (${exchangeItems.length} növ, ${totalExchangeQty} əd)`
                            : `Выбранные товары для обмена (${exchangeItems.length} поз., ${totalExchangeQty} шт)`}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setExchangeItems([]);
                            if (barcodeMode) setTimeout(() => barcodeInputRef.current?.focus(), 80);
                          }}
                          className="text-[11px] font-bold text-rose-600 hover:text-rose-700 bg-white border border-rose-200 hover:bg-rose-50 px-2 py-0.5 rounded-lg transition-colors"
                        >
                          {i18n.language === 'az' ? 'Hamısını sil' : 'Очистить'}
                        </button>
                      </div>

                      <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                        {exchangeItems.map((exItem) => {
                          const unitPr = Number(exItem.product?.price || 0);
                          const rowTotal = Math.round(unitPr * exItem.quantity * 100) / 100;
                          return (
                            <div
                              key={exItem.product.id}
                              className="bg-white border border-blue-200/80 rounded-lg p-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-2xs"
                            >
                              <div className="min-w-0">
                                <div className="font-black text-xs text-gray-900 truncate">
                                  {exItem.product.name}
                                </div>
                                <div className="text-[10px] text-gray-500 font-mono">
                                  Barkod: {exItem.product.barcode || '—'} • Qalıq: {Number(exItem.product.stock_quantity || 0).toFixed(0)} • ₼{unitPr.toFixed(2)}/{formatUnitName(exItem.product.unit, i18n.language)}
                                </div>
                              </div>

                              <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => updateExchangeItemQty(exItem.product.id, exItem.quantity - 1)}
                                    className="w-6 h-6 rounded border border-blue-300 bg-white hover:bg-blue-100 font-bold text-xs flex items-center justify-center"
                                  >
                                    -
                                  </button>
                                  <input
                                    type="number"
                                    min={1}
                                    value={exItem.quantity}
                                    onChange={(e) => {
                                      const val = parseInt(e.target.value, 10);
                                      if (!isNaN(val) && val >= 1) {
                                        updateExchangeItemQty(exItem.product.id, val);
                                      }
                                    }}
                                    className="w-10 h-6 text-center font-black text-xs border border-blue-300 rounded bg-white"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => updateExchangeItemQty(exItem.product.id, exItem.quantity + 1)}
                                    className="w-6 h-6 rounded border border-blue-300 bg-white hover:bg-blue-100 font-bold text-xs flex items-center justify-center"
                                  >
                                    +
                                  </button>
                                </div>

                                <div className="pl-2 border-l border-blue-100 text-right min-w-[64px]">
                                  <div className="text-xs font-black text-blue-900">
                                    ₼{rowTotal.toFixed(2)}
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => removeExchangeItem(exItem.product.id)}
                                  className="text-gray-400 hover:text-rose-600 p-1 rounded-md transition-colors"
                                  title={i18n.language === 'az' ? 'Siyahıdan çıxar' : 'Удалить'}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Real-Time Price Difference & Settlement Card */}
                  {exchangeItems.length > 0 && (
                    <div className="p-3.5 rounded-xl border border-gray-200 bg-gray-50/70 space-y-2.5">
                      <div className="grid grid-cols-2 gap-3 pb-2 border-b border-gray-200 text-xs">
                        <div className="flex items-center justify-between font-bold text-gray-600">
                          <span>{i18n.language === 'az' ? 'Qaytarılan:' : 'Возврат:'}</span>
                          <span className="text-gray-900 font-black">₼{returnValue.toFixed(2)}</span>
                        </div>
                        <div className="flex items-center justify-between font-bold text-gray-600 pl-3 border-l border-gray-200">
                          <span>
                            {exchangeItems.length > 1
                              ? (i18n.language === 'az' ? `Yeni (${exchangeItems.length} növ):` : `Новые (${exchangeItems.length}):`)
                              : (i18n.language === 'az' ? 'Yeni məhsul:' : 'Новый товар:')}
                          </span>
                          <span className="text-gray-900 font-black">₼{newProductTotal.toFixed(2)}</span>
                        </div>
                      </div>

                      {/* DIFFERENCE DISPLAY */}
                      {priceDifference > 0 ? (
                        <div className="bg-amber-50 border border-amber-200 p-2.5 rounded-lg flex items-center justify-between gap-2">
                          <div>
                            <div className="text-xs font-black text-amber-900 flex items-center gap-1.5">
                              <Coins className="w-4 h-4 text-amber-600" />
                              {i18n.language === 'az' ? 'Müştəri Əlavə Ödəməlidir (Fərq):' : 'Клиент должен доплатить:'}
                            </div>
                            <span className="text-[10px] text-amber-700 font-medium">
                              {exchangeItems.length > 1 ? 'Yeni məhsulların cəmi daha bahadır' : 'Yeni məhsul daha bahadır'}
                            </span>
                          </div>
                          <div className="text-lg font-black text-amber-800">
                            +₼{priceDifference.toFixed(2)}
                          </div>
                        </div>
                      ) : priceDifference < 0 ? (
                        <div className="bg-emerald-50 border border-emerald-200 p-2.5 rounded-lg flex items-center justify-between gap-2">
                          <div>
                            <div className="text-xs font-black text-emerald-900 flex items-center gap-1.5">
                              <Banknote className="w-4 h-4 text-emerald-600" />
                              {i18n.language === 'az' ? 'Müştəriyə Qaytarılacaq Qalıq (Fərq):' : 'Магазин возвращает сдачу:'}
                            </div>
                            <span className="text-[10px] text-emerald-700 font-medium">
                              {exchangeItems.length > 1 ? 'Yeni məhsulların cəmi daha ucuzdur' : 'Yeni məhsul daha ucuzdur'}
                            </span>
                          </div>
                          <div className="text-lg font-black text-emerald-800">
                            -₼{Math.abs(priceDifference).toFixed(2)}
                          </div>
                        </div>
                      ) : (
                        <div className="bg-blue-50 border border-blue-200 p-2.5 rounded-lg flex items-center justify-between">
                          <span className="text-xs font-black text-blue-900">
                            {i18n.language === 'az' ? 'Qiymətlər bərabərdir (Əlavə ödəniş yoxdur)' : 'Цены равны (Доплата 0)'}
                          </span>
                          <span className="text-base font-black text-blue-800">₼0.00</span>
                        </div>
                      )}

                      {/* Payment / Refund Method for Price Difference */}
                      {priceDifference !== 0 && (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                          <span className="text-[10px] font-bold text-gray-500 uppercase shrink-0">
                            {priceDifference > 0 
                              ? (i18n.language === 'az' ? 'Fərqin ödənilmə üsulu:' : 'Способ доплаты:')
                              : (i18n.language === 'az' ? 'Qalığın qaytarılma üsulu:' : 'Способ возврата:')}
                          </span>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs flex-1 sm:max-w-md">
                            {['cash', 'card_transfer', 'card', 'debt'].map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => {
                                  if (priceDifference > 0) setDiffPaymentMethod(m);
                                  else setDiffRefundMethod(m);
                                }}
                                className={`py-1.5 px-2 rounded-lg border font-bold text-center transition-all text-[11px] ${
                                  (priceDifference > 0 ? diffPaymentMethod === m : diffRefundMethod === m)
                                    ? 'border-blue-600 bg-blue-50 text-blue-900 shadow-sm'
                                    : 'border-gray-200 bg-white hover:bg-gray-50 text-gray-600'
                                }`}
                              >
                                {m === 'cash' ? (i18n.language === 'az' ? 'Nağd' : 'Нал') :
                                 m === 'card_transfer' ? (i18n.language === 'az' ? 'Kartdan-karta' : 'Карта-карта') :
                                 m === 'card' ? (i18n.language === 'az' ? 'POS / Kart' : 'POS / Карта') :
                                 (i18n.language === 'az' ? 'Nisyə/Borc' : 'Долг')}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

          </div>

          {/* Modal Footer */}
          <div className="bg-gray-50 border-t border-gray-100 px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2.5 bg-white hover:bg-gray-100 border border-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-colors"
            >
              {i18n.language === 'az' ? 'Ləğv et' : 'Отмена'}
            </button>

            <button
              type="button"
              onClick={handleConfirmSubmit}
              disabled={loading || (operationType === 'exchange' && exchangeItems.length === 0)}
              className={`px-5 py-2.5 rounded-xl text-xs font-black text-white shadow-md transition-all flex items-center gap-2 active:scale-95 disabled:opacity-50 disabled:pointer-events-none ${
                operationType === 'exchange'
                  ? 'bg-blue-600 hover:bg-blue-700 shadow-blue-500/20'
                  : 'bg-amber-600 hover:bg-amber-700 shadow-amber-500/20'
              }`}
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{i18n.language === 'az' ? 'İcra olunur...' : 'Выполняется...'}</span>
                </>
              ) : (
                <>
                  {operationType === 'exchange' ? (
                    <ArrowLeftRight className="w-4 h-4" />
                  ) : (
                    <RotateCcw className="w-4 h-4" />
                  )}
                  <span>
                    {operationType === 'exchange' 
                      ? (i18n.language === 'az' ? 'Dəyişdirməni Təsdiqlə və Çap Et' : 'Подтвердить обмен и распечатать чек')
                      : (i18n.language === 'az' ? 'Qaytarışı Təsdiqlə və Çap Et' : 'Подтвердить возврат и распечатать чек')}
                  </span>
                </>
              )}
            </button>
          </div>

        </div>
      </div>

      {/* Camera Barcode Scanner Modal */}
      <CameraScannerModal
        isOpen={showCameraScanner}
        onClose={() => setShowCameraScanner(false)}
        onScan={(barcode) => {
          handleBarcodeScan(barcode);
          setShowCameraScanner(false);
        }}
      />
    </ModalPortal>
  );
};

export default ProductReturnModal;
