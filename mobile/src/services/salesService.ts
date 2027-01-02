import { getActiveUserId, productService } from './productService';
import { supabase } from '../config/supabase';
import { POSCartItem } from '../types';
import { movementService } from './movementService';
import { createWarehousePrintJob, isCentralWarehouseName, resolveWarehouseAutoSend, WarehouseOrderItem } from './warehousePrintService';

export interface CreditSaleDetails {
  bank: string;
  months: number;
  contractTotal: number;
  monthlyPayment: number;
  markupPercent: number;
}

export interface SplitSaleDetails {
  cash: number;
  card: number;
  terminal: number;
  credit: number;
  creditBank?: string;
  creditMonths?: number;
  creditContract?: number;
  creditMonthlyPayment?: number;
  creditGross?: number;
  creditMarkupPercent?: number;
}

export interface BirmarketSaleDetails {
  category: 'Alətlər' | 'Aksesuarlar';
  grossAmount: number;
  pureProfit: number;
  noCommission?: boolean;
}

export type POSPaymentMethod = 'CASH' | 'CARD' | 'TERMINAL' | 'TRANSFER' | 'CREDIT' | 'DEPOSIT' | 'SPLIT' | 'BIRMARKET';

export interface ProcessSaleOptions {
  discountAmount?: number;
  discountType?: 'percent' | 'fixed';
  discountValue?: number;
  clientName?: string;
  clientPhone?: string;
  salesChannel?: string;
  sellerStaffId?: string;
  creditDetails?: CreditSaleDetails;
  depositDetails?: {
    advanceAmount: number;
    advanceRecipient?: string;
  };
  splitDetails?: SplitSaleDetails;
  birmarketDetails?: BirmarketSaleDetails;
  sellerName?: string;
}

function resolveCartItemPrice(item: POSCartItem): number {
  if (item.isGift) return 0;
  if (item.customPrice !== undefined && item.customPrice !== null) return item.customPrice;
  const base = Number(item.product.sale_price ?? item.product.price ?? 0);
  if (item.discount && item.discount > 0) {
    if (item.discountType === 'percent') {
      return Math.max(0, base * (1 - item.discount / 100));
    }
    return Math.max(0, base - item.discount);
  }
  if (item.product.discount_value && item.product.discount_value > 0) {
    if (item.product.discount_type === 'percent') {
      return Math.max(0, base * (1 - item.product.discount_value / 100));
    }
    if (item.product.discount_type === 'fixed') {
      return Math.max(0, base - item.product.discount_value);
    }
  }
  return base;
}

export const salesService = {
  async processSale(
    items: POSCartItem[],
    paymentMethod: POSPaymentMethod,
    discountOrOptions: number | ProcessSaleOptions = 0,
    clientNameArg?: string,
    creditDetailsArg?: CreditSaleDetails
  ): Promise<{
    success: boolean;
    saleId: string;
    transactionId?: string;
    receiptNumber?: string;
    total: number;
    discountAmount: number;
  }> {
    const userId = await getActiveUserId();
    const saleId = `SALE-${Date.now().toString().slice(-6)}`;
    let createdSaleId: string | undefined;

    // Parse arguments supporting both object options and legacy positional params
    let discountAmount = 0;
    let discountType: 'percent' | 'fixed' = 'fixed';
    let discountValue = 0;
    let clientName = clientNameArg;
    let creditDetails = creditDetailsArg;
    let depositDetails: { advanceAmount: number; advanceRecipient?: string } | undefined;
    let splitDetails: SplitSaleDetails | undefined;
    let birmarketDetails: BirmarketSaleDetails | undefined;
    let sellerName: string | undefined;
    let sellerStaffId: string | undefined;
    let salesChannel = 'Mağaza';

    if (typeof discountOrOptions === 'object' && discountOrOptions !== null) {
      discountAmount = discountOrOptions.discountAmount || 0;
      discountType = discountOrOptions.discountType || 'fixed';
      discountValue = discountOrOptions.discountValue ?? discountAmount;
      clientName = discountOrOptions.clientName ?? clientNameArg;
      creditDetails = discountOrOptions.creditDetails ?? creditDetailsArg;
      depositDetails = discountOrOptions.depositDetails;
      splitDetails = discountOrOptions.splitDetails;
      birmarketDetails = discountOrOptions.birmarketDetails;
      sellerName = discountOrOptions.sellerName;
      sellerStaffId = discountOrOptions.sellerStaffId;
      salesChannel = discountOrOptions.salesChannel || 'Mağaza';
    } else {
      discountAmount = Number(discountOrOptions) || 0;
      discountValue = discountAmount;
    }

    // 1. Calculate totals (matching POSScreen.getItemEffectivePrice)
    const subtotal = items.reduce((sum, item) => {
      const price = resolveCartItemPrice(item);
      return sum + price * item.quantity;
    }, 0);

    const netSaleBase = Math.max(0, subtotal - discountAmount);
    const birmarketGross = birmarketDetails?.grossAmount ?? (
      birmarketDetails?.category === 'Aksesuarlar'
        ? Number((netSaleBase * 1.245).toFixed(2))
        : Math.floor(netSaleBase * 1.1751 * 100) / 100
    );

    const total =
      paymentMethod === 'CREDIT' && creditDetails
        ? creditDetails.contractTotal
        : paymentMethod === 'BIRMARKET'
        ? birmarketGross
        : netSaleBase;

    const activeWarehouseId = await productService.getActiveWarehouseId();
    // 2. Decrement stock using movementService with reason 'sale'
    // Ensure dispatch items are strictly tied to the active store/warehouse
    const dispatchItems = await Promise.all(items.map(async (i) => {
      let targetProductId = i.product.id;
      // If the product was added from another warehouse context, map to the active warehouse product by barcode
      if (activeWarehouseId && (i.product as any).warehouse_id && (i.product as any).warehouse_id !== activeWarehouseId) {
        const bc = (i.product.barcode || '').trim();
        if (bc && userId) {
          try {
            const { data: matchingProds } = await supabase
              .from('products')
              .select('id')
              .eq('user_id', userId)
              .eq('warehouse_id', activeWarehouseId)
              .eq('barcode', bc)
              .eq('is_deleted', false)
              .limit(1);
            if (matchingProds && matchingProds[0]?.id) {
              targetProductId = matchingProds[0].id;
            }
          } catch (e) {
            console.warn('Could not map product to active warehouse:', e);
          }
        }
      }
      return {
        productId: targetProductId,
        quantity: i.quantity,
        warehouseId: activeWarehouseId,
      };
    }));

    let channelPrefix = `[Kanal: ${salesChannel}] `;
    let saleDetailsNote = '';

    if (paymentMethod === 'CREDIT' && creditDetails) {
      channelPrefix = `[Kanal: ${salesChannel || 'Mağaza'}] [Bank: ${creditDetails.bank}] `;
      saleDetailsNote = `Kredit Satışı (${creditDetails.bank} - ${creditDetails.months} ay): Müqavilə: ₼${creditDetails.contractTotal.toFixed(2)}, Aylıq: ₼${creditDetails.monthlyPayment.toFixed(2)}, Faiz: ${creditDetails.markupPercent.toFixed(1)}% (Ödəniş: Kredit)`;
    } else if (paymentMethod === 'BIRMARKET') {
      channelPrefix = '[Kanal: Birmarket] ';
      const cat = birmarketDetails?.category || 'Alətlər';
      const gross = birmarketDetails?.grossAmount ?? birmarketGross;
      const profit = birmarketDetails?.pureProfit ?? netSaleBase;
      const noComSuffix = birmarketDetails?.noCommission ? ' - Komissiyasız' : '';
      saleDetailsNote = `Satış (${cat}${noComSuffix}): Kassaya/Saytda: ₼${gross.toFixed(2)}, Mənfəət: ₼${profit.toFixed(2)} (Ödəniş: Birmarket)`;
    } else if (paymentMethod === 'SPLIT' && splitDetails) {
      const spCredit = splitDetails.credit > 0
        ? `, Kredit: ₼${splitDetails.credit.toFixed(2)} (${splitDetails.creditBank} - ${splitDetails.creditMonths} ay, Müqavilə: ₼${(splitDetails.creditContract || 0).toFixed(2)})`
        : '';
      saleDetailsNote = `POS Satış #${saleId} (Ödəniş: Qarışıq) [Qarışıq: Nağd: ₼${splitDetails.cash.toFixed(2)}, Kartdan karta: ₼${splitDetails.card.toFixed(2)}, POS Terminal: ₼${splitDetails.terminal.toFixed(2)}${spCredit}]`;
      if (splitDetails.credit > 0 && splitDetails.creditBank) {
        channelPrefix = `[Kanal: ${salesChannel || 'Mağaza'}] [Bank: ${splitDetails.creditBank}] `;
      } else {
        channelPrefix = `[Kanal: ${salesChannel}] `;
      }
    } else if (paymentMethod === 'DEPOSIT') {
      saleDetailsNote = `Məhsul Satışı (Ödəniş: Beh)`;
      if (depositDetails?.advanceAmount) {
        saleDetailsNote += ` [Avans: ₼${Number(depositDetails.advanceAmount).toFixed(2)}]`;
      }
      if (depositDetails?.advanceRecipient) {
        saleDetailsNote += ` [Avans Alan: ${depositDetails.advanceRecipient}]`;
      }
    } else {
      const methodLabel = paymentMethod === 'CASH' ? 'Nağd' : paymentMethod === 'CARD' ? 'Kartdan karta' : paymentMethod === 'TERMINAL' ? 'POS Terminal' : 'Köçürmə';
      saleDetailsNote = `POS Satış #${saleId} (Ödəniş: ${methodLabel})`;
    }

    let fullNote = `${channelPrefix}${saleDetailsNote}`;

    let clientPhone = typeof discountOrOptions === 'object' && discountOrOptions !== null ? discountOrOptions.clientPhone : undefined;
    let parsedClientName = clientName?.trim() || '';
    let parsedClientPhone = clientPhone?.trim() || '';

    // Handle "Name (Phone)" format if phone was passed inside name string
    if (parsedClientName.includes('(') && parsedClientName.includes(')')) {
      const match = parsedClientName.match(/^(.*?)\s*\((.*?)\)$/);
      if (match) {
        parsedClientName = match[1].trim();
        if (!parsedClientPhone) parsedClientPhone = match[2].trim();
      }
    }

    const formattedClientLabel = parsedClientPhone
      ? `${parsedClientName} (${parsedClientPhone})`
      : parsedClientName;

    if (formattedClientLabel) {
      fullNote += ` [Müştəri: ${formattedClientLabel}]`;
    }

    const giftItems = items.filter((i) => i.isGift);
    if (giftItems.length > 0) {
      const giftNames = giftItems
        .map((g) => `${g.product.name} (x${g.quantity}, Dəyəri: ₼${(g.originalPrice ?? g.product.sale_price ?? g.product.price ?? 0).toFixed(2)})`)
        .join(', ');
      fullNote += ` [🎁 HƏDİYYƏ: ${giftNames}]`;
    }

    if (sellerName && sellerName.trim()) {
      fullNote += ` [Satıcı: ${sellerName.trim()}]`;
    }

    const nonGiftGrossTotal = items.reduce((sum, it) => {
      if (it?.isGift) return sum;
      return sum + resolveCartItemPrice(it) * Number(it?.quantity || 1);
    }, 0);
    const nonGiftIndices = items.reduce<number[]>((acc, it, idx) => {
      if (!it?.isGift) acc.push(idx);
      return acc;
    }, []);
    const lastNonGiftIdx = nonGiftIndices.length > 0 ? nonGiftIndices[nonGiftIndices.length - 1] : -1;

    // Pre-allocate cart-level discount proportionally once across non-gift items
    const perItemAlloc = items.map((it) => {
      const q = Number(it?.quantity || 1);
      const itPrice = it?.isGift ? 0 : resolveCartItemPrice(it);
      const unitOriginal = it?.isGift
        ? 0
        : Number(it.customPrice ?? it.originalPrice ?? it.product.sale_price ?? it.product.price ?? 0);
      const itPerDisc = it?.isGift
        ? 0
        : Math.max(0, Number(((unitOriginal - itPrice) * q).toFixed(2)));
      const itGross = itPrice * q;
      return { q, itPrice, unitOriginal, itPerDisc, itGross, itDiscount: 0, itNetTotal: itGross };
    });
    const totalPerItemDiscounts = perItemAlloc.reduce((s, r) => s + r.itPerDisc, 0);
    let allocatedCartDiscount = 0;
    perItemAlloc.forEach((row, idx) => {
      const it = items[idx];
      if (!it?.isGift && discountAmount > 0 && nonGiftGrossTotal > 0) {
        if (idx === lastNonGiftIdx) {
          row.itDiscount = Math.max(0, Number((discountAmount - allocatedCartDiscount).toFixed(2)));
        } else {
          row.itDiscount = Number(((row.itGross / nonGiftGrossTotal) * discountAmount).toFixed(2));
          allocatedCartDiscount += row.itDiscount;
        }
        row.itNetTotal = Math.max(0, Number((row.itGross - row.itDiscount).toFixed(2)));
      }
    });

    const combinedSaleDiscount = Number((totalPerItemDiscounts + discountAmount).toFixed(2));

    // Persist to retail_sales and retail_sale_items first so [SaleID: ...] links stock_dispatches
    try {
      if (userId) {
        const { data: saleRow, error: saleErr } = await supabase
          .from('retail_sales')
          .insert([{
            user_id: userId,
            total_amount: Number(netSaleBase.toFixed(2)),
            tax_amount: 0,
            payment_method: paymentMethod.toLowerCase(),
            discount_amount: combinedSaleDiscount,
            discount_type: totalPerItemDiscounts > 0 && discountAmount === 0 ? 'per_item' : discountType,
            is_hidden: false,
            created_at: new Date().toISOString(),
          }])
          .select('id')
          .maybeSingle();

        if (!saleErr && saleRow?.id) {
          createdSaleId = saleRow.id;
          fullNote += ` [SaleID: ${createdSaleId}]`;
          const saleItems = items.map((i, idx) => {
            const alloc = perItemAlloc[idx];
            const basePrice = i.originalPrice ?? i.product.sale_price ?? i.product.price ?? 0;
            const netPerUnit = alloc.q > 0 ? Number((alloc.itNetTotal / alloc.q).toFixed(2)) : alloc.itPrice;
            const totalItemDisc = i.isGift
              ? basePrice * alloc.q
              : Number(Math.max(0, basePrice * alloc.q - alloc.itNetTotal).toFixed(2));
            return {
              sale_id: saleRow.id,
              product_id: dispatchItems[idx]?.productId || i.product.id,
              product_name: i.isGift ? `[🎁 Hədiyyə] ${i.product.name}` : i.product.name,
              quantity: i.quantity,
              price_at_sale: i.isGift ? 0 : netPerUnit,
              base_price: basePrice,
              discount_amount: totalItemDisc,
              discount_type: i.isGift ? 'gift' : discountType,
              total: i.isGift ? 0 : alloc.itNetTotal,
              created_at: new Date().toISOString(),
            };
          });
          await supabase.from('retail_sale_items').insert(saleItems);
        }
      }
    } catch (retailErr) {
      console.warn('retail_sales sync optional write error:', retailErr);
    }

    const dispatchItemsWithNotes = dispatchItems.map((dItem, idx) => {
      const it = items[idx];
      const alloc = perItemAlloc[idx];
      const combinedItemDisc = Number((alloc.itPerDisc + alloc.itDiscount).toFixed(2));
      const itDiscountTag =
        combinedItemDisc > 0
          ? alloc.itPerDisc > 0 && alloc.itDiscount === 0 && it?.discountType === 'percent' && it?.discount
            ? ` [Endirim: ${it.discount}% (-₼${combinedItemDisc.toFixed(2)})]`
            : ` [Endirim: ₼${combinedItemDisc.toFixed(2)}]`
          : '';
      const itNoteSuffix = it?.isGift
        ? ` [🎁 HƏDİYYƏ (Dəyəri: ₼${Number(it.originalPrice || it?.product?.price || 0).toFixed(2)})] [Qiymət: ₼0.00] [Məbləğ: ₼0.00]`
        : ` [Qiymət: ₼${alloc.unitOriginal.toFixed(2)}]${itDiscountTag} [Məbləğ: ₼${alloc.itNetTotal.toFixed(2)}]`;

      return {
        ...dItem,
        note: `${fullNote}${itNoteSuffix}`,
        discountAmount: it?.isGift ? 0 : combinedItemDisc,
        totalAmount: it?.isGift ? 0 : alloc.itNetTotal,
      };
    });

    // Call recordDispatch with reason='sale' and per-item totals (no multi-item duplication)
    await movementService.recordDispatch(
      dispatchItemsWithNotes,
      'sale',
      fullNote,
      activeWarehouseId,
      discountAmount,
      discountType,
      total
    );

    // 2.0. Accrue staff product bonuses for any bonus items sold (based on net item revenue)
    try {
      const bonusCandidates = items
        .map((it, idx) => ({
          item: it,
          bonusPct: Number(it?.product?.bonus_percent || 0),
          netTotal: it?.isGift ? 0 : Number(perItemAlloc[idx]?.itNetTotal || 0),
        }))
        .filter((b) => !b.item?.isGift && b.bonusPct > 0 && b.netTotal > 0);

      if (userId && bonusCandidates.length > 0) {
        let resolvedStaffId = sellerStaffId;
        if (!resolvedStaffId && sellerName && sellerName.trim()) {
          const { data: stList } = await supabase
            .from('staff')
            .select('id, name')
            .eq('user_id', userId);
          const cleanSeller = sellerName.trim().toLowerCase();
          const matched = (stList || []).find(
            (s: any) => String(s.name || '').trim().toLowerCase() === cleanSeller
          );
          if (matched?.id) resolvedStaffId = matched.id;
        }

        if (resolvedStaffId) {
          const saleTag = createdSaleId ? ` [SaleID:${createdSaleId}]` : '';
          const bonusRows = bonusCandidates
            .map((b) => {
              const amt = Number(((b.netTotal * b.bonusPct) / 100).toFixed(2));
              if (amt <= 0) return null;
              return {
                staff_id: resolvedStaffId,
                user_id: userId,
                type: 'bonus',
                amount: amt,
                description: `Məhsul bonusu: ${b.item.product.name} (x${b.item.quantity}, ${b.bonusPct}%)${saleTag}`,
              };
            })
            .filter((r): r is NonNullable<typeof r> => r !== null);

          if (bonusRows.length > 0) {
            const { data: insertedTx } = await supabase
              .from('staff_transactions')
              .insert(bonusRows)
              .select('id');

            const todayDate = new Date().toISOString().slice(0, 10);
            const pbRows = bonusRows.map((br, idx) => ({
              user_id: userId,
              staff_id: br.staff_id,
              type: 'bonus',
              amount: br.amount,
              reason: br.description,
              event_date: todayDate,
              synced_to_salary: true,
              salary_transaction_id: insertedTx?.[idx]?.id || null,
            }));
            await supabase.from('staff_penalties_bonuses').insert(pbRows);
          }
        }
      }
    } catch (bonusErr) {
      console.warn('Mobile product bonus accrual error:', bonusErr);
    }

    // 2.1. Persist or link Customer in CRM customers table
    let customerId: string | undefined;
    if (userId && parsedClientName) {
      try {
        let query = supabase
          .from('customers')
          .select('id, name, phone, debt_balance')
          .eq('user_id', userId);

        if (parsedClientPhone) {
          query = query.eq('phone', parsedClientPhone);
        } else {
          query = query.ilike('name', parsedClientName);
        }

        const { data: custRows } = await query.limit(1);
        const existingCust = Array.isArray(custRows) && custRows.length > 0 ? custRows[0] : null;

        const isCreditActive = (paymentMethod === 'CREDIT' && creditDetails) || (paymentMethod === 'SPLIT' && splitDetails && splitDetails.credit > 0);
        const cTotal = paymentMethod === 'CREDIT' ? (creditDetails?.contractTotal || 0) : (splitDetails?.creditContract || splitDetails?.credit || 0);

        if (existingCust) {
          customerId = existingCust.id;
          if (isCreditActive) {
            const newDebt = Number(existingCust.debt_balance || 0) + cTotal;
            await supabase
              .from('customers')
              .update({ debt_balance: newDebt })
              .eq('id', customerId);
          }
        } else {
          const { data: newCust, error: newCustErr } = await supabase
            .from('customers')
            .insert([{
              name: parsedClientName,
              phone: parsedClientPhone || null,
              status: 'Active',
              type: 'Client',
              debt_balance: isCreditActive ? cTotal : 0,
              user_id: userId
            }])
            .select('id')
            .single();

          if (!newCustErr && newCust) {
            customerId = newCust.id;
          }
        }
      } catch (custErr) {
        console.warn('Customer handling in salesService error:', custErr);
      }
    }

    // 2.2. If Credit sale, create contract & installments in customer_credits
    const hasCredit = (paymentMethod === 'CREDIT' && creditDetails) || (paymentMethod === 'SPLIT' && splitDetails && splitDetails.credit > 0);
    if (hasCredit && customerId && userId) {
      try {
        const cBank = paymentMethod === 'CREDIT' ? (creditDetails?.bank || '') : (splitDetails?.creditBank || '');
        const cMonths = paymentMethod === 'CREDIT' ? (creditDetails?.months || 12) : (splitDetails?.creditMonths || 12);
        const cTotal = paymentMethod === 'CREDIT' ? (creditDetails?.contractTotal || 0) : (splitDetails?.creditContract || splitDetails?.credit || 0);
        const cMonthly = paymentMethod === 'CREDIT' ? (creditDetails?.monthlyPayment || 0) : (splitDetails?.creditMonthlyPayment || (cMonths > 0 ? cTotal / cMonths : cTotal));
        const cMarkup = paymentMethod === 'CREDIT' ? (creditDetails?.markupPercent || 0) : (splitDetails?.creditMarkupPercent || 0);

        const productNames = items.map((i) => i.product.name).join(', ');
        const creditNote = paymentMethod === 'SPLIT'
          ? `Qarışıq Satış Kredit Payı | Məhsul(lar): ${productNames} | Bank: ${cBank}, Müqavilə: ₼${cTotal.toFixed(2)}, Aylıq: ₼${cMonthly.toFixed(2)}, Faiz: ${cMarkup.toFixed(1)}%`
          : `Məhsul(lar): ${productNames} | Bank: ${cBank}, Müqavilə: ₼${cTotal.toFixed(2)}, Aylıq: ₼${cMonthly.toFixed(2)}, Faiz: ${cMarkup.toFixed(1)}%`;

        // 1. Log to customer_debts
        const { error: debtErr } = await supabase.from('customer_debts').insert([{
          user_id: userId,
          customer_id: customerId,
          type: 'debt',
          amount: cTotal,
          description: paymentMethod === 'SPLIT'
            ? `Qarışıq Satışda Kredit Payı (${cBank} - ${cMonths} ay) [${productNames}]: Müqavilə: ₼${cTotal.toFixed(2)}, Aylıq: ₼${cMonthly.toFixed(2)}, Faiz: ${cMarkup.toFixed(1)}%`
            : `Kredit (${cBank} - ${cMonths} ay) [${productNames}]: Müqavilə: ₼${cTotal.toFixed(2)}, Aylıq: ₼${cMonthly.toFixed(2)}, Faiz: ${cMarkup.toFixed(1)}%`
        }]);
        if (debtErr) throw debtErr;

        // 2. Insert into customer_credits
        const { data: creditData, error: creditErr } = await supabase
          .from('customer_credits')
          .insert([{
            user_id: userId,
            customer_id: customerId,
            total_amount: cTotal,
            months: cMonths,
            monthly_payment: cMonthly,
            remaining_months: cMonths,
            notes: creditNote,
            status: 'active'
          }])
          .select('id')
          .single();

        if (creditErr) throw creditErr;

        // 3. Generate monthly installments
        if (creditData?.id) {
          const installmentsToInsert = [];
          for (let i = 1; i <= cMonths; i++) {
            const dueDate = new Date();
            dueDate.setDate(dueDate.getDate() + (30 * i));
            installmentsToInsert.push({
              credit_id: creditData.id,
              month_number: i,
              amount: cMonthly,
              due_date: dueDate.toISOString().split('T')[0],
              status: 'unpaid'
            });
          }
          const { error: instErr } = await supabase.from('customer_credit_installments').insert(installmentsToInsert);
          if (instErr) throw instErr;
        }
      } catch (credErr: any) {
        console.error('Customer credit create error in salesService:', credErr);
        throw new Error(credErr?.message || 'Kredit müqaviləsi yaradılarkən xəta baş verdi');
      }
    }

    // 4. Record POS event if table exists for cashier sync
    try {
      for (const item of items) {
        await supabase.from('scanner_cart_events').insert([{
          user_id: userId,
          barcode: item.product.barcode || item.product.article_number || '',
          product_id: item.product.id,
          product_name: item.product.name,
          price: item.customPrice ?? item.product.sale_price ?? item.product.price ?? 0,
          quantity: item.quantity,
          status: 'processed',
        }]);
      }
    } catch (e) {
      console.warn('scanner_cart_events optional write error:', e);
    }

    // 5. Auto-send to warehouse print queue ONLY for store branches (never for direct Anbar Əhmədli warehouse sales)
    try {
      const [warehouses, profRes] = await Promise.all([
        productService.getWarehouses(),
        userId
          ? supabase.from('profiles').select('role_permissions').eq('id', userId).maybeSingle()
          : Promise.resolve({ data: null }),
      ]);
      const currentWh = (warehouses || []).find((w: any) => w.id === activeWarehouseId);
      const isCentralWh = isCentralWarehouseName((currentWh as any)?.name);
      const rolePerms = (profRes?.data as any)?.role_permissions || null;
      const isAutoSend = resolveWarehouseAutoSend(
        currentWh || { id: activeWarehouseId },
        rolePerms,
        activeWarehouseId
      );
      if (isAutoSend && !isCentralWh && activeWarehouseId) {
        const orderItems: WarehouseOrderItem[] = items.map((item, idx) => {
          const alloc = perItemAlloc[idx];
          return {
            product_id: dispatchItems[idx]?.productId || item.product.id,
            name: item.product.name,
            barcode: item.product.barcode || item.product.article_number || '',
            article: item.product.article_number || item.product.barcode || '',
            quantity: item.quantity,
            unit: item.product.unit || 'əd',
            price: alloc.itPrice,
            total: item.isGift ? 0 : alloc.itNetTotal,
            channel: salesChannel || 'Mağaza',
            saleRef: saleId ? (saleId.startsWith('SALE-') ? `#${saleId}` : `#SALE-${saleId}`) : '',
            sellerName: sellerName || '',
            date: new Date(),
          };
        });

        await createWarehousePrintJob({
          warehouseId: activeWarehouseId,
          warehouseName: currentWh?.name || 'Anbar',
          staffName: sellerName || 'Kassir',
          items: orderItems,
          userId: userId,
        });
      }
    } catch (whErr) {
      console.warn('Auto warehouse print job optional error:', whErr);
    }

    const transactionId =
      createdSaleId ||
      'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });
    const receiptNumber = 'D' + transactionId.replace(/-/g, '').slice(0, 7).toUpperCase();

    return {
      success: true,
      saleId,
      transactionId,
      receiptNumber,
      total,
      discountAmount,
    };
  },
};

