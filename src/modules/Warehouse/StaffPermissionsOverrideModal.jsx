import React, { useState, useEffect } from 'react';
import { Shield, X, Save, RotateCcw, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-hot-toast';
import ModalPortal from '../../components/Common/ModalPortal';
import { supabase } from '../../supabaseClient';
import {
  PERMISSION_DEFINITIONS,
  getDefaultRolePermissions,
  saveStaffCustomPermissions
} from '../../services/permissionsService';

const StaffPermissionsOverrideModal = ({
  isOpen,
  onClose,
  staff,
  userId,
  rolePermissionsMap = {},
  onSaved
}) => {
  const { i18n } = useTranslation();
  const lang = i18n.language === 'ru' ? 'ru' : 'az';

  const [overrides, setOverrides] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen && staff) {
      const fallbackOv = rolePermissionsMap?.__staffOverrides?.[staff.id];
      const existing = (staff.custom_permissions && typeof staff.custom_permissions === 'object')
        ? staff.custom_permissions
        : (fallbackOv || {});
      setOverrides({ ...existing });
    }
  }, [isOpen, staff, rolePermissionsMap]);

  if (!isOpen || !staff) return null;

  const roleDefaults = getDefaultRolePermissions(staff.role);
  const roleMapOv = rolePermissionsMap?.[staff.role] || {};

  const getRoleBaseline = (key) => {
    if (typeof roleMapOv[key] === 'boolean') return roleMapOv[key];
    return Boolean(roleDefaults[key]);
  };

  const handleSetState = (key, mode) => {
    setOverrides((prev) => {
      const next = { ...prev };
      if (mode === 'inherit') {
        delete next[key];
      } else if (mode === 'allow') {
        next[key] = true;
      } else {
        next[key] = false;
      }
      return next;
    });
  };

  const handleSave = async () => {
    if (!userId || !staff?.id) return;
    setSaving(true);
    try {
      const res = await saveStaffCustomPermissions(
        supabase,
        userId,
        staff.id,
        overrides,
        rolePermissionsMap
      );
      toast.success(
        lang === 'az'
          ? `${staff.name} üçün xüsusi icazələr saxlanıldı`
          : `Индивидуальные права для ${staff.name} сохранены`
      );
      if (onSaved) onSaved(res);
      onClose();
    } catch (err) {
      console.error('Error saving staff override permissions:', err);
      toast.error(err.message || (lang === 'az' ? 'Saxlanılarkən xəta baş verdi' : 'Ошибка сохранения'));
    } finally {
      setSaving(false);
    }
  };

  const activeOverrideCount = Object.keys(overrides).length;

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 bg-gray-900/60 backdrop-blur-sm z-[10000] flex items-center justify-center p-4"
        onClick={onClose}
      >
        <div
          className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden border border-gray-100 animate-in fade-in zoom-in-95"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-6 py-4 bg-gradient-to-r from-slate-900 to-blue-950 text-white flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
                <Shield className="w-5 h-5 text-sky-300" />
              </div>
              <div>
                <h3 className="text-base font-black leading-tight">
                  {staff.name} — {lang === 'az' ? 'Fərdi İcazə İstisnaları' : 'Индивидуальные исключения'}
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  {lang === 'az'
                    ? `Vəzifə: ${staff.role} • İstisnalar: ${activeOverrideCount}`
                    : `Должность: ${staff.role} • Исключений: ${activeOverrideCount}`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 divide-y divide-gray-100">
            {PERMISSION_DEFINITIONS.map((def) => {
              const roleVal = getRoleBaseline(def.key);
              const currentMode =
                overrides[def.key] === true
                  ? 'allow'
                  : overrides[def.key] === false
                  ? 'deny'
                  : 'inherit';

              return (
                <div
                  key={def.key}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-gray-900">{def[lang] || def.az}</div>
                    <div className="text-[10px] font-semibold text-gray-400 mt-0.5">
                      {lang === 'az'
                        ? `Rol üzrə standart: ${roleVal ? 'İcazəli' : 'Qadağan'}`
                        : `По роли: ${roleVal ? 'Разрешено' : 'Запрещено'}`}
                    </div>
                  </div>

                  <div className="inline-flex rounded-xl bg-gray-100 p-1 shrink-0 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => handleSetState(def.key, 'inherit')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                        currentMode === 'inherit'
                          ? 'bg-white text-gray-900 shadow-xs'
                          : 'text-gray-500 hover:text-gray-700'
                      }`}
                    >
                      {lang === 'az' ? 'Rol üzrə' : 'По роли'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetState(def.key, 'allow')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                        currentMode === 'allow'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-gray-500 hover:text-emerald-700'
                      }`}
                    >
                      {lang === 'az' ? 'İcazə ver' : 'Разрешить'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetState(def.key, 'deny')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                        currentMode === 'deny'
                          ? 'bg-rose-600 text-white shadow-xs'
                          : 'text-gray-500 hover:text-rose-700'
                      }`}
                    >
                      {lang === 'az' ? 'Qadağan' : 'Запретить'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer */}
          <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setOverrides({})}
              className="px-3.5 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-100 text-gray-600 text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{lang === 'az' ? 'İstisnaları sıfırla' : 'Сбросить все'}</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-gray-200 bg-white text-gray-600 text-xs font-bold hover:bg-gray-100 transition-colors"
              >
                {lang === 'az' ? 'Ləğv et' : 'Отмена'}
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-merkez-blue hover:bg-blue-600 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{lang === 'az' ? 'Yadda Saxla' : 'Сохранить'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};

export default StaffPermissionsOverrideModal;
