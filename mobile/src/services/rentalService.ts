import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../config/supabase';
import { WarehouseRental, Product } from '../types';
import { getActiveUserId, productService } from './productService';

const STORAGE_KEY = '@merkez_rentals_cache_v1';

export const rentalService = {
  async clearCache(): Promise<void> {
    try {
      await AsyncStorage.removeItem(STORAGE_KEY);
    } catch {}
  },

  /**
   * Fetch all rentals, auto-calculating overdue flags
   */
  async getRentals(warehouseId?: string): Promise<WarehouseRental[]> {
    const userId = await getActiveUserId();
    if (!userId) return [];

    let cloudList: WarehouseRental[] = [];
    let cloudFetchOk = false;

    try {
      const step = 1000;
      let from = 0;
      let hasMore = true;
      const allDispatches: any[] = [];

      while (hasMore) {
        let dQuery = supabase
          .from('stock_dispatches')
          .select('*, products(name, barcode, price, image_url)')
          .eq('user_id', userId)
          .eq('reason', 'RENTAL')
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, from + step - 1);

        if (warehouseId && warehouseId !== 'ALL') {
          dQuery = dQuery.eq('warehouse_id', warehouseId);
        }

        const { data: dispatches, error } = await dQuery;
        if (error) {
          throw error;
        }
        if (dispatches && dispatches.length > 0) {
          allDispatches.push(...dispatches);
          if (dispatches.length < step) hasMore = false;
          else from += step;
        } else {
          hasMore = false;
        }
      }

      cloudFetchOk = true;
      cloudList = allDispatches
        .map((d: any) => {
          if (d.is_deleted === true || d.is_hidden === true) return null;
          try {
            const parsed = typeof d.notes === 'string' && d.notes.startsWith('{') ? JSON.parse(d.notes) : null;
            if (!parsed) return null;
            return {
              id: d.id,
              rental_code: parsed.rental_code || `ICR-${d.id.slice(0, 6).toUpperCase()}`,
              warehouse_id: d.warehouse_id,
              product_id: d.product_id,
              product_name: parsed.product_name || d.products?.name || 'Məhsul',
              product_barcode: parsed.product_barcode || d.products?.barcode || '',
              quantity: d.quantity || 1,
              client_name: parsed.client_name || 'Müştəri',
              client_phone: parsed.client_phone || '',
              client_id_serial: parsed.client_id_serial || '',
              client_fin: parsed.client_fin || '',
              client_id_photo_front: parsed.client_id_photo_front || null,
              client_id_photo_back: parsed.client_id_photo_back || null,
              instrument_photo_before: parsed.instrument_photo_before || null,
              instrument_condition_notes: parsed.instrument_condition_notes || '',
              deposit_amount: Number(parsed.deposit_amount ?? d.products?.price ?? 0),
              rental_fee: Number(parsed.rental_fee ?? 0),
              payment_method: parsed.payment_method || 'Nağd',
              start_date: parsed.start_date || d.created_at,
              due_date: parsed.due_date || new Date().toISOString(),
              return_date: parsed.return_date || null,
              status: parsed.status || 'ACTIVE',
              returned_by_staff: parsed.returned_by_staff || null,
              return_condition_notes: parsed.return_condition_notes || null,
              instrument_photo_after: parsed.instrument_photo_after || null,
              returned_deposit_amount: parsed.returned_deposit_amount ?? null,
              notes: parsed.notes || '',
              created_at: d.created_at,
            } as WarehouseRental;
          } catch {
            return null;
          }
        })
        .filter(Boolean) as WarehouseRental[];
    } catch (err) {
      console.warn('getRentals stock_dispatches error:', err);
    }

    let sourceList: WarehouseRental[] = cloudList;
    if (!cloudFetchOk) {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsedLocal: WarehouseRental[] = JSON.parse(raw);
          sourceList =
            warehouseId && warehouseId !== 'ALL'
              ? parsedLocal.filter((r) => r.warehouse_id === warehouseId)
              : parsedLocal;
        }
      } catch {}
    }

    const now = new Date();
    const finalResult = sourceList.map((item) => {
      const isOver = item.status === 'ACTIVE' && item.due_date && new Date(item.due_date) < now;
      return { ...item, isOverdue: !!isOver };
    });

    if (cloudFetchOk && (!warehouseId || warehouseId === 'ALL')) {
      try {
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(finalResult));
      } catch {}
    }

    return finalResult;
  },

  /**
   * Upload image to Supabase storage or return data URI
   */
  async uploadImage(base64: string, folder = 'rentals'): Promise<string> {
    if (!base64) return '';

    try {
      // Clean base64 prefix if exists
      const cleanBase64 = base64.includes('base64,') ? base64.split('base64,')[1] : base64;
      const fileName = `${folder}/${Date.now()}_${Math.random().toString(36).substring(2, 8)}.jpg`;

      // Decode base64 to Uint8Array for Supabase storage
      const binaryString = atob(cleanBase64);
      const len = binaryString.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const { data, error } = await supabase.storage
        .from('repairs')
        .upload(fileName, bytes.buffer, {
          contentType: 'image/jpeg',
          upsert: true,
        });

      if (!error && data) {
        const { data: pub } = supabase.storage.from('repairs').getPublicUrl(fileName);
        if (pub?.publicUrl) return pub.publicUrl;
      }
    } catch (err) {
      console.warn('Storage upload error, saving base64 URI:', err);
    }

    // Fallback: return data URI
    return base64.startsWith('data:') ? base64 : `data:image/jpeg;base64,${base64}`;
  },

  /**
   * Create new rental
   */
  async createRental(data: {
    product: Product;
    clientName: string;
    clientPhone: string;
    clientIdSerial?: string;
    clientFin?: string;
    idPhotoFront?: string;
    idPhotoBack?: string;
    toolPhotoBefore?: string;
    conditionNotes?: string;
    depositAmount: number;
    rentalFee?: number;
    paymentMethod?: string;
    startDate: string;
    dueDate: string;
    notes?: string;
    warehouseId?: string;
    userId?: string;
    staffName?: string;
    quantity?: number;
  }): Promise<WarehouseRental> {
    const {
      product,
      clientName,
      clientPhone,
      clientIdSerial = '',
      clientFin = '',
      idPhotoFront,
      idPhotoBack,
      toolPhotoBefore,
      conditionNotes = '',
      depositAmount,
      rentalFee = 0,
      paymentMethod = 'Nağd',
      startDate,
      dueDate,
      notes = '',
      warehouseId,
      userId,
      staffName,
      quantity = 1,
    } = data;

    const activeUserId = userId || (await getActiveUserId());
    if (!activeUserId) {
      throw new Error('İstifadəçi sessiyası tapılmadı');
    }

    const activeWarehouseId = warehouseId || product.warehouse_id || (await productService.getActiveWarehouseId());
    const qty = Math.max(1, Math.floor(Number(quantity) || 1));
    const rentalCode = `ICR-${Date.now().toString().slice(-6)}`;
    const nowIso = new Date().toISOString();
    const id = `rnt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    const record: WarehouseRental & { staff_name?: string | null } = {
      id,
      rental_code: rentalCode,
      warehouse_id: activeWarehouseId || undefined,
      product_id: product.id,
      product_name: product.name,
      product_barcode: product.barcode || '',
      quantity: qty,
      client_name: clientName || 'Müştəri',
      client_phone: clientPhone || '',
      client_id_serial: clientIdSerial,
      client_fin: clientFin,
      client_id_photo_front: idPhotoFront || null,
      client_id_photo_back: idPhotoBack || null,
      instrument_photo_before: toolPhotoBefore || null,
      instrument_condition_notes: conditionNotes || null,
      deposit_amount: Number(depositAmount) || 0,
      rental_fee: Number(rentalFee) || 0,
      payment_method: paymentMethod,
      start_date: startDate || nowIso,
      due_date: dueDate,
      status: 'ACTIVE',
      notes: notes || null,
      staff_name: staffName || null,
      created_at: nowIso,
      updated_at: nowIso,
      isOverdue: false,
    };

    // 1. Record to stock_dispatches (primary source of truth for rentals)
    const { data: dData, error: dErr } = await supabase
      .from('stock_dispatches')
      .insert([
        {
          user_id: activeUserId,
          warehouse_id: activeWarehouseId || null,
          product_id: product.id,
          quantity: qty,
          reason: 'RENTAL',
          notes: JSON.stringify(record),
          issued_at: startDate || nowIso,
          created_at: nowIso,
        },
      ])
      .select('id')
      .single();

    if (dErr) {
      throw new Error(dErr.message || 'İcarə qeydi buluda yazılmadı');
    }

    if (dData?.id) {
      record.id = dData.id;
    }

    // 2. Deduct stock quantity (-qty)
    try {
      const { data: cur } = await supabase
        .from('products')
        .select('stock_quantity')
        .eq('id', product.id)
        .eq('user_id', activeUserId)
        .single();

      if (cur) {
        const newQty = Math.max(0, (Number(cur.stock_quantity) || 0) - qty);
        const { error: stkUpdErr } = await supabase
          .from('products')
          .update({ stock_quantity: newQty, updated_at: nowIso })
          .eq('id', product.id)
          .eq('user_id', activeUserId);
        if (stkUpdErr) {
          console.warn('Deduct stock update error:', stkUpdErr);
        } else {
          productService.invalidateCache();
        }
      }
    } catch (stkErr) {
      console.warn('Deduct stock error:', stkErr);
    }

    // 3. Update local cache
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      const list = raw ? JSON.parse(raw) : [];
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify([record, ...list]));
    } catch {}

    return record;
  },

  /**
   * Accept return of rental
   */
  async returnRental(
    rental: WarehouseRental,
    details: {
      conditionStatus: 'GOOD' | 'DAMAGED';
      conditionNotes?: string;
      returnPhoto?: string;
      returnedDeposit: number;
      staffName?: string;
      userId?: string;
    }
  ): Promise<boolean> {
    const activeUserId = details.userId || (await getActiveUserId());
    if (!activeUserId) {
      throw new Error('İstifadəçi sessiyası tapılmadı');
    }

    const nowIso = new Date().toISOString();
    const updates = {
      status: 'RETURNED' as const,
      return_date: nowIso,
      returned_by_staff: details.staffName || 'Mobil Əməkdaş',
      return_condition_notes: `${details.conditionStatus === 'DAMAGED' ? '[QÜSURLU] ' : '[SAZ] '}${details.conditionNotes || ''}`.trim(),
      instrument_photo_after: details.returnPhoto || null,
      returned_deposit_amount: Number(details.returnedDeposit),
      updated_at: nowIso,
    };

    // 1. Update stock_dispatches row notes JSON so desktop & mobile stay synced
    let targetDispatch: any = null;
    if (rental.id && !String(rental.id).startsWith('rnt_')) {
      const { data: byId } = await supabase
        .from('stock_dispatches')
        .select('id, notes')
        .eq('id', rental.id)
        .eq('user_id', activeUserId)
        .maybeSingle();
      if (byId) targetDispatch = byId;
    }

    if (!targetDispatch && rental.rental_code) {
      const { data: byCodeList } = await supabase
        .from('stock_dispatches')
        .select('id, notes')
        .eq('user_id', activeUserId)
        .eq('reason', 'RENTAL')
        .ilike('notes', `%${rental.rental_code}%`)
        .limit(1);
      if (byCodeList && byCodeList.length > 0) targetDispatch = byCodeList[0];
    }

    if (targetDispatch) {
      let existingParsed: Record<string, any> = {};
      try {
        if (typeof targetDispatch.notes === 'string' && targetDispatch.notes.startsWith('{')) {
          existingParsed = JSON.parse(targetDispatch.notes);
        }
      } catch {}

      const mergedNotes = { ...existingParsed, ...updates };
      const { error: updErr } = await supabase
        .from('stock_dispatches')
        .update({ notes: JSON.stringify(mergedNotes) })
        .eq('id', targetDispatch.id)
        .eq('user_id', activeUserId);

      if (updErr) {
        throw new Error(updErr.message || 'İcarə statusu yenilənə bilmədi');
      }
    }

    // 2. Restore product stock (+quantity)
    if (rental.product_id) {
      const restoreQty = rental.quantity || 1;
      const receiptPayload = {
        user_id: activeUserId,
        warehouse_id: rental.warehouse_id || null,
        product_id: rental.product_id,
        quantity: restoreQty,
        unit_price: 0,
        received_at: nowIso,
        notes: `[İCARƏDƏN QAYTARIŞ] Rental: ${rental.rental_code}. Qaytarılan girov: ₼${details.returnedDeposit}`,
        created_at: nowIso,
      };

      const { error: recErr } = await supabase.from('stock_receipts').insert([receiptPayload]);
      if (recErr) {
        throw new Error(recErr.message || 'Qaytarma mədaxil qeydi yazıla bilmədi');
      }

      const { data: cur } = await supabase
        .from('products')
        .select('stock_quantity')
        .eq('id', rental.product_id)
        .eq('user_id', activeUserId)
        .single();

      if (cur) {
        const newQty = (Number(cur.stock_quantity) || 0) + restoreQty;
        const { error: prodUpdErr } = await supabase
          .from('products')
          .update({ stock_quantity: newQty, updated_at: nowIso })
          .eq('id', rental.product_id)
          .eq('user_id', activeUserId);
        if (prodUpdErr) {
          throw new Error(prodUpdErr.message || 'Anbar qalığı yenilənə bilmədi');
        }
        productService.invalidateCache();
      }
    }

    // 3. Update local cache
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const list: WarehouseRental[] = JSON.parse(raw);
        const updated = list.map((r) =>
          r.id === rental.id ? { ...r, ...updates, isOverdue: false } : r
        );
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      }
    } catch {}

    return true;
  },

  /**
   * Delete rental
   */
  async deleteRental(
    rentalId: string,
    productId?: string,
    quantity = 1,
    restoreStock = true
  ): Promise<boolean> {
    const userId = await getActiveUserId();
    let shouldRestore = restoreStock;

    if (userId && rentalId && !String(rentalId).startsWith('rnt_')) {
      try {
        const { data: row } = await supabase
          .from('stock_dispatches')
          .select('notes')
          .eq('id', rentalId)
          .eq('user_id', userId)
          .maybeSingle();
        if (row && typeof row.notes === 'string' && row.notes.startsWith('{')) {
          const parsed = JSON.parse(row.notes);
          if (parsed?.status === 'RETURNED') {
            shouldRestore = false;
          }
        }
      } catch {}

      const { error: delErr } = await supabase
        .from('stock_dispatches')
        .delete()
        .eq('id', rentalId)
        .eq('user_id', userId)
        .eq('reason', 'RENTAL');

      if (delErr) {
        throw new Error(delErr.message || 'İcarə silinə bilmədi');
      }
    }

    if (productId && shouldRestore && userId) {
      try {
        const { data: cur } = await supabase
          .from('products')
          .select('stock_quantity')
          .eq('id', productId)
          .eq('user_id', userId)
          .single();
        if (cur) {
          await supabase
            .from('products')
            .update({ stock_quantity: (Number(cur.stock_quantity) || 0) + quantity })
            .eq('id', productId)
            .eq('user_id', userId);
          productService.invalidateCache();
        }
      } catch {}
    }

    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const list: WarehouseRental[] = JSON.parse(raw);
        await AsyncStorage.setItem(
          STORAGE_KEY,
          JSON.stringify(list.filter((r) => r.id !== rentalId))
        );
      }
    } catch {}

    return true;
  },
};

