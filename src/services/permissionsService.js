/**
 * permissionsService.js
 * Unified Role & Individual Staff Permissions for Merkez CRM (Web & Mobile).
 * Supports role-level defaults + role overrides (profiles.role_permissions)
 * + per-staff individual overrides (staff.custom_permissions),
 * with transparent fallback to `business_expenses` sentinel row if SQL columns aren't migrated yet.
 */

export const PERM_CONFIG_FALLBACK_CATEGORY = '__ROLE_PERM_CONFIG__';

export const PERMISSION_DEFINITIONS = [
  {
    key: 'canSellProducts',
    group: 'sales',
    az: 'Məhsul satışı (Məhsul Sat / Mobil Kassa)',
    ru: 'Продажа товаров (Продать товар / Мобильная касса)',
    en: 'Sell products (POS & Warehouse Sell)'
  },
  {
    key: 'canAccessCashbox',
    group: 'sales',
    az: 'Kassa xərcləri, Səhər açılış qalığı və Kredit kalkulyatoru',
    ru: 'Касса, утренний остаток и кредитный калькулятор',
    en: 'Cashbox expenses, opening balance & credit calculator'
  },
  {
    key: 'canPerformMovements',
    group: 'warehouse',
    az: 'Anbar əməliyyatları (Qəbul, Silinmə, Yerdəyişmə)',
    ru: 'Складские операции (Приёмка, Списание, Перемещение)',
    en: 'Stock movements (Receive, Dispatch, Transfer)'
  },
  {
    key: 'canManageProducts',
    group: 'warehouse',
    az: 'Məhsul əlavə etmək, redaktə etmək və silmək',
    ru: 'Добавлять, редактировать и удалять товары',
    en: 'Add, edit & delete products'
  },
  {
    key: 'canManageStocktake',
    group: 'warehouse',
    az: 'İnventarlaşdırma bölməsi',
    ru: 'Раздел инвентаризации',
    en: 'Stocktake access'
  },
  {
    key: 'canViewRepairsAndRentals',
    group: 'operations',
    az: 'Təmir və İcarə bölmələri (İcarəyə ver / Təmir)',
    ru: 'Разделы Ремонт и Аренда (В аренду / Ремонт)',
    en: 'Repairs & Rentals access'
  },
  {
    key: 'canViewSuppliers',
    group: 'warehouse',
    az: 'Tədarükçülər bölməsi və tədarükçü adları',
    ru: 'Раздел Поставщики и имена поставщиков',
    en: 'View suppliers'
  },
  {
    key: 'canViewHistory',
    group: 'audit',
    az: 'Tarixçəni görmək (Satışlar, Qəbullar, Silinmələr)',
    ru: 'Просмотр истории (Продажи, Приёмки, Списания)',
    en: 'View history'
  },
  {
    key: 'canEditSalePaymentAndChannel',
    group: 'audit',
    az: 'Satışdan sonra ödəniş növünü və satış kanalını dəyişmək',
    ru: 'Изменять тип оплаты и канал продаж после продажи',
    en: 'Edit payment method & sales channel after sale'
  },
  {
    key: 'canDeleteHistory',
    group: 'audit',
    az: 'Tarixçədən satış və ya əməliyyat silmək',
    ru: 'Удалять продажи и операции из истории',
    en: 'Delete history records'
  },
  {
    key: 'canViewReports',
    group: 'finance',
    az: 'Hesabatlar qrafikləri (Ümumi analitika)',
    ru: 'Отчёты и графики (Общая аналитика)',
    en: 'Analytics reports & charts'
  },
  {
    key: 'canViewDailyZReport',
    group: 'finance',
    az: 'Gün Sonu Satış Hesabatı (Z-Hesabat)',
    ru: 'Z-отчёт за день (Gün Sonu Satış Hesabatı)',
    en: 'Daily Sales Report (Z-Report)'
  },
  {
    key: 'canViewCostPrices',
    group: 'finance',
    az: 'Maya dəyəri, Zavod qiyməti və Xalis mənfəəti görmək',
    ru: 'Видеть себестоимость, заводскую цену и прибыль',
    en: 'View cost, factory price & profit'
  },
  {
    key: 'canManageClientsAndDebts',
    group: 'operations',
    az: 'Müştərilər və Nisyə Kitabçası',
    ru: 'Клиенты и Книга долгов',
    en: 'Clients & Debt book access'
  },
  {
    key: 'canManageSettingsAndStaff',
    group: 'admin',
    az: 'Heyət və rolları idarə etmək',
    ru: 'Управление персоналом и ролями',
    en: 'Manage staff & roles'
  },
  {
    key: 'canManageSettings',
    group: 'admin',
    az: 'Parametrlər bölməsinə giriş',
    ru: 'Доступ к разделу Настройки (Parametrlər)',
    en: 'Access Settings page'
  }
];

export const CONFIGURABLE_ROLES = [
  { role: 'Manager', az: 'Menecer', ru: 'Менеджер' },
  { role: 'Mağaza müdiri', az: 'Mağaza müdiri', ru: 'Управляющий магазином' },
  { role: 'Baş menecer', az: 'Baş menecer', ru: 'Главный менеджер' },
  { role: 'Direktor', az: 'Direktor', ru: 'Директор' },
  { role: 'Adminstrator', az: 'Adminstrator', ru: 'Администратор' },
  { role: 'Baş Kassir', az: 'Baş Kassir', ru: 'Главный кассир' },
  { role: 'Cashier', az: 'Kassir', ru: 'Кассир' },
  { role: 'Kreditor', az: 'Kreditor', ru: 'Кредитор' },
  { role: 'Storeman', az: 'Anbardar', ru: 'Кладовщик' },
  { role: 'Operator', az: 'Operator', ru: 'Оператор' },
  { role: 'Online Media', az: 'Online Media', ru: 'Онлайн медиа' },
  { role: 'Master', az: 'Usta', ru: 'Мастер' },
  { role: 'Staff', az: 'İşçi', ru: 'Сотрудник' }
];

const ALL_TRUE_PERMS = PERMISSION_DEFINITIONS.reduce((acc, p) => {
  acc[p.key] = true;
  return acc;
}, {});

const ALL_FALSE_PERMS = PERMISSION_DEFINITIONS.reduce((acc, p) => {
  acc[p.key] = false;
  return acc;
}, {});

export function getDefaultRolePermissions(role) {
  const r = String(role || '').trim().toLowerCase();

  if (!r || r === 'owner' || r === 'admin') {
    return { ...ALL_TRUE_PERMS };
  }

  if (r === 'direktor' || r === 'adminstrator') {
    return { ...ALL_TRUE_PERMS };
  }

  if (r === 'manager' || r === 'baş menecer' || r === 'mağaza müdiri') {
    return {
      ...ALL_TRUE_PERMS,
      canViewCostPrices: false,
      canDeleteHistory: false,
      canEditSalePaymentAndChannel: false
    };
  }

  if (r === 'baş kassir') {
    return {
      ...ALL_FALSE_PERMS,
      canSellProducts: true,
      canAccessCashbox: true,
      canViewHistory: true,
      canViewReports: true,
      canViewDailyZReport: true,
      canViewRepairsAndRentals: true,
      canManageClientsAndDebts: true
    };
  }

  if (r === 'cashier' || r === 'kassir' || r === 'kreditor') {
    return {
      ...ALL_FALSE_PERMS,
      canSellProducts: true,
      canAccessCashbox: true,
      canViewRepairsAndRentals: true,
      canManageClientsAndDebts: true
    };
  }

  if (r === 'storeman' || r === 'anbardar') {
    return {
      ...ALL_FALSE_PERMS,
      canSellProducts: true,
      canPerformMovements: true,
      canManageProducts: true,
      canManageStocktake: true,
      canViewSuppliers: true,
      canViewHistory: true,
      canViewReports: true
    };
  }

  if (r === 'master' || r === 'usta') {
    return {
      ...ALL_FALSE_PERMS,
      canViewRepairsAndRentals: true
    };
  }

  if (r === 'operator' || r === 'online media' || r === 'staff') {
    return {
      ...ALL_FALSE_PERMS,
      canSellProducts: true,
      canAccessCashbox: true,
      canViewHistory: true,
      canViewRepairsAndRentals: true,
      canManageClientsAndDebts: true
    };
  }

  return { ...ALL_FALSE_PERMS, canSellProducts: true };
}

export function resolveEffectivePermissions(currentStaff, rolePermissionsMap = {}) {
  const roleStr = String(currentStaff?.role || '').trim();
  const roleLower = roleStr.toLowerCase();

  const isOwnerSession = !currentStaff || currentStaff === 'owner' || roleLower === 'owner';
  const isOwnerOrAdminRole = isOwnerSession || roleLower === 'admin' || roleLower === 'direktor' || roleLower === 'adminstrator';

  if (isOwnerSession || roleLower === 'admin') {
    return {
      ...ALL_TRUE_PERMS,
      isOwner: isOwnerSession,
      isOwnerOrAdmin: true,
      isManager: roleLower === 'manager',
      isStoreman: false,
      isCashier: false,
      isHeadCashier: false,
      isMaster: false
    };
  }

  const base = getDefaultRolePermissions(roleStr);
  const roleOverride = (rolePermissionsMap && rolePermissionsMap[roleStr]) || {};
  const fallbackStaffOverride = (rolePermissionsMap?.__staffOverrides && currentStaff?.id)
    ? rolePermissionsMap.__staffOverrides[currentStaff.id]
    : null;
  const staffOverride = (currentStaff?.custom_permissions && typeof currentStaff.custom_permissions === 'object')
    ? currentStaff.custom_permissions
    : (fallbackStaffOverride || {});

  const resolved = {};
  for (const def of PERMISSION_DEFINITIONS) {
    const k = def.key;
    if (staffOverride && typeof staffOverride[k] === 'boolean') {
      resolved[k] = staffOverride[k];
    } else if (roleOverride && typeof roleOverride[k] === 'boolean') {
      resolved[k] = roleOverride[k];
    } else {
      resolved[k] = Boolean(base[k]);
    }
  }

  return {
    ...resolved,
    isOwner: false,
    isOwnerOrAdmin: isOwnerOrAdminRole || roleLower === 'manager' || roleLower === 'baş menecer' || roleLower === 'mağaza müdiri',
    isManager: roleLower === 'manager' || roleLower === 'baş menecer' || roleLower === 'mağaza müdiri' || roleLower === 'direktor',
    isStoreman: roleLower === 'storeman',
    isCashier: roleLower === 'cashier' || roleLower === 'kreditor',
    isHeadCashier: roleLower === 'baş kassir',
    isMaster: roleLower === 'master'
  };
}

const isMissingColumnError = (err) => {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    msg.includes('column') ||
    msg.includes('schema cache')
  );
};

export async function fetchRolePermissionsMap(supabase, userId, profileObj = null) {
  if (profileObj?.role_permissions && typeof profileObj.role_permissions === 'object') {
    if (Object.keys(profileObj.role_permissions).length > 0) {
      return profileObj.role_permissions;
    }
  }

  if (!supabase || !userId) return {};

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

  // Fallback sentinel inside business_expenses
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
    console.warn('fetchRolePermissionsMap fallback warning:', fbErr);
  }

  return {};
}

export async function saveRolePermissionsMap(supabase, userId, nextMap) {
  if (!supabase || !userId) throw new Error('User session required');

  let payloadToSave = nextMap && typeof nextMap === 'object' ? { ...nextMap } : {};
  try {
    const { data: existingProf } = await supabase
      .from('profiles')
      .select('role_permissions')
      .eq('id', userId)
      .maybeSingle();
    const existingRp = existingProf?.role_permissions;
    if (existingRp && typeof existingRp === 'object') {
      if (existingRp.__warehouse_auto_send && !payloadToSave.__warehouse_auto_send) {
        payloadToSave.__warehouse_auto_send = existingRp.__warehouse_auto_send;
      }
      if (existingRp.__staffOverrides && !payloadToSave.__staffOverrides) {
        payloadToSave.__staffOverrides = existingRp.__staffOverrides;
      }
    }
  } catch (preserveErr) {
    // Non-fatal
  }

  const { error } = await supabase
    .from('profiles')
    .update({ role_permissions: payloadToSave })
    .eq('id', userId);

  if (!error) {
    return payloadToSave;
  }

  if (!isMissingColumnError(error)) {
    throw error;
  }

  // Fallback sentinel in business_expenses
  const jsonStr = JSON.stringify(nextMap);
  const { data: existing } = await supabase
    .from('business_expenses')
    .select('id')
    .eq('user_id', userId)
    .eq('category', PERM_CONFIG_FALLBACK_CATEGORY)
    .limit(1)
    .maybeSingle();

  if (existing?.id) {
    const { error: updErr } = await supabase
      .from('business_expenses')
      .update({ description: jsonStr })
      .eq('id', existing.id);
    if (updErr) throw updErr;
  } else {
    const { error: insErr } = await supabase
      .from('business_expenses')
      .insert([{
        user_id: userId,
        category: PERM_CONFIG_FALLBACK_CATEGORY,
        description: jsonStr,
        amount: 0,
        expense_date: '2026-01-01'
      }]);
    if (insErr) throw insErr;
  }

  return nextMap;
}

export async function saveStaffCustomPermissions(supabase, userId, staffId, customPermissionsOrNull, currentRolePermMap = {}) {
  if (!supabase || !userId || !staffId) throw new Error('Staff ID required');

  const cleanObj = (customPermissionsOrNull && Object.keys(customPermissionsOrNull).length > 0)
    ? customPermissionsOrNull
    : null;

  const { error } = await supabase
    .from('staff')
    .update({ custom_permissions: cleanObj })
    .eq('id', staffId);

  if (!error) {
    return { usedFallback: false, custom_permissions: cleanObj, rolePermissionsMap: currentRolePermMap };
  }

  if (!isMissingColumnError(error)) {
    throw error;
  }

  // Fallback: save inside rolePermissionsMap.__staffOverrides[staffId]
  const nextMap = {
    ...(currentRolePermMap || {}),
    __staffOverrides: {
      ...((currentRolePermMap && currentRolePermMap.__staffOverrides) || {})
    }
  };
  if (cleanObj) {
    nextMap.__staffOverrides[staffId] = cleanObj;
  } else {
    delete nextMap.__staffOverrides[staffId];
  }
  await saveRolePermissionsMap(supabase, userId, nextMap);
  return { usedFallback: true, custom_permissions: cleanObj, rolePermissionsMap: nextMap };
}
