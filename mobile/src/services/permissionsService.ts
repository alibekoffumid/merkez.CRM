import { supabase } from '../config/supabase';
import { StaffMember, StaffPermissions } from '../types';

export const PERM_CONFIG_FALLBACK_CATEGORY = '__ROLE_PERM_CONFIG__';

export type PermissionKey =
  | 'canSellProducts'
  | 'canAccessCashbox'
  | 'canPerformMovements'
  | 'canManageProducts'
  | 'canManageStocktake'
  | 'canViewRepairsAndRentals'
  | 'canViewSuppliers'
  | 'canViewHistory'
  | 'canDeleteHistory'
  | 'canViewReports'
  | 'canViewDailyZReport'
  | 'canViewCostPrices'
  | 'canManageClientsAndDebts'
  | 'canManageSettingsAndStaff'
  | 'canManageSettings'
  | 'canEditSalePaymentAndChannel';

export const PERMISSION_KEYS: PermissionKey[] = [
  'canSellProducts',
  'canAccessCashbox',
  'canPerformMovements',
  'canManageProducts',
  'canManageStocktake',
  'canViewRepairsAndRentals',
  'canViewSuppliers',
  'canViewHistory',
  'canDeleteHistory',
  'canViewReports',
  'canViewDailyZReport',
  'canViewCostPrices',
  'canManageClientsAndDebts',
  'canManageSettingsAndStaff',
  'canManageSettings',
  'canEditSalePaymentAndChannel',
];

export type RolePermissionsMap = Record<string, any>;

const ALL_TRUE: Record<PermissionKey, boolean> = {
  canSellProducts: true,
  canAccessCashbox: true,
  canPerformMovements: true,
  canManageProducts: true,
  canManageStocktake: true,
  canViewRepairsAndRentals: true,
  canViewSuppliers: true,
  canViewHistory: true,
  canDeleteHistory: true,
  canViewReports: true,
  canViewDailyZReport: true,
  canViewCostPrices: true,
  canManageClientsAndDebts: true,
  canManageSettingsAndStaff: true,
  canManageSettings: true,
  canEditSalePaymentAndChannel: true,
};

const ALL_FALSE: Record<PermissionKey, boolean> = {
  canSellProducts: false,
  canAccessCashbox: false,
  canPerformMovements: false,
  canManageProducts: false,
  canManageStocktake: false,
  canViewRepairsAndRentals: false,
  canViewSuppliers: false,
  canViewHistory: false,
  canDeleteHistory: false,
  canViewReports: false,
  canViewDailyZReport: false,
  canViewCostPrices: false,
  canManageClientsAndDebts: false,
  canManageSettingsAndStaff: false,
  canManageSettings: false,
  canEditSalePaymentAndChannel: false,
};

export function getDefaultRolePermissions(role?: string): Record<PermissionKey, boolean> {
  const r = String(role || '').trim().toLowerCase();

  if (!r || r === 'owner' || r === 'admin' || r === 'direktor' || r === 'adminstrator') {
    return { ...ALL_TRUE };
  }

  if (r === 'manager' || r === 'baş menecer' || r === 'mağaza müdiri') {
    return {
      ...ALL_TRUE,
      canViewCostPrices: false,
      canDeleteHistory: false,
    };
  }

  if (r === 'baş kassir') {
    return {
      ...ALL_FALSE,
      canSellProducts: true,
      canAccessCashbox: true,
      canViewHistory: true,
      canViewReports: true,
      canViewDailyZReport: true,
      canViewRepairsAndRentals: true,
      canManageClientsAndDebts: true,
    };
  }

  if (r === 'cashier' || r === 'kassir' || r === 'kreditor') {
    return {
      ...ALL_FALSE,
      canSellProducts: true,
      canAccessCashbox: true,
      canViewRepairsAndRentals: true,
      canManageClientsAndDebts: true,
    };
  }

  if (r === 'storeman' || r === 'anbardar') {
    return {
      ...ALL_FALSE,
      canSellProducts: true,
      canPerformMovements: true,
      canManageProducts: true,
      canManageStocktake: true,
      canViewSuppliers: true,
      canViewHistory: true,
      canViewReports: true,
    };
  }

  if (r === 'master' || r === 'usta') {
    return {
      ...ALL_FALSE,
      canViewRepairsAndRentals: true,
    };
  }

  if (r === 'operator' || r === 'online media' || r === 'staff') {
    return {
      ...ALL_FALSE,
      canSellProducts: true,
      canAccessCashbox: true,
      canViewHistory: true,
      canViewRepairsAndRentals: true,
      canManageClientsAndDebts: true,
    };
  }

  return { ...ALL_FALSE, canSellProducts: true };
}

export function resolveMobileEffectivePermissions(
  currentStaff: StaffMember | 'owner' | null,
  rolePermissionsMap: RolePermissionsMap = {}
): StaffPermissions {
  if (!currentStaff) {
    return {
      ...ALL_FALSE,
      canViewSupplier: false,
      canViewStockStats: false,
      isOwnerOrAdmin: false,
      isManager: false,
      isStoreman: false,
      isCashier: false,
      isHeadCashier: false,
      isMaster: false,
    };
  }

  if (currentStaff === 'owner') {
    return {
      ...ALL_TRUE,
      canViewSupplier: true,
      canViewStockStats: true,
      isOwnerOrAdmin: true,
      isManager: false,
      isStoreman: false,
      isCashier: false,
      isHeadCashier: false,
      isMaster: false,
    };
  }

  const roleStr = String(currentStaff.role || '').trim();
  const roleLower = roleStr.toLowerCase();

  if (roleLower === 'owner' || roleLower === 'admin') {
    return {
      ...ALL_TRUE,
      canViewSupplier: true,
      canViewStockStats: true,
      isOwnerOrAdmin: true,
      isManager: false,
      isStoreman: false,
      isCashier: false,
      isHeadCashier: false,
      isMaster: false,
    };
  }

  const base = getDefaultRolePermissions(roleStr);
  const roleOverride = (rolePermissionsMap && rolePermissionsMap[roleStr]) || {};
  const fallbackStaffOverride =
    rolePermissionsMap?.__staffOverrides && currentStaff.id
      ? rolePermissionsMap.__staffOverrides[currentStaff.id]
      : null;
  const staffOverride =
    currentStaff.custom_permissions && typeof currentStaff.custom_permissions === 'object'
      ? currentStaff.custom_permissions
      : fallbackStaffOverride || {};

  const resolved: Record<PermissionKey, boolean> = { ...ALL_FALSE };
  for (const k of PERMISSION_KEYS) {
    if (staffOverride && typeof staffOverride[k] === 'boolean') {
      resolved[k] = staffOverride[k];
    } else if (roleOverride && typeof roleOverride[k] === 'boolean') {
      resolved[k] = roleOverride[k];
    } else {
      resolved[k] = Boolean(base[k]);
    }
  }

  const isManager =
    roleLower === 'manager' ||
    roleLower === 'baş menecer' ||
    roleLower === 'mağaza müdiri' ||
    roleLower === 'direktor';
  const isOwnerOrAdmin =
    isManager || roleLower === 'direktor' || roleLower === 'adminstrator';

  return {
    ...resolved,
    canViewSupplier: resolved.canViewSuppliers,
    canViewStockStats: isOwnerOrAdmin || resolved.canViewCostPrices || resolved.canViewReports,
    isOwnerOrAdmin,
    isManager,
    isStoreman: roleLower === 'storeman' || roleLower === 'anbardar',
    isCashier: roleLower === 'cashier' || roleLower === 'kassir' || roleLower === 'kreditor',
    isHeadCashier: roleLower === 'baş kassir',
    isMaster: roleLower === 'master' || roleLower === 'usta',
  };
}

export async function fetchMobileRolePermissionsMap(
  userId: string,
  profileObj: any = null
): Promise<RolePermissionsMap> {
  if (profileObj?.role_permissions && typeof profileObj.role_permissions === 'object') {
    if (Object.keys(profileObj.role_permissions).length > 0) {
      return profileObj.role_permissions;
    }
  }

  if (!userId) return {};

  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('role_permissions')
      .eq('id', userId)
      .maybeSingle();

    if (!error && data?.role_permissions && typeof data.role_permissions === 'object') {
      if (Object.keys(data.role_permissions).length > 0) {
        return data.role_permissions;
      }
    }
  } catch (e) {
    // ignore missing column
  }

  try {
    const { data: fbRows } = await supabase
      .from('business_expenses')
      .select('id, description')
      .eq('user_id', userId)
      .eq('category', PERM_CONFIG_FALLBACK_CATEGORY)
      .order('created_at', { ascending: false })
      .limit(1);

    if (fbRows && fbRows.length > 0 && fbRows[0].description) {
      const parsed = JSON.parse(fbRows[0].description);
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    }
  } catch (fbErr) {
    console.warn('Mobile fetchMobileRolePermissionsMap fallback warning:', fbErr);
  }

  return {};
}
