import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../config/supabase';
import { Product, Category, Supplier, Warehouse } from '../types';
import { cleanAttributesForSave, formatAttributesForDescription } from '../utils/productAttributes';

export const DEFAULT_USER_ID = '8929ea5f-d6b8-46e9-9873-dd67e65046f0';
const WAREHOUSE_STORAGE_KEY = '@merkez_active_warehouse_id';

export async function getActiveUserId(): Promise<string> {
  try {
    const { data } = await supabase.auth.getUser();
    if (data?.user?.id) return data.user.id;
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData?.session?.user?.id) return sessionData.session.user.id;
  } catch (e) {
    // session unavailable
  }

  return '';
}

export function extractFactoryPrice(desc?: string): string {
  if (!desc) return '';
  if (desc.includes('Zavod qiyməti:')) {
    return desc.split('Zavod qiyməti:')[1].split('\n')[0].trim();
  }
  if (desc.includes('Zavod qiym?ti:')) {
    return desc.split('Zavod qiym?ti:')[1].split('\n')[0].trim();
  }
  const match = desc.match(/zavod(?:\s*qiym[əe\?]ti)?\s*:\s*([^\n\r]+)/i);
  if (match && match[1]) {
    return match[1].trim();
  }
  return '';
}

export function formatDescriptionWithFactoryPrice(
  originalDesc: string | undefined | null,
  newFactoryPrice: string | undefined
): string {
  const current = (originalDesc || '').trim();
  const lines = current
    ? current.split('\n').filter(
        (line) =>
          !line.toLowerCase().startsWith('zavod qiyməti:') &&
          !line.toLowerCase().startsWith('zavod qiym?ti:') &&
          !line.toLowerCase().startsWith('zavod:')
      )
    : [];

  if (newFactoryPrice && newFactoryPrice.trim()) {
    lines.unshift(`Zavod qiyməti: ${newFactoryPrice.trim()}`);
  }

  return lines.join('\n');
}

let cachedProducts: Product[] | null = null;
let cachedProductsWarehouseId: string | null = null;
let cachedCategories: Category[] | null = null;
let cachedSuppliers: Supplier[] | null = null;
let cachedWarehouses: Warehouse[] | null = null;
let activeWarehouseId: string | null = null;
let activeFetchPromise: Promise<Product[]> | null = null;
let activeFetchWarehouseId: string | null = null;
let fetchSequence = 0;

export const productService = {
  getCachedProducts(): Product[] | null {
    return cachedProducts;
  },

  getCachedCategories(): Category[] | null {
    return cachedCategories;
  },

  getCachedSuppliers(): Supplier[] | null {
    return cachedSuppliers;
  },

  getCachedWarehouses(): Warehouse[] | null {
    return cachedWarehouses;
  },

  invalidateCache(): void {
    cachedProducts = null;
    cachedProductsWarehouseId = null;
    cachedCategories = null;
    cachedSuppliers = null;
    cachedWarehouses = null;
    activeFetchPromise = null;
    activeFetchWarehouseId = null;
    fetchSequence++;
  },

  async clearStoredWarehouse(): Promise<void> {
    activeWarehouseId = null;
    cachedProducts = null;
    cachedProductsWarehouseId = null;
    try {
      await AsyncStorage.removeItem(WAREHOUSE_STORAGE_KEY);
    } catch (e) {}
  },

  async getWarehouses(forceRefresh = false): Promise<Warehouse[]> {
    if (!forceRefresh && cachedWarehouses && cachedWarehouses.length > 0) {
      return cachedWarehouses;
    }
    try {
      const userId = await getActiveUserId();
      if (!userId) return [];
      const { data, error } = await supabase
        .from('warehouses')
        .select('*')
        .eq('user_id', userId)
        .order('is_default', { ascending: false });

      if (error) {
        console.error('Error fetching warehouses:', error);
        return cachedWarehouses || [];
      }
      cachedWarehouses = data || [];
      return cachedWarehouses;
    } catch (e) {
      console.error('getWarehouses exception:', e);
      return cachedWarehouses || [];
    }
  },

  async getActiveWarehouseId(): Promise<string> {
    if (activeWarehouseId) return activeWarehouseId;
    try {
      const saved = await AsyncStorage.getItem(WAREHOUSE_STORAGE_KEY);
      if (saved) {
        activeWarehouseId = saved;
        return saved;
      }
    } catch (e) {}

    const warehouses = await this.getWarehouses();
    if (warehouses && warehouses.length > 0) {
      const def = warehouses.find((w) => w.is_default) || warehouses[0];
      activeWarehouseId = def.id;
      try {
        await AsyncStorage.setItem(WAREHOUSE_STORAGE_KEY, def.id);
      } catch (e) {}
      return def.id;
    }
    return '';
  },

  async setActiveWarehouseId(id: string): Promise<void> {
    if (activeWarehouseId === id) return;
    activeWarehouseId = id;
    cachedProducts = null;
    cachedProductsWarehouseId = null;
    try {
      await AsyncStorage.setItem(WAREHOUSE_STORAGE_KEY, id);
    } catch (e) {}
  },

  async createWarehouse(name: string, address = ''): Promise<Warehouse> {
    const userId = await getActiveUserId();
    const { data, error } = await supabase
      .from('warehouses')
      .insert([
        {
          name: name.trim(),
          address: address.trim(),
          user_id: userId,
          is_default: false,
        },
      ])
      .select()
      .single();

    if (error) throw error;
    cachedWarehouses = null;
    await this.getWarehouses(true);
    return data;
  },

  async getWarehouseProductCounts(warehouseIds?: string[]): Promise<Record<string, number>> {
    try {
      const userId = await getActiveUserId();
      const whs = warehouseIds && warehouseIds.length > 0 
        ? warehouseIds 
        : (await this.getWarehouses()).map((w) => w.id);

      const counts: Record<string, number> = {};
      await Promise.all(
        whs.map(async (wId) => {
          let query = supabase
            .from('products')
            .select('id', { count: 'exact', head: true })
            .eq('warehouse_id', wId)
            .eq('is_deleted', false);
          if (userId) {
            query = query.eq('user_id', userId);
          }
          const { count, error } = await query;
          if (!error && typeof count === 'number') {
            counts[wId] = count;
          }
        })
      );
      return counts;
    } catch (e) {
      console.error('getWarehouseProductCounts error:', e);
      return {};
    }
  },

  async getProducts(forceRefresh = false, targetWarehouseId?: string): Promise<Product[]> {
    const wId = targetWarehouseId || (await this.getActiveWarehouseId());

    if (!forceRefresh && cachedProducts !== null && cachedProductsWarehouseId === wId) {
      return cachedProducts;
    }

    if (!forceRefresh && activeFetchPromise && activeFetchWarehouseId === wId) {
      return activeFetchPromise;
    }

    const mySeq = ++fetchSequence;
    activeFetchWarehouseId = wId;

    const currentFetch = (async () => {
      try {
        const userId = await getActiveUserId();
        if (!userId) return [];
        const PAGE_SIZE = 1000;
        let allData: any[] = [];
        let from = 0;
        let hasMore = true;

        while (hasMore) {
          let query = supabase
            .from('products')
            .select('*, suppliers(name)')
            .eq('user_id', userId)
            .eq('is_deleted', false)
            .order('name', { ascending: true })
            .order('id', { ascending: true });

          if (wId) {
            query = query.eq('warehouse_id', wId);
          }

          const { data, error } = await query.range(from, from + PAGE_SIZE - 1);

          if (error) {
            console.error('Error fetching products batch:', error);
            throw error;
          }

          if (data && data.length > 0) {
            allData = allData.concat(data);
            if (data.length < PAGE_SIZE) {
              hasMore = false;
            } else {
              from += PAGE_SIZE;
            }
          } else {
            hasMore = false;
          }
        }

        const [catsData, suppliersData, warehousesData] = await Promise.all([
          productService.getCategories(forceRefresh),
          productService.getSuppliers(forceRefresh),
          productService.getWarehouses(forceRefresh),
        ]);
        const catMap = new Map((catsData || []).map((c: any) => [c.id, c.name]));
        const supMap = new Map((suppliersData || []).map((s: any) => [s.id, s.name]));
        const warehouseMap = new Map((warehousesData || []).map((w: any) => [w.id, w.name]));

        const mapped: Product[] = allData.map((p: any) => ({
          ...p,
          factory_price: extractFactoryPrice(p.description),
          price: p.price ?? p.sale_price ?? 0,
          sale_price: p.price ?? p.sale_price ?? 0,
          purchase_price: p.purchase_price ?? 0,
          stock_quantity: p.stock_quantity ?? 0,
          bonus_percent: p.bonus_percent ?? 0,
          category: (p.category_id ? catMap.get(p.category_id) : '') || p.category || '',
          supplier_name: p.suppliers?.name || (p.supplier_id ? supMap.get(p.supplier_id) : '') || p.supplier_name || '',
          warehouse_name: p.warehouse_id ? warehouseMap.get(p.warehouse_id) : undefined,
        }));

        if (mySeq === fetchSequence) {
          cachedProducts = mapped;
          cachedProductsWarehouseId = wId;
        }
        return mapped;
      } finally {
        if (mySeq === fetchSequence) {
          activeFetchPromise = null;
          activeFetchWarehouseId = null;
        }
      }
    })();

    activeFetchPromise = currentFetch;
    return currentFetch;
  },

  async lookupByBarcode(barcode: string, targetWarehouseId?: string): Promise<Product | null> {
    const cleanBarcode = barcode.trim();
    if (!cleanBarcode) return null;
    const activeWId = targetWarehouseId || (await productService.getActiveWarehouseId());

    if (cachedProducts) {
      const match = cachedProducts.find(
        (p) =>
          (p.barcode === cleanBarcode || p.article_number === cleanBarcode) &&
          (!activeWId || p.warehouse_id === activeWId)
      );
      if (match) return match;

      const anyMatch = cachedProducts.find(
        (p) => p.barcode === cleanBarcode || p.article_number === cleanBarcode
      );
      if (anyMatch && !activeWId) return anyMatch;
    }

    const userId = await getActiveUserId();
    const [cats, prodRes] = await Promise.all([
      productService.getCategories(),
      (() => {
        let q = supabase
          .from('products')
          .select('*, suppliers(name)')
          .eq('user_id', userId)
          .eq('is_deleted', false)
          .eq('barcode', cleanBarcode);
        if (activeWId) {
          q = q.eq('warehouse_id', activeWId);
        }
        return q.limit(1).maybeSingle();
      })(),
    ]);

    let data = prodRes.data;
    if (!data && activeWId) {
      const fallbackRes = await supabase
        .from('products')
        .select('*, suppliers(name)')
        .eq('user_id', userId)
        .eq('is_deleted', false)
        .eq('barcode', cleanBarcode)
        .limit(1)
        .maybeSingle();
      data = fallbackRes.data;
    }

    const error = prodRes.error;
    if (error || !data) return null;

    const catMap = new Map(cats.map((c) => [c.id, c.name]));

    return {
      ...data,
      factory_price: extractFactoryPrice(data.description),
      price: data.price ?? data.sale_price ?? 0,
      sale_price: data.price ?? data.sale_price ?? 0,
      purchase_price: data.purchase_price ?? 0,
      stock_quantity: data.stock_quantity ?? 0,
      category: (data.category_id ? catMap.get(data.category_id) : '') || data.category || '',
      supplier_name: data.suppliers?.name || data.supplier_name || '',
    };
  },

  async getCategories(forceRefresh = false): Promise<Category[]> {
    if (!forceRefresh && cachedCategories && cachedCategories.length > 0) {
      return cachedCategories;
    }

    const userId = await getActiveUserId();
    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .eq('user_id', userId)
      .order('name', { ascending: true });

    if (error) {
      console.warn('Could not load categories:', error);
      return cachedCategories || [];
    }
    cachedCategories = data || [];
    return cachedCategories;
  },

  async getSuppliers(forceRefresh = false): Promise<Supplier[]> {
    if (!forceRefresh && cachedSuppliers && cachedSuppliers.length > 0) {
      return cachedSuppliers;
    }

    const userId = await getActiveUserId();
    const { data, error } = await supabase
      .from('suppliers')
      .select('*')
      .eq('user_id', userId)
      .order('name', { ascending: true });

    if (error) {
      console.warn('Could not load suppliers:', error);
      return cachedSuppliers || [];
    }
    cachedSuppliers = data || [];
    return cachedSuppliers;
  },

  async saveProduct(product: Partial<Product>): Promise<Product> {
    const userId = await getActiveUserId();
    const currentWarehouseId = product.warehouse_id || (await productService.getActiveWarehouseId()) || null;

    const cleanAttrs = cleanAttributesForSave(product.attributes || []);
    let finalDesc = product.description ?? '';
    if (product.factory_price !== undefined) {
      finalDesc = formatDescriptionWithFactoryPrice(
        finalDesc,
        String(product.factory_price)
      );
    }
    const stripAttrBlock = (finalDesc || '')
      .replace(/(?:xarakteristika(?:lar)?|xüsusiyyət(?:lər)?|характеристик[аи]|attributes?|specs?)\s*:[\s\S]*/gi, '')
      .trim();
    if (cleanAttrs.length > 0) {
      const attrDesc = formatAttributesForDescription(cleanAttrs);
      finalDesc = (stripAttrBlock ? stripAttrBlock + '\n' : '') + attrDesc;
    } else if (product.attributes !== undefined) {
      // Clear previous Xarakteristikalar section when user removes all attributes
      finalDesc = stripAttrBlock;
    }

    const isUpdate = Boolean(product.id);
    const payload: any = {
      name: product.name,
      warehouse_id: currentWarehouseId,
      category_id: product.category_id || null,
      price: product.price ?? product.sale_price ?? 0,
      purchase_price: product.purchase_price ?? 0,
      stock_quantity: product.stock_quantity ?? 0,
      description: finalDesc.trim() || null,
      attributes: cleanAttrs,
      user_id: userId,
      is_deleted: false,
      updated_at: new Date().toISOString(),
    };

    // Preserve barcode/supplier/critical_stock/unit unless explicitly provided on update; apply defaults on create
    if (!isUpdate || product.barcode !== undefined) {
      payload.barcode = product.barcode || null;
    }
    if (!isUpdate || product.critical_stock !== undefined) {
      payload.critical_stock = product.critical_stock ?? 5;
    }
    if (!isUpdate || product.bonus_percent !== undefined) {
      payload.bonus_percent = Math.max(0, Number(product.bonus_percent || 0));
    }
    if (!isUpdate || product.unit !== undefined) {
      payload.unit = product.unit || 'pcs';
    }
    if (!isUpdate || product.supplier_id !== undefined) {
      payload.supplier_id = product.supplier_id || null;
    }

    if (product.image_url !== undefined) {
      payload.image_url = product.image_url;
    }
    if ((product as any).color !== undefined) {
      payload.color = (product as any).color;
    }

    const runWithSchemaCacheFallback = async (queryFn: (p: any) => PromiseLike<any>, targetObj: any = payload) => {
      let res = await queryFn(targetObj);
      while (res.error && (res.error.message?.includes('schema cache') || res.error.message?.includes('column'))) {
        const match = res.error.message.match(/Could not find the '([^']+)' column/i);
        if (match && match[1] && targetObj[match[1]] !== undefined) {
          delete targetObj[match[1]];
          res = await queryFn(targetObj);
        } else if (targetObj.attributes !== undefined) {
          delete targetObj.attributes;
          res = await queryFn(targetObj);
        } else {
          break;
        }
      }
      return res;
    };

    let savedProd: Product;

    if (product.id) {
      const { data, error } = await runWithSchemaCacheFallback((p) =>
        Promise.resolve(
          supabase
            .from('products')
            .update(p)
            .eq('id', product.id)
            .eq('user_id', userId)
            .select()
            .single()
        )
      );

      if (error) throw error;
      savedProd = {
        ...data,
        factory_price: extractFactoryPrice(data.description),
        price: data.price ?? data.sale_price ?? 0,
        sale_price: data.price ?? data.sale_price ?? 0,
        purchase_price: data.purchase_price ?? 0,
        stock_quantity: data.stock_quantity ?? 0,
        attributes: data.attributes || cleanAttrs,
      };

      if (cachedProducts) {
        cachedProducts = cachedProducts.map((p) =>
          p.id === product.id ? { ...p, ...savedProd } : p
        );
      }

      // Propagate changes to all other warehouses of the user
      try {
        const { data: allWhs } = await supabase
          .from('warehouses')
          .select('id')
          .eq('user_id', userId);

        const otherWhs = (allWhs || []).filter((w) => w.id !== currentWarehouseId);
        if (otherWhs.length > 0) {
          const syncPayload: any = {
            name: payload.name,
            price: payload.price,
            purchase_price: payload.purchase_price,
            category_id: payload.category_id || null,
            description: payload.description || null,
            updated_at: new Date().toISOString(),
          };
          if (payload.barcode !== undefined) syncPayload.barcode = payload.barcode || null;
          if (payload.supplier_id !== undefined) syncPayload.supplier_id = payload.supplier_id || null;
          if (payload.unit !== undefined) syncPayload.unit = payload.unit || 'pcs';
          if (payload.image_url !== undefined) syncPayload.image_url = payload.image_url;
          if (payload.color !== undefined) syncPayload.color = payload.color;
          if (cleanAttrs.length > 0) syncPayload.attributes = cleanAttrs;

          const oldBc = (product.barcode || '').trim();
          const newBc = (payload.barcode || '').trim();
          const origName = (product.name || '').trim();

          for (const ow of otherWhs) {
            let matched: { id: string }[] | null = null;
            if (oldBc) {
              const r1 = await supabase
                .from('products')
                .select('id')
                .eq('warehouse_id', ow.id)
                .eq('user_id', userId)
                .eq('is_deleted', false)
                .eq('barcode', oldBc);
              matched = r1.data;
            }
            if ((!matched || matched.length === 0) && newBc && newBc !== oldBc) {
              const r2 = await supabase
                .from('products')
                .select('id')
                .eq('warehouse_id', ow.id)
                .eq('user_id', userId)
                .eq('is_deleted', false)
                .eq('barcode', newBc);
              matched = r2.data;
            }
            if ((!matched || matched.length === 0) && origName) {
              const r3 = await supabase
                .from('products')
                .select('id')
                .eq('warehouse_id', ow.id)
                .eq('user_id', userId)
                .eq('is_deleted', false)
                .ilike('name', origName);
              matched = r3.data;
            }

            if (matched && matched.length > 0) {
              for (const m of matched) {
                const clonedSync = { ...syncPayload };
                await runWithSchemaCacheFallback(
                  (p) =>
                    Promise.resolve(
                      supabase
                        .from('products')
                        .update(p)
                        .eq('id', m.id)
                    ),
                  clonedSync
                );
              }
            } else {
              // Auto-replicate into sibling warehouse with shared 10000 virtual pool (matching desktop AddProductModal)
              const siblingInsert = {
                ...syncPayload,
                warehouse_id: ow.id,
                user_id: userId,
                stock_quantity: 10000,
                critical_stock: payload.critical_stock ?? product.critical_stock ?? 5,
                is_deleted: false,
                created_at: new Date().toISOString(),
              };
              await runWithSchemaCacheFallback(
                (p) => Promise.resolve(supabase.from('products').insert([p])),
                siblingInsert
              );
            }
          }
        }
      } catch (propErr) {
        console.warn('Could not propagate product updates in mobile:', propErr);
      }
    } else {
      payload.created_at = new Date().toISOString();
      const { data, error } = await runWithSchemaCacheFallback((p) =>
        Promise.resolve(
          supabase
            .from('products')
            .insert([p])
            .select()
            .single()
        )
      );

      if (error) throw error;
      savedProd = {
        ...data,
        factory_price: extractFactoryPrice(data.description),
        price: data.price ?? data.sale_price ?? 0,
        sale_price: data.price ?? data.sale_price ?? 0,
        purchase_price: data.purchase_price ?? 0,
        stock_quantity: data.stock_quantity ?? 0,
        attributes: data.attributes || cleanAttrs,
      };

      // Auto-replicate new product across all other warehouses with 10000 virtual pool (matching desktop AddProductModal)
      try {
        const { data: allWhs } = await supabase
          .from('warehouses')
          .select('id')
          .eq('user_id', userId);

        const otherWhs = (allWhs || []).filter(w => w.id !== currentWarehouseId);
        if (otherWhs.length > 0) {
          for (const ow of otherWhs) {
            const siblingPayload = {
              ...payload,
              warehouse_id: ow.id,
              stock_quantity: 10000,
              created_at: new Date().toISOString()
            };
            await runWithSchemaCacheFallback(
              (p) => Promise.resolve(supabase.from('products').insert([p])),
              siblingPayload
            );
          }
        }
      } catch (replicaErr) {
        console.warn('Could not auto-replicate product in mobile:', replicaErr);
      }

      if (cachedProducts) {
        cachedProducts = [savedProd, ...cachedProducts];
      }
    }

    return savedProd;
  },

  async updateStock(productId: string, newQuantity: number): Promise<void> {
    const userId = await getActiveUserId();
    let { error } = await supabase
      .from('products')
      .update({ 
        stock_quantity: newQuantity,
        updated_at: new Date().toISOString() 
      })
      .eq('id', productId)
      .eq('user_id', userId);

    if (error) {
      const { error: err2 } = await supabase
        .from('products')
        .update({ 
          stock_quantity: newQuantity,
          updated_at: new Date().toISOString() 
        })
        .eq('id', productId);
      if (err2) throw err2;
    }

    if (cachedProducts) {
      cachedProducts = cachedProducts.map((p) =>
        p.id === productId ? { ...p, stock_quantity: newQuantity } : p
      );
    }
  }
};
