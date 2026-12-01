import React, { useState } from 'react';
import { Database, Link2, Key, Save, RotateCcw, AlertCircle, CheckCircle, Activity, RefreshCw, AlertTriangle } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../supabaseClient';
import { useSupabaseHealth, runSupabaseHealthCheck } from '../../services/supabaseHealth';

const STATUS_BADGE_MAP = {
  online: {
    boxClass: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    dotClass: 'bg-emerald-500',
    az: 'Supabase: Aktiv (Normal işləyir)',
    ru: 'Supabase: Онлайн (Работает нормально)',
    en: 'Supabase: Online (Healthy)'
  },
  degraded: {
    boxClass: 'bg-amber-50 border-amber-200 text-amber-900',
    dotClass: 'bg-amber-500',
    az: 'Supabase: Ləngimə və ya tezlik məhdudiyyəti (429 / gecikmə)',
    ru: 'Supabase: Задержка или временное ограничение',
    en: 'Supabase: Degraded or rate-limited'
  },
  limit: {
    boxClass: 'bg-red-50 border-red-200 text-red-900',
    dotClass: 'bg-red-600',
    az: 'Supabase: Limit / Bloklama və ya xidmət xətası aşkarlandı!',
    ru: 'Supabase: Обнаружен лимит, пауза или блокировка сервиса!',
    en: 'Supabase: Quota/limit or service restriction detected!'
  },
  offline: {
    boxClass: 'bg-red-50 border-red-200 text-red-900',
    dotClass: 'bg-red-600',
    az: 'Supabase: Bağlantı yoxdur (Ofisdə internet və ya server xətası)',
    ru: 'Supabase: Нет связи с сервером (проверьте интернет или сервис)',
    en: 'Supabase: Offline / Unreachable'
  }
};

const LocalConnectionModal = ({ isOpen, onClose }) => {
  const { i18n } = useTranslation();
  const health = useSupabaseHealth();
  const [checkingLive, setCheckingLive] = useState(false);
  const [url, setUrl] = useState(() => localStorage.getItem('merkez_supabase_url') || '');
  const [key, setKey] = useState(() => localStorage.getItem('merkez_supabase_key') || '');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null); // { success: boolean, message: string }

  if (!isOpen) return null;

  const lang = i18n.language === 'ru' ? 'ru' : i18n.language === 'en' ? 'en' : 'az';
  const statusMeta = STATUS_BADGE_MAP[health?.status] || STATUS_BADGE_MAP.online;

  const handleCheckLiveStatus = async () => {
    setCheckingLive(true);
    try {
      await runSupabaseHealthCheck(supabase);
    } finally {
      setCheckingLive(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);

    const testUrl = url.trim();
    const testKey = key.trim();

    if (!testUrl || !testKey) {
      setTestResult({ success: false, message: 'Zəhmət olmasa URL və Anon Key daxil edin' });
      setTesting(false);
      return;
    }

    try {
      // Create a temporary client to test the connection
      const tempClient = createClient(testUrl, testKey);
      
      // Perform a minimal query to verify connection
      const { error } = await tempClient.from('categories').select('id').limit(1);
      
      if (error && error.code !== 'PGRST116') { // PGRST116 is just "no rows found", which is a successful connection!
        throw error;
      }

      setTestResult({ success: true, message: 'Məlumat bazası ilə əlaqə uğurla quruldu!' });
    } catch (err) {
      console.error('Test connection error:', err);
      setTestResult({ 
        success: false, 
        message: `Qoşulma xətası: ${err.message || 'Zəhmət olmasa ünvanı və açarı yoxlayın'}` 
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    if (url.trim() && key.trim()) {
      localStorage.setItem('merkez_supabase_url', url.trim());
      localStorage.setItem('merkez_supabase_key', key.trim());
    } else {
      localStorage.removeItem('merkez_supabase_url');
      localStorage.removeItem('merkez_supabase_key');
    }
    
    // Dispatch toggled event to refresh client instance
    window.dispatchEvent(new Event('merkez_supabase_client_changed'));
    window.location.reload();
  };

  const handleReset = () => {
    localStorage.removeItem('merkez_supabase_url');
    localStorage.removeItem('merkez_supabase_key');
    window.dispatchEvent(new Event('merkez_supabase_client_changed'));
    window.location.reload();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 shadow-2xl border border-gray-100 animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center gap-3 mb-6">
          <div className="p-3 bg-blue-50 rounded-2xl text-blue-600">
            <Database className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-xl font-black text-gray-900 leading-tight">Məlumat bazasına qoşulma</h3>
            <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mt-0.5">Lokal Server / Bulud</p>
          </div>
        </div>

        <div className="space-y-6">
          {/* Live Supabase Health & Limit Monitor Card */}
          <div className={`p-4 rounded-2xl border ${statusMeta.boxClass} space-y-2.5`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${statusMeta.dotClass}`} />
                <span className="text-xs font-black leading-snug">
                  {statusMeta[lang]}
                </span>
              </div>
              <button
                type="button"
                onClick={handleCheckLiveStatus}
                disabled={checkingLive}
                className="px-2.5 py-1 bg-white/80 hover:bg-white border border-current/20 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all shrink-0 disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${checkingLive ? 'animate-spin' : ''}`} />
                {lang === 'ru' ? 'Проверить' : lang === 'az' ? 'Yoxla' : 'Check'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] opacity-80 font-semibold">
              {health?.latencyMs != null && (
                <span>{lang === 'ru' ? 'Отклик:' : 'Cavab:'} {health.latencyMs} ms</span>
              )}
              {health?.httpStatus != null && (
                <span>HTTP: {health.httpStatus}</span>
              )}
              {health?.updatedAt && (
                <span>
                  {new Date(health.updatedAt).toLocaleTimeString(lang === 'az' ? 'az-AZ' : 'ru-RU', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit'
                  })}
                </span>
              )}
            </div>

            {health?.reason && (
              <div className="flex items-start gap-1.5 text-[11px] font-bold bg-white/60 rounded-lg p-2 break-all">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{health.reason}</span>
              </div>
            )}

            <p className="text-[10px] opacity-75 leading-relaxed flex items-start gap-1">
              <Activity className="w-3 h-3 shrink-0 mt-0.5" />
              <span>
                {lang === 'ru'
                  ? 'Статус обновляется автоматически по ответам базы без лишнего трафика (определяет лимит/блокировку, задержки и обрыв связи).'
                  : lang === 'az'
                  ? 'Status əlavə trafik sərf etmədən sorğuların cavabına əsasən yenilənir (limit/bloklama, gecikmə və ya kəsilməni göstərir).'
                  : 'Status updates passively from database responses without extra traffic.'}
              </span>
            </p>
          </div>

          <div className="space-y-2">
            <label className="text-[11px] font-black text-gray-400 uppercase tracking-widest ml-1 flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5" /> Server URL-i (Supabase URL)
            </label>
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="http://localhost:54321 və ya https://xyz.supabase.co"
              className="block w-full px-5 py-4 bg-gray-50 border border-transparent rounded-2xl text-gray-900 focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-100 outline-none transition-all font-bold shadow-sm text-sm"
            />
          </div>

          <div className="space-y-2">
            <label className="text-[11px] font-black text-gray-400 uppercase tracking-widest ml-1 flex items-center gap-1.5">
              <Key className="w-3.5 h-3.5" /> Keçid açarı (Anon Key)
            </label>
            <textarea
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="Məlumat bazası üçün ictimai anon key daxil edin..."
              rows={3}
              className="block w-full px-5 py-4 bg-gray-50 border border-transparent rounded-2xl text-gray-900 focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-100 outline-none transition-all font-bold shadow-sm text-sm resize-none"
            />
          </div>

          {testResult && (
            <div className={`p-4 rounded-2xl flex items-start gap-3 border ${
              testResult.success 
                ? 'bg-green-50 border-green-100 text-green-700' 
                : 'bg-red-50 border-red-100 text-red-700'
            }`}>
              {testResult.success 
                ? <CheckCircle className="w-5 h-5 shrink-0 mt-0.5" /> 
                : <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              }
              <span className="text-xs font-bold leading-normal">{testResult.message}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              onClick={handleTestConnection}
              disabled={testing}
              className="flex-1 py-4 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-2xl font-bold text-sm transition-all active:scale-95 disabled:opacity-50"
            >
              {testing ? 'Yoxlanılır...' : 'Əlaqəni yoxla'}
            </button>
            
            <button
              onClick={handleSave}
              className="flex-1 py-4 px-2 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl font-bold text-sm transition-all shadow-lg shadow-blue-100 active:scale-95 flex items-center justify-center gap-2"
            >
              <Save className="w-4 h-4 shrink-0" /> 
              <span className="text-center leading-snug">Yadda saxla və yenidən yüklə</span>
            </button>
          </div>

          <div className="border-t border-gray-100 pt-4 flex justify-between items-center">
            <button
              onClick={handleReset}
              className="flex items-center gap-2 text-xs font-bold text-gray-400 hover:text-red-500 transition-colors"
            >
              <RotateCcw className="w-4 h-4" /> Varsayılan buluda sıfırla
            </button>
            <button
              onClick={onClose}
              className="text-xs font-bold text-gray-400 hover:text-gray-600 transition-colors"
            >
              Ləğv et
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LocalConnectionModal;
