import { supabase } from '../config/supabase';
import { StockMovement } from '../types';
import { getActiveUserId, productService } from './productService';

let cachedReceipts: any[] | null = null;
let cachedReceiptsWarehouseId: string | null = null;
let cachedDispatchesSales: { sales: any[]; dispatches: any[] } | null = null;
let cachedDispatchesWarehouseId: string | null = null;
let cachedTransfers: any[] | null = null;
let cachedTransfersWarehouseId: string | null = null;
let cachedDefaultWarehouseId: string | null = null;

export async function getDefaultWarehouseId(): Promise<string | null> {
  if (cachedDefaultWarehouseId) return cachedDefaultWarehouseId;
  try {
    const userId = await getActiveUserId();
    const { data } = await supabase
      .from('warehouses')
      .select('id')
      .eq('user_id', userId)
      .order('is_default', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (data?.id) {
      cachedDefaultWarehouseId = data.id;
      return data.id;
    }
  } catch (e) {
    console.warn('Error fetching default warehouse:', e);
  }
  return null;
}

export const movementService = {
  invalidateCache(): void {
    cachedReceipts = null;
    cachedReceiptsWarehouseId = null;
    cachedDispatchesSales = null;
    cachedDispatchesWarehouseId = null;
    cachedTransfers = null;
    cachedTransfersWarehouseId = null;
    cachedDefaultWarehouseId = null;
  },

  getCachedData(): {
    receipts: any[] | null;
    dispatchesSales: { sales: any[]; dispatches: any[] } | null;
    transfers: any[] | null;
  } {
    return {
      receipts: cachedReceipts,
      dispatchesSales: cachedDispatchesSales,
      transfers: cachedTransfers,
    };
  },

  async recordReceipt(
    items: Array<{ productId: string; quantity: number; unitPrice?: number; warehouseId?: string }>,
    supplierId?: string,
    notes?: string,
    warehouseId?: string
  ): Promise<void> {
    movementService.invalidateCache();
    const userId = await getActiveUserId();
    const activeWId = await productService.getActiveWarehouseId();
    const fallbackWarehouseId = warehouseId || activeWId || (await getDefaultWarehouseId());

    for (const item of items) {
      const itemWarehouseId = item.warehouseId || fallbackWarehouseId;
      // 1. Insert receipt
      const { error: receiptErr } = await supabase
        .from('stock_receipts')
        .insert([{
          product_id: item.productId,
          quantity: item.quantity,
          unit_price: item.unitPrice || null,
          supplier_id: supplierId || null,
          notes: notes || 'Mobil mədaxil',
          received_at: new Date().toISOString(),
          user_id: userId,
          warehouse_id: itemWarehouseId || null,
        }]);

      if (receiptErr) {
        console.error('Could not write to stock_receipts:', receiptErr);
        throw new Error(receiptErr.message || 'Mədaxil qeydi yazıla bilmədi');
      }

      // 2. Increment stock quantity atomically in products
      const { error: rpcErr } = await supabase.rpc('adjust_product_stock', {
        p_product_id: item.productId,
        p_delta: Number(item.quantity),
      });

      const isMissingRpc = rpcErr && (
        String(rpcErr.code || '') === '42883' ||
        String(rpcErr.code || '') === 'PGRST202' ||
        (rpcErr as any).status === 404 ||
        String(rpcErr.message || '').toLowerCase().includes('could not find the function') ||
        String(rpcErr.message || '').toLowerCase().includes('does not exist')
      );

      if (rpcErr && !isMissingRpc) {
        throw new Error(rpcErr.message || 'Məhsul qalığı yenilənə bilmədi');
      }

      if (isMissingRpc || (item.unitPrice && item.unitPrice > 0)) {
        const { data: prod } = await supabase
          .from('products')
          .select('stock_quantity, purchase_price')
          .eq('id', item.productId)
          .eq('user_id', userId)
          .single();

        if (prod) {
          const curQtyAfterRpc = Number(prod.stock_quantity || 0);
          const updatePayload: any = {
            updated_at: new Date().toISOString(),
          };
          if (isMissingRpc) {
            updatePayload.stock_quantity = curQtyAfterRpc + item.quantity;
          }

          if (item.unitPrice && item.unitPrice > 0) {
            const curQtyBefore = isMissingRpc ? curQtyAfterRpc : Math.max(0, curQtyAfterRpc - item.quantity);
            const newQty = curQtyBefore + item.quantity;
            const curCost = Number(prod.purchase_price || 0);
            if (curQtyBefore > 0 && curCost > 0 && newQty > 0) {
              updatePayload.purchase_price = parseFloat(
                (((curQtyBefore * curCost) + (item.quantity * item.unitPrice)) / newQty).toFixed(2)
              );
            } else {
              updatePayload.purchase_price = item.unitPrice;
            }
          }

          const { error: prodUpdErr } = await supabase
            .from('products')
            .update(updatePayload)
            .eq('id', item.productId)
            .eq('user_id', userId);
          if (prodUpdErr) {
            throw new Error(prodUpdErr.message || 'Məhsul qalığı yenilənə bilmədi');
          }
        }
      }
    }
  },

  async recordDispatch(
    items: Array<{ productId: string; quantity: number; warehouseId?: string; note?: string; discountAmount?: number; totalAmount?: number }>,
    reason: string = 'Mobil terminal ilə silinmə',
    notes?: string,
    warehouseId?: string,
    discountAmount: number = 0,
    discountType: string = 'fixed',
    totalAmount?: number
  ): Promise<void> {
    movementService.invalidateCache();
    const userId = await getActiveUserId();
    const fallbackWarehouseId = warehouseId || (await getDefaultWarehouseId());

    for (const item of items) {
      const itemWarehouseId = item.warehouseId || fallbackWarehouseId;
      // 1. Insert dispatch
      const basePayload: any = {
        product_id: item.productId,
        quantity: item.quantity,
        reason: reason || 'Mobil terminal ilə silinmə',
        notes: item.note || notes || '',
        issued_at: new Date().toISOString(),
        user_id: userId,
        warehouse_id: itemWarehouseId || null,
      };

      const effectiveDiscount = item.discountAmount !== undefined ? item.discountAmount : (discountAmount || 0);
      const effectiveTotal = item.totalAmount !== undefined ? item.totalAmount : (totalAmount ?? null);
      const payloadWithDiscount = {
        ...basePayload,
        discount_amount: effectiveDiscount,
        discount_type: discountType || 'fixed',
        total_amount: effectiveTotal,
      };

      let { error: dispatchErr } = await supabase
        .from('stock_dispatches')
        .insert([payloadWithDiscount]);

      if (dispatchErr) {
        // Fallback without extra columns in case migration hasn't run yet
        const retry = await supabase
          .from('stock_dispatches')
          .insert([basePayload]);
        if (retry.error) {
          console.error('Could not write to stock_dispatches:', retry.error);
          throw new Error(retry.error.message || 'Satış verilənlər bazasına yazıla bilmədi. İnternet bağlantısını yoxlayın.');
        }
      }

      // 2. Decrement stock atomically
      const { error: rpcErr } = await supabase.rpc('adjust_product_stock', {
        p_product_id: item.productId,
        p_delta: -Number(item.quantity),
      });

      if (rpcErr) {
        const isMissingRpc =
          String(rpcErr.code || '') === '42883' ||
          String(rpcErr.code || '') === 'PGRST202' ||
          (rpcErr as any).status === 404 ||
          String(rpcErr.message || '').toLowerCase().includes('could not find the function') ||
          String(rpcErr.message || '').toLowerCase().includes('does not exist');

        if (!isMissingRpc) {
          throw new Error(rpcErr.message || 'Anbar qalığı yenilənə bilmədi');
        }

        const { data: prod } = await supabase
          .from('products')
          .select('stock_quantity')
          .eq('id', item.productId)
          .eq('user_id', userId)
          .single();

        if (prod) {
          const curQty = Number(prod.stock_quantity || 0);
          const newQty = Math.max(0, curQty - item.quantity);
          const { error: prodUpdErr } = await supabase
            .from('products')
            .update({
              stock_quantity: newQty,
              updated_at: new Date().toISOString(),
            })
            .eq('id', item.productId)
            .eq('user_id', userId);
          if (prodUpdErr) {
            throw new Error(prodUpdErr.message || 'Anbar qalığı yenilənə bilmədi');
          }
        }
      }
    }
  },

  async getReceipts(forceRefresh = false, targetWarehouseId?: string): Promise<any[]> {
    const wId = targetWarehouseId !== undefined ? targetWarehouseId : (await productService.getActiveWarehouseId());
    if (!forceRefresh && cachedReceipts && cachedReceiptsWarehouseId === wId) {
      return cachedReceipts;
    }

    try {
      const userId = await getActiveUserId();
      if (!userId) return [];

      const step = 1000;
      let from = 0;
      let hasMore = true;
      const allData: any[] = [];

      while (hasMore) {
        let query = supabase
          .from('stock_receipts')
          .select('*, products(name, barcode), suppliers(name)')
          .eq('user_id', userId)
          .order('received_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, from + step - 1);

        if (wId && wId !== 'ALL') {
          query = query.eq('warehouse_id', wId);
        }

        const { data, error } = await query;

        if (error) {
          console.error('getReceipts error:', error);
          return cachedReceipts || [];
        }

        if (data && data.length > 0) {
          allData.push(...data);
          if (data.length < step) hasMore = false;
          else from += step;
        } else {
          hasMore = false;
        }
      }

      const res = allData.map((r: any) => ({
        id: r.id,
        product_id: r.product_id,
        product_name: r.products?.name || 'Məhsul',
        barcode: r.products?.barcode || '',
        quantity: Number(r.quantity || 0),
        unit_price: Number(r.unit_price || 0),
        supplier_name: r.suppliers?.name || '',
        notes: r.notes || '',
        received_at: r.received_at,
      }));

      cachedReceipts = res;
      cachedReceiptsWarehouseId = wId;
      return res;
    } catch (e) {
      console.error('getReceipts exception:', e);
      return cachedReceipts || [];
    }
  },

  async getDispatchesAndSales(forceRefresh = false, targetWarehouseId?: string): Promise<{ sales: any[]; dispatches: any[] }> {
    const wId = targetWarehouseId !== undefined ? targetWarehouseId : (await productService.getActiveWarehouseId());
    if (!forceRefresh && cachedDispatchesSales && cachedDispatchesWarehouseId === wId) {
      return cachedDispatchesSales;
    }

    try {
      const userId = await getActiveUserId();
      if (!userId) return { sales: [], dispatches: [] };
      let records: any[] = [];

      // 1. Try join with products table filtered by warehouse with full pagination
      let data: any[] = [];
      let error: any = null;
      let dFrom = 0;
      const dStep = 1000;
      let dHasMore = true;

      while (dHasMore) {
        let joinQuery = supabase
          .from('stock_dispatches')
          .select('*, products(id, name, barcode, category_id, price, purchase_price, unit, image_url, stock_quantity)')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(dFrom, dFrom + dStep - 1);

        if (wId && wId !== 'ALL') {
          joinQuery = joinQuery.eq('warehouse_id', wId);
        }

        const { data: chunk, error: chunkErr } = await joinQuery;
        if (chunkErr) {
          error = chunkErr;
          break;
        }
        if (chunk && chunk.length > 0) {
          data.push(...chunk);
          if (chunk.length < dStep) dHasMore = false;
          else dFrom += dStep;
        } else {
          dHasMore = false;
        }
      }

      if (error) {
        console.warn('getDispatchesAndSales join error, falling back to raw select:', error);
        let rawData: any[] = [];
        let rawError: any = null;
        let rFrom = 0;
        let rHasMore = true;

        while (rHasMore) {
          let rawQuery = supabase
            .from('stock_dispatches')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .range(rFrom, rFrom + dStep - 1);

          if (wId && wId !== 'ALL') {
            rawQuery = rawQuery.eq('warehouse_id', wId);
          }

          const { data: rChunk, error: rErr } = await rawQuery;
          if (rErr) {
            rawError = rErr;
            break;
          }
          if (rChunk && rChunk.length > 0) {
            rawData.push(...rChunk);
            if (rChunk.length < dStep) rHasMore = false;
            else rFrom += dStep;
          } else {
            rHasMore = false;
          }
        }

        if (rawError) {
          console.error('getDispatchesAndSales raw error:', rawError);
          return cachedDispatchesSales || { sales: [], dispatches: [] };
        }
        records = rawData;
      } else {
        records = data;
      }

      // Sort by actual transaction timestamp (newest first)
      records.sort((a, b) => {
        const timeA = new Date(a.created_at || a.issued_at || 0).getTime();
        const timeB = new Date(b.created_at || b.issued_at || 0).getTime();
        return timeB - timeA;
      });

      const cachedProds = productService.getCachedProducts() || [];
      const cachedSuppliers = productService.getCachedSuppliers() || [];
      const supMap = new Map(cachedSuppliers.map((s: any) => [s.id, s.name]));

      const sales: any[] = [];
      const dispatches: any[] = [];

      records.forEach((d: any) => {
        if (d.is_deleted === true || d.is_hidden === true || String(d.reason || '').toUpperCase() === 'RENTAL') {
          return;
        }
        const prod = d.products || cachedProds.find((p) => p.id === d.product_id);
        const supplierName = prod?.supplier_name || (prod?.supplier_id ? supMap.get(prod.supplier_id) : '') || '';

        const item = {
          id: d.id,
          product_id: d.product_id,
          product_name: prod?.name || d.product_name || 'Məhsul',
          barcode: prod?.barcode || d.barcode || '',
          quantity: Number(d.quantity || 0),
          notes: d.notes || '',
          issued_at: d.issued_at,
          created_at: d.created_at,
          discount_amount: Number(d.discount_amount || 0),
          discount_type: d.discount_type || 'fixed',
          product: prod ? {
            ...prod,
            price: prod.price ?? prod.sale_price ?? 0,
            sale_price: prod.price ?? prod.sale_price ?? 0,
            purchase_price: prod.purchase_price ?? 0,
            stock_quantity: prod.stock_quantity ?? 0,
            supplier_name: supplierName,
          } : undefined,
        };

        if (
          d.reason === 'sale' ||
          (typeof d.reason === 'string' && d.reason.toLowerCase().includes('sat')) ||
          (typeof d.notes === 'string' && (d.notes.toLowerCase().includes('satış') || /#SALE-|\[SaleID:|Ödəniş:/i.test(d.notes)))
        ) {
          sales.push(item);
        } else {
          dispatches.push({
            ...item,
            reason: d.reason || 'Silinmə',
          });
        }
      });

      const res = { sales, dispatches };
      cachedDispatchesSales = res;
      cachedDispatchesWarehouseId = wId;
      return res;
    } catch (e) {
      console.error('getDispatchesAndSales exception:', e);
      return cachedDispatchesSales || { sales: [], dispatches: [] };
    }
  },

  async getTransfers(forceRefresh = false, targetWarehouseId?: string): Promise<any[]> {
    const wId = targetWarehouseId !== undefined ? targetWarehouseId : (await productService.getActiveWarehouseId());
    if (!forceRefresh && cachedTransfers && cachedTransfersWarehouseId === wId) {
      return cachedTransfers;
    }

    try {
      const userId = await getActiveUserId();
      if (!userId) return [];

      const step = 1000;
      let from = 0;
      let hasMore = true;
      const allData: any[] = [];

      while (hasMore) {
        let query = supabase
          .from('stock_transfers')
          .select('*, stock_transfer_items(*, products(name, barcode))')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, from + step - 1);

        if (wId && wId !== 'ALL') {
          query = query.or(`from_warehouse_id.eq.${wId},to_warehouse_id.eq.${wId}`);
        }

        const { data, error } = await query;

        if (error) {
          console.error('getTransfers error:', error);
          return cachedTransfers || [];
        }

        if (data && data.length > 0) {
          allData.push(...data);
          if (data.length < step) hasMore = false;
          else from += step;
        } else {
          hasMore = false;
        }
      }

      const res = allData.map((t: any) => ({
        id: t.id,
        from_warehouse_id: t.from_warehouse_id,
        to_warehouse_id: t.to_warehouse_id,
        notes: t.notes || '',
        created_at: t.created_at,
        items: (t.stock_transfer_items || []).map((i: any) => ({
          product_name: i.products?.name || 'Məhsul',
          barcode: i.products?.barcode || '',
          quantity: Number(i.quantity || 0),
        })),
      }));

      cachedTransfers = res;
      cachedTransfersWarehouseId = wId;
      return res;
    } catch (e) {
      console.error('getTransfers exception:', e);
      return cachedTransfers || [];
    }
  },

  async deleteDispatchOrSale(
    dispatchId: string,
    reason?: string,
    note?: string
  ): Promise<{ success: boolean; restoredQuantity: number; productName: string }> {
    movementService.invalidateCache();
    productService.invalidateCache();

    // 1. Fetch dispatch details
    const { data: record, error: getErr } = await supabase
      .from('stock_dispatches')
      .select('*')
      .eq('id', dispatchId)
      .maybeSingle();

    if (getErr || !record) {
      throw new Error(getErr?.message || 'Əməliyyat tapılmadı');
    }

    const qtyToAdd = Number(record.quantity || 0);
    const productId = record.product_id;

    // 2. Delete dispatch record from stock_dispatches
    const { error: delErr } = await supabase
      .from('stock_dispatches')
      .delete()
      .eq('id', dispatchId);

    if (delErr) {
      throw delErr;
    }

    // 2.1 Sync deletion to linked retail_sales / retail_sale_items
    try {
      const noteStr = String(record.notes || '');
      const saleIdMatch = noteStr.match(/\[SaleID:\s*([a-zA-Z0-9_-]+)\]/i);
      let linkedSaleId = saleIdMatch ? saleIdMatch[1] : null;

      if (!linkedSaleId && (record.reason === 'sale' || /satış|продажа|sale|qiymət|məbləğ/i.test(noteStr))) {
        const dispatchDate = new Date(record.issued_at || record.created_at || Date.now());
        const wStart = new Date(dispatchDate.getTime() - 15 * 60 * 1000).toISOString();
        const wEnd = new Date(dispatchDate.getTime() + 15 * 60 * 1000).toISOString();

        let q = supabase
          .from('retail_sales')
          .select('id, created_at, retail_sale_items(product_id)')
          .gte('created_at', wStart)
          .lte('created_at', wEnd);
        if (record.user_id) q = q.eq('user_id', record.user_id);

        const { data: candidates } = await q;
        const matched = (candidates || []).find((c: any) =>
          (c.retail_sale_items || []).some((it: any) => it.product_id === productId)
        );
        if (matched) linkedSaleId = matched.id;
      }

      if (linkedSaleId) {
        if (productId) {
          await supabase
            .from('retail_sale_items')
            .delete()
            .eq('sale_id', linkedSaleId)
            .eq('product_id', productId);
        }

        const { data: remItems } = await supabase
          .from('retail_sale_items')
          .select('id, total')
          .eq('sale_id', linkedSaleId);

        if (!remItems || remItems.length === 0) {
          const { error: delSaleErr } = await supabase
            .from('retail_sales')
            .delete()
            .eq('id', linkedSaleId);

          if (delSaleErr) {
            await supabase
              .from('retail_sales')
              .update({ is_hidden: true })
              .eq('id', linkedSaleId);
          }
        } else {
          const newTotal = remItems.reduce((sum: number, it: any) => sum + Number(it.total || 0), 0);
          await supabase
            .from('retail_sales')
            .update({ total_amount: Number(newTotal.toFixed(2)) })
            .eq('id', linkedSaleId);
        }
      }
    } catch (syncErr) {
      console.warn('Could not sync dispatch deletion to retail_sales:', syncErr);
    }

    // 3. Restore product stock in products table
    let productName = 'Məhsul';
    if (productId) {
      const { data: prod } = await supabase
        .from('products')
        .select('name, stock_quantity')
        .eq('id', productId)
        .maybeSingle();

      if (prod) {
        productName = prod.name || 'Məhsul';
        if (qtyToAdd > 0) {
          const currentQty = Number(prod.stock_quantity || 0);
          const newQty = currentQty + qtyToAdd;
          try {
            await productService.updateStock(productId, newQty);
          } catch (updateErr) {
            console.warn('Update stock fallback:', updateErr);
            await supabase
              .from('products')
              .update({
                stock_quantity: newQty,
                updated_at: new Date().toISOString(),
              })
              .eq('id', productId);
          }
        }
      }
    }

    movementService.invalidateCache();
    productService.invalidateCache();

    return { success: true, restoredQuantity: qtyToAdd, productName };
  },

  async deleteReceipt(
    receiptId: string,
    reason?: string,
    note?: string
  ): Promise<{ success: boolean; deductedQuantity: number; productName: string }> {
    movementService.invalidateCache();
    productService.invalidateCache();

    // 1. Fetch receipt details
    const { data: record, error: getErr } = await supabase
      .from('stock_receipts')
      .select('*')
      .eq('id', receiptId)
      .maybeSingle();

    if (getErr || !record) {
      throw new Error(getErr?.message || 'Qəbul yazısı tapılmadı');
    }

    const qtyToDeduct = Number(record.quantity || 0);
    const productId = record.product_id;

    // 2. Delete receipt from stock_receipts
    const { error: delErr } = await supabase
      .from('stock_receipts')
      .delete()
      .eq('id', receiptId);

    if (delErr) {
      throw delErr;
    }

    // 3. Subtract stock in products table
    let productName = 'Məhsul';
    if (productId) {
      const { data: prod } = await supabase
        .from('products')
        .select('name, stock_quantity')
        .eq('id', productId)
        .maybeSingle();

      if (prod) {
        productName = prod.name || 'Məhsul';
        if (qtyToDeduct > 0) {
          const currentQty = Number(prod.stock_quantity || 0);
          const newQty = Math.max(0, currentQty - qtyToDeduct);
          try {
            await productService.updateStock(productId, newQty);
          } catch (updateErr) {
            console.warn('Update stock fallback:', updateErr);
            await supabase
              .from('products')
              .update({
                stock_quantity: newQty,
                updated_at: new Date().toISOString(),
              })
              .eq('id', productId);
          }
        }
      }
    }

    movementService.invalidateCache();
    productService.invalidateCache();

    return { success: true, deductedQuantity: qtyToDeduct, productName };
  },

  async getRecentMovements(): Promise<StockMovement[]> {
    try {
      const userId = await getActiveUserId();
      const [receiptsRes, dispatchesRes] = await Promise.all([
        supabase
          .from('stock_receipts')
          .select('*, products(name)')
          .eq('user_id', userId)
          .order('received_at', { ascending: false })
          .limit(20),
        supabase
          .from('stock_dispatches')
          .select('*, products(name)')
          .eq('user_id', userId)
          .order('issued_at', { ascending: false })
          .limit(20)
      ]);

      const receipts: StockMovement[] = (receiptsRes.data || []).map((r: any) => ({
        id: r.id,
        product_id: r.product_id,
        product_name: r.products?.name || 'Məhsul',
        type: 'RECEIVE',
        quantity: Number(r.quantity),
        cost_price: Number(r.unit_price || 0),
        comment: r.notes,
        created_at: r.received_at,
      }));

      const dispatches: StockMovement[] = (dispatchesRes.data || []).map((d: any) => ({
        id: d.id,
        product_id: d.product_id,
        product_name: d.products?.name || 'Məhsul',
        type: 'DISPATCH',
        quantity: Number(d.quantity),
        comment: d.reason || d.notes,
        created_at: d.issued_at,
      }));

      return [...receipts, ...dispatches].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    } catch (e) {
      console.error('getRecentMovements error:', e);
      return [];
    }
  }
};
