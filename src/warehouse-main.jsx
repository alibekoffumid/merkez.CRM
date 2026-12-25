import React, { useState, useEffect, useRef } from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { UserProvider, useUser } from './core/UserContext';
import WarehouseModule from './modules/Warehouse';
import PinGuard from './components/PinGuard';
import LocalConnectionModal from './components/Warehouse/LocalConnectionModal';
import { supabase } from './supabaseClient';
import { Toaster, toast } from 'react-hot-toast';
import { Lock, Mail, Server, Database, LogOut, Package, RefreshCw, FolderTree, Truck, Search, Settings, ClipboardList, TrendingUp, BookOpen, Users, User, Percent, ChevronDown, Menu, Hammer, Maximize, Minimize, Folder, KeyRound, FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import './index.css';
import './i18n'; // Initialize translations
import { FlagAZ, FlagRU, FlagGB } from './components/Common/FlagIcons';
import { rentalService } from './services/rentalService';
import { useSupabaseHealth } from './services/supabaseHealth';

const SERVER_INDICATOR_STYLES = {
  online: {
    dotClass: 'bg-emerald-500 animate-pulse',
    btnClass: 'text-gray-400 hover:text-white hover:bg-white/10 border-white/10',
    ping: false
  },
  degraded: {
    dotClass: 'bg-amber-400 animate-pulse',
    btnClass: 'text-amber-300 hover:text-amber-200 bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/40',
    ping: false
  },
  limit: {
    dotClass: 'bg-red-500',
    btnClass: 'text-red-400 hover:text-red-300 bg-red-500/15 hover:bg-red-500/25 border-red-500/50',
    ping: true
  },
  offline: {
    dotClass: 'bg-red-500',
    btnClass: 'text-red-400 hover:text-red-300 bg-red-500/15 hover:bg-red-500/25 border-red-500/50',
    ping: true
  }
};

function getServerIndicatorMeta(health, lang) {
  const status = health?.status || 'online';
  const style = SERVER_INDICATOR_STYLES[status] || SERVER_INDICATOR_STYLES.online;
  const latencyText = health?.latencyMs != null ? ` (${health.latencyMs} ms)` : '';
  const detailText = health?.reason ? ` — ${health.reason}` : '';

  const labels = {
    online:
      lang === 'ru'
        ? `Supabase: Онлайн${latencyText}`
        : lang === 'az'
        ? `Supabase: Aktiv${latencyText}`
        : `Supabase: Online${latencyText}`,
    degraded:
      lang === 'ru'
        ? `Supabase: Задержка или ограничение${detailText}`
        : lang === 'az'
        ? `Supabase: Ləngimə / Məhdudiyyət${detailText}`
        : `Supabase: Degraded${detailText}`,
    limit:
      lang === 'ru'
        ? `Supabase: Проблема с лимитом или доступом!${detailText}`
        : lang === 'az'
        ? `Supabase: Limit və ya giriş xətası!${detailText}`
        : `Supabase: Limit or quota issue!${detailText}`,
    offline:
      lang === 'ru'
        ? `Supabase: Нет соединения${detailText}`
        : lang === 'az'
        ? `Supabase: Bağlantı yoxdur${detailText}`
        : `Supabase: Offline${detailText}`
  };

  return {
    ...style,
    title: labels[status] || labels.online
  };
}

const WarehouseAppContent = () => {
  const { t, i18n } = useTranslation();
  const { profile, loading, activeModules, currentStaff, permissions } = useUser();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [connectionWorking, setConnectionWorking] = useState(null);
  const supabaseHealth = useSupabaseHealth();
  const serverIndicator = getServerIndicatorMeta(supabaseHealth, i18n.language);
  const prevHealthStatusRef = useRef(supabaseHealth.status);

  useEffect(() => {
    const prev = prevHealthStatusRef.current;
    prevHealthStatusRef.current = supabaseHealth.status;
    if (prev !== supabaseHealth.status && supabaseHealth.status === 'limit') {
      toast.error(
        i18n.language === 'ru'
          ? 'Внимание: обнаружено ограничение или лимит Supabase!'
          : i18n.language === 'az'
          ? 'Diqqət: Supabase limiti və ya məhdudiyyət aşkarlandı!'
          : 'Warning: Supabase limit or service restriction detected!',
        { id: 'supabase-limit-alert', duration: 6000 }
      );
    }
  }, [supabaseHealth.status, i18n.language]);
  const [activeTab, setActiveTab] = useState(() => {
    // Check localStorage first if needed, otherwise default to repairs for Master
    return 'finished';
  });
  
  // Set activeTab to repairs if the user is a Master
  useEffect(() => {
    if (currentStaff?.role?.toLowerCase() === 'master') {
      setActiveTab('repairs');
    }
  }, [currentStaff?.role]);

  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(e => console.error(e));
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };
  const [lowStockCount, setLowStockCount] = useState(0);
  const [overdueRentalsCount, setOverdueRentalsCount] = useState(0);
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [showMobileTabs, setShowMobileTabs] = useState(false);
  const langRef = useRef(null);
  const mobileTabsRef = useRef(null);

  // Close menus on click outside
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (langRef.current && !langRef.current.contains(e.target)) {
        setShowLangMenu(false);
      }
      if (mobileTabsRef.current && !mobileTabsRef.current.contains(e.target)) {
        setShowMobileTabs(false);
      }
    };
    if (showLangMenu || showMobileTabs) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [showLangMenu, showMobileTabs]);

  useEffect(() => {
    if (!profile) return;
    const isRestaurant = Array.isArray(activeModules) && activeModules.includes('restaurant');
    const fetchLowStockCount = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const { data: productsData } = await supabase
          .from('products')
          .select('stock_quantity, critical_stock')
          .eq('user_id', profile.id)
          .eq('is_deleted', false);

        const lowProducts = (productsData || []).filter(
          p => parseFloat(p.stock_quantity || 0) < parseFloat(p.critical_stock || 15)
        ).length;

        let lowIngredients = 0;
        if (isRestaurant) {
          const { data: ingredientsData } = await supabase
            .from('ingredients')
            .select('quantity, min_quantity')
            .eq('user_id', profile.id);
          lowIngredients = (ingredientsData || []).filter(
            i => parseFloat(i.quantity || 0) < parseFloat(i.min_quantity || 10)
          ).length;
        }

        setLowStockCount(lowProducts + lowIngredients);
      } catch (err) {
        console.error('Error fetching low stock count:', err);
      }
    };
    fetchLowStockCount();

    const interval = setInterval(fetchLowStockCount, 300000);
    return () => clearInterval(interval);
  }, [profile, activeModules]);

  useEffect(() => {
    if (!profile) return;
    const fetchRentalsBadge = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const count = await rentalService.getOverdueRentalsCount();
        setOverdueRentalsCount(count || 0);
      } catch (e) {}
    };
    fetchRentalsBadge();
    const interval = setInterval(fetchRentalsBadge, 300000);
    return () => clearInterval(interval);
  }, [profile]);

  // Check if we can reach the database on mount
  useEffect(() => {
    const checkConnection = async () => {
      try {
        const { error } = await supabase.from('categories').select('id').limit(1);
        if (error && error.code !== 'PGRST116') {
          throw error;
        }
        setConnectionWorking(true);
      } catch (err) {
        console.error('Database connection test failed:', err);
        setConnectionWorking(false);
        setIsConfigOpen(true); // Open settings modal if connection fails
      }
    };
    checkConnection();
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!email || !password) return;

    setAuthLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password: password
      });
      if (error) throw error;
      toast.success('Sistemə uğurlu giriş!');
    } catch (err) {
      console.error('Login error:', err);
      toast.error(err.message || 'Giriş xətası');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    try {
      setAuthLoading(true);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/warehouse.html`
        }
      });
      if (error) throw error;
    } catch (err) {
      console.error('Google login error:', err);
      toast.error(err.message || 'Google giriş xətası');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
      toast.success('Sistemdən çıxış etdiniz');
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  if (loading || connectionWorking === null) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-[#07071a] text-white">
        <RefreshCw className="w-10 h-10 text-blue-500 animate-spin mb-4" />
        <p className="text-sm font-bold text-gray-400 uppercase tracking-widest">Anbar modulu yüklənir...</p>
      </div>
    );
  }

  // 1. Connection failed/unconfigured state
  if (!connectionWorking) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-[#07071a] text-white p-6 text-center">
        <Database className="w-16 h-16 text-red-500 mb-6 animate-pulse" />
        <h2 className="text-2xl font-black mb-2 tracking-tight">Lokal server tapılmadı</h2>
        <p className="text-gray-400 text-sm max-w-md mb-8 leading-relaxed">
          Məlumat bazasına qoşulmaq mümkün olmadı. Zəhmət olmasa lokal serverin qoşulma parametrlərini yoxlayın.
        </p>
        <button
          onClick={() => setIsConfigOpen(true)}
          className="px-8 py-4 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold text-sm transition-all shadow-xl shadow-blue-900 active:scale-95 flex items-center gap-2"
        >
          <Server className="w-4 h-4" /> Qoşulmanı tənzimlə
        </button>

        <LocalConnectionModal 
          isOpen={isConfigOpen} 
          onClose={() => setIsConfigOpen(false)} 
        />
      </div>
    );
  }

  // 2. Not Logged In State
  if (!profile) {
    return (
      <div className="flex min-h-screen bg-[#07071a] items-center justify-center p-6">
        <div className="bg-white/5 border border-white/10 rounded-[2.5rem] p-8 md:p-12 max-w-md w-full backdrop-blur-md relative overflow-hidden">
          {/* Language Switcher */}
          <div className="absolute top-6 left-6 flex bg-white/5 rounded-lg p-0.5 border border-white/5">
            {['en', 'ru', 'az'].map((lang) => (
              <button
                key={lang}
                onClick={() => i18n.changeLanguage(lang)}
                className={`px-2 py-1 text-[10px] font-bold rounded-lg uppercase transition-all ${
                  i18n.language === lang
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-600/10'
                    : 'text-gray-400 hover:text-white hover:bg-white/5'
                }`}
              >
                {lang}
              </button>
            ))}
          </div>

          {/* Settings button in corner */}
          <button
            onClick={() => setIsConfigOpen(true)}
            className={`absolute top-6 right-6 p-2 border rounded-lg transition-all ${serverIndicator.btnClass}`}
            title={serverIndicator.title}
          >
            <Server className="w-5 h-5" />
            {serverIndicator.ping && (
              <span className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${serverIndicator.dotClass} animate-ping opacity-75`}></span>
            )}
            <span className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${serverIndicator.dotClass}`}></span>
          </button>


          <div className="flex flex-col items-center mb-8">
            <div className="w-16 h-16 overflow-hidden flex items-center justify-center mb-4">
              <img src="/digitall_logo.svg" alt="Logo" className="w-full h-full object-contain" />
            </div>
            <h2 className="text-2xl font-black text-white tracking-tight">{t('warehouse.terminalTitle')}</h2>
            <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest mt-1">{t('warehouse.autonomousTerminal')}</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-6">
            <div className="space-y-2">
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">{t('warehouse.userEmail')}</label>
              <div className="relative">
                <Mail className="absolute left-5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="block w-full pl-14 pr-5 py-4 bg-white/5 border border-white/5 rounded-lg text-white outline-none focus:bg-white/10 focus:border-blue-500/50 transition-all font-bold text-sm"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">{t('warehouse.password')}</label>
              <div className="relative">
                <Lock className="absolute left-5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="block w-full pl-14 pr-5 py-4 bg-white/5 border border-white/5 rounded-lg text-white outline-none focus:bg-white/10 focus:border-blue-500/50 transition-all font-bold text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-4 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold text-sm transition-all shadow-lg shadow-blue-500/10 active:scale-95 disabled:opacity-50 flex items-center justify-center"
            >
              {authLoading ? t('warehouse.loggingIn') : t('warehouse.loginToTerminal')}
            </button>
          </form>

          <div className="mt-6">
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-white/10"></div>
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-[#07071a] px-2 text-gray-500 font-bold tracking-widest uppercase">
                  {t('auth.or') || 'VƏ YA'}
                </span>
              </div>
            </div>

            <button
              onClick={handleGoogleLogin}
              disabled={authLoading}
              className="mt-6 w-full flex items-center justify-center space-x-3 py-4 bg-white/5 border border-white/10 rounded-lg text-white font-bold hover:bg-white/10 transition-all active:scale-[0.98] shadow-sm disabled:opacity-50"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                 <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                 <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                 <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
                 <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
              </svg>
              <span>{t('auth.continueGoogle') || 'Google ilə daxil ol'}</span>
            </button>
          </div>
        </div>

        <LocalConnectionModal 
          isOpen={isConfigOpen} 
          onClose={() => setIsConfigOpen(false)} 
        />
      </div>
    );
  }

  // 3. Authenticated State: Main Warehouse Module View
  const isMaster = permissions.isMaster;

  const navTabs = [
    ...(!isMaster || permissions.canSellProducts || permissions.canManageProducts || permissions.canPerformMovements
      ? [{ id: 'finished', icon: Package, label: t('warehouse.finishedGoods') || 'Готовые товары' }]
      : []),
    ...(false && activeModules?.includes('restaurant') && !isMaster ? [{ id: 'raw', icon: FolderTree, label: t('warehouse.ingredients') || 'Ингредиенты' }] : []),
    ...(permissions.canViewSuppliers ? [{ id: 'suppliers', icon: Truck, label: t('warehouse.suppliers') || 'Поставщики' }] : []),
    ...(!currentStaff && !isMaster ? [{ id: 'files', icon: Folder, label: i18n.language === 'az' ? 'Fayllar' : 'Файлы' }] : []),
    ...(permissions.canViewRepairsAndRentals ? [
      { id: 'repairs', icon: Hammer, label: i18n.language === 'az' ? 'Təmir' : i18n.language === 'ru' ? 'Ремонт' : 'Repairs' },
      { id: 'rentals', icon: KeyRound, label: i18n.language === 'az' ? 'İcarə' : i18n.language === 'ru' ? 'Аренда' : 'Rentals', badge: overdueRentalsCount > 0 ? overdueRentalsCount : null }
    ] : []),
    ...(permissions.canViewHistory ? [{ id: 'history', icon: Search, label: t('warehouse.history') || 'История' }] : []),
    ...(permissions.canManageStocktake ? [{ id: 'stocktake', icon: ClipboardList, label: t('warehouse.stocktake') || 'Инвентаризация' }] : []),
    ...(permissions.canViewReports ? [{ id: 'reports', icon: TrendingUp, label: t('warehouse.reports') || 'Отчеты', badge: lowStockCount > 0 ? lowStockCount : null }] : []),
    ...(permissions.canManageClientsAndDebts ? [
      { id: 'debts', icon: BookOpen, label: t('crm.debtBook') || 'Книга долгов' },
      { id: 'clients', icon: User, label: i18n.language === 'az' ? 'Müştərilər' : i18n.language === 'ru' ? 'Клиенты' : 'Clients' }
    ] : []),
    ...(permissions.canManageSettingsAndStaff ? [
      { id: 'staff', icon: Users, label: i18n.language === 'az' ? 'Heyət' : i18n.language === 'ru' ? 'Персонал' : 'Staff' }
    ] : []),
    ...(permissions.canManageSettings ? [
      { id: 'settings', icon: Settings, label: t('common.settings') || 'Настройки' }
    ] : []),
    ...((!currentStaff || currentStaff === 'owner' || ['owner', 'admin'].includes(String(currentStaff?.role || '').toLowerCase())) ? [
      { id: 'expense_notes', icon: FileText, label: i18n.language === 'az' ? 'Xərclər' : i18n.language === 'ru' ? 'Расходы' : 'Expenses' }
    ] : [])
  ];

  const activeTabItem = navTabs.find(t => t.id === activeTab) || navTabs[0];

  return (
    <div className="fixed inset-0 bg-gray-50 flex flex-col overflow-hidden">
      {/* Header bar for standalone terminal */}
      <header className="bg-[#07071a] text-white px-4 md:px-6 py-3 md:py-4 flex flex-col md:flex-row md:items-center justify-between border-b border-white/5 shrink-0 gap-3">
        <div className="flex items-center justify-between w-full md:w-auto gap-3">
          <div className="flex items-center gap-3 md:gap-6">
            {/* Mobile Tabs Dropdown (Burger Menu) */}
            <div className="md:hidden relative shrink-0" ref={mobileTabsRef}>
              <button
                onClick={() => setShowMobileTabs(!showMobileTabs)}
                className="w-8 h-8 flex items-center justify-center bg-white/5 border border-white/10 rounded-lg text-gray-300 hover:text-white transition-all shadow-sm relative"
              >
                <Menu className="w-5 h-5" />
                {activeTabItem?.badge && (
                  <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-1 bg-red-500 text-white text-[9px] font-black rounded-full flex items-center justify-center shadow-sm">
                    {activeTabItem.badge}
                  </span>
                )}
              </button>

              {showMobileTabs && (
                <>
                  <div 
                    className="fixed inset-0 bg-black/60 z-[60] animate-in fade-in md:hidden" 
                    onClick={() => setShowMobileTabs(false)} 
                  />
                  <div className="fixed inset-y-0 left-0 w-72 bg-[#0c0c28] border-r border-white/10 shadow-2xl z-[70] p-4 flex flex-col animate-in slide-in-from-left md:hidden">
                    <div className="flex items-center gap-3 mb-8 px-2 mt-2">
                      <div className="w-8 h-8 shrink-0">
                        <img src="/digitall_logo.svg" alt="Logo" className="w-full h-full object-contain" />
                      </div>
                      <span className="text-white font-black text-lg tracking-wide">MERKEZ CRM</span>
                    </div>
                    
                    <div className="flex flex-col gap-1 overflow-y-auto no-scrollbar flex-1 pb-10">
                      {navTabs.map((tab) => {
                        const Icon = tab.icon;
                        const isActive = activeTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            onClick={() => {
                              setActiveTab(tab.id);
                              setShowMobileTabs(false);
                            }}
                            className={`flex items-center gap-3.5 w-full px-4 py-3.5 rounded-xl text-sm font-bold transition-all ${
                              isActive
                                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                                : 'text-gray-400 hover:text-white hover:bg-white/5'
                            }`}
                          >
                            <Icon className="w-5 h-5 shrink-0" />
                            <span className="truncate flex-1 text-left">{tab.label}</span>
                            {tab.badge && (
                              <span className="min-w-[18px] h-[18px] px-1 bg-red-500 text-white text-[10px] font-black rounded-full flex items-center justify-center shadow-sm">
                                {tab.badge}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Desktop Logo */}
            <div className="hidden md:flex w-10 h-10 overflow-hidden items-center justify-center shrink-0">
              <img src="/digitall_logo.svg" alt="Logo" className="w-full h-full object-contain" />
            </div>

            {/* Navigation Tabs (Desktop) */}
            <div className="hidden md:flex bg-white/5 rounded-lg p-0.5 border border-white/10 shrink-0 overflow-x-auto lg:overflow-visible no-scrollbar flex-nowrap max-w-full lg:max-w-none">
              {navTabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                      isActive
                        ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                        : 'text-gray-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                    {tab.badge && (
                      <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 bg-red-500 text-white text-[10px] font-black rounded-full flex items-center justify-center animate-pulse shadow-sm">
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mobile Search Portal Target */}
          <div id="mobile-header-search-portal" className="flex-1 md:hidden min-w-[120px]"></div>

          {/* Mobile Header Controls */}
          <div className="flex items-center gap-1.5 md:hidden shrink-0">
            <div className="relative">
              <button
                onClick={() => setShowLangMenu(!showLangMenu)}
                className="flex items-center gap-1 bg-white/5 border border-white/10 text-gray-300 rounded-lg px-2 h-8 text-[10px] font-bold transition-all"
              >
                {i18n.language.toUpperCase()}
                <span className="text-[7px]">▼</span>
              </button>

              {showLangMenu && (
                <div className="absolute right-0 top-full mt-1 z-50 bg-[#0c0c28] border border-white/10 rounded-lg shadow-2xl py-1 w-20 animate-in fade-in zoom-in-95">
                  {[
                    { value: 'az', label: 'AZ' },
                    { value: 'ru', label: 'RU' },
                    { value: 'en', label: 'EN' }
                  ].map(item => (
                    <button
                      key={item.value}
                      onClick={() => {
                        i18n.changeLanguage(item.value);
                        setShowLangMenu(false);
                      }}
                      className={`w-full text-center py-1.5 text-[10px] font-bold hover:bg-white/5 transition-colors block ${i18n.language === item.value ? 'text-blue-400' : 'text-gray-400'}`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              onClick={() => setIsConfigOpen(true)}
              className={`w-8 h-8 flex items-center justify-center border rounded-lg transition-all relative ${serverIndicator.btnClass}`}
              title={serverIndicator.title}
            >
              <Server className="w-4 h-4" />
              {serverIndicator.ping && (
                <span className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${serverIndicator.dotClass} animate-ping opacity-75`}></span>
              )}
              <span className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${serverIndicator.dotClass}`}></span>
            </button>

            <button
              onClick={handleLogout}
              className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-red-400 hover:bg-red-500/10 border border-white/10 rounded-lg transition-all"
              title="Sistemdən çıx"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="hidden md:flex items-center gap-2">
          <button
            onClick={toggleFullscreen}
            className="w-9 h-9 flex items-center justify-center text-gray-400 hover:text-white hover:bg-white/10 border border-white/10 rounded-lg transition-all"
            title={isFullscreen ? "Kiçilt" : "Tam ekran (F11)"}
          >
            {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
          </button>

          <button
            onClick={() => setIsConfigOpen(true)}
            className={`w-9 h-9 flex items-center justify-center border rounded-lg transition-all relative ${serverIndicator.btnClass}`}
            title={serverIndicator.title}
          >
            <Server className="w-4 h-4" />
            {serverIndicator.ping && (
              <span className={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${serverIndicator.dotClass} animate-ping opacity-75`}></span>
            )}
            <span className={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${serverIndicator.dotClass}`}></span>
          </button>

          <button
            onClick={handleLogout}
            className="w-9 h-9 flex items-center justify-center text-gray-400 hover:text-red-400 hover:bg-red-500/10 border border-white/10 rounded-lg transition-all"
            title="Sistemdən çıx"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main content container */}
      <main className="flex-1 overflow-hidden p-2.5 md:p-4 md:pb-2 flex flex-col">
        <PinGuard moduleId="warehouse">
          <WarehouseModule activeTab={activeTab} setActiveTab={setActiveTab} />
        </PinGuard>
      </main>

      <LocalConnectionModal 
        isOpen={isConfigOpen} 
        onClose={() => setIsConfigOpen(false)} 
      />
    </div>
  );
};

// Globally prevent number inputs from changing value on scroll
document.addEventListener('wheel', function(event) {
  if (document.activeElement.type === 'number') {
    document.activeElement.blur();
  }
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <HashRouter>
      <UserProvider>
        <WarehouseAppContent />
        <Toaster position="top-right" containerStyle={{ zIndex: 9999999 }} />
      </UserProvider>
    </HashRouter>
  </React.StrictMode>
);
