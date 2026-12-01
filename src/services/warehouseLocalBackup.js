import Dexie from 'dexie';

class MerkezWarehouseBackupDB extends Dexie {
  constructor() {
    super('MerkezWarehouseBackupDB');
    this.version(1).stores({
      snapshots: 'id, user_id, warehouse_id, scope, updated_at'
    });
  }
}

const backupDb = new MerkezWarehouseBackupDB();
let persistRequested = false;

const buildSnapshotKey = (scope, userId, warehouseId = 'global') => {
  return `${String(scope || '').trim()}::${String(userId || '').trim()}::${String(warehouseId || 'global').trim()}`;
};

/**
 * Ask the browser to treat local IndexedDB storage as persistent
 * so closing tabs/browser or low disk pressure does not auto-evict backup data.
 */
export async function requestPersistentStorage() {
  if (persistRequested) return null;
  persistRequested = true;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
      const already = await navigator.storage.persisted?.();
      if (already) return true;
      return await navigator.storage.persist();
    }
  } catch (e) {
    // Non-fatal on unsupported browsers
  }
  return null;
}

/**
 * Save a table snapshot strictly scoped to (scope, userId, warehouseId).
 * Only called after a verified non-error fetch so failed/empty calls never wipe local backups.
 */
export async function saveScopeSnapshot({ scope, userId, warehouseId = 'global', data }) {
  if (!scope || !userId || !Array.isArray(data)) return false;
  try {
    const id = buildSnapshotKey(scope, userId, warehouseId);
    const updated_at = new Date().toISOString();
    // Clone plain JSON values safely for IndexedDB structured clone
    const safeData = JSON.parse(JSON.stringify(data));
    await backupDb.snapshots.put({
      id,
      scope: String(scope),
      user_id: String(userId),
      warehouse_id: String(warehouseId || 'global'),
      updated_at,
      record_count: safeData.length,
      data: safeData
    });
    return true;
  } catch (err) {
    console.warn(`[LocalBackup] Failed to save ${scope} snapshot:`, err);
    return false;
  }
}

/**
 * Read a locally cached snapshot strictly matching (scope, userId, warehouseId).
 */
export async function loadScopeSnapshot({ scope, userId, warehouseId = 'global' }) {
  if (!scope || !userId) return null;
  try {
    const id = buildSnapshotKey(scope, userId, warehouseId);
    const row = await backupDb.snapshots.get(id);
    if (!row || !Array.isArray(row.data)) return null;
    return {
      data: row.data,
      updatedAt: row.updated_at || null
    };
  } catch (err) {
    console.warn(`[LocalBackup] Failed to load ${scope} snapshot:`, err);
    return null;
  }
}

/**
 * Return summary statistics of all local backup snapshots stored on this laptop for a given userId.
 */
export async function getLocalBackupStats(userId) {
  if (!userId) {
    return { totalRecords: 0, snapshotCount: 0, lastUpdatedAt: null, persisted: false, byScope: {} };
  }
  try {
    const rows = await backupDb.snapshots.where('user_id').equals(String(userId)).toArray();
    let totalRecords = 0;
    let lastUpdatedAt = null;
    const byScope = {};

    rows.forEach((row) => {
      const count = Array.isArray(row.data) ? row.data.length : Number(row.record_count || 0);
      totalRecords += count;
      byScope[row.scope] = (byScope[row.scope] || 0) + count;
      if (row.updated_at && (!lastUpdatedAt || new Date(row.updated_at) > new Date(lastUpdatedAt))) {
        lastUpdatedAt = row.updated_at;
      }
    });

    let persisted = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.storage?.persisted) {
        persisted = await navigator.storage.persisted();
      }
    } catch (e) {}

    return {
      totalRecords,
      snapshotCount: rows.length,
      lastUpdatedAt,
      persisted,
      byScope
    };
  } catch (err) {
    console.warn('[LocalBackup] Failed to read stats:', err);
    return { totalRecords: 0, snapshotCount: 0, lastUpdatedAt: null, persisted: false, byScope: {} };
  }
}

export function dedupeRowsById(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const seen = new Set();
  const unique = [];
  for (const row of rows) {
    if (row && row.id != null) {
      const key = String(row.id);
      if (seen.has(key)) continue;
      seen.add(key);
    }
    unique.push(row);
  }
  return unique;
}

async function fetchPaginatedTable(supabase, table, userId, { orderCol = 'created_at', selectCols = '*', filterFn = null } = {}) {
  const step = 1000;
  let from = 0;
  let all = [];
  let hasMore = true;

  while (hasMore) {
    let q = supabase
      .from(table)
      .select(selectCols)
      .eq('user_id', userId);

    if (filterFn) q = filterFn(q);
    if (orderCol) q = q.order(orderCol, { ascending: false });
    if (orderCol !== 'id') {
      q = q.order('id', { ascending: true });
    }

    const { data, error } = await q.range(from, from + step - 1);
    if (error) throw error;

    if (data && data.length > 0) {
      all = all.concat(data);
      if (data.length < step) hasMore = false;
      else from += step;
    } else {
      hasMore = false;
    }
  }
  return dedupeRowsById(all);
}

async function fetchTransferItems(supabase, transferIds) {
  if (!Array.isArray(transferIds) || transferIds.length === 0) return [];
  const chunkSize = 200;
  const all = [];
  for (let i = 0; i < transferIds.length; i += chunkSize) {
    const chunk = transferIds.slice(i, i + chunkSize);
    const { data, error } = await supabase
      .from('stock_transfer_items')
      .select('*')
      .in('transfer_id', chunk)
      .order('id', { ascending: true });
    if (error) throw error;
    if (data && data.length > 0) {
      all.push(...data);
    }
  }
  return dedupeRowsById(all);
}

/**
 * On-demand manual sync of all key business tables for the current user into local IndexedDB.
 */
export async function syncAllTablesToLocalBackup({ supabase, userId, canIncludeCosts = false }) {
  if (!supabase || !userId) throw new Error('İstifadəçi və ya bağlantı tapılmadı');

  await requestPersistentStorage();

  // 1. Global / account-level tables
  const globalJobs = [
    { scope: 'warehouses', table: 'warehouses', orderCol: 'is_default' },
    { scope: 'categories', table: 'categories', orderCol: 'name' },
    { scope: 'suppliers', table: 'suppliers', orderCol: 'name' },
    { scope: 'customers', table: 'customers', orderCol: 'name' },
    { scope: 'customer_debts', table: 'customer_debts', orderCol: 'created_at' },
    { scope: 'business_expenses', table: 'business_expenses', orderCol: 'created_at' },
    { scope: 'stock_transfers', table: 'stock_transfers', orderCol: 'created_at' },
    { scope: 'warehouse_repairs', table: 'warehouse_repairs', orderCol: 'created_at' },
    { scope: 'warehouse_masters', table: 'warehouse_masters', orderCol: 'name' }
  ];

  const warehouseList = [];

  for (const job of globalJobs) {
    try {
      const rows = await fetchPaginatedTable(supabase, job.table, userId, { orderCol: job.orderCol });
      if (job.scope === 'warehouses') {
        warehouseList.push(...rows);
      }
      await saveScopeSnapshot({ scope: job.scope, userId, warehouseId: 'global', data: rows });

      if (job.scope === 'stock_transfers') {
        try {
          const transferIds = rows.map((t) => t?.id).filter(Boolean);
          const transferItems = await fetchTransferItems(supabase, transferIds);
          await saveScopeSnapshot({ scope: 'stock_transfer_items', userId, warehouseId: 'global', data: transferItems });
        } catch (itemsErr) {
          console.warn('[LocalBackup] Skipping stock_transfer_items due to error:', itemsErr?.message || itemsErr);
        }
      }
    } catch (err) {
      console.warn(`[LocalBackup] Skipping ${job.table} due to fetch error:`, err?.message || err);
    }
  }

  // 2. Products per warehouse (preserving RBAC cost visibility)
  try {
    const productSelectCols = canIncludeCosts
      ? '*, categories(name)'
      : 'id, user_id, warehouse_id, category_id, supplier_id, name, barcode, price, stock_quantity, critical_stock, unit, image_url, description, is_deleted, created_at, categories(name)';

    const allProducts = await fetchPaginatedTable(supabase, 'products', userId, {
      orderCol: 'created_at',
      selectCols: productSelectCols,
      filterFn: (q) => q.eq('is_deleted', false)
    });

    if (!canIncludeCosts) {
      allProducts.forEach((p) => {
        delete p.purchase_price;
        delete p.factory_price;
        if (p.description) {
          p.description = p.description.replace(/Zavod qiym[ə\?]ti:[^\n]+\n?/gi, '').trim();
        }
      });
    }

    const byWarehouse = new Map();
    warehouseList.forEach((w) => {
      if (w?.id) byWarehouse.set(w.id, []);
    });
    allProducts.forEach((p) => {
      const wKey = p.warehouse_id || 'global';
      if (!byWarehouse.has(wKey)) byWarehouse.set(wKey, []);
      byWarehouse.get(wKey).push(p);
    });

    for (const [wId, list] of byWarehouse.entries()) {
      await saveScopeSnapshot({ scope: 'products', userId, warehouseId: wId, data: list });
    }
  } catch (err) {
    console.warn('[LocalBackup] Skipping products full backup due to error:', err?.message || err);
  }

  // 3. Dispatches and Receipts grouped per warehouse
  const warehouseScopedJobs = [
    {
      scope: 'dispatches',
      table: 'stock_dispatches',
      orderCol: 'created_at',
      selectCols: canIncludeCosts
        ? '*, products(id, name, barcode, category_id, price, purchase_price, unit, stock_quantity)'
        : '*, products(id, name, barcode, category_id, price, unit, stock_quantity)'
    },
    {
      scope: 'receipts',
      table: 'stock_receipts',
      orderCol: 'received_at',
      selectCols: '*, products(name, barcode), suppliers(name)'
    }
  ];

  for (const job of warehouseScopedJobs) {
    try {
      const rows = await fetchPaginatedTable(supabase, job.table, userId, {
        orderCol: job.orderCol,
        selectCols: job.selectCols
      });
      const byWarehouse = new Map();
      rows.forEach((r) => {
        const wKey = r.warehouse_id || 'global';
        if (!byWarehouse.has(wKey)) byWarehouse.set(wKey, []);
        byWarehouse.get(wKey).push(r);
      });
      for (const [wId, list] of byWarehouse.entries()) {
        await saveScopeSnapshot({ scope: job.scope, userId, warehouseId: wId, data: list });
      }
    } catch (err) {
      console.warn(`[LocalBackup] Skipping ${job.table} due to error:`, err?.message || err);
    }
  }

  return await getLocalBackupStats(userId);
}

/**
 * Download a portable JSON backup file of all cached data on this laptop for the current userId.
 * Optionally syncs fresh tables from Supabase first when online.
 */
export async function exportFullBackupFile({
  userId,
  profileName = '',
  supabase = null,
  syncFirst = false,
  canIncludeCosts = false
}) {
  if (!userId) throw new Error('İstifadəçi ID tapılmadı');

  if (syncFirst && supabase && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    try {
      await syncAllTablesToLocalBackup({ supabase, userId, canIncludeCosts });
    } catch (err) {
      console.warn('[LocalBackup] Live sync before export failed, exporting cached snapshots:', err);
    }
  }

  const rows = await backupDb.snapshots.where('user_id').equals(String(userId)).toArray();
  if (!rows || rows.length === 0) {
    throw new Error('Bu noutbukda hələ saxlanılmış yerli nüsxə yoxdur');
  }

  const scopes = {};
  rows.forEach((row) => {
    if (!scopes[row.scope]) scopes[row.scope] = {};
    scopes[row.scope][row.warehouse_id] = {
      updated_at: row.updated_at,
      count: Array.isArray(row.data) ? row.data.length : 0,
      records: row.data || []
    };
  });

  const payload = {
    app: 'Merkez CRM',
    format_version: 1,
    exported_at: new Date().toISOString(),
    user_id: userId,
    account_name: profileName || '',
    scopes
  };

  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `merkez-backup-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return {
    snapshotCount: rows.length,
    totalRecords: rows.reduce((s, r) => s + (Array.isArray(r.data) ? r.data.length : 0), 0)
  };
}
