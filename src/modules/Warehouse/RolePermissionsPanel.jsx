import React, { useState, useEffect } from 'react';
import { ShieldCheck, RotateCcw, Save, Check, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-hot-toast';
import { supabase } from '../../supabaseClient';
import {
  CONFIGURABLE_ROLES,
  PERMISSION_DEFINITIONS,
  getDefaultRolePermissions,
  saveRolePermissionsMap
} from '../../services/permissionsService';

const GROUP_TITLES = {
  sales: { az: 'Satış və Kassa', ru: 'Продажи и Касса' },
  warehouse: { az: 'Anbar və Məhsullar', ru: 'Склад и Товары' },
  finance: { az: 'Maliyyə və Hesabatlar', ru: 'Финансы и Отчёты' },
  operations: { az: 'Müştəri, Təmir və İcarə', ru: 'Клиенты, Ремонт и Аренда' },
  audit: { az: 'Tarixçə və Audit', ru: 'История и Аудит' },
  admin: { az: 'İdarəetmə', ru: 'Администрирование' }
};

const RolePermissionsPanel = ({ userId, rolePermissionsMap = {}, onUpdated }) => {
  const { i18n } = useTranslation();
  const lang = i18n.language === 'ru' ? 'ru' : 'az';

  const [selectedRole, setSelectedRole] = useState('Storeman');
  const [draftMap, setDraftMap] = useState(rolePermissionsMap || {});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraftMap(rolePermissionsMap || {});
  }, [rolePermissionsMap]);

  const roleDefaults = getDefaultRolePermissions(selectedRole);
  const roleOverrides = (draftMap && draftMap[selectedRole]) || {};

  const getEffectiveValue = (key) => {
    if (typeof roleOverrides[key] === 'boolean') return roleOverrides[key];
    return Boolean(roleDefaults[key]);
  };

  const handleToggle = (key) => {
    const nextVal = !getEffectiveValue(key);
    setDraftMap((prev) => ({
      ...(prev || {}),
      [selectedRole]: {
        ...((prev && prev[selectedRole]) || {}),
        [key]: nextVal
      }
    }));
  };

  const handleResetRoleToDefault = () => {
    setDraftMap((prev) => {
      const next = { ...(prev || {}) };
      delete next[selectedRole];
      return next;
    });
  };

  const handleSave = async () => {
    if (!userId) return;
    setSaving(true);
    try {
      const saved = await saveRolePermissionsMap(supabase, userId, draftMap);
      toast.success(
        lang === 'az'
          ? 'Rol icazələri yadda saxlanıldı'
          : 'Права ролей успешно сохранены'
      );
      if (onUpdated) onUpdated(saved);
    } catch (err) {
      console.error('Error saving role permissions:', err);
      toast.error(err.message || (lang === 'az' ? 'Saxlanılarkən xəta baş verdi' : 'Ошибка сохранения'));
    } finally {
      setSaving(false);
    }
  };

  const selectedRoleInfo = CONFIGURABLE_ROLES.find((r) => r.role === selectedRole) || CONFIGURABLE_ROLES[0];
  const groups = ['sales', 'warehouse', 'finance', 'operations', 'audit', 'admin'];

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden bg-slate-50/40">
      {/* Left Roles Sidebar */}
      <div className="lg:w-64 border-b lg:border-b-0 lg:border-r border-gray-100 bg-white p-3.5 overflow-x-auto lg:overflow-y-auto shrink-0">
        <div className="text-[10px] font-black uppercase tracking-widest text-gray-400 px-2 mb-2.5">
          {lang === 'az' ? 'Vəzifə / Rol seçin' : 'Выберите должность / роль'}
        </div>
        <div className="flex lg:flex-col gap-1.5 min-w-max lg:min-w-0">
          {CONFIGURABLE_ROLES.map((r) => {
            const isSelected = r.role === selectedRole;
            const hasCustom = Boolean(draftMap?.[r.role] && Object.keys(draftMap[r.role]).length > 0);
            return (
              <button
                key={r.role}
                type="button"
                onClick={() => setSelectedRole(r.role)}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-bold text-left transition-all flex items-center justify-between gap-2 whitespace-nowrap ${
                  isSelected
                    ? 'bg-merkez-blue text-white shadow-sm'
                    : 'bg-gray-50/70 text-gray-700 hover:bg-gray-100'
                }`}
              >
                <span>{r[lang] || r.az}</span>
                {hasCustom && (
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isSelected ? 'bg-amber-300' : 'bg-blue-500'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Permissions Matrix */}
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        <div className="px-5 py-4 bg-white border-b border-gray-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-merkez-blue flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-gray-900">
                {selectedRoleInfo[lang] || selectedRoleInfo.az} —{' '}
                {lang === 'az' ? 'İcazələr Matrisi' : 'Настройка прав'}
              </h3>
              <p className="text-[11px] text-gray-500 font-medium">
                {lang === 'az'
                  ? 'Bu dəyişikliklər həm saytda, həm də mobil tətbiqdə bütün bu vəzifədəki əməkdaşlara şamil olunur'
                  : 'Изменения сразу действуют и на сайте, и в мобильном приложении для всех сотрудников этой роли'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetRoleToDefault}
              className="px-3 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{lang === 'az' ? 'Standarta qaytar' : 'Сбросить'}</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-merkez-blue hover:bg-blue-600 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{lang === 'az' ? 'İcazələri Yadda Saxla' : 'Сохранить права'}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {groups.map((grp) => {
            const defs = PERMISSION_DEFINITIONS.filter((d) => d.group === grp);
            if (defs.length === 0) return null;
            return (
              <div key={grp} className="bg-white rounded-2xl border border-gray-100 shadow-2xs overflow-hidden">
                <div className="px-4 py-2.5 bg-gray-50/80 border-b border-gray-100 text-[10px] font-black uppercase tracking-widest text-gray-500">
                  {GROUP_TITLES[grp]?.[lang] || grp}
                </div>
                <div className="divide-y divide-gray-50">
                  {defs.map((def) => {
                    const enabled = getEffectiveValue(def.key);
                    const isOverridden = typeof roleOverrides[def.key] === 'boolean' && roleOverrides[def.key] !== roleDefaults[def.key];

                    return (
                      <label
                        key={def.key}
                        className="px-4 py-3 flex items-center justify-between gap-4 cursor-pointer hover:bg-blue-50/20 transition-colors select-none"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-bold text-gray-900 flex items-center gap-2 flex-wrap">
                            <span>{def[lang] || def.az}</span>
                            {isOverridden && (
                              <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                                {lang === 'az' ? 'Dəyişdirilib' : 'Изменено'}
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          onClick={() => handleToggle(def.key)}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                            enabled ? 'bg-emerald-500' : 'bg-gray-200'
                          }`}
                        >
                          <span
                            className={`inline-flex h-5 w-5 transform items-center justify-center rounded-full bg-white shadow transition-transform ${
                              enabled ? 'translate-x-5' : 'translate-x-0.5'
                            }`}
                          >
                            {enabled && <Check className="w-3 h-3 text-emerald-600" />}
                          </span>
                        </button>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default RolePermissionsPanel;
