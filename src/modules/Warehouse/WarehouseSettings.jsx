import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Save, Settings2, DollarSign, Scale, BellRing, Barcode, Plus, Trash2, Pencil, Check, X, Shield, Lock, KeyRound, Eye, EyeOff, Upload, FileSpreadsheet, Send, Printer, HardDrive, Download, RefreshCw, Copy } from 'lucide-react';
import Dropdown from '../../components/Common/Dropdown';
import { toast } from 'react-hot-toast';
import { supabase } from '../../supabaseClient';
import Papa from 'papaparse';
import { useUser } from '../../core/UserContext';
import {
  isCentralWarehouseName,
  resolveWarehouseAutoSend,
  persistWarehouseAutoSendToProfile,
} from '../../services/printJobService';
import {
  getLocalBackupStats,
  syncAllTablesToLocalBackup,
  exportFullBackupFile
} from '../../services/warehouseLocalBackup';
import CreditBanksManager from './CreditBanksManager';

const WarehouseSettings = ({ onOpenImport }) => {
  const { t, i18n } = useTranslation();
  const { profile, refreshProfile, currentStaff } = useUser();
  const canIncludeCosts = !currentStaff || currentStaff?.role === 'Admin' || currentStaff?.role?.toLowerCase() === 'admin' || currentStaff?.role?.toLowerCase() === 'owner';
  const [exporting, setExporting] = useState(false);
  const [backupStats, setBackupStats] = useState(null);
  const [syncingBackup, setSyncingBackup] = useState(false);
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [adminPin, setAdminPin] = useState(profile?.admin_pin || '');
  const [showAdminPin, setShowAdminPin] = useState(false);
  const [savingPin, setSavingPin] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [settings, setSettings] = useState({
    currency: 'AZN',
    defaultUnit: 'pcs',
    availableUnits: ['pcs', 'kg', 'liter', 'g', 'ml', 'pack', 'bottle', 'm', 'm2'],
    customUnits: [],
    lowStockThreshold: '10',
    autoGenerateBarcode: false,
    barcodePrefix: ''
  });
  const [warehouses, setWarehouses] = useState([]);
  const [loadingWarehouses, setLoadingWarehouses] = useState(false);
  const [showAddWarehouse, setShowAddWarehouse] = useState(false);
  const [newWarehouse, setNewWarehouse] = useState({ name: '', address: '' });
  const [editingWarehouseId, setEditingWarehouseId] = useState(null);
  const [copyingWarehouseId, setCopyingWarehouseId] = useState(null);
  const [copySourceWarehouseId, setCopySourceWarehouseId] = useState('');
  const [copyQuantity, setCopyQuantity] = useState('10000');
  const [copyProgress, setCopyProgress] = useState(null); // null | { done, total }
  const [showAddCustomUnit, setShowAddCustomUnit] = useState(false);
  const [customUnitName, setCustomUnitName] = useState('');
  const [defaultStickerSize, setDefaultStickerSize] = useState(() => {
    try {
      const saved = localStorage.getItem('merkez_sticker_label_config_v2');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.presetId) return parsed.presetId;
      }
    } catch {}
    return '40x20';
  });

  const handleStickerSizeChange = (val) => {
    setDefaultStickerSize(val);
    try {
      let cfg = {};
      const saved = localStorage.getItem('merkez_sticker_label_config_v2');
      if (saved) cfg = JSON.parse(saved);
      cfg.presetId = val;
      localStorage.setItem('merkez_sticker_label_config_v2', JSON.stringify(cfg));
      toast.success(
        i18n.language === 'az'
          ? 'Termo-etiket ölçüsü yadda saxlanıldı'
          : 'Размер термоэтикеток сохранён'
      );
    } catch {}
  };

  useEffect(() => {
    if (profile?.admin_pin !== undefined) {
      setAdminPin(profile.admin_pin || '');
    }
  }, [profile?.admin_pin]);

  const refreshLocalBackupStats = async () => {
    if (!profile?.id) return;
    const stats = await getLocalBackupStats(profile.id);
    setBackupStats(stats);
  };

  useEffect(() => {
    refreshLocalBackupStats();
  }, [profile?.id]);

  const handleManualLocalBackup = async () => {
    if (!profile?.id) return;
    setSyncingBackup(true);
    try {
      const stats = await syncAllTablesToLocalBackup({
        supabase,
        userId: profile.id,
        canIncludeCosts
      });
      setBackupStats(stats);
      toast.success(
        i18n.language === 'az'
          ? `Yerli ehtiyat nüsxəsi yeniləndi (${stats.totalRecords} qeyd)`
          : `Локальный бэкап обновлён (${stats.totalRecords} записей)`
      );
    } catch (err) {
      toast.error(err?.message || 'Xəta baş verdi');
    } finally {
      setSyncingBackup(false);
    }
  };

  const handleDownloadFullBackup = async () => {
    if (!profile?.id) return;
    setDownloadingBackup(true);
    try {
      const res = await exportFullBackupFile({
        userId: profile.id,
        profileName: profile?.full_name || profile?.email || '',
        supabase,
        syncFirst: true,
        canIncludeCosts
      });
      await refreshLocalBackupStats();
      toast.success(
        i18n.language === 'az'
          ? `Tam ehtiyat faylı yükləndi (${res.totalRecords} qeyd)`
          : `Полный бэкап скачан (${res.totalRecords} записей)`
      );
    } catch (err) {
      toast.error(err?.message || 'Xəta baş verdi');
    } finally {
      setDownloadingBackup(false);
    }
  };

  const handleSavePin = async () => {
    if (!profile?.id) return;
    const cleanPin = adminPin.trim();
    if (cleanPin.length !== 4 || !/^\d{4}$/.test(cleanPin)) {
      toast.error(
        i18n.language === 'az' 
          ? 'İdarəçi PIN-kodu 4 rəqəmdən ibarət olmalıdır' 
          : i18n.language === 'ru' 
          ? 'PIN-код администратора должен состоять ровно из 4 цифр' 
          : 'Administrator PIN must be exactly 4 digits'
      );
      return;
    }

    setSavingPin(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ admin_pin: cleanPin })
        .eq('id', profile.id);

      if (error) throw error;

      if (refreshProfile) {
        await refreshProfile();
      }

      toast.success(
        i18n.language === 'az' 
          ? 'İdarəçi PIN-kodu uğurla yeniləndi' 
          : i18n.language === 'ru' 
          ? 'PIN-код администратора успешно сохранен' 
          : 'Administrator PIN updated successfully'
      );
    } catch (err) {
      console.error('Error updating admin PIN:', err);
      toast.error(err.message || 'Error updating PIN');
    } finally {
      setSavingPin(false);
    }
  };

  const handleUpdatePassword = async (e) => {
    if (e) e.preventDefault();
    if (!newPassword) {
      toast.error(
        i18n.language === 'az' 
          ? 'Yeni şifrəni daxil edin' 
          : i18n.language === 'ru' 
          ? 'Введите новый пароль' 
          : 'Please enter a new password'
      );
      return;
    }
    if (newPassword.length < 6) {
      toast.error(
        i18n.language === 'az' 
          ? 'Şifrə ən azı 6 simvoldan ibarət olmalıdır' 
          : i18n.language === 'ru' 
          ? 'Пароль должен содержать минимум 6 символов' 
          : 'Password must be at least 6 characters'
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error(
        i18n.language === 'az' 
          ? 'Şifrələr uyğun gəlmir' 
          : i18n.language === 'ru' 
          ? 'Пароли не совпадают' 
          : 'Passwords do not match'
      );
      return;
    }

    setSavingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword
      });

      if (error) throw error;

      setNewPassword('');
      setConfirmPassword('');
      toast.success(
        i18n.language === 'az' 
          ? 'Hesab şifrəsi uğurla dəyişdirildi' 
          : i18n.language === 'ru' 
          ? 'Пароль учетной записи успешно изменен' 
          : 'Account password changed successfully'
      );
    } catch (err) {
      console.error('Error updating password:', err);
      toast.error(err.message || 'Error updating password');
    } finally {
      setSavingPassword(false);
    }
  };

  useEffect(() => {
    const savedSettings = localStorage.getItem('merkez_warehouse_settings');
    if (savedSettings) {
      try {
        setSettings(prev => ({ ...prev, ...JSON.parse(savedSettings) }));
      } catch (e) {
        console.error('Failed to parse warehouse settings');
      }
    }
    setLoaded(true);
    fetchWarehouses();
  }, []);

  const fetchWarehouses = async () => {
    if (!profile?.id) return;
    setLoadingWarehouses(true);
    const [{ data }, { data: profData }] = await Promise.all([
      supabase
        .from('warehouses')
        .select('*')
        .eq('user_id', profile.id)
        .order('created_at', { ascending: true }),
      supabase
        .from('profiles')
        .select('role_permissions')
        .eq('id', profile.id)
        .maybeSingle(),
    ]);
    if (data) {
      const rolePerms = profData?.role_permissions || profile?.role_permissions || null;
      const autoSendMap = rolePerms?.__warehouse_auto_send || {};

      const enriched = data.map(w => {
        const resolved = resolveWarehouseAutoSend(w, rolePerms, w.id);
        return { ...w, auto_send_order: resolved };
      });
      setWarehouses(enriched);

      // One-time auto-heal: if this browser already toggled a branch OFF locally (in localStorage),
      // push that false flag up to Supabase profiles.role_permissions so all other PCs/phones obey it too.
      for (const w of data) {
        if (!isCentralWarehouseName(w.name) && typeof autoSendMap[w.id] !== 'boolean' && typeof w.auto_send_order !== 'boolean') {
          try {
            const cached = localStorage.getItem(`merkez_auto_send_order_${w.id}`);
            if (cached === 'false') {
              persistWarehouseAutoSendToProfile(profile.id, w.id, false).then(() => {
                if (refreshProfile) refreshProfile();
              });
            }
          } catch (e) {}
        }
      }
    }
    setLoadingWarehouses(false);
  };

  const addWarehouse = async () => {
    if (!newWarehouse.name || !profile?.id) return;
    const autoSendVal = newWarehouse.auto_send_order !== false;
    const { data, error } = await supabase
      .from('warehouses')
      .insert({ 
        name: newWarehouse.name, 
        address: newWarehouse.address,
        user_id: profile.id,
        is_default: warehouses.length === 0,
        auto_send_order: autoSendVal
      })
      .select()
      .single();

    if (error) {
      // Fallback if column does not exist yet
      const fallbackInsert = await supabase
        .from('warehouses')
        .insert({ 
          name: newWarehouse.name, 
          address: newWarehouse.address,
          user_id: profile.id,
          is_default: warehouses.length === 0
        })
        .select()
        .single();
      if (fallbackInsert.error) {
        toast.error(fallbackInsert.error.message);
        return;
      }
      try {
        localStorage.setItem(`merkez_auto_send_order_${fallbackInsert.data.id}`, String(autoSendVal));
      } catch (e) {}
      await persistWarehouseAutoSendToProfile(profile.id, fallbackInsert.data.id, autoSendVal);
      if (refreshProfile) await refreshProfile();
      setWarehouses([...warehouses, { ...fallbackInsert.data, auto_send_order: autoSendVal }]);
      setNewWarehouse({ name: '', address: '', auto_send_order: true });
      setShowAddWarehouse(false);
      toast.success(t('common.success'));
    } else {
      try {
        localStorage.setItem(`merkez_auto_send_order_${data.id}`, String(autoSendVal));
      } catch (e) {}
      await persistWarehouseAutoSendToProfile(profile.id, data.id, autoSendVal);
      if (refreshProfile) await refreshProfile();
      setWarehouses([...warehouses, { ...data, auto_send_order: autoSendVal }]);
      setNewWarehouse({ name: '', address: '', auto_send_order: true });
      setShowAddWarehouse(false);
      toast.success(t('common.success'));
    }
  };

  const deleteWarehouse = async (id) => {
    if (warehouses.length <= 1) {
      toast.error(t('warehouse.cannotDeleteOnlyWarehouse') || 'Нельзя удалить единственный склад');
      return;
    }
    const { error } = await supabase.from('warehouses').delete().eq('id', id);
    if (error) {
      toast.error(error.message);
    } else {
      setWarehouses(warehouses.filter(w => w.id !== id));
      toast.success(t('common.success'));
    }
  };

  const updateWarehouse = async (id, updates) => {
    const { auto_send_order, ...dbUpdates } = updates || {};
    try {
      if (auto_send_order !== undefined) {
        localStorage.setItem(`merkez_auto_send_order_${id}`, String(auto_send_order));
      }
    } catch (e) {}

    let dbError = null;
    if (Object.keys(dbUpdates).length > 0) {
      const { error } = await supabase.from('warehouses').update(dbUpdates).eq('id', id);
      if (error) dbError = error;
    }

    if (auto_send_order !== undefined) {
      // Best-effort column update (ignored if column doesn't exist), plus reliable profile sync
      await supabase.from('warehouses').update({ auto_send_order }).eq('id', id).then(() => {}, () => {});
      if (profile?.id) {
        const syncedToProfile = await persistWarehouseAutoSendToProfile(profile.id, id, auto_send_order !== false);
        if (syncedToProfile && refreshProfile) {
          await refreshProfile();
        }
      }
    }

    if (dbError) {
      toast.error(dbError.message || 'Не удалось обновить филиал');
      return;
    }
    setWarehouses(warehouses.map(w => w.id === id ? { ...w, ...updates } : w));
    setEditingWarehouseId(null);
    toast.success(t('common.success'));
  };

  const handleCopyProductsToWarehouse = async (targetWhId) => {
    if (!copySourceWarehouseId || copySourceWarehouseId === targetWhId) {
      toast.error(i18n.language === 'az' ? 'Mənbə filialı seçin' : 'Выберите исходный филиал');
      return;
    }
    const qty = Math.max(0, Number(copyQuantity) || 0);
    setCopyProgress({ done: 0, total: 0 });
    try {
      // 1. Fetch all active products from source warehouse (paginated)
      const sourceProducts = [];
      let from = 0;
      const step = 1000;
      while (true) {
        const { data, error } = await supabase
          .from('products')
          .select('*')
          .eq('user_id', profile.id)
          .eq('warehouse_id', copySourceWarehouseId)
          .eq('is_deleted', false)
          .range(from, from + step - 1);
        if (error) throw error;
        if (data && data.length > 0) {
          sourceProducts.push(...data);
          if (data.length < step) break;
          from += step;
        } else {
          break;
        }
      }

      if (sourceProducts.length === 0) {
        toast.error(i18n.language === 'az' ? 'Mənbə filialda məhsul tapılmadı' : 'В исходном филиале нет товаров');
        setCopyProgress(null);
        return;
      }

      // 2. Fetch existing products in target warehouse to prevent duplicates
      const existingBarcodes = new Set();
      const existingNames = new Set();
      let tFrom = 0;
      while (true) {
        const { data, error } = await supabase
          .from('products')
          .select('barcode, name')
          .eq('user_id', profile.id)
          .eq('warehouse_id', targetWhId)
          .eq('is_deleted', false)
          .range(tFrom, tFrom + step - 1);
        if (error) throw error;
        if (data && data.length > 0) {
          for (const row of data) {
            if (row.barcode) existingBarcodes.add(String(row.barcode).trim().toLowerCase());
            if (row.name) existingNames.add(String(row.name).trim().toLowerCase());
          }
          if (data.length < step) break;
          tFrom += step;
        } else {
          break;
        }
      }

      const toInsert = [];
      for (const p of sourceProducts) {
        const bc = String(p.barcode || '').trim().toLowerCase();
        const nm = String(p.name || '').trim().toLowerCase();
        if ((bc && existingBarcodes.has(bc)) || (!bc && nm && existingNames.has(nm))) {
          continue;
        }
        const { id, created_at, updated_at, ...rest } = p;
        toInsert.push({
          ...rest,
          warehouse_id: targetWhId,
          stock_quantity: qty,
          is_deleted: false,
        });
      }

      if (toInsert.length === 0) {
        toast.success(i18n.language === 'az' ? 'Bütün məhsullar artıq bu filialda mövcuddur' : 'Все товары уже есть в этом филиале');
        setCopyProgress(null);
        setCopyingWarehouseId(null);
        return;
      }

      setCopyProgress({ done: 0, total: toInsert.length });
      const batchSize = 200;
      let inserted = 0;
      for (let i = 0; i < toInsert.length; i += batchSize) {
        const chunk = toInsert.slice(i, i + batchSize);
        const { error } = await supabase.from('products').insert(chunk);
        if (error) throw error;
        inserted += chunk.length;
        setCopyProgress({ done: inserted, total: toInsert.length });
      }

      toast.success(
        i18n.language === 'az'
          ? `${inserted} məhsul (${qty} ədəd) əlavə edildi!`
          : `Добавлено ${inserted} товаров (по ${qty} шт.)!`
      );
      setCopyingWarehouseId(null);
    } catch (err) {
      console.error('Copy products error:', err);
      toast.error(err?.message || 'Error');
    } finally {
      setCopyProgress(null);
    }
  };

  const toggleAutoSendOrder = async (id, currentVal) => {
    const nextVal = currentVal === false ? true : false;
    await updateWarehouse(id, { auto_send_order: nextVal });
  };

  const setAsDefault = async (id) => {
    // 1. Reset all
    await supabase.from('warehouses').update({ is_default: false }).eq('user_id', profile.id);
    // 2. Set new default
    await supabase.from('warehouses').update({ is_default: true }).eq('id', id);
    fetchWarehouses();
    toast.success(t('common.success'));
  };

  useEffect(() => {
    if (loaded) {
      localStorage.setItem('merkez_warehouse_settings', JSON.stringify(settings));
    }
  }, [settings, loaded]);

  const exportBarcodes = async () => {
    if (!profile) return;
    setExporting(true);
    try {
      const { data, error } = await supabase
        .from('products')
        .select('name, barcode, price')
        .eq('user_id', profile.id)
        .eq('is_deleted', false)
        .not('barcode', 'is', null)
        .neq('barcode', '');

      if (error) throw error;

      if (!data || data.length === 0) {
        toast.error(t('common.noData') || 'Нет данных для экспорта');
        setExporting(false);
        return;
      }

      // Convert to CSV
      const csv = Papa.unparse(data.map(p => ({
        'Товар / Product': p.name,
        'Штрихкод / Barcode': p.barcode,
        'Цена / Price': p.price
      })));

      // Trigger download
      const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.setAttribute('download', `barcodes_export_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      toast.success(t('common.success') || 'Экспорт завершен');
    } catch (err) {
      console.error(err);
      toast.error(t('common.error') || 'Ошибка экспорта');
    } finally {
      setExporting(false);
    }
  };

  const currencies = [
    { value: 'AZN', label: 'AZN (₼)' },
    { value: 'USD', label: 'USD ($)' },
    { value: 'EUR', label: 'EUR (€)' },
    { value: 'RUB', label: 'RUB (₽)' }
  ];

  const defaultUnits = [
    { value: 'pcs', label: t('restaurant.pcs') || 'Штуки (шт)' },
    { value: 'kg', label: t('restaurant.kg') || 'Килограммы (кг)' },
    { value: 'g', label: t('restaurant.g') || 'Граммы (г)' },
    { value: 'liter', label: t('restaurant.liter') || 'Литры (л)' },
    { value: 'ml', label: t('restaurant.ml') || 'Миллилитры (мл)' },
    { value: 'm', label: t('restaurant.m') || 'Метры (м)' },
    { value: 'm2', label: t('restaurant.m2') || 'Кв. метры (м²)' },
    { value: 'pack', label: t('restaurant.pack') || 'Упаковка (уп)' },
    { value: 'bottle', label: t('restaurant.bottle') || 'Бутылка (бут)' }
  ];

  const handleAddCustomUnit = () => {
    const trimmed = customUnitName.trim();
    if (!trimmed) return;

    const value = trimmed.toLowerCase();
    const exists = [...defaultUnits, ...(settings.customUnits || [])].some(u => u.value === value);
    if (exists) {
      toast.error(t('warehouse.unitExists') || 'Такая единица уже существует');
      return;
    }

    const newCustomUnit = { value, label: trimmed };
    setSettings(prev => ({
      ...prev,
      customUnits: [...(prev.customUnits || []), newCustomUnit],
      availableUnits: [...(prev.availableUnits || []), value]
    }));
    setCustomUnitName('');
    setShowAddCustomUnit(false);
    toast.success(t('common.success'));
  };

  const units = [
    ...defaultUnits,
    ...(settings.customUnits || [])
  ];

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-8 w-full flex-1 overflow-y-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-10 pb-6 border-b border-gray-100">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-lg bg-gray-50 flex items-center justify-center border border-gray-100 shrink-0">
            <Settings2 className="w-6 h-6 text-gray-600" />
          </div>
          <div>
            <h2 className="text-2xl font-black text-gray-900 tracking-tight">{t('common.settings') || 'Настройки'}</h2>
            <p className="text-sm text-gray-500 font-medium">{t('warehouse.settingsDesc') || 'Настройка параметров складского учета'}</p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto">
          <button 
            type="button"
            onClick={onOpenImport}
            className="bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 hover:border-emerald-300 px-4 py-2.5 rounded-lg text-sm font-bold transition-all flex items-center justify-center gap-2 shadow-sm w-full sm:w-auto active:scale-95"
            title={i18n.language === 'az' ? 'Məhsulları Excel/CSV faylı ilə bazaya yükləyin' : 'Импорт товаров через Excel/CSV'}
          >
            <Upload className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{i18n.language === 'az' ? 'İmport (Excel / CSV)' : i18n.language === 'ru' ? 'Импорт (Excel / CSV)' : 'Import (Excel / CSV)'}</span>
          </button>

          <button 
            type="button"
            onClick={exportBarcodes}
            disabled={exporting}
            className="bg-white border border-gray-200 text-gray-700 px-4 py-2.5 rounded-lg text-sm font-bold hover:border-merkez-blue hover:text-merkez-blue transition-all flex items-center justify-center gap-2 shadow-sm w-full sm:w-auto"
          >
            {exporting ? (
              <div className="w-4 h-4 border-2 border-gray-300 border-t-merkez-blue rounded-full animate-spin" />
            ) : (
              <Barcode className="w-4 h-4 shrink-0" />
            )}
            {t('warehouse.exportBarcodes') || 'Export CSV'}
          </button>
          
          <button 
            type="button"
            onClick={() => {
              localStorage.setItem('merkez_warehouse_settings', JSON.stringify(settings));
              toast.success(t('common.success'));
            }}
            className="bg-gray-900 text-white px-6 py-2.5 rounded-lg text-sm font-bold hover:bg-black transition-all flex items-center justify-center gap-2 shadow-lg shadow-black/10 w-full sm:w-auto"
          >
            <Save className="w-4 h-4 shrink-0" />
            {t('common.save') || 'Save'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
        {/* Left Column: Core Settings */}
        <div className="space-y-10">
          <div className="space-y-6">
            <h3 className="text-xs font-black text-gray-400 uppercase tracking-[0.2em]">{t('warehouse.coreSettings') || 'Основные параметры'}</h3>
            
            {/* Currency */}
            <div className="bg-gray-50/50 p-6 rounded-lg border border-gray-100 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center shadow-sm">
                  <DollarSign className="w-4 h-4 text-merkez-blue" />
                </div>
                <h4 className="text-sm font-bold text-gray-900">{t('warehouse.currency') || 'Валюта'}</h4>
              </div>
              <Dropdown 
                value={settings.currency}
                onChange={(val) => setSettings({ ...settings, currency: val })}
                options={currencies}
              />
              <p className="text-[11px] text-gray-500 leading-relaxed">{t('warehouse.currencyDesc') || 'Базовая валюта для расчета стоимости запасов и себестоимости.'}</p>
            </div>

            {/* Default Unit */}
            <div className="bg-gray-50/50 p-6 rounded-lg border border-gray-100 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center shadow-sm">
                  <Scale className="w-4 h-4 text-merkez-blue" />
                </div>
                <h4 className="text-sm font-bold text-gray-900">{t('warehouse.defaultUnit') || 'Ед. измерения по умолчанию'}</h4>
              </div>
              <Dropdown 
                value={settings.defaultUnit}
                onChange={(val) => setSettings({ ...settings, defaultUnit: val })}
                options={units.filter(u => settings.availableUnits?.includes(u.value))}
              />
              <p className="text-[11px] text-gray-500 leading-relaxed">{t('warehouse.defaultUnitDesc') || 'Автоматически подставляется при добавлении новых товаров.'}</p>
            </div>

            {/* Critical Stock */}
            <div className="bg-gray-50/50 p-6 rounded-lg border border-gray-100 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center shadow-sm">
                  <BellRing className="w-4 h-4 text-merkez-blue" />
                </div>
                <h4 className="text-sm font-bold text-gray-900">{t('warehouse.lowStockThreshold') || 'Критический остаток'}</h4>
              </div>
              <input 
                type="number" 
                value={settings.lowStockThreshold}
                onChange={(e) => setSettings({ ...settings, lowStockThreshold: e.target.value })}
                className="w-full bg-white border border-gray-200 text-gray-900 text-sm rounded-lg focus:ring-merkez-blue focus:border-merkez-blue block p-3 outline-none transition-colors font-bold shadow-sm" 
              />
              <p className="text-[11px] text-gray-500 leading-relaxed">{t('warehouse.lowStockThresholdDesc') || 'Порог уведомления о низком запасе товара.'}</p>
            </div>

            {/* Security & Access */}
            <div className="pt-4 border-t border-gray-100 space-y-6">
              <h3 className="text-xs font-black text-gray-400 uppercase tracking-[0.2em] flex items-center gap-2">
                <Shield className="w-3.5 h-3.5 text-merkez-blue" />
                {i18n.language === 'az' ? 'Təhlükəsizlik və Giriş' : i18n.language === 'ru' ? 'Безопасность и вход' : 'Security & Login'}
              </h3>

              {/* Administrator PIN */}
              <div className="bg-amber-50/40 p-6 rounded-lg border border-amber-100/70 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-600 flex items-center justify-center shadow-sm">
                      <KeyRound className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-gray-900">
                        {i18n.language === 'az' ? 'Sahib / İdarəçi PIN-kodu' : i18n.language === 'ru' ? 'PIN-код администратора' : 'Administrator PIN Code'}
                      </h4>
                      <p className="text-[11px] text-amber-800/60 font-medium">
                        {i18n.language === 'az' ? '"Kim işləyir?" pəncərəsində giriş üçün (4 rəqəm)' : i18n.language === 'ru' ? 'Для входа в профиль "Владелец / Администратор" (4 цифры)' : 'For logging into Owner / Admin profile (4 digits)'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="relative">
                    <input 
                      type={showAdminPin ? "text" : "password"}
                      inputMode="numeric"
                      maxLength={4}
                      value={adminPin}
                      onChange={(e) => setAdminPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="0000"
                      className="w-full bg-white border border-amber-200 text-gray-900 text-lg rounded-lg focus:ring-amber-500 focus:border-amber-500 block p-3 pr-10 outline-none transition-colors font-mono font-black tracking-[0.4em] shadow-sm text-center" 
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPin(!showAdminPin)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-1 rounded"
                    >
                      {showAdminPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  <button
                    onClick={handleSavePin}
                    disabled={savingPin || adminPin.length !== 4}
                    className="w-full py-2.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold rounded-lg transition-all shadow-sm flex items-center justify-center gap-2"
                  >
                    {savingPin ? (
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    {i18n.language === 'az' ? 'PIN-kodu yadda saxla' : i18n.language === 'ru' ? 'Сохранить PIN-код' : 'Save PIN Code'}
                  </button>
                </div>
                <p className="text-[11px] text-gray-500 leading-relaxed">
                  {i18n.language === 'az' 
                    ? 'Bu PIN-kod kassada və ya anbarda işçilər arasında keçid edərkən administrator profilini qoruyur.' 
                    : i18n.language === 'ru'
                    ? 'Этот PIN-код защищает доступ к профилю администратора при переключении сотрудников в окне "Кто работает?".'
                    : 'This PIN protects administrator profile when switching staff members.'}
                </p>
              </div>

              {/* Account Password */}
              <div className="bg-gray-50/50 p-6 rounded-lg border border-gray-100 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-merkez-blue flex items-center justify-center shadow-sm">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-gray-900">
                      {i18n.language === 'az' ? 'Hesab şifrəsi (Email ilə giriş)' : i18n.language === 'ru' ? 'Пароль аккаунта (Вход по Email)' : 'Account Password (Email Login)'}
                    </h4>
                    <p className="text-[11px] text-gray-400 font-medium">
                      {profile?.email || ''}
                    </p>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="relative">
                    <input 
                      type={showPassword ? "text" : "password"}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder={i18n.language === 'az' ? 'Yeni şifrə (min. 6 simvol)' : i18n.language === 'ru' ? 'Новый пароль (мин. 6 символов)' : 'New password (min. 6 chars)'}
                      className="w-full bg-white border border-gray-200 text-gray-900 text-sm rounded-lg focus:ring-merkez-blue focus:border-merkez-blue block p-3 pr-10 outline-none transition-colors font-medium shadow-sm" 
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-1 rounded"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  <input 
                    type={showPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={i18n.language === 'az' ? 'Yeni şifrənin təkrarı' : i18n.language === 'ru' ? 'Подтверждение нового пароля' : 'Confirm new password'}
                    className="w-full bg-white border border-gray-200 text-gray-900 text-sm rounded-lg focus:ring-merkez-blue focus:border-merkez-blue block p-3 outline-none transition-colors font-medium shadow-sm" 
                  />

                  <button
                    onClick={handleUpdatePassword}
                    disabled={savingPassword || !newPassword || newPassword.length < 6}
                    className="w-full py-2.5 bg-gray-900 hover:bg-black disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold rounded-lg transition-all shadow-sm flex items-center justify-center gap-2"
                  >
                    {savingPassword ? (
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    {i18n.language === 'az' ? 'Şifrəni yenilə' : i18n.language === 'ru' ? 'Обновить пароль входа' : 'Update Login Password'}
                  </button>
                </div>
                <p className="text-[11px] text-gray-500 leading-relaxed">
                  {i18n.language === 'az'
                    ? 'Sistemdən çıxdıqdan sonra yeni şifrə ilə daxil olacaqsınız.'
                    : i18n.language === 'ru'
                    ? 'После изменения пароля вход в систему будет осуществляться с новым паролем.'
                    : 'After updating, you will use the new password to log in.'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Advanced & Units */}
        <div className="space-y-10">
          {/* Units Selection */}
          <div className="space-y-6">
            <h3 className="text-xs font-black text-gray-400 uppercase tracking-[0.2em]">{t('warehouse.unitSettings') || 'Единицы измерения'}</h3>
            <div className="bg-gray-50/50 p-6 rounded-lg border border-gray-100 space-y-6">
              <p className="text-xs text-gray-500 font-medium">{t('warehouse.availableUnitsDesc') || 'Отметьте те единицы, которые вы используете:'}</p>
               <div className="flex flex-wrap gap-2 items-center">
                {units.map(unit => {
                  const isSelected = settings.availableUnits?.includes(unit.value);
                  const isCustom = !defaultUnits.some(du => du.value === unit.value);
                  return (
                    <div key={unit.value} className="relative flex items-center">
                      <button
                        onClick={() => {
                          const newUnits = isSelected 
                            ? settings.availableUnits.filter(u => u !== unit.value)
                            : [...(settings.availableUnits || []), unit.value];
                          setSettings({ ...settings, availableUnits: newUnits });
                        }}
                        className={`px-4 py-2.5 rounded-lg text-xs font-bold transition-all border ${isCustom ? 'pr-8' : ''} ${isSelected ? 'bg-merkez-blue text-white border-merkez-blue shadow-md' : 'bg-white text-gray-600 border-gray-200 hover:border-merkez-blue hover:text-merkez-blue shadow-sm'}`}
                      >
                        {unit.label}
                      </button>
                      {isCustom && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const newCustom = (settings.customUnits || []).filter(cu => cu.value !== unit.value);
                            const newAvail = (settings.availableUnits || []).filter(u => u !== unit.value);
                            setSettings({ ...settings, customUnits: newCustom, availableUnits: newAvail });
                          }}
                          className={`absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded-md hover:bg-black/10 transition-colors ${isSelected ? 'text-white' : 'text-gray-400 hover:text-red-500'}`}
                          title="Delete unit"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}

                {/* Add Custom Unit Button */}
                {showAddCustomUnit ? (
                  <div className="flex items-center gap-2 animate-in fade-in zoom-in-95 bg-white p-1 border border-gray-200 rounded-lg shadow-sm">
                    <input
                      type="text"
                      placeholder={t('warehouse.unitName') || 'Название...'}
                      value={customUnitName}
                      onChange={(e) => setCustomUnitName(e.target.value)}
                      className="px-3 py-1.5 bg-gray-50 border border-transparent rounded-lg text-xs outline-none focus:bg-white focus:border-merkez-blue font-bold w-28"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomUnit();
                        }
                      }}
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomUnit}
                      className="p-1.5 bg-merkez-blue text-white rounded-lg hover:bg-blue-600 transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => { setShowAddCustomUnit(false); setCustomUnitName(''); }}
                      className="p-1.5 bg-gray-100 text-gray-500 rounded-lg hover:bg-gray-200 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowAddCustomUnit(true)}
                    className="px-4 py-2.5 rounded-lg text-xs font-bold transition-all border border-dashed border-gray-300 text-gray-500 hover:border-merkez-blue hover:text-merkez-blue flex items-center gap-1.5 shadow-sm bg-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t('warehouse.addCustomUnit') || 'Добавить единицу'}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Barcode Automation */}
          <div className="space-y-6">
            <h3 className="text-xs font-black text-gray-400 uppercase tracking-[0.2em]">{t('warehouse.automation') || 'Автоматизация'}</h3>
            <div className="bg-gray-50/50 p-6 rounded-lg border border-gray-100 space-y-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center shadow-sm">
                    <Barcode className="w-4 h-4 text-merkez-blue" />
                  </div>
                  <h4 className="text-sm font-bold text-gray-900">{t('warehouse.autoGenerateBarcode') || 'Автоштрихкоды'}</h4>
                </div>
                <label className="flex items-center cursor-pointer">
                  <div className="relative">
                    <input 
                      type="checkbox" 
                      className="sr-only" 
                      checked={settings.autoGenerateBarcode}
                      onChange={(e) => setSettings({ ...settings, autoGenerateBarcode: e.target.checked })}
                    />
                    <div className={`block w-12 h-7 rounded-full transition-colors ${settings.autoGenerateBarcode ? 'bg-merkez-blue' : 'bg-gray-300'}`}></div>
                    <div className={`dot absolute left-1 top-1 bg-white w-5 h-5 rounded-full transition-transform ${settings.autoGenerateBarcode ? 'transform translate-x-5' : ''}`}></div>
                  </div>
                </label>
              </div>

              {settings.autoGenerateBarcode && (
                <div className="space-y-3 animate-in fade-in slide-in-from-top-2">
                  <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">
                    {t('warehouse.barcodePrefix') || 'Префикс'}
                  </label>
                  <input 
                    type="text" 
                    value={settings.barcodePrefix}
                    onChange={(e) => setSettings({ ...settings, barcodePrefix: e.target.value })}
                    placeholder="MRKZ-"
                    className="w-full bg-white border border-gray-200 text-gray-900 text-sm rounded-lg focus:ring-merkez-blue focus:border-merkez-blue block p-3 outline-none transition-colors font-bold shadow-sm" 
                  />
                </div>
              )}
              <p className="text-[11px] text-gray-500 leading-relaxed">{t('warehouse.autoGenerateBarcodeDesc') || 'Система сама придумает штрихкод при добавлении товара.'}</p>
            </div>
          </div>

          {/* Data Import & Export Section */}
          <div className="space-y-6">
            <h3 className="text-xs font-black text-gray-400 uppercase tracking-[0.2em] flex items-center gap-2">
              <Upload className="w-4 h-4 text-emerald-600" />
              {i18n.language === 'az' ? 'Məlumatların İdxalı və İxracı' : i18n.language === 'ru' ? 'Импорт и экспорт данных' : 'Data Import & Export'}
            </h3>

            <div className="bg-gray-50/70 border border-gray-200/80 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-white rounded-lg border border-gray-100 shadow-sm">
                <div>
                  <h4 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                    {i18n.language === 'az' ? 'Məhsulların Excel / CSV İdxalı (İmport)' : i18n.language === 'ru' ? 'Импорт товаров из Excel / CSV' : 'Import Products (Excel / CSV)'}
                  </h4>
                  <p className="text-xs text-gray-500 mt-1">
                    {i18n.language === 'az' 
                      ? 'Excel (.xlsx) və ya CSV faylı vasitəsilə yeni məhsulları toplu şəkildə bazaya əlavə edin' 
                      : i18n.language === 'ru'
                      ? 'Массовая загрузка товаров на склад через Excel (.xlsx) или CSV файл'
                      : 'Bulk import products to warehouse using Excel (.xlsx) or CSV file'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenImport}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-lg text-xs font-bold transition-all shadow-sm active:scale-95 whitespace-nowrap flex items-center justify-center gap-2"
                >
                  <Upload className="w-4 h-4" />
                  {i18n.language === 'az' ? 'İmport et' : i18n.language === 'ru' ? 'Импортировать' : 'Import'}
                </button>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-white rounded-lg border border-gray-100 shadow-sm">
                <div>
                  <h4 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                    <Barcode className="w-4 h-4 text-blue-600" />
                    {i18n.language === 'az' ? 'Barkodların və Məhsulların İxracı (Export)' : i18n.language === 'ru' ? 'Экспорт штрих-кодов и товаров' : 'Export Barcodes & Products'}
                  </h4>
                  <p className="text-xs text-gray-500 mt-1">
                    {i18n.language === 'az'
                      ? 'Bütün mövcud məhsulların barkod və qiymət siyahısını CSV faylında yükləyin'
                      : i18n.language === 'ru'
                      ? 'Скачать список штрих-кодов и цен всех товаров в формате CSV'
                      : 'Download barcode and price list of all products as CSV'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={exportBarcodes}
                  disabled={exporting}
                  className="bg-white border border-gray-200 hover:border-merkez-blue text-gray-700 hover:text-merkez-blue px-5 py-2.5 rounded-lg text-xs font-bold transition-all shadow-sm active:scale-95 whitespace-nowrap flex items-center justify-center gap-2"
                >
                  {exporting ? (
                    <div className="w-4 h-4 border-2 border-gray-300 border-t-merkez-blue rounded-full animate-spin" />
                  ) : (
                    <Barcode className="w-4 h-4" />
                  )}
                  {i18n.language === 'az' ? 'CSV İxrac et' : i18n.language === 'ru' ? 'Экспорт CSV' : 'Export CSV'}
                </button>
              </div>

              {/* Local Laptop Auto-Backup & Portable Export */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-white rounded-lg border border-amber-200/80 shadow-sm">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                      <HardDrive className="w-4 h-4 text-amber-600" />
                      {i18n.language === 'az'
                        ? 'Noutbukda Yerli Ehtiyat Nüsxə (Avto-Bəkap)'
                        : i18n.language === 'ru'
                        ? 'Локальный бэкап на ноутбуке (Авто-копия)'
                        : 'Local Laptop Auto-Backup'}
                    </h4>
                    {backupStats?.persisted && (
                      <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {i18n.language === 'az' ? 'Daimi yaddaş' : 'Защищено'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-500">
                    {i18n.language === 'az'
                      ? 'Məhsullar, satışlar, qəbullar, tədarükçülər və borclar avtomatik bu noutbukun diskində saxlanılır.'
                      : 'Товары, продажи, приходы, поставщики, клиенты и долги автоматически сохраняются на диске этого ноутбука.'}
                  </p>
                  {backupStats && (
                    <p className="text-[11px] font-semibold text-gray-600">
                      {i18n.language === 'az' ? 'Saxlanılan qeyd:' : 'Сохранено записей:'}{' '}
                      <strong className="text-gray-900">{backupStats.totalRecords}</strong>
                      {backupStats.lastUpdatedAt && (
                        <>
                          {' • '}
                          {i18n.language === 'az' ? 'Son yenilənmə:' : 'Последнее обновление:'}{' '}
                          <span className="font-mono">
                            {new Date(backupStats.lastUpdatedAt).toLocaleString(i18n.language === 'az' ? 'az-AZ' : 'ru-RU', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </span>
                        </>
                      )}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleManualLocalBackup}
                    disabled={syncingBackup || downloadingBackup}
                    className="bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 px-3.5 py-2.5 rounded-lg text-xs font-bold transition-all shadow-xs active:scale-95 whitespace-nowrap flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingBackup ? 'animate-spin' : ''}`} />
                    <span>{i18n.language === 'az' ? 'İndi Yadda Saxla' : 'Обновить копию'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadFullBackup}
                    disabled={downloadingBackup || syncingBackup}
                    className="bg-gray-900 hover:bg-black text-white px-4 py-2.5 rounded-lg text-xs font-bold transition-all shadow-sm active:scale-95 whitespace-nowrap flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{i18n.language === 'az' ? 'Tam Bəkap (.json)' : 'Скачать бэкап (.json)'}</span>
                  </button>
                </div>
              </div>

              {/* Thermal Label Default Size */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-white rounded-lg border border-gray-100 shadow-sm">
                <div>
                  <h4 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                    <Printer className="w-4 h-4 text-blue-600" />
                    {i18n.language === 'az' ? 'Standart Termo-etiket Ölçüsü' : i18n.language === 'ru' ? 'Стандартный размер термоэтикеток' : 'Default Thermal Label Size'}
                  </h4>
                  <p className="text-xs text-gray-500 mt-1">
                    {i18n.language === 'az'
                      ? 'Barkod və məhsul etiketi çap edilərkən avtomatik seçilən ilkin ölçü'
                      : i18n.language === 'ru'
                      ? 'Размер этикеток по умолчанию при открытии окна печати штрихкодов'
                      : 'Default sticker size when printing product barcodes'}
                  </p>
                </div>
                <select
                  value={defaultStickerSize}
                  onChange={(e) => handleStickerSizeChange(e.target.value)}
                  className="bg-gray-50 border border-gray-200 rounded-lg px-3.5 py-2.5 text-xs font-bold text-gray-800 outline-none focus:ring-1 focus:ring-merkez-blue cursor-pointer"
                >
                  <option value="40x20">40 × 20 mm (Standart Mini)</option>
                  <option value="40x25">40 × 25 mm (Kompakt)</option>
                  <option value="50x30">50 × 30 mm (Orta Universal)</option>
                  <option value="58x40">58 × 40 mm (Standart Böyük)</option>
                  <option value="58x60">58 × 60 mm (Geniş / Uzun)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Warehouse Management */}
          <div className="space-y-6">
            <h3 className="text-xs font-black text-gray-400 uppercase tracking-[0.2em]">{t('warehouse.management') || 'Управление складами'}</h3>
            <div className="bg-gray-50/50 p-6 rounded-lg border border-gray-100 space-y-6">
              <div className="space-y-3">
                {warehouses.map(w => (
                  <div key={w.id} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm group transition-all">
                    {editingWarehouseId === w.id ? (
                      <div className="space-y-4 animate-in fade-in zoom-in-95">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <input 
                            type="text" 
                            className="bg-gray-50 border-none rounded-lg p-3 text-sm font-bold outline-none focus:ring-1 focus:ring-merkez-blue w-full"
                            value={w.name}
                            onChange={e => setWarehouses(warehouses.map(item => item.id === w.id ? {...item, name: e.target.value} : item))}
                          />
                          <input 
                            type="text" 
                            placeholder={t('common.address')}
                            className="bg-gray-50 border-none rounded-lg p-3 text-sm font-medium outline-none focus:ring-1 focus:ring-merkez-blue w-full"
                            value={w.address || ''}
                            onChange={e => setWarehouses(warehouses.map(item => item.id === w.id ? {...item, address: e.target.value} : item))}
                          />
                        </div>

                        {/* Edit Mode Auto-send Toggle */}
                        <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                          <div className="flex items-center gap-2">
                            <Send className="w-3.5 h-3.5 text-blue-600" />
                            <span className="text-xs font-bold text-gray-700">
                              {i18n.language === 'az' ? 'Anbara avtomatik göndər' : i18n.language === 'ru' ? 'Авто-отправка на склад' : 'Auto-send to warehouse'}
                            </span>
                          </div>
                          <label className="relative inline-flex items-center cursor-pointer shrink-0">
                            <input 
                              type="checkbox" 
                              className="sr-only peer"
                              checked={w.auto_send_order !== false}
                              onChange={e => setWarehouses(warehouses.map(item => item.id === w.id ? {...item, auto_send_order: e.target.checked} : item))}
                            />
                            <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                          </label>
                        </div>

                        <div className="flex gap-2 justify-end">
                          <button 
                            onClick={() => setEditingWarehouseId(null)}
                            className="px-4 py-2 text-xs font-bold text-gray-500 hover:text-gray-700"
                          >
                            {t('common.cancel')}
                          </button>
                          <button 
                            onClick={() => updateWarehouse(w.id, { name: w.name, address: w.address, auto_send_order: w.auto_send_order !== false })}
                            className="px-6 py-2 bg-gray-900 text-white rounded-lg text-xs font-bold hover:bg-black transition-all"
                          >
                            {t('common.save')}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="flex items-center gap-2">
                              <h5 className="text-sm font-bold text-gray-900">{w.name}</h5>
                              {w.is_default && (
                                <span className="bg-blue-50 text-merkez-blue text-[9px] font-black uppercase px-2 py-0.5 rounded-full tracking-wider">
                                  {t('common.default') || 'По умолчанию'}
                                </span>
                              )}
                            </div>
                            {w.address && <p className="text-[11px] text-gray-400 mt-0.5">{w.address}</p>}
                          </div>
                          <div className="flex items-center gap-2">
                            {warehouses.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (copyingWarehouseId === w.id) {
                                    setCopyingWarehouseId(null);
                                  } else {
                                    const defaultSource = warehouses.find(
                                      (other) => other.id !== w.id && (other.is_default || /əhmədli|ehmedli/i.test(other.name || ''))
                                    ) || warehouses.find((other) => other.id !== w.id);
                                    setCopySourceWarehouseId(defaultSource?.id || '');
                                    setCopyQuantity('10000');
                                    setCopyingWarehouseId(w.id);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-merkez-blue text-[11px] font-bold flex items-center gap-1 transition-colors"
                                title={i18n.language === 'az' ? 'Başqa filialdan malları kopyala' : 'Скопировать товары из другого филиала'}
                              >
                                <Copy className="w-3.5 h-3.5" />
                                <span>{i18n.language === 'az' ? 'Malları kopyala' : 'Копировать товары'}</span>
                              </button>
                            )}
                            <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                              <button 
                                onClick={() => setEditingWarehouseId(w.id)}
                                className="p-1.5 text-gray-400 hover:text-merkez-blue transition-colors"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              {!w.is_default && (
                                <button 
                                  onClick={() => setAsDefault(w.id)}
                                  className="text-[10px] font-bold text-gray-400 hover:text-merkez-blue uppercase tracking-widest px-2 py-1"
                                >
                                  {t('common.makeDefault') || 'Сделать основным'}
                                </button>
                              )}
                              <button 
                                onClick={() => deleteWarehouse(w.id)}
                                className="p-1.5 text-gray-400 hover:text-red-500 transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>

                        {copyingWarehouseId === w.id && (
                          <div className="p-3.5 rounded-lg bg-blue-50/60 border border-blue-100 space-y-3">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-black text-gray-800">
                                {i18n.language === 'az' ? 'Başqa filialdan bütün malları əlavə et' : 'Скопировать все товары из филиала'}
                              </span>
                              <button type="button" onClick={() => setCopyingWarehouseId(null)} className="text-gray-400 hover:text-gray-600">
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[10px] font-bold text-gray-500 mb-1">
                                  {i18n.language === 'az' ? 'Mənbə filial' : 'Откуда скопировать'}
                                </label>
                                <Dropdown
                                  value={copySourceWarehouseId}
                                  onChange={(val) => setCopySourceWarehouseId(val)}
                                  options={warehouses
                                    .filter((other) => other.id !== w.id)
                                    .map((other) => ({ value: other.id, label: other.name }))}
                                  className="w-full"
                                  buttonClassName="rounded-lg px-3 py-2 text-xs font-bold bg-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-gray-500 mb-1">
                                  {i18n.language === 'az' ? 'Hər məhsuldan say (ədəd)' : 'Количество каждого товара'}
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  value={copyQuantity}
                                  onChange={(e) => setCopyQuantity(e.target.value)}
                                  className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-xs font-bold outline-none"
                                />
                              </div>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-blue-700">
                                {copyProgress
                                  ? (copyProgress.total > 0
                                      ? `${copyProgress.done} / ${copyProgress.total}...`
                                      : (i18n.language === 'az' ? 'Məhsullar oxunur...' : 'Чтение товаров...'))
                                  : (i18n.language === 'az' ? 'Mövcud mallar təkrarlanmayacaq' : 'Дубликаты будут пропущены')}
                              </span>
                              <button
                                type="button"
                                disabled={Boolean(copyProgress)}
                                onClick={() => handleCopyProductsToWarehouse(w.id)}
                                className="px-4 py-2 rounded-lg bg-merkez-blue hover:bg-blue-600 text-white text-xs font-bold disabled:opacity-50 transition-all"
                              >
                                {copyProgress
                                  ? '...'
                                  : (i18n.language === 'az' ? 'Kopyalamağa başla' : 'Скопировать')}
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Auto-send order toggle for this warehouse */}
                        {isCentralWarehouseName(w.name) ? (
                          <div className="pt-2.5 border-t border-gray-100 flex items-center justify-between gap-4 opacity-80">
                            <div className="flex items-center gap-2">
                              <Send className="w-3.5 h-3.5 shrink-0 text-gray-400" />
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs font-bold text-gray-700">
                                    {i18n.language === 'az' ? 'Anbara avtomatik göndər' : i18n.language === 'ru' ? 'Авто-отправка на склад' : 'Auto-send to warehouse'}
                                  </span>
                                  <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-gray-100 text-gray-500">
                                    {i18n.language === 'az' ? 'Söndürülüb (Anbar)' : i18n.language === 'ru' ? 'Выкл (Склад)' : 'Off (Warehouse)'}
                                  </span>
                                </div>
                                <p className="text-[10px] text-gray-400 mt-0.5">
                                  {i18n.language === 'az'
                                    ? 'Birbaşa anbar satışlarında yığım siyahısı göndərilmir — yalnız müştəri çeki çap olunur'
                                    : i18n.language === 'ru'
                                    ? 'Для прямых продаж со склада сборочный лист отключён — печатается только клиентский чек'
                                    : 'Assembly sheet is disabled for direct warehouse sales — only client receipts print'}
                                </p>
                              </div>
                            </div>
                          </div>
                        ) : (
                        <div className="pt-2.5 border-t border-gray-100 flex items-center justify-between gap-4">
                          <div className="flex items-center gap-2">
                            <Send className={`w-3.5 h-3.5 shrink-0 ${w.auto_send_order !== false ? 'text-blue-600' : 'text-gray-400'}`} />
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-bold text-gray-800">
                                  {i18n.language === 'az' ? 'Anbara avtomatik göndər' : i18n.language === 'ru' ? 'Авто-отправка на склад' : 'Auto-send to warehouse'}
                                </span>
                                <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${w.auto_send_order !== false ? 'bg-emerald-50 text-emerald-600' : 'bg-gray-100 text-gray-500'}`}>
                                  {w.auto_send_order !== false ? (i18n.language === 'az' ? 'Aktiv' : 'Вкл') : (i18n.language === 'az' ? 'Deaktiv' : 'Выкл')}
                                </span>
                              </div>
                              <p className="text-[10px] text-gray-400 mt-0.5">
                                {i18n.language === 'az' 
                                  ? 'Bu mağazada hər satış bitdikdə çek/sifariş avtomatik anbar çapına göndərilir' 
                                  : i18n.language === 'ru'
                                  ? 'При каждой продаже с этого склада чек автоматически отправляется на печать склада'
                                  : 'Automatically queues an assembly sheet to the warehouse printer on every sale'}
                              </p>
                            </div>
                          </div>
                          <label className="relative inline-flex items-center cursor-pointer shrink-0">
                            <input 
                              type="checkbox" 
                              className="sr-only peer"
                              checked={w.auto_send_order !== false}
                              onChange={() => toggleAutoSendOrder(w.id, w.auto_send_order)}
                            />
                            <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                          </label>
                        </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {showAddWarehouse ? (
                <div className="bg-white p-6 rounded-lg border-2 border-dashed border-gray-100 space-y-4 animate-in fade-in slide-in-from-top-4">
                  <div className="space-y-4">
                    <input 
                      type="text" 
                      placeholder={t('warehouse.warehouseName') || 'Название склада'}
                      className="w-full bg-gray-50 border-none rounded-lg p-3 text-sm font-bold outline-none focus:ring-1 focus:ring-merkez-blue"
                      value={newWarehouse.name}
                      onChange={e => setNewWarehouse({...newWarehouse, name: e.target.value})}
                    />
                    <input 
                      type="text" 
                      placeholder={t('common.address') || 'Адрес (необязательно)'}
                      className="w-full bg-gray-50 border-none rounded-lg p-3 text-sm font-medium outline-none focus:ring-1 focus:ring-merkez-blue"
                      value={newWarehouse.address}
                      onChange={e => setNewWarehouse({...newWarehouse, address: e.target.value})}
                    />
                    <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                      <div className="flex items-center gap-2">
                        <Send className="w-3.5 h-3.5 text-blue-600" />
                        <span className="text-xs font-bold text-gray-700">
                          {i18n.language === 'az' ? 'Anbara avtomatik göndər' : i18n.language === 'ru' ? 'Авто-отправка на склад' : 'Auto-send to warehouse'}
                        </span>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer shrink-0">
                        <input 
                          type="checkbox" 
                          className="sr-only peer"
                          checked={newWarehouse.auto_send_order !== false}
                          onChange={e => setNewWarehouse({...newWarehouse, auto_send_order: e.target.checked})}
                        />
                        <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                      </label>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button 
                      onClick={() => setShowAddWarehouse(false)}
                      className="flex-1 py-2 text-xs font-bold text-gray-500 hover:text-gray-700"
                    >
                      {t('common.cancel')}
                    </button>
                    <button 
                      onClick={addWarehouse}
                      className="flex-1 py-2 bg-gray-900 text-white rounded-lg text-xs font-bold hover:bg-black transition-all"
                    >
                      {t('common.add')}
                    </button>
                  </div>
                </div>
              ) : (
                <button 
                  onClick={() => setShowAddWarehouse(true)}
                  className="w-full py-4 border-2 border-dashed border-gray-200 rounded-lg text-xs font-black text-gray-400 uppercase tracking-[0.2em] hover:border-merkez-blue hover:text-merkez-blue hover:bg-blue-50/50 transition-all"
                >
                  <Plus className="w-4 h-4 inline mr-2" />
                  {t('warehouse.addNewWarehouse') || 'Добавить склад'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Credit Banks & Tariffs Manager */}
      <CreditBanksManager />
    </div>
  );
};

export default WarehouseSettings;
