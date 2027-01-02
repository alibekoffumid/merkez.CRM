import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Package, Search, Plus, Filter, AlertTriangle, CheckCircle2, FolderTree, Folder, FolderOpen, MoreVertical, Loader2, Pencil, Trash2, Image as ImageIcon, Truck, Upload, CheckSquare, Square, CornerDownRight, Settings, ChevronRight, ChevronDown, ChevronUp, ArrowRightLeft, Minus, Menu, X, HelpCircle, DollarSign, TrendingUp, Printer, Camera, Sparkles, ChevronLeft, ChevronsLeft, ChevronsRight, Percent, Tag, Type, Eye, RotateCw, Receipt, User, RotateCcw, ArrowLeftRight, Wallet, KeyRound, Send, Calculator, GripVertical, Download, HardDrive, FileText } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import { requestPersistentStorage, saveScopeSnapshot, loadScopeSnapshot, exportFullBackupFile, dedupeRowsById } from '../../services/warehouseLocalBackup';
import { adjustProductStockAtomic } from '../../services/stockService';
import { reverseProductBonusesForSale } from '../../services/bonusService';
import ProductStickerTemplate from './ProductStickerTemplate';
import AddProductModal from './AddProductModal';
import AddCategoryModal from './AddCategoryModal';
import EditProductModal from './EditProductModal';
import EditCategoryModal from './EditCategoryModal';
import BulkRenameModal from './BulkRenameModal';
import AddIngredientModal from './AddIngredientModal';
import EditIngredientModal from './EditIngredientModal';
import ModalPortal from '../../components/Common/ModalPortal';
import { useUser } from '../../core/UserContext';
import SuppliersList from './SuppliersList';
import RentProductModal from './RentProductModal';
import WarehouseRentals from './WarehouseRentals';
import AddSupplierModal from './AddSupplierModal';
import EditSupplierModal from './EditSupplierModal';
import ReceiveStockModal from './ReceiveStockModal';
import ProductImportModal from './ProductImportModal';
import DateRangePicker from '../../components/Common/DateRangePicker';
import Dropdown from '../../components/Common/Dropdown';
import WarehouseSettings from './WarehouseSettings';
import AdminExpenseNotes from './AdminExpenseNotes';
import DispatchStockModal from './DispatchStockModal';
import TransferStockModal from './TransferStockModal';
import WarehouseTour from './WarehouseTour';
import WarehouseStocktake from './WarehouseStocktake';
import WarehouseReports from './WarehouseReports';
import { ReportPeriodSelector } from './WarehouseEfficiencyCharts';
import WarehouseSkeleton from './WarehouseSkeleton';
import WarehouseFiles from './WarehouseFiles';
import DailySalesReportModal from '../../components/Reports/DailySalesReportModal';
import CreditCalculatorModal from './CreditCalculatorModal';

import SellProductModal from './SellProductModal';
import SaleDetailModal, { parseSaleNote, formatUnitName, getChannelBadge } from './SaleDetailModal';
import ProductReturnModal from './ProductReturnModal';
import CashboxExpensesModal from './CashboxExpensesModal';
import { printThermalReceipt57mm, printThermalReturnReceipt57mm } from './thermalReceiptService';
import { formatCategoriesHierarchically, getSupplierCurrency, getCategoryDepthColor, CURRENCY_OPTIONS, getCurrencySymbol } from './categoryUtils';
import { parseProductAttributes } from './productAttributesHelper';
import WarehouseStaffManager from './WarehouseStaffManager';
import WarehouseClientManager from './WarehouseClientManager';
import WarehouseRepairs from './WarehouseRepairs';
import DebtBook from '../CRM/DebtBook';
import ConfirmModal from '../../components/Common/ConfirmModal';
import CameraScannerModal from '../../components/Common/CameraScannerModal';
import { toast } from 'react-hot-toast';
import { createWarehousePrintJob, isCentralWarehouseName } from '../../services/printJobService';

export const getFactoryPrice = (item, suppliers = []) => {
  if (!item) return '';
  let rawVal = '';
  if (item.factory_price) rawVal = String(item.factory_price).trim();
  const desc = item.description || '';
  if (!rawVal) {
    if (desc.includes('Zavod qiyməti:')) {
      rawVal = desc.split('Zavod qiyməti:')[1].split('\n')[0].trim();
    } else if (desc.includes('Zavod qiym?ti:')) {
      rawVal = desc.split('Zavod qiym?ti:')[1].split('\n')[0].trim();
    } else {
      const match = desc.match(/zavod(?:\s*qiym[əe\?]ti)?\s*:\s*([^\n\r]+)/i);
      if (match && match[1]) {
        rawVal = match[1].trim();
      }
    }
  }

  if (!rawVal) return '';

  const cleanNumber = rawVal.replace(/[₼$￥¥€₺\s]/g, '').trim();

  // If rawVal explicitly contains a currency symbol, respect it directly
  if (rawVal.includes('$')) return `$${cleanNumber}`;
  if (rawVal.includes('¥') || rawVal.includes('￥')) return `¥${cleanNumber}`;
  if (rawVal.includes('₼')) return `₼${cleanNumber}`;
  if (rawVal.includes('₺') || rawVal.toUpperCase().includes('TRY') || rawVal.toUpperCase().includes('TL')) return `₺${cleanNumber}`;

  const sup = (suppliers || []).find(s => s.id === item.supplier_id);
  const supName = sup?.name || sup?.company_name || item.suppliers?.name || '';
  const currency = getSupplierCurrency(supName);

  if (currency) {
    const num = parseFloat(cleanNumber);
    if (!isNaN(num) && !cleanNumber.includes('-')) {
      return `${currency}${num.toFixed(2)}`;
    }
    return `${currency}${cleanNumber || rawVal}`;
  }

  return rawVal;
};

export const detectProductPriceCurrency = (p, type = 'sale', suppliers = []) => {
  if (!p) return 'AZN';
  if (type === 'factory') {
    const rawFp = getFactoryPrice(p, suppliers);
    if (!rawFp) return 'USD';
    if (rawFp.includes('₼') || rawFp.toUpperCase().includes('AZN')) return 'AZN';
    if (rawFp.includes('¥') || rawFp.includes('￥') || rawFp.toUpperCase().includes('UAN') || rawFp.toUpperCase().includes('CNY')) return 'UAN';
    if (rawFp.includes('₺') || rawFp.toUpperCase().includes('TRY') || rawFp.toUpperCase().includes('TL')) return 'TRY';
    if (rawFp.includes('$') || rawFp.toUpperCase().includes('USD')) return 'USD';

    const sup = (suppliers || []).find(s => s.id === p.supplier_id);
    const supName = sup?.name || sup?.company_name || p.suppliers?.name || '';
    const supCurr = getSupplierCurrency(supName);
    if (supCurr === '₼') return 'AZN';
    if (supCurr === '¥' || supCurr === '￥') return 'UAN';
    if (supCurr === '₺') return 'TRY';
    if (supCurr === '$') return 'USD';

    return 'USD';
  }

  // Cost and Sale price currency
  if (p.currency) {
    const c = String(p.currency).toUpperCase();
    if (c.includes('USD') || c === '$') return 'USD';
    if (c.includes('TRY') || c.includes('TL') || c === '₺') return 'TRY';
    if (c.includes('UAN') || c.includes('CNY') || c === '¥' || c === '￥') return 'UAN';
    if (c.includes('AZN') || c === '₼') return 'AZN';
  }
  return 'AZN';
};

const WarehouseModule = ({ activeTab: propActiveTab, setActiveTab: propSetActiveTab }) => {
  const { t, i18n } = useTranslation();
  const { profile, activeModules, currentStaff, permissions } = useUser();
  const canSeeCostAndFactoryPrices = permissions.canViewCostPrices;
  const isAdmin = permissions.isOwnerOrAdmin;
  const canDeleteHistory = permissions.canDeleteHistory;
  const canEditSalePaymentAndChannel = permissions.canEditSalePaymentAndChannel;
  const canManageProducts = permissions.canManageProducts;
  const canPerformMovements = permissions.canPerformMovements;
  const canSellProducts = permissions.canSellProducts;
  const canAccessCashbox = permissions.canAccessCashbox;
  const canViewSuppliers = permissions.canViewSuppliers;
  const canViewHistory = permissions.canViewHistory;
  const canViewReports = permissions.canViewReports;
  const canViewDailyZReport = permissions.canViewDailyZReport;
  const canManageStocktake = permissions.canManageStocktake;
  const canViewRepairsAndRentals = permissions.canViewRepairsAndRentals;
  const canManageSettingsAndStaff = permissions.canManageSettingsAndStaff;
  const canManageSettings = permissions.canManageSettings;
  const isPureAdmin = !currentStaff || currentStaff === 'owner' || ['owner', 'admin'].includes(String(currentStaff?.role || '').toLowerCase());
  const [isDesktopHeader, setIsDesktopHeader] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  );
  const [headerPortalEl, setHeaderPortalEl] = useState(null);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => {
      setIsDesktopHeader(mq.matches);
      setHeaderPortalEl(document.getElementById('warehouse-header-actions-portal'));
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  const isRestaurantActive = activeModules.includes('restaurant');
  const [showDailySalesReportModal, setShowDailySalesReportModal] = useState(false);
  const [localActiveTab, localSetActiveTab] = useState('finished');
  const activeTab = propActiveTab || localActiveTab;
  const setActiveTab = propSetActiveTab || localSetActiveTab;
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [categorySearchTerm, setCategorySearchTerm] = useState('');
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [receipts, setReceipts] = useState([]);
  const [dispatches, setDispatches] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [historyFilter, setHistoryFilter] = useState(null); // supplier_id
  const [historySearchTerm, setHistorySearchTerm] = useState('');
  const [historyTab, setHistoryTab] = useState('sales'); // 'sales' | 'receipts' | 'dispatches'
  const [salesChannelFilter, setSalesChannelFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [selectedSaleIds, setSelectedSaleIds] = useState([]);
  const [expandedSaleGroupKeys, setExpandedSaleGroupKeys] = useState([]);
  const [isSendingToWarehouse, setIsSendingToWarehouse] = useState(false);
  const [showCategorySidebar, setShowCategorySidebar] = useState(window.innerWidth > 1536);
  const [categorySidebarWidth, setCategorySidebarWidth] = useState(() => {
    const saved = localStorage.getItem('warehouse_category_sidebar_width');
    return saved ? parseInt(saved, 10) : null;
  });
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);

  // Draggable floating bottom action bar for selected items
  const [floatingBarPos, setFloatingBarPos] = useState(() => {
    try {
      const saved = localStorage.getItem('warehouse_floating_bar_pos');
      return saved ? JSON.parse(saved) : null;
    } catch (e) {
      return null;
    }
  });
  const floatingBarRef = useRef(null);
  const dragStartRef = useRef(null);
  const isDraggingBarRef = useRef(false);

  useEffect(() => {
    const handleResize = () => {
      setFloatingBarPos(prev => {
        if (!prev) return null;
        const el = floatingBarRef.current;
        const barWidth = el?.offsetWidth || 340;
        const barHeight = el?.offsetHeight || 50;
        const maxX = window.innerWidth - barWidth - 8;
        const maxY = window.innerHeight - barHeight - 8;
        if (prev.x > maxX || prev.y > maxY) {
          const clamped = {
            x: Math.max(8, Math.min(maxX, prev.x)),
            y: Math.max(8, Math.min(maxY, prev.y))
          };
          try {
            localStorage.setItem('warehouse_floating_bar_pos', JSON.stringify(clamped));
          } catch (e) {}
          return clamped;
        }
        return prev;
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handlePointerDownFloatingBar = (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.target.closest('button') || e.target.closest('input')) return;

    const el = floatingBarRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    dragStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initialLeft: rect.left,
      initialTop: rect.top,
      hasMoved: false
    };

    try {
      el.setPointerCapture(e.pointerId);
    } catch (err) {}

    const onPointerMove = (moveEvt) => {
      if (!dragStartRef.current) return;
      const dx = moveEvt.clientX - dragStartRef.current.startX;
      const dy = moveEvt.clientY - dragStartRef.current.startY;
      if (!dragStartRef.current.hasMoved && Math.hypot(dx, dy) < 4) return;
      
      dragStartRef.current.hasMoved = true;
      isDraggingBarRef.current = true;

      const barWidth = el.offsetWidth || 340;
      const barHeight = el.offsetHeight || 50;

      let newX = dragStartRef.current.initialLeft + dx;
      let newY = dragStartRef.current.initialTop + dy;

      const minX = 8;
      const maxX = window.innerWidth - barWidth - 8;
      const minY = 8;
      const maxY = window.innerHeight - barHeight - 8;

      newX = Math.max(minX, Math.min(maxX, newX));
      newY = Math.max(minY, Math.min(maxY, newY));

      setFloatingBarPos({ x: newX, y: newY });
    };

    const onPointerUp = (upEvt) => {
      try {
        el.releasePointerCapture(upEvt.pointerId);
      } catch (err) {}
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);

      if (dragStartRef.current?.hasMoved) {
        setFloatingBarPos(current => {
          if (current) {
            try {
              localStorage.setItem('warehouse_floating_bar_pos', JSON.stringify(current));
            } catch (err) {}
          }
          return current;
        });
      }

      setTimeout(() => {
        isDraggingBarRef.current = false;
        dragStartRef.current = null;
      }, 50);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const getTodayDateString = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const formatHistoryDateTime = (dateVal, createdAtVal) => {
    let dateObj = null;
    let timeStr = '';

    if (createdAtVal) {
      const cDate = new Date(createdAtVal);
      if (!isNaN(cDate.getTime())) {
        dateObj = cDate;
        timeStr = cDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
      }
    }

    if (dateVal) {
      const dDate = new Date(dateVal);
      if (!isNaN(dDate.getTime())) {
        if (!dateObj) {
          dateObj = dDate;
        } else {
          const dDateOnly = typeof dateVal === 'string' ? dateVal.split('T')[0] : '';
          const cLocalDate = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
          const cUtcDate = dateObj.toISOString().split('T')[0];
          // If dDateOnly matches the UTC date of dateObj but differs from local calendar date,
          // it was caused by the midnight UTC offset bug: do NOT overwrite dateObj with dDate!
          const isUtcOffsetBug = dDateOnly && dDateOnly === cUtcDate && dDateOnly !== cLocalDate;
          if (dDateOnly && dDateOnly !== cLocalDate && !isUtcOffsetBug) {
            dateObj = dDate;
          }
        }
        if (!timeStr && typeof dateVal === 'string' && (dateVal.includes('T') || dateVal.includes(':'))) {
          timeStr = dDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
        }
      }
    }

    if (!dateObj) return { dateStr: '—', timeStr: '' };

    const dateStr = dateObj.toLocaleDateString(i18n.language === 'az' ? 'az-AZ' : i18n.language === 'ru' ? 'ru-RU' : 'en-US', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });

    return { dateStr, timeStr };
  };

  const startResizingSidebar = (e) => {
    e.preventDefault();
    setIsResizingSidebar(true);
    const startX = e.clientX;
    const sidebarEl = document.getElementById('tour-categories');
    const startWidth = sidebarEl ? sidebarEl.getBoundingClientRect().width : 380;

    const onMouseMove = (moveEvent) => {
      const newWidth = Math.max(280, Math.min(750, startWidth + (moveEvent.clientX - startX)));
      setCategorySidebarWidth(newWidth);
    };

    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      setIsResizingSidebar(false);
      setCategorySidebarWidth((currentWidth) => {
        if (currentWidth) {
          localStorage.setItem('warehouse_category_sidebar_width', currentWidth.toString());
        }
        return currentWidth;
      });
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  const resetSidebarWidth = () => {
    setCategorySidebarWidth(null);
    localStorage.removeItem('warehouse_category_sidebar_width');
  };
  const [startDate, setStartDate] = useState(() => getTodayDateString());
  const [endDate, setEndDate] = useState(() => getTodayDateString());
  const [loading, setLoading] = useState(true);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [offlineBackupNotice, setOfflineBackupNotice] = useState(null);
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [showAddIngredient, setShowAddIngredient] = useState(false);
  const [showAddSupplier, setShowAddSupplier] = useState(false);
  const [showReceiveStock, setShowReceiveStock] = useState(false);
  const [showDispatchStock, setShowDispatchStock] = useState(false);
  const [activeRepairsMap, setActiveRepairsMap] = useState({});
  const [showTransferStock, setShowTransferStock] = useState(false);
  const [showSellProduct, setShowSellProduct] = useState(false);
  const [showRentProduct, setShowRentProduct] = useState(false);
  const [showCashboxModal, setShowCashboxModal] = useState(false);
  const [showCreditCalculator, setShowCreditCalculator] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [editingCategory, setEditingCategory] = useState(null);
  const [editingIngredient, setEditingIngredient] = useState(null);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'in' | 'low' | 'out'
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [priceFilter, setPriceFilter] = useState({ min: '', max: '', type: 'sale', currency: 'all' });
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [showPriceFilterDropdown, setShowPriceFilterDropdown] = useState(false);
  const priceFilterRef = useRef(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [receiptToDelete, setReceiptToDelete] = useState(null);
  const [dispatchToDelete, setDispatchToDelete] = useState(null);
  const [selectedSaleDetail, setSelectedSaleDetail] = useState(null);
  const [saleToReturn, setSaleToReturn] = useState(null);
  const [reportsRefreshTrigger, setReportsRefreshTrigger] = useState(0);
  const [reportsPeriod, setReportsPeriod] = useState('30days');
  const [reportsCustomDateRange, setReportsCustomDateRange] = useState({ start: '', end: '' });
  const [mainBarcodeMode, setMainBarcodeMode] = useState(() => {
    try {
      return localStorage.getItem('crm_scanner_mode') !== 'false';
    } catch (e) {
      return true;
    }
  });
  const mainBarcodeInputRef = useRef(null);
  const [showCameraScanner, setShowCameraScanner] = useState(false);
  const [showBulkCategoryModal, setShowBulkCategoryModal] = useState(false);
  const [bulkSelectedCategoryId, setBulkSelectedCategoryId] = useState('');
  const [showBulkSupplierModal, setShowBulkSupplierModal] = useState(false);
  const [bulkSelectedSupplierId, setBulkSelectedSupplierId] = useState('');
  const [showBulkPriceModal, setShowBulkPriceModal] = useState(false);
  const [bulkPriceTab, setBulkPriceTab] = useState('exact'); // 'exact' | 'relative'
  const [bulkExactPrices, setBulkExactPrices] = useState({
    price: '',
    purchase_price: '',
    factory_price: '',
    currency: ''
  });
  const [bulkRelativeConfig, setBulkRelativeConfig] = useState({
    target: 'price', // 'price' | 'purchase_price' | 'both'
    action: 'increase', // 'increase' | 'decrease'
    type: 'percent', // 'percent' | 'amount'
    value: ''
  });
  const [showBulkRenameModal, setShowBulkRenameModal] = useState(false);
  const [selectedItems, setSelectedItems] = useState([]);
  const [expandedCategories, setExpandedCategories] = useState([]);

  const selectedProductsList = useMemo(() => {
    if (!selectedItems || selectedItems.length === 0) return [];
    const idSet = new Set(selectedItems);
    return (products || []).filter(p => idSet.has(p.id));
  }, [selectedItems, products]);
  const [warehouses, setWarehouses] = useState([]);
  const [currentWarehouseId, setCurrentWarehouseId] = useState(() => {
    try {
      return localStorage.getItem('warehouse_active_id') || null;
    } catch (e) {
      return null;
    }
  });
  const [showAddWarehouse, setShowAddWarehouse] = useState(false);
  const [showTour, setShowTour] = useState(false);
  const [printingItems, setPrintingItems] = useState(null);
  const [serverSearchResults, setServerSearchResults] = useState([]);
  const [isSearchingServer, setIsSearchingServer] = useState(false);
  const menuRef = useRef(null);
  const filterRef = useRef(null);
  const currentWarehouseIdRef = useRef(currentWarehouseId);
  currentWarehouseIdRef.current = currentWarehouseId;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const categoriesRef = useRef(categories);
  categoriesRef.current = categories;
  const initialFetchWarehouseRef = useRef(null);
  const loadedHistoryKeyRef = useRef(null);

  // Auto-recover data when returning to tab/window if products are empty
  useEffect(() => {
    const handleFocus = () => {
      if (products.length === 0 && profileRef.current?.id && currentWarehouseIdRef.current) {
        fetchProducts(currentWarehouseIdRef.current);
      }
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [products.length]);

  // Debounced server-side product search strictly within the current warehouse
  useEffect(() => {
    const term = searchTerm.trim();
    if (!term || !profile?.id) {
      setServerSearchResults([]);
      setIsSearchingServer(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearchingServer(true);
      try {
        const safeTerm = term.replace(/[%_,()]/g, ' ');
        let query = supabase
          .from('products')
          .select('*, categories(name), warehouses(name)')
          .eq('is_deleted', false)
          .eq('user_id', profile.id);

        const termNoDash = safeTerm.replace(/[-\s]/g, '');
        const termWildcard = safeTerm.replace(/[-\s]+/g, '%');
        const orClauses = [
          'barcode.ilike.%' + safeTerm + '%',
          'name.ilike.%' + safeTerm + '%',
          'name.ilike.%' + termNoDash + '%',
          'name.ilike.%' + termWildcard + '%',
          'barcode.ilike.%' + termNoDash + '%'
        ].join(',');
        query = query.or(orClauses);

        if (currentWarehouseId) {
          query = query.eq('warehouse_id', currentWarehouseId);
        }

        const { data, error } = await query.limit(100);

        if (!error && data) {
          const strictlyCurrentWarehouseData = currentWarehouseId
            ? data.filter(p => p.warehouse_id === currentWarehouseId)
            : data;
          setServerSearchResults(strictlyCurrentWarehouseData);
        }
      } catch (err) {
        console.error('Error in server search:', err);
      } finally {
        setIsSearchingServer(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchTerm, profile?.id, currentWarehouseId]);

  useEffect(() => {
    if (profile?.id) {
      requestPersistentStorage();
      fetchAll();
    }
  }, [profile?.id]);

  useEffect(() => {
    if (!currentWarehouseId) return;
    if (initialFetchWarehouseRef.current === currentWarehouseId) {
      initialFetchWarehouseRef.current = null;
      return;
    }
    fetchProducts(currentWarehouseId);
    if (isRestaurantActive) {
      fetchIngredients(currentWarehouseId);
    }
    loadedHistoryKeyRef.current = null;
    if (activeTabRef.current === 'history' && profileRef.current?.id) {
      loadedHistoryKeyRef.current = `${profileRef.current.id}_${currentWarehouseId}`;
      fetchReceipts(currentWarehouseId);
      fetchDispatches(currentWarehouseId);
    }
  }, [currentWarehouseId]);

  // Lazy-load history (dispatches & receipts) only when the History tab is opened
  useEffect(() => {
    if (activeTab === 'history' && profile?.id && currentWarehouseId) {
      const hKey = `${profile.id}_${currentWarehouseId}`;
      if (loadedHistoryKeyRef.current !== hKey) {
        loadedHistoryKeyRef.current = hKey;
        fetchReceipts(currentWarehouseId);
        fetchDispatches(currentWarehouseId);
      }
    }
  }, [activeTab, currentWarehouseId, profile?.id]);

  useEffect(() => {
    if (!isRestaurantActive && activeTab === 'raw') {
      setActiveTab('finished');
    }
  }, [isRestaurantActive]);

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpenMenuId(null);
      }
      if (filterRef.current && !filterRef.current.contains(e.target)) {
        setShowFilterDropdown(false);
      }
      if (priceFilterRef.current && !priceFilterRef.current.contains(e.target)) {
        setShowPriceFilterDropdown(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    const hasSeenTour = localStorage.getItem('warehouse_tour_seen');
    if (!hasSeenTour && warehouses.length > 0) {
      const timer = setTimeout(() => setShowTour(true), 1500);
      return () => clearTimeout(timer);
    }
  }, [warehouses.length]);

  // Scoped, debounced Realtime updates (in-place product patch on UPDATE to avoid full-catalog egress)
  useEffect(() => {
    if (!profile?.id || !currentWarehouseId) return;

    let prodTimer = null;
    let catTimer = null;
    let dispTimer = null;
    let recTimer = null;

    const scheduleFetch = (timerRefSetter, getter, fn, delay = 2500) => {
      const existing = getter();
      if (existing) clearTimeout(existing);
      timerRefSetter(setTimeout(fn, delay));
    };

    const prodChannel = supabase
      .channel(`warehouse-products-${currentWarehouseId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'products', filter: `warehouse_id=eq.${currentWarehouseId}` },
        (payload) => {
          if (payload?.eventType === 'UPDATE' && payload.new?.id) {
            const updatedRow = { ...payload.new };
            if (!canSeeCostAndFactoryPrices) {
              delete updatedRow.purchase_price;
              delete updatedRow.factory_price;
            }
            if (updatedRow.is_deleted) {
              setProducts(prev => prev.filter(p => p.id !== updatedRow.id));
              return;
            }
            let foundInState = false;
            setProducts(prev => prev.map(p => {
              if (p.id !== updatedRow.id) return p;
              foundInState = true;
              const matchedCat = updatedRow.category_id && updatedRow.category_id !== p.category_id
                ? (categoriesRef.current || []).find(c => c.id === updatedRow.category_id)
                : null;
              return {
                ...p,
                ...updatedRow,
                categories: matchedCat ? { name: matchedCat.name } : p.categories
              };
            }));
            if (foundInState) return;
          }
          scheduleFetch((t) => { prodTimer = t; }, () => prodTimer, () => fetchProducts(currentWarehouseId), 3000);
        }
      )
      .subscribe();

    const catChannel = supabase
      .channel(`warehouse-categories-${profile.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'categories', filter: `user_id=eq.${profile.id}` },
        () => {
          scheduleFetch((t) => { catTimer = t; }, () => catTimer, () => fetchCategories(), 3000);
        }
      )
      .subscribe();

    const dispatchChannel = supabase
      .channel(`warehouse-dispatches-${currentWarehouseId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'stock_dispatches', filter: `warehouse_id=eq.${currentWarehouseId}` },
        () => {
          if (activeTabRef.current === 'history') {
            scheduleFetch((t) => { dispTimer = t; }, () => dispTimer, () => fetchDispatches(currentWarehouseId), 2500);
          } else {
            loadedHistoryKeyRef.current = null;
          }
        }
      )
      .subscribe();

    const receiptChannel = supabase
      .channel(`warehouse-receipts-${currentWarehouseId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'stock_receipts', filter: `warehouse_id=eq.${currentWarehouseId}` },
        () => {
          if (activeTabRef.current === 'history') {
            scheduleFetch((t) => { recTimer = t; }, () => recTimer, () => fetchReceipts(currentWarehouseId), 2500);
          } else {
            loadedHistoryKeyRef.current = null;
          }
        }
      )
      .subscribe();

    return () => {
      if (prodTimer) clearTimeout(prodTimer);
      if (catTimer) clearTimeout(catTimer);
      if (dispTimer) clearTimeout(dispTimer);
      if (recTimer) clearTimeout(recTimer);
      supabase.removeChannel(prodChannel);
      supabase.removeChannel(catChannel);
      supabase.removeChannel(dispatchChannel);
      supabase.removeChannel(receiptChannel);
    };
  }, [profile?.id, currentWarehouseId, canSeeCostAndFactoryPrices]);

  const fetchAll = async () => {
    setLoading(true);
    setLoadingProducts(true);
    // Fetch warehouses first to get the current context
    const activeWId = await fetchWarehouses();
    if (activeWId) {
      initialFetchWarehouseRef.current = activeWId;
    }

    const tasks = [
      fetchCategories(),
      fetchProducts(activeWId),
      fetchSuppliers()
    ];

    if (isRestaurantActive) {
      tasks.push(fetchIngredients(activeWId));
    }
    if (canViewRepairsAndRentals) {
      tasks.push(fetchActiveRepairs());
    }
    if (activeTabRef.current === 'history' && profile?.id && activeWId) {
      loadedHistoryKeyRef.current = `${profile.id}_${activeWId}`;
      tasks.push(fetchReceipts(activeWId), fetchDispatches(activeWId));
    } else {
      loadedHistoryKeyRef.current = null;
    }

    await Promise.all(tasks);
    setLoading(false);
  };

  const fetchWarehouses = async () => {
    if (!profile?.id) return null;
    try {
      const { data, error } = await supabase
        .from('warehouses')
        .select('*')
        .eq('user_id', profile.id)
        .order('is_default', { ascending: false });

      if (error) throw error;

      if (data) {
        if (data.length === 0) {
          const { data: newW } = await supabase
            .from('warehouses')
            .insert({ name: t('warehouse.mainWarehouse') || 'Main Warehouse', is_default: true, user_id: profile.id })
            .select()
            .single();
          if (newW) {
            setWarehouses([newW]);
            setCurrentWarehouseId(newW.id);
            void saveScopeSnapshot({ scope: 'warehouses', userId: profile.id, warehouseId: 'global', data: [newW] });
            setOfflineBackupNotice(null);
            return newW.id;
          }
        } else {
          setWarehouses(data);
          void saveScopeSnapshot({ scope: 'warehouses', userId: profile.id, warehouseId: 'global', data });
          setOfflineBackupNotice(null);
          const savedId = (() => {
            try { return localStorage.getItem('warehouse_active_id'); } catch (e) { return null; }
          })();
          const isValidSaved = savedId && data.some(w => w.id === savedId);
          const activeId = isValidSaved ? savedId : ((currentWarehouseId && data.some(w => w.id === currentWarehouseId)) ? currentWarehouseId : data[0].id);
          setCurrentWarehouseId(activeId);
          try { localStorage.setItem('warehouse_active_id', activeId); } catch (e) { }
          return activeId;
        }
      }
    } catch (err) {
      console.warn('fetchWarehouses failed, checking local backup:', err?.message || err);
      const snap = await loadScopeSnapshot({ scope: 'warehouses', userId: profile.id, warehouseId: 'global' });
      if (snap?.data?.length) {
        setWarehouses(snap.data);
        setOfflineBackupNotice({ updatedAt: snap.updatedAt });
        const savedId = (() => {
          try { return localStorage.getItem('warehouse_active_id'); } catch (e) { return null; }
        })();
        const isValidSaved = savedId && snap.data.some(w => w.id === savedId);
        const activeId = isValidSaved ? savedId : ((currentWarehouseId && snap.data.some(w => w.id === currentWarehouseId)) ? currentWarehouseId : snap.data[0].id);
        setCurrentWarehouseId(activeId);
        return activeId;
      }
    }
    return null;
  };

  const fetchActiveRepairs = async () => {
    if (!profile?.id) return;
    try {
      const { data, error } = await supabase
        .from('warehouse_repairs')
        .select('product_id, item_name, status')
        .eq('user_id', profile.id)
        .in('status', ['SENT_TO_WORKSHOP', 'BEING_REPAIRED', 'SENT_TO_MASTER', 'RECEIVED_FROM_CUSTOMER'])
        .not('product_id', 'is', null);

      if (!error && data) {
        const counts = {};
        data.forEach(r => {
          let qty = Number(r.quantity);
          if (!qty || isNaN(qty)) {
            const m = r.item_name?.match(/\(x(\d+)\)/);
            qty = m ? parseInt(m[1], 10) : 1;
          }
          counts[r.product_id] = (counts[r.product_id] || 0) + qty;
        });
        setActiveRepairsMap(counts);
      }
    } catch (err) {
      console.warn("fetchActiveRepairs error (table might not exist yet):", err);
    }
  };

  const fetchReceipts = async (overrideWarehouseId) => {
    const wId = overrideWarehouseId || currentWarehouseIdRef.current || currentWarehouseId;
    const pId = profileRef.current?.id || profile?.id;
    if (!pId || !wId) return;
    try {
      const { data, error } = await supabase
        .from('stock_receipts')
        .select('*, products(name, barcode), suppliers(name)')
        .eq('user_id', pId)
        .eq('warehouse_id', wId)
        .order('received_at', { ascending: false });
      if (error) throw error;
      if (data) {
        setReceipts(data);
        void saveScopeSnapshot({ scope: 'receipts', userId: pId, warehouseId: wId, data });
      }
    } catch (err) {
      console.warn('fetchReceipts failed, checking local backup:', err?.message || err);
      const snap = await loadScopeSnapshot({ scope: 'receipts', userId: pId, warehouseId: wId });
      if (snap?.data) {
        setReceipts(snap.data);
        setOfflineBackupNotice((prev) => prev || { updatedAt: snap.updatedAt });
      }
    }
  };

  const handleDeleteReceipt = (receipt) => {
    if (!canDeleteHistory) {
      toast.error(i18n.language === 'az' ? 'Yalnız admin tarixi silə bilər' : 'Только администратор имеет право удалять историю');
      return;
    }
    setReceiptToDelete(receipt);
  };

  const confirmDeleteReceipt = async () => {
    if (!receiptToDelete) return;
    if (!canDeleteHistory) {
      toast.error(i18n.language === 'az' ? 'Yalnız admin tarixi silə bilər' : 'Только администратор имеет право удалять историю');
      setReceiptToDelete(null);
      return;
    }
    try {
      const { error: delErr } = await supabase
        .from('stock_receipts')
        .delete()
        .eq('id', receiptToDelete.id);

      if (delErr) throw delErr;

      if (receiptToDelete.product_id && receiptToDelete.quantity) {
        const product = (products || []).find(p => p.id === receiptToDelete.product_id);
        if (product) {
          const currentQty = product.stock_quantity || 0;
          const newQty = Math.max(0, currentQty - receiptToDelete.quantity);
          await supabase
            .from('products')
            .update({ stock_quantity: newQty })
            .eq('id', receiptToDelete.product_id);
        }
      }

      toast.success(t('common.deletedSuccessfully') || 'Uğurla silindi');
      fetchReceipts();
      fetchProducts();
    } catch (err) {
      console.error('Error deleting receipt:', err);
      toast.error(err.message || 'Ошибка при удалении');
    } finally {
      setReceiptToDelete(null);
    }
  };

  const handleDeleteDispatch = (dispatch) => {
    if (!canDeleteHistory) {
      toast.error(i18n.language === 'az' ? 'Yalnız admin tarixi silə bilər' : 'Только администратор имеет право удалять историю');
      return;
    }
    setDispatchToDelete(dispatch);
  };

  const handlePrintSaleReceipt = (dispatchOrGroup) => {
    if (!dispatchOrGroup) return;
    const isGroup = Array.isArray(dispatchOrGroup.items) && dispatchOrGroup.items.length > 0;
    const dispatch = isGroup ? dispatchOrGroup.primaryDispatch : dispatchOrGroup;
    if (!dispatch) return;

    const prodObj = dispatch.products || (products || []).find(p => p.id === dispatch.product_id);
    const qty = Math.abs(parseFloat(dispatch.quantity) || 1);
    const parsed = isGroup ? dispatchOrGroup.primaryParsed : parseSaleNote(dispatch.notes, prodObj, qty);
    const whObj = (warehouses || []).find(w => w.id === dispatch.warehouse_id);

    if (!isGroup && (parsed.status === 'exchanged' || parsed.status === 'refunded')) {
      printThermalReturnReceipt57mm({
        receiptNumber: `№${(dispatch.id || '').slice(0, 8).toUpperCase()}`,
        originalReceiptNumber: dispatch.id,
        date: dispatch.issued_at || dispatch.created_at || new Date(),
        storeName: 'Rast musiqi alətləri mağazası',
        warehouseName: whObj?.name || 'Əsas Anbar / Mağaza',
        customerName: parsed.customerName || '',
        customerPhone: parsed.customerPhone || '',
        cashierName: parsed.sellerName || 'Kassir',
        operationType: parsed.status,
        reason: parsed.returnInfo?.reason || '',
        returnedItem: {
          name: parsed.returnInfo?.oldProductName || prodObj?.name || 'Məhsul',
          barcode: prodObj?.barcode || '',
          quantity: parsed.returnInfo?.returnQuantity || qty,
          unit: formatUnit(prodObj?.unit),
          price: parsed.unitPrice || 0,
          total: parsed.returnInfo?.refundAmount || parsed.totalAmount || 0
        },
        refundAmount: parsed.returnInfo?.refundAmount || parsed.totalAmount || 0,
        refundMethod: parsed.returnInfo?.refundMethod || parsed.paymentMethod || 'Nağd',
        exchangeItem: parsed.status === 'exchanged' ? {
          name: prodObj?.name || parsed.returnInfo?.newProductName || 'Yeni Məhsul',
          barcode: prodObj?.barcode || '',
          quantity: qty,
          unit: formatUnit(prodObj?.unit),
          price: parsed.unitPrice || 0,
          total: parsed.totalAmount || 0
        } : null,
        priceDifference: parsed.returnInfo?.priceDifference || 0,
        diffPaymentMethod: parsed.paymentMethod || 'Nağd',
        notes: parsed.cleanNote || '',
        transactionId: dispatch.id
      });
      return;
    }

    const receiptItems = isGroup
      ? dispatchOrGroup.items.map(it => ({
          name: it.isGift ? `[🎁 Hədiyyə] ${it.prodObj?.name || 'Məhsul'}` : (it.prodObj?.name || 'Məhsul'),
          barcode: it.prodObj?.barcode || '',
          quantity: it.qty,
          unit: formatUnit(it.prodObj?.unit),
          price: it.parsed.unitPrice || 0,
          total: it.parsed.totalAmount || 0,
          discount: it.parsed.discount || 0
        }))
      : [
          {
            name: prodObj?.name || 'Məhsul',
            barcode: prodObj?.barcode || '',
            quantity: qty,
            unit: formatUnit(prodObj?.unit),
            price: parsed.unitPrice || 0,
            total: parsed.totalAmount || 0,
            discount: parsed.discount || 0
          }
        ];

    const totalDiscount = isGroup ? (dispatchOrGroup.totalDiscount || 0) : (parsed.discount || 0);
    const totalAmount = isGroup ? (dispatchOrGroup.totalAmount || 0) : (parsed.totalAmount || 0);
    const subtotalAmount = isGroup
      ? Number((totalAmount + totalDiscount).toFixed(2))
      : (parsed.originalGross || parsed.totalAmount || 0);

    printThermalReceipt57mm({
      receiptNumber: isGroup ? dispatchOrGroup.receiptRef : `№${(dispatch.id || '').slice(0, 8).toUpperCase()}`,
      transactionId: dispatch.id,
      storeName: 'Rast musiqi alətləri mağazası',
      date: dispatch.issued_at || dispatch.created_at || new Date(),
      warehouseName: whObj?.name || 'Əsas Anbar / Mağaza',
      customerName: parsed.customerName || '',
      customerPhone: parsed.customerPhone || '',
      channel: parsed.channel || '',
      paymentMethod: parsed.paymentMethod || 'Nağd',
      items: receiptItems,
      subtotal: subtotalAmount,
      discountAmount: totalDiscount,
      total: totalAmount,
      creditDetails: parsed.months ? {
        bank: parsed.bank || 'Birkart',
        months: parsed.months,
        monthlyPayment: totalAmount / (parsed.months || 1),
        contractTotal: totalAmount
      } : null,
      expenseDetails: parsed.expenseCategory ? {
        category: parsed.expenseCategory,
        description: parsed.expenseDescription || '',
        recipient: parsed.expenseRecipient || '',
        amount: totalAmount
      } : null,
      notes: parsed.cleanNote || '',
      paperWidth: '57mm'
    });
  };

  const confirmDeleteDispatch = async () => {
    if (!dispatchToDelete) return;
    if (!canDeleteHistory) {
      toast.error(i18n.language === 'az' ? 'Yalnız admin tarixi silə bilər' : 'Только администратор имеет право удалять историю');
      setDispatchToDelete(null);
      return;
    }
    const targets = Array.isArray(dispatchToDelete._groupDispatches) && dispatchToDelete._groupDispatches.length > 0
      ? dispatchToDelete._groupDispatches
      : [dispatchToDelete];

    try {
      for (const target of targets) {
        // 1. Delete dispatch record from stock_dispatches
        const { error: delErr } = await supabase
          .from('stock_dispatches')
          .delete()
          .eq('id', target.id);

        if (delErr) throw delErr;

        // 2. Synchronously cancel / delete linked retail_sales to exclude from end-of-day reports
        try {
          const noteStr = target.notes || '';
          const saleIdMatch = noteStr.match(/\[SaleID:\s*([a-zA-Z0-9_-]+)\]/i);
          let linkedSaleId = saleIdMatch ? saleIdMatch[1] : null;

          // If no explicit SaleID tag, check if dispatch is a sale and locate matching retail_sales
          if (!linkedSaleId && (target.reason === 'sale' || /satış|продажа|sale|qiymət|məbləğ/i.test(noteStr))) {
            const dispatchDate = new Date(target.issued_at || target.created_at || Date.now());
            const timeWindowStart = new Date(dispatchDate.getTime() - 15 * 60 * 1000).toISOString();
            const timeWindowEnd = new Date(dispatchDate.getTime() + 15 * 60 * 1000).toISOString();

            let candidateQuery = supabase
              .from('retail_sales')
              .select('id, created_at, retail_sale_items(product_id, quantity)')
              .gte('created_at', timeWindowStart)
              .lte('created_at', timeWindowEnd);

            if (target.user_id) {
              candidateQuery = candidateQuery.eq('user_id', target.user_id);
            }

            const { data: candidates } = await candidateQuery;
            if (candidates && candidates.length > 0) {
              const matched = candidates.find(c =>
                (c.retail_sale_items || []).some(it => it.product_id === target.product_id)
              );
              if (matched) {
                linkedSaleId = matched.id;
              }
            }
          }

          if (linkedSaleId) {
            if (target.product_id) {
              await supabase
                .from('retail_sale_items')
                .delete()
                .eq('sale_id', linkedSaleId)
                .eq('product_id', target.product_id);
            }

            const { data: remItems } = await supabase
              .from('retail_sale_items')
              .select('id, total')
              .eq('sale_id', linkedSaleId);

            if (!remItems || remItems.length === 0) {
              const { error: delSaleErr } = await supabase
                .from('retail_sales')
                .delete()
                .eq('id', linkedSaleId);

              if (delSaleErr) {
                await supabase
                  .from('retail_sales')
                  .update({ is_hidden: true })
                  .eq('id', linkedSaleId);
              }
              await reverseProductBonusesForSale(supabase, pId || profile?.id, linkedSaleId);
            } else {
              const newTotal = remItems.reduce((sum, it) => sum + Number(it.total || 0), 0);
              await supabase
                .from('retail_sales')
                .update({ total_amount: Number(newTotal.toFixed(2)) })
                .eq('id', linkedSaleId);
            }
          }
        } catch (syncErr) {
          console.warn('Could not sync cancellation to retail_sales:', syncErr);
        }

        const qtyToAdd = parseFloat(target.quantity || 0);

        if (target.product_id && qtyToAdd > 0) {
          await adjustProductStockAtomic(supabase, target.product_id, qtyToAdd);
        } else if (target.ingredient_id && qtyToAdd > 0) {
          const { data: ingData } = await supabase
            .from('ingredients')
            .select('quantity')
            .eq('id', target.ingredient_id)
            .single();

          const currentQty = ingData ? Number(ingData.quantity || 0) : Number((ingredients || []).find(i => i.id === target.ingredient_id)?.quantity || 0);
          const newQty = currentQty + qtyToAdd;

          await supabase
            .from('ingredients')
            .update({ quantity: newQty })
            .eq('id', target.ingredient_id);
        }
      }

      toast.success(t('common.deletedSuccessfully') || 'Uğurla silindi');
      setSelectedSaleIds(prev => prev.filter(id => !targets.some(t => t.id === id)));
      fetchDispatches();
      fetchProducts();
      fetchIngredients();
    } catch (err) {
      console.error('Error deleting dispatch/sale:', err);
      toast.error(err.message || 'Ошибка при удалении');
    } finally {
      setDispatchToDelete(null);
    }
  };

  const playBeep = (success = true) => {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = success ? 880 : 220;
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } catch (e) { }
  };

  const handleMainSearchSubmit = async (e, overrideTerm = null) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    const term = String(overrideTerm !== null ? overrideTerm : searchTerm).trim();
    if (!term) return;

    let matchedProduct = (products || []).find(p =>
      p.barcode === term || (p.barcode && p.barcode.toLowerCase() === term.toLowerCase())
    );

    if (!matchedProduct && profile?.id) {
      try {
        const safeTerm = term.replace(/[%_,()]/g, ' ');
        let query = supabase
          .from('products')
          .select('*, categories(name), warehouses(name)')
          .eq('is_deleted', false)
          .eq('user_id', profile.id)
          .or(`barcode.eq.${term},name.ilike.%${safeTerm}%`);

        if (currentWarehouseId) {
          query = query.eq('warehouse_id', currentWarehouseId);
        }

        const { data } = await query.limit(10);

        if (data && data.length > 0) {
          const strictlyCurrent = currentWarehouseId
            ? data.filter(p => p.warehouse_id === currentWarehouseId)
            : data;
          if (strictlyCurrent.length > 0) {
            const exactBarcodeMatch = strictlyCurrent.find(p => p.barcode === term || (p.barcode && p.barcode.toLowerCase() === term.toLowerCase()));
            matchedProduct = exactBarcodeMatch || strictlyCurrent[0];
            setServerSearchResults(strictlyCurrent);
          }
        }
      } catch (err) {
        console.error('Error searching product on server:', err);
      }
    }

    if (matchedProduct) {
      if (supplierFilter !== 'all' && matchedProduct.supplier_id !== supplierFilter) {
        setSupplierFilter('all');
      }
      if (selectedCategory) {
        const isCatMatch = Array.isArray(selectedCategory)
          ? selectedCategory.includes(matchedProduct.category_id)
          : matchedProduct.category_id === selectedCategory;
        if (!isCatMatch) {
          setSelectedCategory(null);
        }
      }
      if (statusFilter !== 'all') {
        setStatusFilter('all');
      }

      playBeep(true);
      const wName = matchedProduct.warehouses?.name || warehouses.find(w => w.id === matchedProduct.warehouse_id)?.name;
      if (matchedProduct.warehouse_id && matchedProduct.warehouse_id !== currentWarehouseId) {
        toast.success(
          i18n.language === 'az'
            ? `${matchedProduct.name} (${matchedProduct.barcode || '—'}) — [Anbar: ${wName || 'Başqa anbar'}]`
            : `${matchedProduct.name} (${matchedProduct.barcode || '—'}) — [Склад: ${wName || 'Другой склад'}]`,
          { duration: 4000 }
        );
      } else {
        toast.success(`${matchedProduct.name} (${matchedProduct.barcode || '—'})`);
      }
    } else {
      const matched = (filteredProducts || []).filter(p =>
        (p.name || '').toLowerCase().includes(term.toLowerCase()) ||
        (p.barcode || '').toLowerCase().includes(term.toLowerCase())
      );
      if (matched.length > 0) {
        setSupplierFilter('all');
        setSelectedCategory(null);
        setStatusFilter('all');
        playBeep(true);
      } else {
        playBeep(false);
        toast.error(i18n.language === 'az' ? 'Məhsul tapılmadı' : 'Товар не найден');
      }
    }
  };

  const handleMainSearchSubmitRef = useRef(handleMainSearchSubmit);
  handleMainSearchSubmitRef.current = handleMainSearchSubmit;

  // Global USB/Bluetooth hardware barcode scanner listener when Skaner rejimi is active
  useEffect(() => {
    if (!mainBarcodeMode || (activeTab !== 'finished' && activeTab !== 'raw')) return;

    let buffer = '';
    let lastTime = 0;
    let idleTimer = null;

    const resetBuffer = () => {
      buffer = '';
      if (idleTimer) {
        clearTimeout(idleTimer);
        idleTimer = null;
      }
    };

    const getAsciiCharFromEvent = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return '';
      const code = e.code || '';
      if (/^Digit[0-9]$/.test(code) && !e.shiftKey) return code.slice(5);
      if (/^Numpad[0-9]$/.test(code)) return code.slice(6);
      if (/^Key[A-Z]$/.test(code)) {
        const ch = code.slice(3);
        return e.shiftKey ? ch : ch.toLowerCase();
      }
      if (code === 'Minus' || code === 'NumpadSubtract') return '-';
      if (code === 'Slash' || code === 'NumpadDivide') return '/';
      if (e.key && e.key.length === 1) return e.key;
      return '';
    };

    const commitScannedBarcode = (code) => {
      const clean = String(code || '').trim();
      if (clean.length < 3) return;
      resetBuffer();
      setSearchTerm(clean);
      if (mainBarcodeInputRef.current) {
        mainBarcodeInputRef.current.focus();
      }
      handleMainSearchSubmitRef.current(null, clean);
    };

    const onGlobalKeyDown = (e) => {
      // Ignore if any modal/dialog is open on screen
      const hasOpenModal = Boolean(document.querySelector('[role="dialog"], .z-\\[9999\\], .z-\\[10000\\]'));
      if (hasOpenModal) return;

      const target = e.target;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }

      const now = Date.now();
      if (now - lastTime > 120) {
        buffer = '';
      }
      lastTime = now;

      if (e.key === 'Enter' || e.key === 'Tab') {
        if (buffer.length >= 3) {
          e.preventDefault();
          commitScannedBarcode(buffer);
        } else {
          resetBuffer();
        }
        return;
      }

      const ch = getAsciiCharFromEvent(e);
      if (ch) {
        buffer += ch;
        if (idleTimer) clearTimeout(idleTimer);
        // Fallback for scanners configured without Enter/CR suffix
        if (buffer.length >= 6) {
          const captured = buffer;
          idleTimer = setTimeout(() => {
            commitScannedBarcode(captured);
          }, 320);
        }
      }
    };

    window.addEventListener('keydown', onGlobalKeyDown);
    return () => {
      window.removeEventListener('keydown', onGlobalKeyDown);
      resetBuffer();
    };
  }, [mainBarcodeMode, activeTab]);

  const handleQuickCategoryChange = async (productId, categoryId) => {
    if (!canManageProducts) {
      toast.error(i18n.language === 'az' ? 'Bu əməliyyat üçün icazəniz yoxdur' : 'У вас нет прав для этого действия');
      return;
    }
    const targetCatId = categoryId || null;
    try {
      const { error } = await supabase
        .from('products')
        .update({ category_id: targetCatId })
        .eq('id', productId);

      if (error) throw error;

      setProducts(prev => prev.map(p => p.id === productId ? { ...p, category_id: targetCatId } : p));
      toast.success(i18n.language === 'az' ? 'Kateqoriya güncelləndi' : 'Категория обновлена');
    } catch (err) {
      console.error('Error updating category:', err);
      toast.error(err.message || 'Ошибка обновления категории');
    }
  };

  const handleQuickSupplierChange = async (productId, supplierId) => {
    if (!canManageProducts) {
      toast.error(i18n.language === 'az' ? 'Bu əməliyyat üçün icazəniz yoxdur' : 'У вас нет прав для этого действия');
      return;
    }
    const targetSupId = supplierId || null;
    try {
      const { error } = await supabase
        .from('products')
        .update({ supplier_id: targetSupId })
        .eq('id', productId);

      if (error) throw error;

      setProducts(prev => prev.map(p => p.id === productId ? { ...p, supplier_id: targetSupId } : p));
      toast.success(i18n.language === 'az' ? 'Tədarükçü güncelləndi' : 'Поставщик обновлен');
    } catch (err) {
      console.error('Error updating supplier:', err);
      toast.error(err.message || 'Ошибка обновления поставщика');
    }
  };

  const handleGenerateBarcodeForProduct = async (productId) => {
    try {
      const prefix = '20';
      const timestamp = Date.now().toString().slice(-7);
      const randomNum = Math.floor(1000 + Math.random() * 9000);
      const newBarcode = `${prefix}${timestamp}${randomNum}`;

      const { error } = await supabase
        .from('products')
        .update({ barcode: newBarcode })
        .eq('id', productId);

      if (error) throw error;

      setProducts(prev => prev.map(p => p.id === productId ? { ...p, barcode: newBarcode } : p));
      toast.success(i18n.language === 'az' ? `Barkod yaradıldı: ${newBarcode}` : `Штрихкод создан: ${newBarcode}`);
    } catch (err) {
      console.error('Error generating barcode:', err);
      toast.error(err.message || 'Ошибка генерации штрихкода');
    }
  };

  const handleBulkCategoryAssign = async (categoryId) => {
    if (!canManageProducts) {
      toast.error(i18n.language === 'az' ? 'Bu əməliyyat üçün icazəniz yoxdur' : 'У вас нет прав для этого действия');
      return;
    }
    if (selectedItems.length === 0) return;
    const targetCatId = categoryId || null;
    setLoading(true);
    try {
      const { error } = await supabase
        .from('products')
        .update({ category_id: targetCatId })
        .in('id', selectedItems);

      if (error) throw error;

      setProducts(prev => prev.map(p => selectedItems.includes(p.id) ? { ...p, category_id: targetCatId } : p));
      setServerSearchResults(prev => prev.map(p => selectedItems.includes(p.id) ? { ...p, category_id: targetCatId } : p));
      toast.success(i18n.language === 'az' ? `${selectedItems.length} məhsula kateqoriya təyin edildi` : `Категория назначена для ${selectedItems.length} товаров`);
      setShowBulkCategoryModal(false);
      setSelectedItems([]);
    } catch (err) {
      console.error('Error bulk updating category:', err);
      toast.error(err.message || 'Ошибка назначения категории');
    } finally {
      setLoading(false);
    }
  };

  const handleBulkSupplierAssign = async (supplierId) => {
    if (!canManageProducts) {
      toast.error(i18n.language === 'az' ? 'Bu əməliyyat üçün icazəniz yoxdur' : 'У вас нет прав для этого действия');
      return;
    }
    if (selectedItems.length === 0) return;
    const targetSupId = supplierId || null;
    setLoading(true);
    try {
      const { error } = await supabase
        .from('products')
        .update({ supplier_id: targetSupId })
        .in('id', selectedItems);

      if (error) throw error;

      setProducts(prev => prev.map(p => selectedItems.includes(p.id) ? { ...p, supplier_id: targetSupId } : p));
      setServerSearchResults(prev => prev.map(p => selectedItems.includes(p.id) ? { ...p, supplier_id: targetSupId } : p));
      toast.success(
        i18n.language === 'az'
          ? `${selectedItems.length} məhsula tədarükçü təyin edildi`
          : i18n.language === 'ru'
            ? `Поставщик назначен для ${selectedItems.length} товаров`
            : `Supplier assigned to ${selectedItems.length} products`
      );
      setShowBulkSupplierModal(false);
      setSelectedItems([]);
    } catch (err) {
      console.error('Error bulk updating supplier:', err);
      toast.error(err.message || (i18n.language === 'az' ? 'Tədarükçü təyin edilərkən xəta baş verdi' : 'Ошибка назначения поставщика'));
    } finally {
      setLoading(false);
    }
  };

  const handleBulkPriceUpdate = async () => {
    if (selectedItems.length === 0) return;
    const isManager = canSeeCostAndFactoryPrices;

    if (bulkPriceTab === 'exact') {
      const hasPrice = bulkExactPrices.price !== '' && !isNaN(parseFloat(bulkExactPrices.price));
      const hasPurchase = isManager && bulkExactPrices.purchase_price !== '' && !isNaN(parseFloat(bulkExactPrices.purchase_price));
      const hasFactory = isManager && bulkExactPrices.factory_price.trim() !== '';
      const hasCurrency = isManager && !!bulkExactPrices.currency;

      if (!hasPrice && !hasPurchase && !hasFactory && !hasCurrency) {
        toast.error(i18n.language === 'az' ? 'Ən azı bir qiymət və ya valyuta daxil edin' : 'Введите хотя бы одну цену или выберите валюту');
        return;
      }

      setLoading(true);
      try {
        // Collect all selected products from local state, fetching any missing IDs from Supabase
        const allAvailable = [...(products || []), ...(serverSearchResults || [])];
        const selectedMap = new Map();
        allAvailable.forEach(p => {
          if (p && p.id && selectedItems.includes(p.id)) {
            selectedMap.set(p.id, p);
          }
        });

        const missingIds = selectedItems.filter(id => !selectedMap.has(id));
        if (missingIds.length > 0) {
          const { data: fetchedMissing } = await supabase
            .from('products')
            .select('*, categories(name), warehouses(name)')
            .in('id', missingIds);
          if (fetchedMissing) {
            fetchedMissing.forEach(p => selectedMap.set(p.id, p));
          }
        }

        const selectedProducts = selectedItems.map(id => selectedMap.get(id)).filter(Boolean);

        if (!hasFactory && !hasCurrency) {
          const patch = {};
          if (hasPrice) patch.price = parseFloat(bulkExactPrices.price);
          if (hasPurchase) patch.purchase_price = parseFloat(bulkExactPrices.purchase_price);

          const { error } = await supabase
            .from('products')
            .update(patch)
            .in('id', selectedItems);

          if (error) throw error;

          setProducts(prev => prev.map(p => selectedItems.includes(p.id) ? { ...p, ...patch } : p));
          setServerSearchResults(prev => prev.map(p => selectedItems.includes(p.id) ? { ...p, ...patch } : p));
        } else {
          const currencySymbol = hasCurrency ? getCurrencySymbol(bulkExactPrices.currency) : '';

          const updates = selectedProducts.map(async (p) => {
            const patch = {};
            if (hasPrice) patch.price = parseFloat(bulkExactPrices.price);
            if (hasPurchase) patch.purchase_price = parseFloat(bulkExactPrices.purchase_price);

            let finalFactoryVal = '';

            if (hasFactory) {
              const rawInput = bulkExactPrices.factory_price.trim();
              const cleanInputNumber = rawInput.replace(/[₼$￥¥€₺\s]/g, '').trim();

              if (hasCurrency) {
                finalFactoryVal = cleanInputNumber ? `${currencySymbol}${cleanInputNumber}` : rawInput;
              } else {
                if (/[₼$￥¥€₺]/.test(rawInput)) {
                  finalFactoryVal = rawInput;
                } else {
                  const existingFp = getFactoryPrice(p, suppliers);
                  const existingSymMatch = existingFp.match(/^[₼$￥¥€₺]/);
                  const symToUse = existingSymMatch ? existingSymMatch[0] : (getSupplierCurrency(p.suppliers?.name || (suppliers || []).find(s => s.id === p.supplier_id)?.name) || '$');
                  finalFactoryVal = `${symToUse}${cleanInputNumber || rawInput}`;
                }
              }
            } else if (hasCurrency) {
              // Mass currency re-tagging: keep existing numeric amount and apply new currency
              const existingFp = getFactoryPrice(p, suppliers);
              const cleanExistingNumber = existingFp ? existingFp.replace(/[₼$￥¥€₺\s]/g, '').trim() : '';
              if (cleanExistingNumber) {
                finalFactoryVal = `${currencySymbol}${cleanExistingNumber}`;
              }
            }

            if (finalFactoryVal) {
              let lines = (p.description || '').split('\n').filter(l =>
                !l.toLowerCase().includes('zavod qiyməti') &&
                !l.toLowerCase().includes('zavod qiym?ti') &&
                !l.toLowerCase().startsWith('zavod:')
              );
              lines.unshift(`Zavod qiyməti: ${finalFactoryVal}`);
              patch.description = lines.join('\n').trim() || null;
              patch.factory_price = finalFactoryVal;
            }

            let res = await supabase.from('products').update(patch).eq('id', p.id);
            if (res.error && res.error.message && res.error.message.includes('factory_price')) {
              delete patch.factory_price;
              res = await supabase.from('products').update(patch).eq('id', p.id);
            }
            if (res.error) throw res.error;
            return { id: p.id, patch };
          });

          const results = await Promise.all(updates);
          const resultMap = new Map(results.map(r => [r.id, r.patch]));

          setProducts(prev => prev.map(p => {
            const patch = resultMap.get(p.id);
            return patch ? { ...p, ...patch } : p;
          }));
          setServerSearchResults(prev => prev.map(p => {
            const patch = resultMap.get(p.id);
            return patch ? { ...p, ...patch } : p;
          }));

          // Propagate bulk price updates across other warehouses
          try {
            for (const item of results) {
              const origProd = selectedProducts.find(sp => sp.id === item.id);
              const bc = (origProd?.barcode || '').trim();
              if (bc && profile?.id) {
                await supabase
                  .from('products')
                  .update({ ...item.patch, updated_at: new Date().toISOString() })
                  .eq('barcode', bc)
                  .eq('user_id', profile.id)
                  .neq('warehouse_id', currentWarehouseId);
              }
            }
          } catch (bSyncErr) {
            console.warn('Could not propagate bulk prices across warehouses:', bSyncErr);
          }
        }

        toast.success(
          i18n.language === 'az'
            ? `${selectedItems.length} məhsulun qiyməti yeniləndi`
            : i18n.language === 'ru'
              ? `Цены обновлены для ${selectedItems.length} товаров`
              : `Prices updated for ${selectedItems.length} products`
        );
        setShowBulkPriceModal(false);
        setSelectedItems([]);
      } catch (err) {
        console.error('Error bulk updating prices:', err);
        toast.error(err.message || (i18n.language === 'az' ? 'Qiymətlər yenilənərkən xəta baş verdi' : 'Ошибка обновления цен'));
      } finally {
        setLoading(false);
      }
    } else {
      const val = parseFloat(bulkRelativeConfig.value);
      if (isNaN(val) || val <= 0) {
        toast.error(i18n.language === 'az' ? 'Düzgün dəyər daxil edin' : 'Введите корректное значение');
        return;
      }

      const isPercent = bulkRelativeConfig.type === 'percent';
      const isIncrease = bulkRelativeConfig.action === 'increase';
      const target = bulkRelativeConfig.target;

      setLoading(true);
      try {
        const allAvailable = [...(products || []), ...(serverSearchResults || [])];
        const selectedMap = new Map();
        allAvailable.forEach(p => {
          if (p && p.id && selectedItems.includes(p.id)) {
            selectedMap.set(p.id, p);
          }
        });

        const missingIds = selectedItems.filter(id => !selectedMap.has(id));
        if (missingIds.length > 0) {
          const { data: fetchedMissing } = await supabase
            .from('products')
            .select('*')
            .in('id', missingIds);
          if (fetchedMissing) {
            fetchedMissing.forEach(p => selectedMap.set(p.id, p));
          }
        }

        const selectedProducts = selectedItems.map(id => selectedMap.get(id)).filter(Boolean);

        const updates = selectedProducts.map(async (p) => {
          const patch = {};
          if (target === 'price' || target === 'both') {
            const cur = parseFloat(p.price || 0);
            const next = isPercent
              ? (isIncrease ? cur * (1 + val / 100) : cur * (1 - val / 100))
              : (isIncrease ? cur + val : cur - val);
            patch.price = Math.max(0, parseFloat(next.toFixed(2)));
          }
          if (isManager && (target === 'purchase_price' || target === 'both')) {
            const cur = parseFloat(p.purchase_price || 0);
            const next = isPercent
              ? (isIncrease ? cur * (1 + val / 100) : cur * (1 - val / 100))
              : (isIncrease ? cur + val : cur - val);
            patch.purchase_price = Math.max(0, parseFloat(next.toFixed(2)));
          }

          const { error } = await supabase.from('products').update(patch).eq('id', p.id);
          if (error) throw error;
          return { id: p.id, patch };
        });

        const results = await Promise.all(updates);
        const resultMap = new Map(results.map(r => [r.id, r.patch]));

        setProducts(prev => prev.map(p => {
          const patch = resultMap.get(p.id);
          return patch ? { ...p, ...patch } : p;
        }));
        setServerSearchResults(prev => prev.map(p => {
          const patch = resultMap.get(p.id);
          return patch ? { ...p, ...patch } : p;
        }));

        // Propagate bulk relative price updates across other warehouses
        try {
          for (const item of results) {
            const origProd = selectedProducts.find(sp => sp.id === item.id);
            const bc = (origProd?.barcode || '').trim();
            if (bc && profile?.id) {
              await supabase
                .from('products')
                .update({ ...item.patch, updated_at: new Date().toISOString() })
                .eq('barcode', bc)
                .eq('user_id', profile.id)
                .neq('warehouse_id', currentWarehouseId);
            }
          }
        } catch (bSyncErr) {
          console.warn('Could not propagate bulk prices across warehouses:', bSyncErr);
        }

        toast.success(
          i18n.language === 'az'
            ? `${selectedItems.length} məhsulun qiyməti yeniləndi`
            : i18n.language === 'ru'
              ? `Цены обновлены для ${selectedItems.length} товаров`
              : `Prices updated for ${selectedItems.length} products`
        );
        setShowBulkPriceModal(false);
        setSelectedItems([]);
      } catch (err) {
        console.error('Error bulk updating relative prices:', err);
        toast.error(err.message || (i18n.language === 'az' ? 'Qiymətlər yenilənərkən xəta baş verdi' : 'Ошибка обновления цен'));
      } finally {
        setLoading(false);
      }
    }
  };

  const fetchDispatches = async (overrideWarehouseId) => {
    const wId = overrideWarehouseId || currentWarehouseIdRef.current || currentWarehouseId;
    const pId = profileRef.current?.id || profile?.id;
    if (!pId || !wId) return;
    try {
      let data = [];
      let error = null;
      let dFrom = 0;
      const dStep = 1000;
      let dHasMore = true;

      const dispatchProductCols = canSeeCostAndFactoryPrices
        ? 'id, name, barcode, category_id, price, purchase_price, unit, stock_quantity'
        : 'id, name, barcode, category_id, price, unit, stock_quantity';
      const dispatchCutoffDate = new Date();
      dispatchCutoffDate.setDate(dispatchCutoffDate.getDate() - 180);
      const dispatchCutoffIso = dispatchCutoffDate.toISOString();

      while (dHasMore) {
        const { data: chunk, error: chunkErr } = await supabase
          .from('stock_dispatches')
          .select(`*, products(${dispatchProductCols})`)
          .eq('user_id', pId)
          .eq('warehouse_id', wId)
          .gte('created_at', dispatchCutoffIso)
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(dFrom, dFrom + dStep - 1);

        if (chunkErr) {
          error = chunkErr;
          break;
        }
        if (chunk && chunk.length > 0) {
          data.push(...chunk);
          if (chunk.length < dStep) dHasMore = false;
          else dFrom += dStep;
        } else {
          dHasMore = false;
        }
      }

      if (error) {
        console.error('fetchDispatches join error, falling back to raw select:', error);
        let rawData = [];
        let rawError = null;
        let rFrom = 0;
        let rHasMore = true;
        while (rHasMore) {
          const { data: rChunk, error: rErr } = await supabase
            .from('stock_dispatches')
            .select('*')
            .eq('user_id', pId)
            .eq('warehouse_id', wId)
            .gte('created_at', dispatchCutoffIso)
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .range(rFrom, rFrom + dStep - 1);
          if (rErr) {
            rawError = rErr;
            break;
          }
          if (rChunk && rChunk.length > 0) {
            rawData.push(...rChunk);
            if (rChunk.length < dStep) rHasMore = false;
            else rFrom += dStep;
          } else {
            rHasMore = false;
          }
        }

        if (!rawError && rawData) {
          const uniqueRawData = dedupeRowsById(rawData);
          const enriched = uniqueRawData.map(d => {
            const p = (products || []).find(prod => prod.id === d.product_id);
            return {
              ...d,
              products: p ? {
                id: p.id,
                name: p.name,
                barcode: p.barcode,
                category_id: p.category_id,
                price: p.price,
                purchase_price: p.purchase_price,
                unit: p.unit,
                stock_quantity: p.stock_quantity
              } : null
            };
          });
          setDispatches(enriched);
          void saveScopeSnapshot({ scope: 'dispatches', userId: pId, warehouseId: wId, data: enriched });
          return;
        }
        throw rawError || error;
      }

      if (data) {
        const uniqueData = dedupeRowsById(data);
        const enriched = uniqueData.map(d => {
          if (!d.products && d.product_id) {
            const p = (products || []).find(prod => prod.id === d.product_id);
            if (p) return {
              ...d,
              products: {
                id: p.id,
                name: p.name,
                barcode: p.barcode,
                category_id: p.category_id,
                price: p.price,
                purchase_price: p.purchase_price,
                unit: p.unit,
                stock_quantity: p.stock_quantity
              }
            };
          }
          return d;
        });
        enriched.sort((a, b) => new Date(b.created_at || b.issued_at || 0) - new Date(a.created_at || a.issued_at || 0));
        setDispatches(enriched);
        void saveScopeSnapshot({ scope: 'dispatches', userId: pId, warehouseId: wId, data: enriched });
      }
    } catch (err) {
      console.warn('Error fetching dispatches, checking local backup:', err?.message || err);
      const snap = await loadScopeSnapshot({ scope: 'dispatches', userId: pId, warehouseId: wId });
      if (snap?.data) {
        setDispatches(snap.data);
        setOfflineBackupNotice((prev) => prev || { updatedAt: snap.updatedAt });
      }
    }
  };

  const fetchTransfers = async () => {
    if (!profile?.id) return;
    try {
      const { data: transfersData, error: transfersError } = await supabase
        .from('stock_transfers')
        .select('*')
        .eq('user_id', profile.id)
        .order('created_at', { ascending: false });

      if (transfersError) throw transfersError;

      if (!transfersData || transfersData.length === 0) {
        setTransfers([]);
        void saveScopeSnapshot({ scope: 'transfers', userId: profile.id, warehouseId: 'global', data: [] });
        return;
      }

      // Fetch warehouse names
      const warehouseIds = [...new Set([
        ...transfersData.map(t => t.from_warehouse_id),
        ...transfersData.map(t => t.to_warehouse_id)
      ].filter(Boolean))];

      const { data: warehousesData } = await supabase
        .from('warehouses')
        .select('id, name')
        .in('id', warehouseIds);

      const warehouseMap = {};
      (warehousesData || []).forEach(w => { warehouseMap[w.id] = w.name; });

      // Fetch transfer items - try simple query first (no joins)
      const transferIds = transfersData.map(t => t.id);
      const { data: itemsRaw, error: itemsError } = await supabase
        .from('stock_transfer_items')
        .select('*')
        .in('transfer_id', transferIds);

      if (itemsError) {
        console.error('Transfer items error:', itemsError);
      }

      // Look up product/ingredient names for items
      let itemsEnriched = itemsRaw || [];
      if (itemsRaw && itemsRaw.length > 0) {
        const productIds = itemsRaw.map(i => i.product_id).filter(Boolean);
        const ingredientIds = itemsRaw.map(i => i.ingredient_id).filter(Boolean);

        let productsMap = {};
        let ingredientsMap = {};

        if (productIds.length > 0) {
          const { data: prods } = await supabase
            .from('products')
            .select('id, name, barcode')
            .in('id', productIds);
          (prods || []).forEach(p => { productsMap[p.id] = p; });
        }

        if (ingredientIds.length > 0) {
          const { data: ings } = await supabase
            .from('ingredients')
            .select('id, name, barcode')
            .in('id', ingredientIds);
          (ings || []).forEach(i => { ingredientsMap[i.id] = i; });
        }

        itemsEnriched = itemsRaw.map(item => ({
          ...item,
          products: item.product_id ? productsMap[item.product_id] || null : null,
          ingredients: item.ingredient_id ? ingredientsMap[item.ingredient_id] || null : null
        }));
      }

      // Group items by transfer_id
      const itemsByTransfer = {};
      itemsEnriched.forEach(item => {
        if (!itemsByTransfer[item.transfer_id]) itemsByTransfer[item.transfer_id] = [];
        itemsByTransfer[item.transfer_id].push(item);
      });

      // Combine everything
      const enriched = transfersData.map(t => ({
        ...t,
        from_warehouse: { name: warehouseMap[t.from_warehouse_id] || '—' },
        to_warehouse: { name: warehouseMap[t.to_warehouse_id] || '—' },
        stock_transfer_items: itemsByTransfer[t.id] || []
      }));

      setTransfers(enriched);
      void saveScopeSnapshot({ scope: 'transfers', userId: profile.id, warehouseId: 'global', data: enriched });
    } catch (err) {
      console.warn('fetchTransfers failed, checking local backup:', err?.message || err);
      const snap = await loadScopeSnapshot({ scope: 'transfers', userId: profile.id, warehouseId: 'global' });
      if (snap?.data) {
        setTransfers(snap.data);
        setOfflineBackupNotice((prev) => prev || { updatedAt: snap.updatedAt });
      }
    }
  };

  const fetchSuppliers = async () => {
    if (!profile?.id) return;
    try {
      const { data, error } = await supabase
        .from('suppliers')
        .select('*')
        .eq('user_id', profile.id)
        .order('name', { ascending: true });
      if (error) throw error;
      if (data) {
        setSuppliers(data);
        void saveScopeSnapshot({ scope: 'suppliers', userId: profile.id, warehouseId: 'global', data });
      }
    } catch (err) {
      console.warn('fetchSuppliers failed, checking local backup:', err?.message || err);
      const snap = await loadScopeSnapshot({ scope: 'suppliers', userId: profile.id, warehouseId: 'global' });
      if (snap?.data) setSuppliers(snap.data);
    }
  };

  const fetchCategories = async () => {
    if (!profile?.id) return;
    try {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .eq('user_id', profile.id)
        .order('name', { ascending: true });
      if (error) throw error;
      if (data) {
        setCategories(data);
        void saveScopeSnapshot({ scope: 'categories', userId: profile.id, warehouseId: 'global', data });
      }
    } catch (err) {
      console.warn('fetchCategories failed, checking local backup:', err?.message || err);
      const snap = await loadScopeSnapshot({ scope: 'categories', userId: profile.id, warehouseId: 'global' });
      if (snap?.data) setCategories(snap.data);
    }
  };

  const fetchProducts = async (overrideWarehouseId) => {
    const wId = overrideWarehouseId || currentWarehouseIdRef.current || currentWarehouseId;
    const pId = profileRef.current?.id || profile?.id;
    if (!pId || !wId) return;
    setLoadingProducts(true);
    try {
      let allProducts = [];
      let from = 0;
      const step = 1000;
      let hasMore = true;
      let fetchFailed = false;

      const productSelectCols = canSeeCostAndFactoryPrices
        ? '*, categories(name)'
        : 'id, user_id, warehouse_id, category_id, supplier_id, name, barcode, price, stock_quantity, critical_stock, unit, image_url, description, bonus_percent, is_deleted, created_at, categories(name)';

      while (hasMore) {
        let { data, error } = await supabase
          .from('products')
          .select(productSelectCols)
          .eq('is_deleted', false)
          .eq('user_id', pId)
          .eq('warehouse_id', wId)
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, from + step - 1);

        if (error && !canSeeCostAndFactoryPrices) {
          const fallbackRes = await supabase
            .from('products')
            .select('id, user_id, warehouse_id, category_id, name, barcode, price, stock_quantity, unit, image_url, description, is_deleted, created_at, categories(name)')
            .eq('is_deleted', false)
            .eq('user_id', pId)
            .eq('warehouse_id', wId)
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .range(from, from + step - 1);
          data = fallbackRes.data;
          error = fallbackRes.error;
        }

        if (error) {
          console.error('Error fetching products batch:', error);
          fetchFailed = true;
          break;
        }

        if (data && data.length > 0) {
          if (!canSeeCostAndFactoryPrices) {
            data.forEach(p => {
              delete p.purchase_price;
              delete p.factory_price;
              if (p.description) {
                p.description = p.description.replace(/Zavod qiym[ə\?]ti:[^\n]+\n?/gi, '').trim();
              }
            });
          }
          allProducts = [...allProducts, ...data];
          if (data.length < step) {
            hasMore = false;
          } else {
            from += step;
          }
        } else {
          hasMore = false;
        }
      }

      if (fetchFailed) {
        const snap = await loadScopeSnapshot({ scope: 'products', userId: pId, warehouseId: wId });
        if (snap?.data) {
          setProducts(snap.data);
          setOfflineBackupNotice({ updatedAt: snap.updatedAt });
        }
      } else {
        const uniqueProducts = dedupeRowsById(allProducts);
        setProducts(uniqueProducts);
        void saveScopeSnapshot({ scope: 'products', userId: pId, warehouseId: wId, data: uniqueProducts });
        setOfflineBackupNotice(null);
      }
    } catch (err) {
      console.warn('Error in fetchProducts, checking local backup:', err?.message || err);
      const snap = await loadScopeSnapshot({ scope: 'products', userId: pId, warehouseId: wId });
      if (snap?.data) {
        setProducts(snap.data);
        setOfflineBackupNotice({ updatedAt: snap.updatedAt });
      }
    } finally {
      setLoadingProducts(false);
    }
  };

  const fetchIngredients = async (overrideWarehouseId) => {
    const wId = overrideWarehouseId || currentWarehouseIdRef.current || currentWarehouseId;
    const pId = profileRef.current?.id || profile?.id;
    if (!pId || !wId) return;
    try {
      const { data, error } = await supabase
        .from('ingredients')
        .select('*')
        .eq('user_id', pId)
        .eq('warehouse_id', wId)
        .order('name', { ascending: true });
      if (error) throw error;
      if (data) {
        setIngredients(data);
        void saveScopeSnapshot({ scope: 'ingredients', userId: pId, warehouseId: wId, data });
      }
    } catch (err) {
      console.warn('fetchIngredients failed, checking local backup:', err?.message || err);
      const snap = await loadScopeSnapshot({ scope: 'ingredients', userId: pId, warehouseId: wId });
      if (snap?.data) setIngredients(snap.data);
    }
  };

  const requestDeleteProduct = (productId) => {
    if (!canManageProducts) {
      toast.error(i18n.language === 'az' ? 'Silmək üçün icazəniz yoxdur' : 'У вас нет прав на удаление');
      return;
    }
    setConfirmDelete({ type: 'product', id: productId });
    setOpenMenuId(null);
  };

  const requestDeleteIngredient = (id) => {
    setConfirmDelete({ type: 'ingredient', id });
    setOpenMenuId(null);
  };

  const requestDeleteSupplier = (id) => {
    setConfirmDelete({ type: 'supplier', id });
    setOpenMenuId(null);
  };

  const executeDelete = async () => {
    if (!confirmDelete) return;

    const { type, id } = confirmDelete;
    try {
      if (type === 'product') {
        if (!canManageProducts) {
          toast.error(i18n.language === 'az' ? 'Silmək üçün icazəniz yoxdur' : 'У вас нет прав на удаление');
          setConfirmDelete(null);
          return;
        }
        const { error } = await supabase
          .from('products')
          .update({ is_deleted: true })
          .eq('id', id);

        if (error) throw error;

        setProducts(prev => prev.filter(p => p.id !== id));
        setServerSearchResults(prev => prev.filter(p => p.id !== id));
        toast.success(i18n.language === 'az' ? 'Məhsul silindi' : 'Товар успешно удален');
      } else if (type === 'ingredient') {
        const { error } = await supabase.from('ingredients').delete().eq('id', id);
        if (error) throw error;
        setIngredients(prev => prev.filter(i => i.id !== id));
        toast.success(i18n.language === 'az' ? 'İnqredient silindi' : 'Ингредиент удален');
      } else if (type === 'supplier') {
        const { error } = await supabase.from('suppliers').delete().eq('id', id);
        if (error) throw error;
        fetchAll();
        toast.success(i18n.language === 'az' ? 'Tədarükçü silindi' : 'Поставщик удален');
      }
    } catch (err) {
      console.error('Error executing delete:', err);
      toast.error(err.message || (i18n.language === 'az' ? 'Silinərkən xəta baş verdi' : 'Ошибка при удалении'));
    } finally {
      setConfirmDelete(null);
    }
  };

  const handleBulkDelete = async () => {
    if (!canManageProducts) {
      toast.error(i18n.language === 'az' ? 'Silmək üçün icazəniz yoxdur' : 'У вас нет прав на удаление');
      setConfirmDelete(null);
      return;
    }
    if (selectedItems.length === 0) return;

    setLoading(true);
    try {
      const { error } = await supabase
        .from('products')
        .update({ is_deleted: true })
        .in('id', selectedItems);

      if (error) throw error;

      setProducts(prev => prev.filter(p => !selectedItems.includes(p.id)));
      setServerSearchResults(prev => prev.filter(p => !selectedItems.includes(p.id)));
      setSelectedItems([]);
      toast.success(i18n.language === 'az' ? `${selectedItems.length} məhsul silindi` : `Удалено товаров: ${selectedItems.length}`);
    } catch (err) {
      console.error('Error in handleBulkDelete:', err);
      toast.error(err.message || (i18n.language === 'az' ? 'Silinərkən xəta baş verdi' : 'Ошибка при удалении'));
    } finally {
      setConfirmDelete(null);
      setLoading(false);
    }
  };

  const toggleSelectAll = () => {
    if (selectedItems.length === filteredProducts.length) {
      setSelectedItems([]);
    } else {
      setSelectedItems(filteredProducts.map(p => p.id));
    }
  };

  const toggleSelectItem = (id) => {
    setSelectedItems(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const handleEdit = (product) => {
    if (!canManageProducts) {
      toast.error(i18n.language === 'az' ? 'Düzəliş etmək üçün icazəniz yoxdur' : 'У вас нет прав на редактирование');
      return;
    }
    setEditingProduct(product);
    setOpenMenuId(null);
  };

  const handlePrintProduct = (product) => {
    setPrintingItems([product]);
    setOpenMenuId(null);
  };

  const handleEditIngredient = (ingredient) => {
    setEditingIngredient(ingredient);
    setOpenMenuId(null);
  };

  const getStatusIcon = (stock, min = 15) => {
    if (stock === 0) return <AlertTriangle className="w-4 h-4 text-merkez-red" />;
    if (stock < min) return <AlertTriangle className="w-4 h-4 text-merkez-yellow" />;
    return <CheckCircle2 className="w-4 h-4 text-merkez-green" />;
  };

  const getStatusText = (stock, min = 15) => {
    if (stock === 0) return t('warehouse.outOfStock');
    if (stock < min) return t('warehouse.lowStock');
    return t('warehouse.inStock');
  };

  const getStatusColor = (stock, min = 15) => {
    if (stock === 0) return 'text-merkez-red';
    if (stock < min) return 'text-merkez-yellow';
    return 'text-merkez-green';
  };

  const formatUnit = (unit) => {
    return formatUnitName(unit, i18n.language);
  };

  const SUPPLIER_PALETTES = [
    { border: 'border-purple-300', dot: 'bg-purple-500', hover: 'hover:border-purple-500' },
    { border: 'border-emerald-300', dot: 'bg-emerald-500', hover: 'hover:border-emerald-500' },
    { border: 'border-amber-400', dot: 'bg-amber-500', hover: 'hover:border-amber-500' },
    { border: 'border-rose-300', dot: 'bg-rose-500', hover: 'hover:border-rose-500' },
    { border: 'border-indigo-300', dot: 'bg-indigo-500', hover: 'hover:border-indigo-500' },
    { border: 'border-teal-300', dot: 'bg-teal-500', hover: 'hover:border-teal-500' },
    { border: 'border-orange-300', dot: 'bg-orange-500', hover: 'hover:border-orange-500' },
    { border: 'border-cyan-300', dot: 'bg-cyan-500', hover: 'hover:border-cyan-500' },
    { border: 'border-fuchsia-300', dot: 'bg-fuchsia-500', hover: 'hover:border-fuchsia-500' },
    { border: 'border-blue-300', dot: 'bg-blue-500', hover: 'hover:border-blue-500' },
    { border: 'border-pink-300', dot: 'bg-pink-500', hover: 'hover:border-pink-500' },
    { border: 'border-violet-300', dot: 'bg-violet-500', hover: 'hover:border-violet-500' },
    { border: 'border-sky-300', dot: 'bg-sky-500', hover: 'hover:border-sky-500' },
    { border: 'border-red-300', dot: 'bg-red-500', hover: 'hover:border-red-500' },
  ];

  const getSupplierStyle = (supplierIdOrName) => {
    if (!supplierIdOrName) {
      return {
        border: 'border-dashed border-gray-200',
        dot: 'bg-gray-300',
        hover: 'hover:border-gray-400 hover:text-gray-600'
      };
    }
    let hash = 0;
    const str = String(supplierIdOrName);
    for (let i = 0; i < str.length; i++) {
      hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    const idx = Math.abs(hash) % SUPPLIER_PALETTES.length;
    return SUPPLIER_PALETTES[idx];
  };

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // Pre-calculate category descendants & product counts in O(N) using useMemo
  const { descendantMap, categoryProductCounts } = useMemo(() => {
    const descMap = {};

    // Build children mapping by string ID
    const childrenByParent = {};
    (categories || []).forEach(c => {
      if (c.parent_id != null && c.parent_id !== '') {
        const pId = String(c.parent_id);
        if (!childrenByParent[pId]) childrenByParent[pId] = [];
        childrenByParent[pId].push(String(c.id));
      }
    });

    const getDescendantIds = (catId) => {
      const sId = String(catId);
      if (descMap[sId]) return descMap[sId];
      const directChildren = childrenByParent[sId] || [];
      let allDesc = [...directChildren];
      directChildren.forEach(childId => {
        allDesc = [...allDesc, ...getDescendantIds(childId)];
      });
      descMap[sId] = allDesc;
      return allDesc;
    };

    // Populate descMap for ALL categories
    (categories || []).forEach(c => {
      getDescendantIds(c.id);
    });

    // Count direct products by string category ID
    const directCounts = {};
    (products || []).forEach(p => {
      if (p.category_id != null && p.category_id !== '') {
        const cId = String(p.category_id);
        directCounts[cId] = (directCounts[cId] || 0) + 1;
      }
    });

    // Sum totals including subcategories
    const counts = {};
    (categories || []).forEach(c => {
      const sId = String(c.id);
      const descIds = descMap[sId] || [];
      let total = directCounts[sId] || 0;
      descIds.forEach(subId => {
        total += (directCounts[subId] || 0);
      });
      counts[c.id] = total;
      counts[sId] = total;
    });

    return { descendantMap: descMap, categoryProductCounts: counts };
  }, [categories, products]);

  // Memoized hierarchical category options for all dropdowns (tree structure with parents & subcategories)
  const hierarchicalCategoryOptions = useMemo(() => {
    return formatCategoriesHierarchically(categories, null, t).map(c => ({
      value: c.id,
      label: c.label,
      rawName: c.rawName,
      parentName: c.parentName,
      level: c.level,
      color: c.color
    }));
  }, [categories, t]);

  // Reset page to 1 when filters or search change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedCategory, statusFilter, supplierFilter, priceFilter]);

  const isPriceFilterActive = Boolean(
    (priceFilter.min !== '' && !isNaN(parseFloat(priceFilter.min))) ||
    (priceFilter.max !== '' && !isNaN(parseFloat(priceFilter.max))) ||
    (priceFilter.currency && priceFilter.currency !== 'all')
  );

  // Ultra-fast single-pass memoized product filter
  const filteredProducts = useMemo(() => {
    let list = products || [];

    if (searchTerm.trim() && serverSearchResults.length > 0) {
      const localIds = new Set(list.map(p => p.id));
      const additionalServerItems = serverSearchResults
        .filter(sp => !localIds.has(sp.id) && (!currentWarehouseId || sp.warehouse_id === currentWarehouseId))
        .map(sp => {
          const wName = sp.warehouses?.name || warehouses.find(w => w.id === sp.warehouse_id)?.name;
          return {
            ...sp,
            isOtherWarehouse: false,
            warehouseName: wName
          };
        });
      list = [...list, ...additionalServerItems];
    }

    const term = searchTerm.trim().toLowerCase();
    const isMulti = Array.isArray(selectedCategory);
    const selectedList = isMulti
      ? selectedCategory.filter(c => c != null && c !== '' && c !== 'all')
      : (selectedCategory != null && selectedCategory !== '' && selectedCategory !== 'all' ? [selectedCategory] : []);

    const validCategoryIds = selectedList.length > 0
      ? new Set(selectedList.flatMap(catId => [
        String(catId),
        ...((descendantMap[String(catId)] || []).map(id => String(id)))
      ]))
      : null;

    return list.filter(p => {
      // Must strictly belong to the current active warehouse
      if (currentWarehouseId && p.warehouse_id && p.warehouse_id !== currentWarehouseId) {
        return false;
      }

      // Category filter (if search term is active, search within the current warehouse)
      if (!term && validCategoryIds) {
        if (p.category_id == null || p.category_id === '') return false;
        if (!validCategoryIds.has(String(p.category_id))) return false;
      }

      // Search term filter (hyphen & space tolerant)
      if (term) {
        const normTerm = term.replace(/[-\s]/g, '');
        const normName = (p.name || '').toLowerCase().replace(/[-\s]/g, '');
        const normBarcode = (p.barcode || '').toLowerCase().replace(/[-\s]/g, '');
        const nameMatch = (p.name || '').toLowerCase().includes(term) || (normTerm && normName.includes(normTerm));
        const barcodeMatch = (p.barcode || '').toLowerCase().includes(term) || (normTerm && normBarcode.includes(normTerm));
        const descMatch = (p.description || '').toLowerCase().includes(term);
        const attrMatch = Array.isArray(p.attributes) && p.attributes.some(a =>
          (a?.name || '').toLowerCase().includes(term) || (a?.value || '').toLowerCase().includes(term)
        );
        if (!nameMatch && !barcodeMatch && !descMatch && !attrMatch) return false;
      }

      // Status filter
      if (statusFilter !== 'all') {
        const stock = parseFloat(p.stock_quantity || 0);
        const min = parseFloat(p.critical_stock || 15);
        if (statusFilter === 'in' && stock < min) return false;
        if (statusFilter === 'low' && (stock <= 0 || stock >= min)) return false;
        if (statusFilter === 'out' && stock !== 0) return false;
        if (statusFilter === 'bonus' && !(Number(p.bonus_percent || 0) > 0)) return false;
      }

      // Supplier filter
      if (!term && supplierFilter !== 'all' && p.supplier_id !== supplierFilter) {
        return false;
      }

      // Price range & currency filter
      const hasMin = priceFilter.min !== '' && !isNaN(parseFloat(priceFilter.min));
      const hasMax = priceFilter.max !== '' && !isNaN(parseFloat(priceFilter.max));
      const hasCurrency = priceFilter.currency && priceFilter.currency !== 'all';

      if (hasMin || hasMax || hasCurrency) {
        // 1. Currency filter
        if (hasCurrency) {
          const prodCurrency = detectProductPriceCurrency(p, priceFilter.type, suppliers);
          if (prodCurrency !== priceFilter.currency) {
            return false;
          }
        }

        // 2. Price range filter
        if (hasMin || hasMax) {
          const minVal = hasMin ? parseFloat(priceFilter.min) : null;
          const maxVal = hasMax ? parseFloat(priceFilter.max) : null;
          let itemPrice = null;
          if (priceFilter.type === 'cost') {
            itemPrice = p.purchase_price !== null && p.purchase_price !== undefined && p.purchase_price !== ''
              ? parseFloat(p.purchase_price)
              : null;
          } else if (priceFilter.type === 'factory') {
            const rawFp = getFactoryPrice(p, suppliers);
            const cleanFp = (rawFp || '').replace(/[₼$￥¥€₺\s]/g, '').trim();
            itemPrice = cleanFp !== '' && !isNaN(parseFloat(cleanFp)) ? parseFloat(cleanFp) : null;
          } else {
            // sale price
            itemPrice = p.price !== null && p.price !== undefined && p.price !== ''
              ? parseFloat(p.price)
              : null;
          }

          if (itemPrice === null || isNaN(itemPrice)) return false;
          if (minVal !== null && itemPrice < minVal) return false;
          if (maxVal !== null && itemPrice > maxVal) return false;
        }
      }

      return true;
    });
  }, [products, serverSearchResults, searchTerm, selectedCategory, descendantMap, statusFilter, supplierFilter, currentWarehouseId, warehouses, priceFilter, suppliers]);

  // Windowed / paginated items for 60 FPS rendering
  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / (pageSize === 'all' ? filteredProducts.length || 1 : pageSize)));

  const paginatedProducts = useMemo(() => {
    if (pageSize === 'all') return filteredProducts;
    const start = (currentPage - 1) * pageSize;
    return filteredProducts.slice(start, start + pageSize);
  }, [filteredProducts, currentPage, pageSize]);

  const filteredIngredients = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return ingredients || [];
    return (ingredients || []).filter(i => (i.name || '').toLowerCase().includes(term));
  }, [ingredients, searchTerm]);

  // Filtered sales dispatches for the Sales History tab
  const filteredSalesDispatches = useMemo(() => {
    if (historyTab !== 'sales') return [];
    return (dispatches || []).filter(dispatch => {
      const isSale = dispatch.reason === 'sale' || String(dispatch.reason || '').toLowerCase().includes('sat') || /#SALE-|\[SaleID:|Ödəniş:/i.test(dispatch.notes || '');
      if (!isSale) return false;
      if (/\[STATUS:\s*EXCHANGED\]/i.test(dispatch.notes || '') && !/\[Yeni Məhsul:/i.test(dispatch.notes || '')) return false;

      // Determine effective sale date in local time
      let targetDate = null;
      if (dispatch.created_at) {
        const cDate = new Date(dispatch.created_at);
        if (!isNaN(cDate.getTime())) targetDate = cDate;
      }
      if (dispatch.issued_at) {
        const dDate = new Date(dispatch.issued_at);
        if (!isNaN(dDate.getTime())) {
          if (!targetDate) {
            targetDate = dDate;
          } else {
            const dStr = typeof dispatch.issued_at === 'string' ? dispatch.issued_at.substring(0, 10) : '';
            const cLocalStr = `${targetDate.getFullYear()}-${String(targetDate.getMonth() + 1).padStart(2, '0')}-${String(targetDate.getDate()).padStart(2, '0')}`;
            const cUtcStr = targetDate.toISOString().split('T')[0];
            const isUtcArtifact = (dStr === cUtcStr && dStr !== cLocalStr);
            if (!isUtcArtifact && dStr && dStr !== cLocalStr) {
              targetDate = dDate;
            }
          }
        }
      }
      if (!targetDate) targetDate = new Date();

      if (startDate) {
        const start = new Date(startDate);
        start.setHours(0, 0, 0, 0);
        if (targetDate < start) return false;
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        if (targetDate > end) return false;
      }

      // Channel filter
      if (salesChannelFilter && salesChannelFilter !== 'all') {
        const notesStr = (dispatch.notes || '').toLowerCase();
        const filterLower = salesChannelFilter.toLowerCase();
        let channelMatch = false;
        if (notesStr.includes(`[kanal: ${filterLower}]`) || (filterLower === 'kredit' && notesStr.includes('[kanal: kredit -'))) {
          channelMatch = true;
        } else {
          // Fallback checks for older/seeded rows
          if (filterLower === 'birmarket') {
            channelMatch = notesStr.includes('birmarket');
          } else if (filterLower === 'tap.az') {
            channelMatch = notesStr.includes('tap.az') || notesStr.includes('tap');
          } else if (filterLower === 'lalafo') {
            channelMatch = notesStr.includes('lalafo');
          } else if (filterLower === 'tiktok') {
            channelMatch = notesStr.includes('tiktok');
          } else if (filterLower === 'instagram') {
            channelMatch = notesStr.includes('instagram') || notesStr.includes('sosial');
          } else if (filterLower === 'web site' || filterLower === 'website') {
            channelMatch = notesStr.includes('web site') || notesStr.includes('website') || notesStr.includes('sayt');
          } else if (filterLower === 'kredit') {
            channelMatch = notesStr.includes('kredit') || notesStr.includes('birkart') || notesStr.includes('tamkart') || notesStr.includes('abb kredit') || notesStr.includes('kapital kredit');
          } else if (filterLower.startsWith('kredit - ')) {
            const bankPart = filterLower.replace('kredit - ', '');
            channelMatch = notesStr.includes(bankPart);
          } else if (filterLower === 'mağaza') {
            channelMatch = notesStr.includes('nəqd') || notesStr.includes('kart') || (!notesStr.includes('birmarket') && !notesStr.includes('kredit') && !notesStr.includes('sosial') && !notesStr.includes('instagram') && !notesStr.includes('web site') && !notesStr.includes('website') && !notesStr.includes('tap') && !notesStr.includes('lalafo') && !notesStr.includes('tiktok'));
          } else if (filterLower === 'sosial şəbəkə') {
            channelMatch = notesStr.includes('sosial') || notesStr.includes('instagram');
          }
        }
        if (!channelMatch) return false;
      }

      // Category filter
      const prodObj = dispatch.products || (products || []).find(p => p.id === dispatch.product_id);
      if (categoryFilter && categoryFilter !== 'all' && prodObj?.category_id !== categoryFilter) {
        return false;
      }

      if (historySearchTerm) {
        const search = historySearchTerm.toLowerCase();
        const productName = (prodObj?.name || '').toLowerCase();
        const barcode = (prodObj?.barcode || '').toLowerCase();
        const notes = (dispatch.notes || '').toLowerCase();
        return productName.includes(search) || barcode.includes(search) || notes.includes(search);
      }
      return true;
    });
  }, [dispatches, historyTab, startDate, endDate, salesChannelFilter, categoryFilter, historySearchTerm, products]);

  // Group individual sale dispatches into unified receipts (matching Z-Hesabat grouping)
  const groupedSalesReceipts = useMemo(() => {
    if (historyTab !== 'sales' || filteredSalesDispatches.length === 0) return [];
    const groupsMap = new Map();

    filteredSalesDispatches.forEach(dispatch => {
      const notes = String(dispatch.notes || '');
      const saleIdMatch = notes.match(/\[SaleID:\s*([^\]]+)\]/i);
      const saleRefMatch = notes.match(/#SALE-([0-9A-Za-z]+)/i);
      const custMatch = notes.match(/\[Müştəri:\s*([^\]]+)\]/i);
      const chanMatch = notes.match(/\[Kanal:\s*([^\]]+)\]/i);
      const rawDate = dispatch.issued_at || dispatch.created_at || '';
      const dayKey = rawDate ? String(rawDate).slice(0, 10) : '0000-00-00';

      let gKey = '';
      if (saleIdMatch) {
        gKey = 'ID:' + saleIdMatch[1].trim();
      } else if (saleRefMatch) {
        gKey = 'REF:' + saleRefMatch[0].toUpperCase();
      } else if (custMatch) {
        gKey = `CUST:${dayKey}_${chanMatch ? chanMatch[1] : ''}_${custMatch[1].trim()}`;
      } else {
        const minute = dispatch.created_at ? new Date(dispatch.created_at).toISOString().substring(0, 16) : '0000';
        gKey = `NOTE:${minute}_${notes.substring(0, 40)}`;
      }

      if (!groupsMap.has(gKey)) groupsMap.set(gKey, []);
      groupsMap.get(gKey).push(dispatch);
    });

    const receiptsList = [];
    groupsMap.forEach((dispList, groupKey) => {
      const parsedItems = dispList.map(dispatch => {
        const prodObj = dispatch.products || (products || []).find(p => p.id === dispatch.product_id);
        const qty = Math.abs(parseFloat(dispatch.quantity) || 1);
        const parsed = parseSaleNote(dispatch.notes, prodObj, qty, canSeeCostAndFactoryPrices);
        const noteStr = String(dispatch.notes || '');
        const rawDiscTag = (noteStr.match(/\[(?:Endirim|Скидка|Discount):[^\]]+\]/i)?.[0] || '').trim().toLowerCase();
        const hasTotalTag = /\[(?:Məbləğ|Cəmi):[^\]]+\]/i.test(noteStr);
        const isGift = Boolean(parsed.isGift);
        const gross = isGift ? 0 : (parsed.unitPrice * qty);
        const isGrossNotNet = !isGift && parsed.discount > 0 && parsed.unitPrice > 0 && Math.abs(parsed.totalAmount - gross) < 0.02;
        return { dispatch, prodObj, qty, parsed: { ...parsed }, rawDiscTag, hasTotalTag, gross, isGrossNotNet, isGift };
      });

      // Avoid double-subtracting cart-level discount on multi-item legacy sales
      const discRows = parsedItems.filter(r => !r.isGift && r.parsed.discount > 0);
      if (discRows.length > 0 && discRows.every(r => r.isGrossNotNet || !r.hasTotalTag)) {
        const uniqueTags = new Set(discRows.map(r => r.rawDiscTag).filter(Boolean));
        const sharedTag = uniqueTags.size === 1 ? Array.from(uniqueTags)[0] : '';
        const isPercentagePerItem = sharedTag.includes('%') && !/\(-?₼?[0-9.,]+\)/.test(sharedTag);
        if (discRows.length === 1 || (uniqueTags.size === 1 && !isPercentagePerItem)) {
          const totalReceiptDiscount = discRows[0].parsed.discount;
          const totalNonGiftGross = discRows.reduce((s, r) => s + r.gross, 0);
          let allocated = 0;
          discRows.forEach((r, idx) => {
            const itemDisc = idx === discRows.length - 1
              ? Math.max(0, Number((totalReceiptDiscount - allocated).toFixed(2)))
              : (totalNonGiftGross > 0 ? Number(((r.gross / totalNonGiftGross) * totalReceiptDiscount).toFixed(2)) : 0);
            allocated += itemDisc;
            r.parsed.discount = itemDisc;
            r.parsed.totalAmount = Math.max(0, Number((r.gross - itemDisc).toFixed(2)));
          });
        }
      }

      // Main products first, gifts after
      parsedItems.sort((a, b) => (a.isGift === b.isGift ? 0 : a.isGift ? 1 : -1));

      const primaryEntry = parsedItems[0];
      const primaryDispatch = primaryEntry.dispatch;
      const primaryParsed = primaryEntry.parsed;
      const allIds = parsedItems.map(it => it.dispatch.id);
      const totalQty = parsedItems.reduce((s, it) => s + it.qty, 0);
      const totalDiscount = parsedItems.reduce((s, it) => s + (it.parsed.status === 'refunded' ? 0 : (it.parsed.discount || 0)), 0);
      let totalAmount = parsedItems.reduce((s, it) => s + (it.parsed.status === 'refunded' ? 0 : (it.parsed.totalAmount || 0)), 0);

      const recordedTotal = Number(primaryDispatch.total_amount || 0);
      const isCreditOrMarketplace = /kredit|birmarket/i.test(primaryParsed.paymentMethod || '');
      if (!isCreditOrMarketplace && recordedTotal > 0 && Math.abs(totalAmount - recordedTotal) > 0.01) {
        totalAmount = recordedTotal;
      }

      const combinedNotes = parsedItems.map(it => it.dispatch.notes || '').join(' | ');
      const saleRefMatch = combinedNotes.match(/#SALE-[0-9A-Za-z]+/i);
      const receiptRef = saleRefMatch
        ? saleRefMatch[0].toUpperCase()
        : `№${String(primaryDispatch.id || '').slice(0, 8).toUpperCase()}`;

      const isAllRefunded = parsedItems.every(it => it.parsed.status === 'refunded');
      const hasRefunded = parsedItems.some(it => it.parsed.status === 'refunded');
      const hasExchanged = parsedItems.some(it => it.parsed.status === 'exchanged');

      receiptsList.push({
        groupKey,
        receiptRef,
        items: parsedItems,
        allIds,
        primaryDispatch,
        primaryParsed,
        totalQty,
        totalDiscount: Number(totalDiscount.toFixed(2)),
        totalAmount: Number(totalAmount.toFixed(2)),
        isAllRefunded,
        hasRefunded,
        hasExchanged,
      });
    });

    return receiptsList;
  }, [filteredSalesDispatches, historyTab, products, canSeeCostAndFactoryPrices]);

  const toggleSaleGroupExpand = (groupKey) => {
    setExpandedSaleGroupKeys(prev =>
      prev.includes(groupKey) ? prev.filter(k => k !== groupKey) : [...prev, groupKey]
    );
  };

  // Handle sending selected sales items to warehouse queue (print_jobs in Supabase)
  const handleSendSalesToWarehouseOrder = async () => {
    if (selectedSaleIds.length === 0) return;
    setIsSendingToWarehouse(true);
    try {
      const selectedDispatches = (dispatches || []).filter(d => selectedSaleIds.includes(d.id));
      if (selectedDispatches.length === 0) {
        toast.error(i18n.language === 'az' ? 'Seçilmiş məhsul tapılmadı' : 'Выбранные товары не найдены');
        return;
      }

      const activeWhName = warehouses.find(w => w.id === currentWarehouseId)?.name || '';
      const branchDispatches = selectedDispatches.filter(d => {
        const dWhName = warehouses.find(w => w.id === d.warehouse_id)?.name || activeWhName;
        return !isCentralWarehouseName(dWhName);
      });

      if (branchDispatches.length === 0) {
        toast.error(
          i18n.language === 'az'
            ? 'Anbar satışları filiala yığım siyahısına göndərilmir'
            : 'Продажи через сам склад не отправляются в сборочный лист филиала'
        );
        return;
      }

      const items = branchDispatches.map(dispatch => {
        const prodObj = dispatch.products || (products || []).find(p => p.id === dispatch.product_id);
        const qty = Math.abs(parseFloat(dispatch.quantity) || 1);
        const parsed = parseSaleNote(dispatch.notes, prodObj, qty, canSeeCostAndFactoryPrices);
        return {
          dispatch_id: dispatch.id,
          product_id: dispatch.product_id,
          name: prodObj?.name || 'Məhsul',
          barcode: prodObj?.barcode || prodObj?.article_number || '',
          article: prodObj?.article_number || prodObj?.barcode || '',
          quantity: qty,
          unit: formatUnitName ? formatUnitName(prodObj?.unit) : (prodObj?.unit || 'əd'),
          price: parsed.unitPrice,
          total: parsed.totalAmount,
          channel: parsed.channel || '',
          saleRef: dispatch.notes?.match(/#SALE-\d+/)?.[0] || '',
          sellerName: parsed.sellerName || '',
          date: dispatch.issued_at || dispatch.created_at
        };
      });

      const whName = warehouses.find(w => w.id === currentWarehouseId)?.name || 'Anbar';
      const senderName = currentStaff?.name || profile?.full_name || 'Kassir';

      const res = await createWarehousePrintJob({
        warehouseId: currentWarehouseId,
        warehouseName: whName,
        staffName: senderName,
        items,
        userId: profile?.id,
        forceManual: true
      });

      toast.success(
        i18n.language === 'az'
          ? `Sifariş anbara uğurla göndərildi! (${items.length} məhsul, № ${res.orderNumber})`
          : `Сборочный лист успешно отправлен на склад! (${items.length} поз., № ${res.orderNumber})`
      );
      setSelectedSaleIds([]);
    } catch (err) {
      console.error('Error sending warehouse order:', err);
      const isMissingTable = err.message?.includes('does not exist') || err.message?.includes('schema cache');
      toast.error(
        isMissingTable
          ? (i18n.language === 'az'
              ? 'Xəta: Supabase-də print_jobs cədvəli yaradılmayıb. SQL miqrasiyasını tətbiq edin.'
              : 'Ошибка: таблица print_jobs не создана в Supabase. Примените SQL миграцию.')
          : (err.message || 'Xəta baş verdi')
      );
    } finally {
      setIsSendingToWarehouse(false);
    }
  };

  return (
    <div className="space-y-3 flex flex-col h-full w-full flex-1 min-h-0">
      {/* Modals */}
      <AddProductModal
        isOpen={showAddProduct}
        onClose={() => setShowAddProduct(false)}
        categories={categories}
        suppliers={suppliers}
        onProductAdded={(newProd) => {
          setSupplierFilter('all');
          setSelectedCategory(null);
          setStatusFilter('all');
          fetchProducts();
          if (newProd?.name) {
            toast.success(
              i18n.language === 'az'
                ? `Məhsul uğurla əlavə edildi: ${newProd.name}`
                : `Товар успешно добавлен: ${newProd.name}`
            );
          }
        }}
        initialCategoryId={Array.isArray(selectedCategory) ? (selectedCategory[0] || null) : selectedCategory}
        warehouseId={currentWarehouseId}
      />
      <ProductImportModal isOpen={showImport} onClose={() => setShowImport(false)} onImportComplete={fetchProducts} warehouseId={currentWarehouseId} />
      <AddCategoryModal isOpen={showAddCategory} onClose={() => setShowAddCategory(false)} onCategoryAdded={fetchCategories} />
      <EditProductModal
        isOpen={!!editingProduct}
        product={editingProduct}
        onClose={() => setEditingProduct(null)}
        categories={categories}
        suppliers={suppliers}
        onProductUpdated={fetchProducts}
      />
      <EditCategoryModal isOpen={!!editingCategory} category={editingCategory} onClose={() => setEditingCategory(null)} onCategoryUpdated={fetchCategories} />

      <AddIngredientModal
        isOpen={showAddIngredient}
        onClose={() => setShowAddIngredient(false)}
        onIngredientAdded={fetchIngredients}
        warehouseId={currentWarehouseId}
      />
      <EditIngredientModal
        isOpen={!!editingIngredient}
        ingredient={editingIngredient}
        onClose={() => setEditingIngredient(null)}
        onIngredientUpdated={fetchIngredients}
      />

      {/* Header & Tabs */}
      {activeTab !== 'files' && activeTab !== 'settings' && activeTab !== 'clients' && activeTab !== 'staff' && activeTab !== 'debts' && activeTab !== 'repairs' && activeTab !== 'expense_notes' && (() => {
        const useDarkPortal = isDesktopHeader && Boolean(headerPortalEl);
        const bulkActionButtons = selectedItems.length > 0 ? (
          <>
            <button
              onClick={() => {
                const itemsToPrint = products.filter(p => selectedItems.includes(p.id));
                setPrintingItems(itemsToPrint);
              }}
              className="bg-gray-800 text-white px-3.5 py-2 rounded-lg text-xs font-bold hover:bg-gray-900 transition-colors flex items-center shadow-sm whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5 mr-1.5" /> Çap ({selectedItems.length})
            </button>
            {canManageProducts && (
              <>
                <button
                  onClick={() => {
                    setBulkSelectedCategoryId('');
                    setShowBulkCategoryModal(true);
                  }}
                  className="bg-merkez-blue text-white px-3.5 py-2 rounded-lg text-xs font-bold hover:bg-blue-600 transition-colors flex items-center shadow-sm whitespace-nowrap"
                >
                  <FolderTree className="w-3.5 h-3.5 mr-1.5" /> {i18n.language === 'az' ? 'Kateqoriya Təyin Et' : i18n.language === 'ru' ? 'Назначить категорию' : 'Assign Category'} ({selectedItems.length})
                </button>
                <button
                  onClick={() => {
                    setBulkSelectedSupplierId('');
                    setShowBulkSupplierModal(true);
                  }}
                  className="bg-purple-600 text-white px-3.5 py-2 rounded-lg text-xs font-bold hover:bg-purple-700 transition-colors flex items-center shadow-sm whitespace-nowrap"
                >
                  <Truck className="w-3.5 h-3.5 mr-1.5" /> {i18n.language === 'az' ? 'Tədarükçü Təyin Et' : i18n.language === 'ru' ? 'Назначить поставщика' : 'Assign Supplier'} ({selectedItems.length})
                </button>
                <button
                  onClick={() => {
                    setBulkExactPrices({ price: '', purchase_price: '', factory_price: '', currency: '' });
                    setBulkRelativeConfig({ target: 'price', action: 'increase', type: 'percent', value: '' });
                    setBulkPriceTab('exact');
                    setShowBulkPriceModal(true);
                  }}
                  className="bg-emerald-600 text-white px-3.5 py-2 rounded-lg text-xs font-bold hover:bg-emerald-700 transition-colors flex items-center shadow-sm whitespace-nowrap"
                >
                  <DollarSign className="w-3.5 h-3.5 mr-1.5" /> {i18n.language === 'az' ? 'Qiymətləri Dəyiş' : i18n.language === 'ru' ? 'Изменить цены' : 'Change Prices'} ({selectedItems.length})
                </button>
                <button
                  onClick={() => setShowBulkRenameModal(true)}
                  className="bg-indigo-600 text-white px-3.5 py-2 rounded-lg text-xs font-bold hover:bg-indigo-700 transition-colors flex items-center shadow-sm whitespace-nowrap"
                >
                  <Type className="w-3.5 h-3.5 mr-1.5" /> {i18n.language === 'az' ? 'Adları Dəyiş' : i18n.language === 'ru' ? 'Изменить названия' : 'Change Names'} ({selectedItems.length})
                </button>
                <button
                  id="tour-bulk-delete"
                  onClick={() => setConfirmDelete({ type: 'bulk' })}
                  className="bg-red-50 text-red-600 px-3.5 py-2 rounded-lg text-xs font-bold hover:bg-red-100 transition-colors flex items-center border border-red-100 whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1.5" /> Sil ({selectedItems.length})
                </button>
              </>
            )}
          </>
        ) : null;
        const barContent = (
          <div className={useDarkPortal ? 'flex items-center justify-end gap-2.5 w-full min-w-0' : 'p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 flex-nowrap overflow-x-auto no-scrollbar w-full'}>
            <div className="flex items-center gap-4 flex-nowrap shrink-0">
              <div className="flex items-center shrink-0">
                <div id="tour-warehouse-selector">
                  {warehouses?.length > 0 ? (
                    <Dropdown
                      trigger={
                        <button
                          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-all group shadow-sm ${
                            useDarkPortal
                              ? 'bg-white/10 border border-white/15 text-white hover:bg-white/15'
                              : 'bg-blue-50/50 border border-blue-100/50 text-gray-600 hover:text-merkez-blue hover:bg-blue-50 hover:border-blue-200'
                          }`}
                        >
                          {warehouses.find(w => w.id === currentWarehouseId)?.name || t('warehouse.mainWarehouse')}
                          <ChevronDown className="w-3.5 h-3.5 group-hover:translate-y-0.5 transition-transform" />
                        </button>
                      }
                      items={[
                        ...(warehouses || []).map(w => ({
                          id: w.id,
                          label: w.name,
                          onClick: () => {
                            setCurrentWarehouseId(w.id);
                            setServerSearchResults([]);
                            try { localStorage.setItem('warehouse_active_id', w.id); } catch (e) { }
                          },
                          active: w.id === currentWarehouseId
                        })),
                        {
                          id: 'add-new',
                          label: `+ ${t('warehouse.addNewWarehouse') || 'Добавить склад'}`,
                          onClick: () => setActiveTab('settings'),
                          className: 'text-merkez-blue font-bold border-t border-gray-50 mt-1'
                        }
                      ]}
                    />
                  ) : (
                    <button
                      onClick={() => setActiveTab('settings')}
                      className="flex items-center gap-1 text-[10px] font-black text-merkez-blue hover:text-blue-700 transition-colors uppercase tracking-widest"
                    >
                      <Plus className="w-2.5 h-2.5" />
                      {t('warehouse.createFirstWarehouse') || 'Создать первый склад'}
                    </button>
                  )}
                </div>
              </div>

              {/* Navigation Tabs (Admin View) */}
              {!propActiveTab && (
                <div className="flex bg-gray-100 rounded-lg p-0.5 border border-gray-200/50 shrink-0 ml-2 overflow-x-auto no-scrollbar flex-nowrap max-w-full">
                  <button
                    onClick={() => setActiveTab('finished')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${activeTab === 'finished'
                        ? 'bg-white text-merkez-blue shadow-sm'
                        : 'text-gray-500 hover:text-gray-850'
                      }`}
                  >
                    <Package className="w-3.5 h-3.5" />
                    {t('warehouse.finishedGoods') || 'Məhsullar'}
                  </button>

                  {(canViewSuppliers || canViewHistory || canManageStocktake) && (
                    <>
                      {canViewSuppliers && (
                        <button
                          onClick={() => setActiveTab('suppliers')}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${activeTab === 'suppliers'
                              ? 'bg-white text-merkez-blue shadow-sm'
                              : 'text-gray-500 hover:text-gray-850'
                            }`}
                        >
                          <Truck className="w-3.5 h-3.5" />
                          {t('warehouse.suppliers') || 'Tədarükçülər'}
                        </button>
                      )}

                      {canViewHistory && (
                        <button
                          onClick={() => setActiveTab('history')}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${activeTab === 'history'
                              ? 'bg-white text-merkez-blue shadow-sm'
                              : 'text-gray-500 hover:text-gray-850'
                            }`}
                        >
                          <Search className="w-3.5 h-3.5" />
                          {t('warehouse.history') || 'Tarixçə'}
                        </button>
                      )}

                      {canManageStocktake && (
                        <button
                          onClick={() => setActiveTab('stocktake')}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${activeTab === 'stocktake'
                              ? 'bg-white text-merkez-blue shadow-sm'
                              : 'text-gray-500 hover:text-gray-850'
                            }`}
                        >
                          <CheckSquare className="w-3.5 h-3.5" />
                          {t('warehouse.stocktake') || 'İnventarlaşdırma'}
                        </button>
                      )}
                    </>
                  )}

                  {canViewReports && (
                    <button
                      onClick={() => setActiveTab('reports')}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${activeTab === 'reports'
                          ? 'bg-white text-merkez-blue shadow-sm'
                          : 'text-gray-500 hover:text-gray-850'
                        }`}
                    >
                      <TrendingUp className="w-3.5 h-3.5" />
                      {t('warehouse.reports') || 'Hesabatlar'}
                    </button>
                  )}

                  {canManageSettings && (
                    <button
                      onClick={() => setActiveTab('settings')}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${activeTab === 'settings'
                          ? 'bg-white text-merkez-blue shadow-sm'
                          : 'text-gray-500 hover:text-gray-850'
                        }`}
                    >
                      <Settings className="w-3.5 h-3.5" />
                      {t('common.settings') || 'Parametrlər'}
                    </button>
                  )}

                  {isPureAdmin && (
                    <button
                      onClick={() => setActiveTab('expense_notes')}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${activeTab === 'expense_notes'
                          ? 'bg-white text-merkez-blue shadow-sm'
                          : 'text-gray-500 hover:text-gray-850'
                        }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      {i18n.language === 'az' ? 'Xərclər və Qeydlər' : i18n.language === 'ru' ? 'Расходы и Заметки' : 'Expenses & Notes'}
                    </button>
                  )}
                </div>
              )}

              {/* Vertical separator */}
              {(activeTab === 'finished' || (activeTab === 'raw' && isRestaurantActive) || activeTab === 'suppliers') && (
                <div className="h-6 w-[1px] bg-gray-200 mx-2 hidden sm:block"></div>
              )}

              {/* Tab-specific actions (Shifted to Left) */}
              {/* Tab-specific actions (Shifted to Left) */}
              {activeTab === 'finished' && (
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar flex-nowrap max-w-full pb-1 -mb-1 w-full lg:w-auto lg:overflow-visible lg:pb-0 lg:mb-0 shrink-0">
                  <button
                    onClick={() => setShowCategorySidebar(!showCategorySidebar)}
                    className={`lg:hidden p-2 rounded-lg border transition-all ${showCategorySidebar ? 'bg-merkez-blue text-white border-merkez-blue' : 'bg-white text-gray-500 border-gray-200'}`}
                    title={t('warehouse.categories')}
                  >
                    <Menu className="w-4 h-4" />
                  </button>
                  {!useDarkPortal && bulkActionButtons}
                </div>
              )}

              {activeTab === 'raw' && isRestaurantActive && (
                <div className="flex items-center gap-2">
                </div>
              )}
            </div>

            {/* Moved Search Bar (relocated to filter bar) */}

            {(activeTab === 'debts' || activeTab === 'clients' || activeTab === 'staff' || activeTab === 'repairs' || activeTab === 'stocktake' || activeTab === 'suppliers') && (
              <div id="warehouse-top-bar-portal-target" className="relative w-full lg:w-auto flex items-center gap-2.5 justify-end shrink-0" />
            )}

            {activeTab === 'reports' && (
              <div className="relative w-full lg:flex-1 flex items-center justify-end gap-2.5 shrink-0 flex-wrap">
                <ReportPeriodSelector
                  selectedPeriod={reportsPeriod}
                  onSelectPeriod={setReportsPeriod}
                  customDateRange={reportsCustomDateRange}
                  onChangeCustomDateRange={setReportsCustomDateRange}
                />
                {canViewDailyZReport && (
                  <button
                    type="button"
                    onClick={() => setShowDailySalesReportModal(true)}
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-lg text-xs font-bold transition-all shadow-sm active:scale-95"
                    title={i18n.language === 'az' ? 'Gün Sonu Satış Hesabatı (Z-Hesabat)' : 'Z-Отчет за смену'}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{i18n.language === 'az' ? 'Hesabatı Çıxar / PDF Çap' : i18n.language === 'ru' ? 'Выгрузить отчет / PDF' : 'Export Report / PDF'}</span>
                  </button>
                )}
                <button
                  onClick={() => setReportsRefreshTrigger(prev => prev + 1)}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-50 border border-blue-100 rounded-lg text-xs font-bold text-merkez-blue hover:bg-blue-100 hover:border-blue-200 transition-all shadow-sm group"
                  title={i18n.language === 'az' ? 'Məlumatları yenilə' : 'Обновить данные'}
                >
                  <RotateCw className="w-3.5 h-3.5 group-hover:rotate-180 transition-transform duration-500" />
                  <span>{i18n.language === 'az' ? 'Yenilə' : i18n.language === 'ru' ? 'Обновить' : 'Refresh'}</span>
                </button>
              </div>
            )}

            {activeTab === 'history' && (
              <div className="relative w-full lg:flex-1 flex items-center justify-end gap-4 shrink-0 px-2">
                {historyTab === 'receipts' && (
                  <div className="w-full md:w-48 flex flex-col gap-1.5 shrink-0">
                    <Dropdown
                      value={historyFilter || ''}
                      onChange={(val) => setHistoryFilter(val || null)}
                      searchable
                      searchPlaceholder={i18n.language === 'az' ? 'Tədarükçü axtar...' : 'Поиск поставщика...'}
                      options={[
                        { value: '', label: t('common.all') || 'Все', icon: Truck },
                        ...suppliers.map(s => ({
                          value: s.id,
                          label: s.name,
                          icon: Truck
                        }))
                      ]}
                      className="w-full"
                      buttonClassName="rounded-lg px-4 py-2 text-xs h-[38px]"
                    />
                  </div>
                )}

                <div className="w-full md:w-44 flex flex-col gap-1.5 shrink-0">
                  <div className="relative">
                    <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder={t('warehouse.searchPlaceholder') || 'Поиск по названию или штрихкоду...'}
                      value={historySearchTerm}
                      onChange={(e) => setHistorySearchTerm(e.target.value)}
                      className={`w-full pl-9 pr-3 py-2 rounded-lg text-xs focus:outline-none transition-colors h-[38px] ${
                        useDarkPortal
                          ? 'bg-white/10 border border-white/15 text-white placeholder-gray-400 focus:bg-white/15 focus:border-white/30'
                          : 'bg-white border border-gray-100 focus:border-merkez-blue focus:ring-1 focus:ring-merkez-blue'
                      }`}
                    />
                  </div>
                </div>
                <div className="w-full md:w-48 flex flex-col gap-1.5 shrink-0">
                  <DateRangePicker
                    startDate={startDate}
                    endDate={endDate}
                    onChange={(start, end) => {
                      setStartDate(start);
                      setEndDate(end);
                    }}
                    placeholder={i18n.language === 'az' ? 'Tarix aralığı' : 'Период'}
                    className="py-2 h-[38px] text-xs"
                  />
                </div>
                {(historyFilter || startDate || endDate || salesChannelFilter || categoryFilter || historySearchTerm) && (
                  <button
                    onClick={() => {
                      setHistoryFilter(null);
                      setHistorySearchTerm('');
                      setStartDate('');
                      setEndDate('');
                      setSalesChannelFilter('');
                      setCategoryFilter('');
                      setSelectedSaleIds([]);
                    }}
                    className="px-3 py-2 bg-red-50 text-red-600 hover:bg-red-100 border border-red-100 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 h-[38px] shrink-0"
                    title={t('common.clearFilters') || 'Təmizlə'}
                  >
                    <X className="w-3.5 h-3.5" />
                    <span className="hidden xl:inline">{t('common.clearFilters') || 'Təmizlə'}</span>
                  </button>
                )}
                {historyTab === 'sales' && canViewDailyZReport && (
                  <button
                    type="button"
                    onClick={() => setShowDailySalesReportModal(true)}
                    className="px-3.5 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1.5 h-[38px] shrink-0 shadow-sm active:scale-95"
                    title={i18n.language === 'az' ? 'Gün Sonu Satış Hesabatı (Z-Hesabat)' : 'Z-Отчет за смену'}
                  >
                    <Receipt className="w-4 h-4" />
                    <span className="hidden sm:inline">{i18n.language === 'az' ? 'Z-Hesabat' : 'Z-Отчет'}</span>
                  </button>
                )}

                {historyTab === 'sales' && selectedSaleIds.length > 0 && !isCentralWarehouseName(warehouses.find(w => w.id === currentWarehouseId)?.name) && (
                  <button
                    type="button"
                    disabled={isSendingToWarehouse}
                    onClick={handleSendSalesToWarehouseOrder}
                    className="px-3.5 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1.5 h-[38px] shrink-0 shadow-sm active:scale-95 animate-in fade-in"
                    title={i18n.language === 'az' ? 'Sklada sifariş göndər' : 'Отправить на склад'}
                  >
                    {isSendingToWarehouse ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span>{i18n.language === 'az' ? 'Sklada sifariş göndər' : i18n.language === 'ru' ? 'Отправить на склад' : 'Send to Warehouse'}</span>
                    <span className="bg-white/20 px-1.5 py-0.5 rounded-full text-[10px] font-black">
                      {selectedSaleIds.length}
                    </span>
                  </button>
                )}
              </div>
            )}



            <div className={useDarkPortal ? 'flex items-center gap-2 shrink-0' : 'grid grid-cols-2 lg:flex lg:flex-nowrap lg:items-center gap-2 w-full lg:w-auto ml-auto shrink-0'}>
              {/* Main Warehouse Actions */}
              {activeTab === 'finished' && canManageProducts && (
                <button
                  id="tour-add-product-btn"
                  onClick={() => setShowAddProduct(true)}
                  className="btn-gradient-primary px-3.5 py-2 h-[38px] rounded-lg text-xs font-bold flex items-center justify-center whitespace-nowrap uppercase active:scale-95"
                >
                  <Plus className="w-3.5 h-3.5 mr-1.5 shrink-0" /> {t('warehouse.addProduct')}
                </button>
              )}

              {canAccessCashbox && activeTab === 'finished' && (
                <>
                  <button
                    onClick={() => setShowCashboxModal(true)}
                    className={`px-3.5 py-2 h-[38px] rounded-lg text-xs font-black flex items-center justify-center whitespace-nowrap shadow-sm active:scale-95 group uppercase transition-all tracking-wider ${
                      useDarkPortal
                        ? 'bg-amber-500 hover:bg-amber-600 text-white border border-amber-400/30'
                        : 'bg-white border-2 border-amber-500 hover:border-amber-600 text-amber-600 hover:text-amber-700 hover:bg-amber-50/70'
                    }`}
                    title={i18n.language === 'az' ? 'Kassa və Mağaza Xərcləri' : 'Касса и расходы магазина'}
                  >
                    <Wallet className={`w-3.5 h-3.5 mr-1.5 group-hover:scale-110 transition-transform shrink-0 ${useDarkPortal ? 'text-white' : 'text-amber-500'}`} />
                    <span>{i18n.language === 'az' ? 'KASSA' : 'КАССА'}</span>
                  </button>

                  <button
                    onClick={() => setShowCreditCalculator(true)}
                    className={`w-[38px] h-[38px] rounded-lg flex items-center justify-center shrink-0 shadow-sm active:scale-95 group transition-all ${
                      useDarkPortal
                        ? 'bg-indigo-600 hover:bg-indigo-700 text-white border border-indigo-400/30'
                        : 'bg-white border-2 border-indigo-500 hover:border-indigo-600 text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50/70'
                    }`}
                    title={i18n.language === 'az' ? 'Kredit Kalkulyatoru' : i18n.language === 'ru' ? 'Кредитный калькулятор' : 'Credit Calculator'}
                  >
                    <Calculator className={`w-4 h-4 group-hover:scale-110 transition-transform shrink-0 ${useDarkPortal ? 'text-white' : 'text-indigo-500'}`} />
                  </button>
                </>
              )}

              {activeTab === 'suppliers' && canViewSuppliers && (
                <button onClick={() => setShowAddSupplier(true)} className="btn-gradient-primary px-3.5 py-2 h-[38px] rounded-lg text-xs font-bold flex items-center justify-center whitespace-nowrap w-full uppercase active:scale-95">
                  <Plus className="w-3.5 h-3.5 mr-1.5 shrink-0" /> {t('warehouse.addSupplier')}
                </button>
              )}

              {canPerformMovements && activeTab === 'finished' && (
                <>
                  <button
                    id="tour-receive-btn"
                    onClick={() => setShowReceiveStock(true)}
                    className={`px-3.5 py-2 h-[38px] rounded-lg text-xs font-bold transition-colors flex items-center justify-center shadow-sm whitespace-nowrap w-full ${
                      useDarkPortal
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-400/30'
                        : 'bg-white border border-merkez-green text-merkez-green hover:bg-green-50'
                    }`}
                  >
                    <Truck className="w-3.5 h-3.5 mr-1.5 shrink-0" /> {t('warehouse.receiveStock') || 'Приемка'}
                  </button>
                  <button
                    id="tour-dispatch-btn"
                    onClick={() => setShowDispatchStock(true)}
                    className={`px-3.5 py-2 h-[38px] rounded-lg text-xs font-bold transition-colors flex items-center justify-center shadow-sm whitespace-nowrap w-full ${
                      useDarkPortal
                        ? 'bg-rose-600 hover:bg-rose-700 text-white border border-rose-400/30'
                        : 'bg-white border border-merkez-red text-merkez-red hover:bg-red-50'
                    }`}
                  >
                    <Minus className="w-3.5 h-3.5 mr-1.5 shrink-0" /> {t('warehouse.dispatchStock') || 'Списание'}
                  </button>
                  <button
                    id="tour-transfer-btn"
                    onClick={() => setShowTransferStock(true)}
                    className={`px-3.5 py-2 h-[38px] rounded-lg text-xs font-bold transition-colors flex items-center justify-center shadow-sm whitespace-nowrap w-full ${
                      useDarkPortal
                        ? 'bg-blue-600 hover:bg-blue-700 text-white border border-blue-400/30'
                        : 'bg-white border border-merkez-blue text-merkez-blue hover:bg-blue-50'
                    }`}
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5 mr-1.5 shrink-0" /> {t('warehouse.transferStock') || 'Перемещение'}
                  </button>
                </>
              )}
              <div id="warehouse-actions-portal-target" className="contents"></div>
              {activeTab === 'history' && (
                <div className={`flex p-1 rounded-lg border overflow-x-auto no-scrollbar flex-nowrap max-w-full w-full sm:w-auto items-center h-[38px] ${
                  useDarkPortal ? 'bg-white/10 border-white/15' : 'bg-gray-50 border-gray-100'
                }`}>
                  <button
                    onClick={() => {
                      setHistoryTab('receipts');
                      setSelectedSaleIds([]);
                      setStartDate('');
                      setEndDate('');
                      fetchReceipts();
                    }}
                    className={`flex-1 sm:flex-none h-full flex items-center justify-center px-3.5 rounded-md text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap ${
                      historyTab === 'receipts'
                        ? 'bg-merkez-blue text-white shadow-sm'
                        : (useDarkPortal ? 'text-gray-300 hover:text-white' : 'text-gray-400 hover:text-gray-600')
                    }`}
                  >
                    {t('warehouse.receipts') || 'Приёмки'}
                  </button>
                  <button
                    onClick={() => {
                      setHistoryTab('sales');
                      setSelectedSaleIds([]);
                      if (!startDate && !endDate) {
                        const today = getTodayDateString();
                        setStartDate(today);
                        setEndDate(today);
                      }
                      fetchDispatches();
                    }}
                    className={`flex-1 sm:flex-none h-full flex items-center justify-center px-3.5 rounded-md text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap ${
                      historyTab === 'sales'
                        ? 'bg-merkez-blue text-white shadow-sm'
                        : (useDarkPortal ? 'text-gray-300 hover:text-white' : 'text-gray-400 hover:text-gray-600')
                    }`}
                  >
                    {t('warehouse.salesHistory') || 'Satış tarixçəsi'}
                  </button>
                  <button
                    onClick={() => {
                      setHistoryTab('dispatches');
                      setSelectedSaleIds([]);
                      setStartDate('');
                      setEndDate('');
                      fetchDispatches();
                    }}
                    className={`flex-1 sm:flex-none h-full flex items-center justify-center px-3.5 rounded-md text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap ${
                      historyTab === 'dispatches'
                        ? 'bg-merkez-blue text-white shadow-sm'
                        : (useDarkPortal ? 'text-gray-300 hover:text-white' : 'text-gray-400 hover:text-gray-600')
                    }`}
                  >
                    {t('warehouse.dispatches') || 'Списания'}
                  </button>
                  <button
                    onClick={() => {
                      setHistoryTab('transfers');
                      setSelectedSaleIds([]);
                      setStartDate('');
                      setEndDate('');
                      fetchTransfers();
                    }}
                    className={`flex-1 sm:flex-none h-full flex items-center justify-center px-3.5 rounded-md text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap ${
                      historyTab === 'transfers'
                        ? 'bg-merkez-blue text-white shadow-sm'
                        : (useDarkPortal ? 'text-gray-300 hover:text-white' : 'text-gray-400 hover:text-gray-600')
                    }`}
                  >
                    {t('warehouse.transfers') || 'Перемещения'}
                  </button>
                </div>
              )}
            </div>
          </div>
        );

        if (useDarkPortal) {
          return (
            <>
              {createPortal(barContent, headerPortalEl)}
              {activeTab === 'finished' && bulkActionButtons && (
                <div className="mb-2.5 bg-white rounded-xl border border-blue-100 shadow-sm px-3.5 py-2 flex items-center justify-between gap-2 flex-wrap shrink-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {bulkActionButtons}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedItems([])}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-gray-500 hover:text-gray-800 hover:bg-gray-100 flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" />
                    {i18n.language === 'az' ? 'Ləğv et' : 'Сбросить'}
                  </button>
                </div>
              )}
            </>
          );
        }

        return (
          <div className="bg-white rounded-lg shadow-sm border border-gray-100 flex flex-col shrink-0 overflow-hidden">
            {barContent}
          </div>
        );
      })()}

      {offlineBackupNotice && (
        <div className="mb-3 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0 shadow-xs">
          <div className="flex items-center gap-2 font-bold">
            <HardDrive className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              {i18n.language === 'az'
                ? 'Serverə bağlantı yoxdur — noutbukdakı son yerli ehtiyat nüsxəsi göstərilir'
                : 'Нет связи с сервером — показана локальная резервная копия с этого ноутбука'}
              {offlineBackupNotice.updatedAt && (
                <span className="ml-1.5 font-mono text-[11px] text-amber-700">
                  ({new Date(offlineBackupNotice.updatedAt).toLocaleString(i18n.language === 'az' ? 'az-AZ' : 'ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })})
                </span>
              )}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fetchAll()}
              className="px-3 py-1 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 font-bold text-[11px] flex items-center gap-1 transition-colors"
            >
              <RotateCw className="w-3 h-3" />
              {i18n.language === 'az' ? 'Yenidən yoxla' : 'Обновить'}
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  await exportFullBackupFile({
                    userId: profile?.id,
                    profileName: profile?.full_name || profile?.email || '',
                    syncFirst: false,
                    canIncludeCosts: canSeeCostAndFactoryPrices
                  });
                  toast.success(i18n.language === 'az' ? 'Yerli ehtiyat faylı yükləndi' : 'Локальный бэкап скачан');
                } catch (err) {
                  toast.error(err?.message || 'Xəta');
                }
              }}
              className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] flex items-center gap-1 transition-colors"
            >
              <Download className="w-3 h-3" />
              {i18n.language === 'az' ? 'Bəkap Yüklə' : 'Скачать бэкап'}
            </button>
          </div>
        </div>
      )}

      <div className={`flex flex-1 min-h-0 ${activeTab === 'finished' ? 'flex-row 2xl:gap-6 gap-6' : 'flex-col gap-0'} overflow-hidden`}>
        {activeTab === 'debts' ? (
          <div className="flex-1 overflow-y-auto pr-1 custom-scrollbar">
            <DebtBook />
          </div>
        ) : activeTab === 'clients' ? (
          <div className="flex-1 min-h-0 flex flex-col p-2 sm:p-4 overflow-hidden">
            <WarehouseClientManager />
          </div>
        ) : activeTab === 'repairs' ? (
          <WarehouseRepairs activeTab={activeTab} />
        ) : activeTab === 'rentals' ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar">
            <WarehouseRentals warehouseId={currentWarehouseId} />
          </div>
        ) : activeTab === 'staff' ? (
          <WarehouseStaffManager />
        ) : activeTab === 'suppliers' ? (
          <SuppliersList
            suppliers={suppliers}
            loading={loading}
            onEdit={setEditingSupplier}
            onDelete={requestDeleteSupplier}
            onAdd={() => setShowAddSupplier(true)}
            onViewHistory={(id) => {
              setHistoryFilter(id);
              setActiveTab('history');
            }}
          />
        ) : activeTab === 'settings' && canManageSettings ? (
          <WarehouseSettings onOpenImport={() => setShowImport(true)} />
        ) : activeTab === 'expense_notes' && isPureAdmin ? (
          <AdminExpenseNotes />
        ) : activeTab === 'history' ? (
          <div className="flex-1 min-h-0 bg-white rounded-lg shadow-[0_2px_10px_-4px_rgba(0,0,0,0.1)] border border-gray-50 flex flex-col overflow-hidden">
            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-auto">
              <table className="w-full min-w-[850px] text-left">
                <thead className="bg-gray-50 sticky top-0 z-10">
                  <tr>
                    {historyTab === 'sales' && (
                      <th className="px-3 py-4 w-10 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={filteredSalesDispatches.length > 0 && selectedSaleIds.length === filteredSalesDispatches.length}
                          ref={el => {
                            if (el) {
                              el.indeterminate = selectedSaleIds.length > 0 && selectedSaleIds.length < filteredSalesDispatches.length;
                            }
                          }}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedSaleIds(filteredSalesDispatches.map(d => d.id));
                            } else {
                              setSelectedSaleIds([]);
                            }
                          }}
                          className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 cursor-pointer"
                          title={i18n.language === 'az' ? 'Hamısını seç' : 'Выбрать все'}
                        />
                      </th>
                    )}
                    <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">
                      {historyTab === 'receipts' ? t('warehouse.receivedDate') :
                        historyTab === 'dispatches' ? (t('warehouse.dispatchedDate') || 'Дата операции') :
                          (t('common.date') || 'Дата')}
                    </th>
                    {historyTab === 'receipts' && <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">{t('warehouse.supplier')}</th>}
                    {(historyTab === 'dispatches' || historyTab === 'sales') && (
                      <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">
                        {historyTab === 'sales'
                          ? (i18n.language === 'az' ? 'Növ / Kanal' : i18n.language === 'ru' ? 'Тип / Канал' : (t('common.type') === 'COMMON.TYPE' ? 'Type / Channel' : t('common.type')))
                          : (t('warehouse.reason') || 'Səbəb')}
                      </th>
                    )}
                    {historyTab === 'transfers' && (
                      <>
                        <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">{t('warehouse.fromWarehouse') || 'Откуда'}</th>
                        <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">{t('warehouse.toWarehouse') || 'Куда'}</th>
                      </>
                    )}
                    <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">{t('warehouse.product')}</th>
                    <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-right whitespace-nowrap">{t('warehouse.quantity')}</th>
                    {historyTab === 'receipts' && <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-right whitespace-nowrap">{t('warehouse.unitPrice')}</th>}
                    {historyTab === 'receipts' && <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-right whitespace-nowrap">{t('common.total') || 'Итого'}</th>}
                    {historyTab === 'sales' && <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-right whitespace-nowrap">{i18n.language === 'az' ? 'Faktiki Satış Qiyməti' : i18n.language === 'ru' ? 'Цена реализации' : 'Sale Price'}</th>}
                    {historyTab === 'sales' && <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-right whitespace-nowrap">{i18n.language === 'az' ? 'Yekun Məbləğ' : i18n.language === 'ru' ? 'Итоговая сумма' : 'Total Amount'}</th>}
                    {((historyTab === 'receipts' || historyTab === 'dispatches') && canDeleteHistory) && (
                      <th className="px-4 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-right whitespace-nowrap"></th>
                    )}
                    {historyTab === 'sales' && (
                      <th className="px-4 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-right whitespace-nowrap"></th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {historyTab === 'receipts' ? (
                    receipts.filter(receipt => {
                      if (historyFilter && receipt.supplier_id !== historyFilter) return false;
                      if (startDate) {
                        const start = new Date(startDate);
                        start.setHours(0, 0, 0, 0);
                        if (new Date(receipt.received_at || receipt.created_at) < start) return false;
                      }
                      if (endDate) {
                        const end = new Date(endDate);
                        end.setHours(23, 59, 59, 999);
                        if (new Date(receipt.received_at || receipt.created_at) > end) return false;
                      }
                      if (historySearchTerm) {
                        const search = historySearchTerm.toLowerCase();
                        const productName = (receipt.products?.name || '').toLowerCase();
                        const barcode = (receipt.products?.barcode || '').toLowerCase();
                        const supplierName = (receipt.suppliers?.name || '').toLowerCase();
                        const notes = (receipt.notes || '').toLowerCase();
                        return productName.includes(search) || barcode.includes(search) || supplierName.includes(search) || notes.includes(search);
                      }
                      return true;
                    }).length === 0 ? (
                      <tr>
                        <td colSpan={canDeleteHistory ? 7 : 6} className="px-6 py-20 text-center">
                          <div className="flex flex-col items-center gap-3 text-gray-400">
                            <Package className="w-12 h-12 text-gray-100" />
                            <p className="font-medium">{t('warehouse.noReceiptsFound') || 'История приёмок пуста'}</p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      receipts.filter(receipt => {
                        if (historyFilter && receipt.supplier_id !== historyFilter) return false;
                        if (startDate) {
                          const start = new Date(startDate);
                          start.setHours(0, 0, 0, 0);
                          if (new Date(receipt.received_at || receipt.created_at) < start) return false;
                        }
                        if (endDate) {
                          const end = new Date(endDate);
                          end.setHours(23, 59, 59, 999);
                          if (new Date(receipt.received_at || receipt.created_at) > end) return false;
                        }
                        if (historySearchTerm) {
                          const search = historySearchTerm.toLowerCase();
                          const productName = (receipt.products?.name || '').toLowerCase();
                          const barcode = (receipt.products?.barcode || '').toLowerCase();
                          const supplierName = (receipt.suppliers?.name || '').toLowerCase();
                          const notes = (receipt.notes || '').toLowerCase();
                          return productName.includes(search) || barcode.includes(search) || supplierName.includes(search) || notes.includes(search);
                        }
                        return true;
                      }).map(receipt => (
                        <tr key={receipt.id} className="hover:bg-gray-50/50 transition-colors group">
                          <td className="px-6 py-4">
                            {(() => {
                              const dt = formatHistoryDateTime(receipt.received_at, receipt.created_at);
                              return (
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-bold text-gray-800">{dt.dateStr}</span>
                                  {dt.timeStr && (
                                    <span className="text-[11px] font-bold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100">
                                      {dt.timeStr}
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                            {receipt.notes && <p className="text-[10px] text-gray-400 font-medium max-w-[250px] break-words whitespace-normal mt-0.5">{receipt.notes}</p>}
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-lg bg-blue-50 flex items-center justify-center text-merkez-blue">
                                <Truck className="w-4 h-4" />
                              </div>
                              <span className="text-sm font-bold text-gray-900">{receipt.suppliers?.name || '—'}</span>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex flex-col">
                              <span className="text-sm font-bold text-gray-900">{receipt.products?.name || '—'}</span>
                              <span className="text-[10px] text-gray-400 font-mono">{receipt.products?.barcode || '—'}</span>
                            </div>
                          </td>
                          <td className="px-6 py-4 text-right">
                            <span className="text-sm font-black text-gray-900">{receipt.quantity}</span>
                          </td>
                          <td className="px-6 py-4 text-right font-bold text-gray-600 text-sm">
                            ₼{receipt.unit_price || '0.00'}
                          </td>
                          <td className="px-6 py-4 text-right">
                            <span className="text-sm font-black text-merkez-blue">
                              ₼{(receipt.quantity * (receipt.unit_price || 0)).toFixed(2)}
                            </span>
                          </td>
                          {canDeleteHistory && (
                            <td className="px-4 py-4 text-right">
                              <button
                                onClick={() => handleDeleteReceipt(receipt)}
                                className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                                title={t('common.delete') || 'Sil'}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))
                    )
                  ) : historyTab === 'dispatches' ? (
                    dispatches.filter(dispatch => {
                      if (dispatch.reason === 'sale') return false;
                      if (startDate) {
                        const start = new Date(startDate);
                        start.setHours(0, 0, 0, 0);
                        if (new Date(dispatch.issued_at || dispatch.created_at) < start) return false;
                      }
                      if (endDate) {
                        const end = new Date(endDate);
                        end.setHours(23, 59, 59, 999);
                        if (new Date(dispatch.issued_at || dispatch.created_at) > end) return false;
                      }
                      if (historySearchTerm) {
                        const search = historySearchTerm.toLowerCase();
                        const prod = dispatch.products || (products || []).find(p => p.id === dispatch.product_id);
                        const productName = (prod?.name || '').toLowerCase();
                        const barcode = (prod?.barcode || '').toLowerCase();
                        const notes = (dispatch.notes || '').toLowerCase();
                        return productName.includes(search) || barcode.includes(search) || notes.includes(search);
                      }
                      return true;
                    }).length === 0 ? (
                      <tr>
                        <td colSpan={canDeleteHistory ? 5 : 4} className="px-6 py-20 text-center">
                          <div className="flex flex-col items-center gap-3 text-gray-400">
                            <Package className="w-12 h-12 text-gray-100" />
                            <p className="font-medium">{t('warehouse.noDispatchesFound') || 'История списаний пуста'}</p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      dispatches.filter(dispatch => {
                        if (dispatch.reason === 'sale') return false;
                        if (startDate) {
                          const start = new Date(startDate);
                          start.setHours(0, 0, 0, 0);
                          if (new Date(dispatch.issued_at || dispatch.created_at) < start) return false;
                        }
                        if (endDate) {
                          const end = new Date(endDate);
                          end.setHours(23, 59, 59, 999);
                          if (new Date(dispatch.issued_at || dispatch.created_at) > end) return false;
                        }
                        if (historySearchTerm) {
                          const search = historySearchTerm.toLowerCase();
                          const prod = dispatch.products || (products || []).find(p => p.id === dispatch.product_id);
                          const productName = (prod?.name || '').toLowerCase();
                          const barcode = (prod?.barcode || '').toLowerCase();
                          const notes = (dispatch.notes || '').toLowerCase();
                          return productName.includes(search) || barcode.includes(search) || notes.includes(search);
                        }
                        return true;
                      }).map(dispatch => {
                        const prod = dispatch.products || (products || []).find(p => p.id === dispatch.product_id);
                        return (
                          <tr key={dispatch.id} className="hover:bg-gray-50/50 transition-colors group">
                            <td className="px-6 py-4">
                              {(() => {
                                const dt = formatHistoryDateTime(dispatch.issued_at, dispatch.created_at);
                                return (
                                  <div className="flex items-center gap-2">
                                    <span className="text-sm font-bold text-gray-800">{dt.dateStr}</span>
                                    {dt.timeStr && (
                                      <span className="text-[11px] font-bold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100">
                                        {dt.timeStr}
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                              {dispatch.notes && <p className="text-[10px] text-gray-400 font-medium max-w-[250px] break-words whitespace-normal mt-0.5">{dispatch.notes}</p>}
                            </td>
                            <td className="px-6 py-4">
                              <span className={`text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full ${dispatch.reason === 'damaged' ? 'bg-red-50 text-red-500' :
                                  'bg-gray-100 text-gray-500'
                                }`}>
                                {t(`warehouse.reason${dispatch.reason.charAt(0).toUpperCase() + dispatch.reason.slice(1)}`) || dispatch.reason}
                              </span>
                            </td>
                            <td className="px-6 py-4">
                              <div className="flex flex-col">
                                <span className="text-sm font-bold text-gray-900">{prod?.name || '—'}</span>
                                <span className="text-[10px] text-gray-400 font-mono">{prod?.barcode || '—'}</span>
                              </div>
                            </td>
                            <td className="px-6 py-4 text-right">
                              <span className="text-sm font-black text-red-500">-{dispatch.quantity}</span>
                            </td>
                            {canDeleteHistory && (
                              <td className="px-4 py-4 text-right">
                                <button
                                  onClick={() => handleDeleteDispatch(dispatch)}
                                  className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                                  title={t('common.delete') || 'Sil'}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )
                  ) : historyTab === 'sales' ? (
                    groupedSalesReceipts.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-6 py-20 text-center">
                          <div className="flex flex-col items-center gap-3 text-gray-400">
                            <Package className="w-12 h-12 text-gray-100" />
                            <p className="font-medium">{t('warehouse.noSalesFound') || 'Satış tarixçəsi boşdur'}</p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      groupedSalesReceipts.map(group => {
                        const isMulti = group.items.length > 1;
                        const isExpanded = expandedSaleGroupKeys.includes(group.groupKey);
                        const dispatch = group.primaryDispatch;
                        const prodObj = group.items[0].prodObj;
                        const parsed = group.primaryParsed;
                        const selectedCount = group.allIds.filter(id => selectedSaleIds.includes(id)).length;
                        const isSelected = selectedCount === group.allIds.length;
                        const isIndeterminate = selectedCount > 0 && selectedCount < group.allIds.length;
                        const cleanGroupNote = (parsed.cleanNote || '')
                          .replace(/\[(?:🎁\s*)?HƏDİYYƏ[^\]]*\]/gi, '')
                          .replace(/\s+/g, ' ')
                          .trim();

                        return (
                          <React.Fragment key={group.groupKey}>
                            <tr
                              onClick={() => isMulti ? toggleSaleGroupExpand(group.groupKey) : setSelectedSaleDetail(dispatch)}
                              className={`cursor-pointer transition-colors group ${
                                isSelected
                                  ? 'bg-blue-50/80 hover:bg-blue-100/70 border-l-4 border-l-blue-600'
                                  : isExpanded
                                  ? 'bg-slate-50/90 hover:bg-blue-50/40'
                                  : 'hover:bg-blue-50/50'
                              }`}
                              title={isMulti
                                ? (i18n.language === 'az' ? 'Çekin tərkibini açmaq / bağlamaq üçün klikləyin' : 'Нажмите, чтобы раскрыть состав чека')
                                : (i18n.language === 'az' ? 'Ətraflı satış kartı üçün klikləyin' : 'Нажмите для просмотра карточки продажи')}
                            >
                              <td className="px-3 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  ref={el => { if (el) el.indeterminate = isIndeterminate; }}
                                  onChange={(e) => {
                                    e.stopPropagation();
                                    setSelectedSaleIds(prev => {
                                      if (isSelected) {
                                        return prev.filter(id => !group.allIds.includes(id));
                                      }
                                      const merged = new Set([...prev, ...group.allIds]);
                                      return Array.from(merged);
                                    });
                                  }}
                                  className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 cursor-pointer"
                                />
                              </td>
                              <td className="px-6 py-4">
                                {(() => {
                                  const dt = formatHistoryDateTime(dispatch.issued_at, dispatch.created_at);
                                  return (
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="text-sm font-bold text-gray-800">{dt.dateStr}</span>
                                      {dt.timeStr && (
                                        <span className="text-[11px] font-bold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100">
                                          {dt.timeStr}
                                        </span>
                                      )}
                                      <span className="text-[10px] font-mono font-bold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                                        {group.receiptRef}
                                      </span>
                                    </div>
                                  );
                                })()}

                                {parsed.customerName && (
                                  <p className="text-[11px] font-bold text-slate-700 mt-1">
                                    {parsed.customerName}{parsed.customerPhone ? ` · ${parsed.customerPhone}` : ''}
                                  </p>
                                )}

                                {!isMulti && parsed.status === 'exchanged' && (
                                  <div className="mt-2 p-2 bg-gradient-to-r from-blue-50/90 to-indigo-50/60 border border-blue-200/90 rounded-xl text-xs space-y-1.5 shadow-sm max-w-[320px]">
                                    <div className="flex items-center gap-1.5 font-black text-blue-900">
                                      <ArrowLeftRight className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                      <span>{i18n.language === 'az' ? 'Məhsul Dəyişdirilib:' : 'Обмен товара:'}</span>
                                    </div>
                                    <div className="bg-white/95 p-1.5 rounded-lg border border-blue-100/80 flex items-center gap-1.5 flex-wrap">
                                      <span className="text-[11px] font-bold text-rose-700 line-through">
                                        {parsed.returnInfo?.oldProductName || 'Köhnə məhsul'}
                                      </span>
                                      <span className="text-gray-400 font-bold">➔</span>
                                      <span className="text-[11px] font-black text-emerald-700">
                                        {parsed.returnInfo?.newProductName || prodObj?.name || 'Yeni məhsul'}
                                      </span>
                                    </div>
                                  </div>
                                )}

                                {!isMulti && parsed.status === 'refunded' && (
                                  <div className="mt-2 p-2 bg-gradient-to-r from-amber-50/90 to-orange-50/60 border border-amber-200/90 rounded-xl text-xs space-y-1.5 shadow-sm max-w-[320px]">
                                    <div className="flex items-center gap-1.5 font-black text-amber-900">
                                      <RotateCcw className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                      <span>{i18n.language === 'az' ? 'Məhsul Qaytarılıb:' : 'Возврат товара:'}</span>
                                    </div>
                                    <div className="text-[10px] flex items-center justify-between font-bold pt-1 border-t border-amber-100">
                                      <span className="text-gray-500">{i18n.language === 'az' ? 'Qaytarılan Məbləğ:' : 'Возвращено:'}</span>
                                      <span className="font-black text-amber-800">
                                        ₼{(parsed.returnInfo?.refundAmount ?? parsed.totalAmount).toFixed(2)} ({parsed.returnInfo?.refundMethod || parsed.paymentMethod})
                                      </span>
                                    </div>
                                  </div>
                                )}

                                {cleanGroupNote && (
                                  <p className="text-[10px] text-gray-500 font-medium max-w-[280px] break-words whitespace-normal mt-1 italic">
                                    {cleanGroupNote}
                                  </p>
                                )}
                              </td>
                              <td className="px-6 py-4">
                                <div className="flex flex-col gap-1 items-start">
                                  <div className="flex items-center gap-1 flex-wrap">
                                    <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-green-50 text-merkez-green">
                                      {isMulti ? (i18n.language === 'az' ? `ÜMUMİ ÇEK (${group.items.length})` : `ЧЕК (${group.items.length})`) : (t(`warehouse.reason${dispatch.reason.charAt(0).toUpperCase() + dispatch.reason.slice(1)}`) || dispatch.reason)}
                                    </span>
                                    {group.hasRefunded && (
                                      <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                                        <RotateCcw className="w-2.5 h-2.5" />
                                        {i18n.language === 'az' ? 'Qaytarılıb' : 'Возврат'}
                                      </span>
                                    )}
                                    {group.hasExchanged && (
                                      <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-300">
                                        <ArrowLeftRight className="w-2.5 h-2.5" />
                                        {i18n.language === 'az' ? 'Dəyişdirilib' : 'Обмен'}
                                      </span>
                                    )}
                                  </div>
                                  {parsed.channel && (() => {
                                    const badge = getChannelBadge(parsed.channel);
                                    return (
                                      <span className={`text-[9px] font-bold px-2 py-0.5 rounded border ${badge.bg}`}>
                                        {badge.label}
                                      </span>
                                    );
                                  })()}
                                  {parsed.paymentMethod && (
                                    <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-100">
                                      {parsed.paymentMethod === 'Kredit'
                                        ? `Kredit${parsed.bank ? ` - ${parsed.bank}` : ''}${parsed.months ? ` (${parsed.months} ay)` : ''}`
                                        : parsed.paymentMethod}
                                    </span>
                                  )}
                                  {parsed.sellerName && (
                                    <span className="inline-flex items-center gap-1 text-[9px] font-bold text-gray-700 bg-gray-100 px-2 py-0.5 rounded border border-gray-200">
                                      <User className="w-2.5 h-2.5 text-blue-600" />
                                      {parsed.sellerName}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-6 py-4">
                                <div className="flex flex-col">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-sm font-bold text-gray-900 group-hover:text-blue-600 transition-colors">
                                      {prodObj?.name || '—'}
                                    </span>
                                    {isMulti && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          toggleSaleGroupExpand(group.groupKey);
                                        }}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors"
                                      >
                                        +{group.items.length - 1} {i18n.language === 'az' ? 'mövqe' : 'поз.'}
                                        {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                                      </button>
                                    )}
                                  </div>
                                  {isMulti ? (
                                    <span className="text-[11px] text-gray-500 mt-0.5 max-w-[340px] truncate">
                                      {group.items.slice(1).map(it => (it.isGift ? '🎁 ' : '') + (it.prodObj?.name || 'Məhsul')).join(', ')}
                                    </span>
                                  ) : (
                                    <span className="text-[10px] text-gray-400 font-mono">{prodObj?.barcode || '—'}</span>
                                  )}
                                </div>
                              </td>
                              <td className="px-6 py-4 text-right">
                                <span className="text-sm font-black text-red-500">
                                  -{group.totalQty} {isMulti ? (i18n.language === 'az' ? 'əd' : 'шт') : formatUnit(prodObj?.unit)}
                                </span>
                              </td>
                              <td className="px-6 py-4 text-right font-bold text-gray-600 text-sm">
                                {isMulti ? (
                                  <span className="text-xs font-bold text-gray-400">
                                    {group.items.length} {i18n.language === 'az' ? 'məhsul' : 'товара'}
                                  </span>
                                ) : parsed.status === 'refunded' ? (
                                  <span className="line-through text-gray-400">₼{parsed.unitPrice.toFixed(2)}</span>
                                ) : (
                                  <span>₼{parsed.unitPrice.toFixed(2)}</span>
                                )}
                              </td>
                              <td className="px-6 py-4 text-right">
                                <div className="flex flex-col items-end">
                                  {group.isAllRefunded ? (
                                    <>
                                      <span className="text-sm font-black line-through text-gray-400">
                                        ₼{group.totalAmount.toFixed(2)}
                                      </span>
                                      <span className="text-[9px] font-black text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded mt-0.5">
                                        {i18n.language === 'az' ? 'Qaytarılıb (₼0.00)' : 'Возврат (0 ₼)'}
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      <span className="text-sm font-black text-emerald-600">
                                        ₼{group.totalAmount.toFixed(2)}
                                      </span>
                                      {group.totalDiscount > 0 && (
                                        <span className="text-[9px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-100 mt-0.5">
                                          -{group.totalDiscount.toFixed(2)} ₼
                                        </span>
                                      )}
                                    </>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                                <div className="flex items-center justify-end gap-1">
                                  {isMulti && (
                                    <button
                                      type="button"
                                      onClick={() => toggleSaleGroupExpand(group.groupKey)}
                                      className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                      title={isExpanded ? (i18n.language === 'az' ? 'Gizlət' : 'Свернуть') : (i18n.language === 'az' ? 'Məhsulları göstər' : 'Показать товары')}
                                    >
                                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                    </button>
                                  )}
                                  {!group.isAllRefunded && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (isMulti) {
                                          if (!isExpanded) toggleSaleGroupExpand(group.groupKey);
                                        } else {
                                          setSaleToReturn(dispatch);
                                        }
                                      }}
                                      className="p-1.5 text-amber-600 hover:text-amber-800 hover:bg-amber-50 rounded-lg transition-colors"
                                      title={isMulti
                                        ? (i18n.language === 'az' ? 'Qaytarılacaq məhsulu seçin' : 'Выберите товар для возврата')
                                        : (i18n.language === 'az' ? 'Məhsulu Qaytar və ya Dəyişdir' : 'Возврат или обмен товара')}
                                    >
                                      <RotateCcw className="w-4 h-4" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handlePrintSaleReceipt(group)}
                                    className="p-1.5 text-gray-500 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors"
                                    title={i18n.language === 'az' ? 'Çeki çap et (57mm)' : 'Печать чека (57мм)'}
                                  >
                                    <Printer className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedSaleDetail(dispatch)}
                                    className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                    title={i18n.language === 'az' ? 'Ətraflı məlumat' : 'Подробнее'}
                                  >
                                    <Eye className="w-4 h-4" />
                                  </button>
                                  {canDeleteHistory && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteDispatch(
                                        isMulti
                                          ? { ...dispatch, _groupDispatches: group.items.map(it => it.dispatch) }
                                          : dispatch
                                      )}
                                      className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                                      title={isMulti ? (i18n.language === 'az' ? 'Bütün çeki sil' : 'Удалить весь чек') : (t('common.delete') || 'Sil')}
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>

                            {isMulti && isExpanded && group.items.map((sub, subIdx) => (
                              <tr
                                key={sub.dispatch.id}
                                onClick={() => setSelectedSaleDetail(sub.dispatch)}
                                className="bg-slate-50/70 hover:bg-blue-50/40 cursor-pointer transition-colors text-xs"
                              >
                                <td className="px-3 py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                                  <input
                                    type="checkbox"
                                    checked={selectedSaleIds.includes(sub.dispatch.id)}
                                    onChange={(e) => {
                                      e.stopPropagation();
                                      setSelectedSaleIds(prev =>
                                        prev.includes(sub.dispatch.id)
                                          ? prev.filter(id => id !== sub.dispatch.id)
                                          : [...prev, sub.dispatch.id]
                                      );
                                    }}
                                    className="w-3.5 h-3.5 text-blue-600 rounded border-gray-300 cursor-pointer"
                                  />
                                </td>
                                <td className="px-6 py-2.5 text-gray-400 font-mono">
                                  <span className="inline-flex items-center gap-1.5">
                                    <CornerDownRight className="w-3.5 h-3.5 text-slate-400" />
                                    #{subIdx + 1}
                                  </span>
                                </td>
                                <td className="px-6 py-2.5">
                                  {sub.isGift ? (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                      🎁 {i18n.language === 'az' ? 'Hədiyyə' : 'Подарок'}
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-bold text-slate-500">
                                      {sub.parsed.status === 'refunded'
                                        ? (i18n.language === 'az' ? 'Qaytarılıb' : 'Возврат')
                                        : sub.parsed.status === 'exchanged'
                                        ? (i18n.language === 'az' ? 'Dəyişdirilib' : 'Обмен')
                                        : (i18n.language === 'az' ? 'Məhsul' : 'Товар')}
                                    </span>
                                  )}
                                </td>
                                <td className="px-6 py-2.5">
                                  <div className="flex flex-col">
                                    <span className="font-bold text-slate-800">{sub.prodObj?.name || '—'}</span>
                                    <span className="text-[10px] text-gray-400 font-mono">{sub.prodObj?.barcode || '—'}</span>
                                  </div>
                                </td>
                                <td className="px-6 py-2.5 text-right font-bold text-red-500">
                                  -{sub.qty} {formatUnit(sub.prodObj?.unit)}
                                </td>
                                <td className="px-6 py-2.5 text-right font-semibold text-gray-600">
                                  ₼{sub.parsed.unitPrice.toFixed(2)}
                                </td>
                                <td className="px-6 py-2.5 text-right">
                                  <span className={`font-bold ${sub.parsed.status === 'refunded' ? 'line-through text-gray-400' : 'text-emerald-600'}`}>
                                    ₼{sub.parsed.totalAmount.toFixed(2)}
                                  </span>
                                </td>
                                <td className="px-4 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                                  <div className="flex items-center justify-end gap-1">
                                    {sub.parsed.status !== 'refunded' && sub.parsed.status !== 'exchanged' && (
                                      <button
                                        type="button"
                                        onClick={() => setSaleToReturn(sub.dispatch)}
                                        className="p-1 text-amber-600 hover:bg-amber-50 rounded transition-colors"
                                        title={i18n.language === 'az' ? 'Bu məhsulu qaytar/dəyişdir' : 'Возврат/обмен этого товара'}
                                      >
                                        <RotateCcw className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setSelectedSaleDetail(sub.dispatch)}
                                      className="p-1 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                                      title={i18n.language === 'az' ? 'Ətraflı' : 'Подробнее'}
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                    </button>
                                    {canDeleteHistory && (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteDispatch(sub.dispatch)}
                                        className="p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded transition-colors"
                                        title={i18n.language === 'az' ? 'Bu sətri sil' : 'Удалить позицию'}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </React.Fragment>
                        );
                      })
                    )
                  ) : (
                    /* Transfers Tab */
                    transfers.filter(transfer => {
                      if (startDate) {
                        const start = new Date(startDate);
                        start.setHours(0, 0, 0, 0);
                        if (new Date(transfer.created_at) < start) return false;
                      }
                      if (endDate) {
                        const end = new Date(endDate);
                        end.setHours(23, 59, 59, 999);
                        if (new Date(transfer.created_at) > end) return false;
                      }
                      if (historySearchTerm) {
                        const search = historySearchTerm.toLowerCase();
                        const fromWH = (transfer.from_warehouse?.name || '').toLowerCase();
                        const toWH = (transfer.to_warehouse?.name || '').toLowerCase();
                        const notes = (transfer.notes || '').toLowerCase();
                        const itemsMatch = transfer.stock_transfer_items?.some(item => {
                          const productName = (item.products?.name || item.ingredients?.name || '').toLowerCase();
                          const barcode = (item.products?.barcode || item.ingredients?.barcode || '').toLowerCase();
                          return productName.includes(search) || barcode.includes(search);
                        });
                        return fromWH.includes(search) || toWH.includes(search) || notes.includes(search) || itemsMatch;
                      }
                      return true;
                    }).length === 0 ? (
                      <tr>
                        <td colSpan="5" className="px-6 py-20 text-center">
                          <div className="flex flex-col items-center gap-3 text-gray-400">
                            <ArrowRightLeft className="w-12 h-12 text-gray-100" />
                            <p className="font-medium">{t('warehouse.noTransfersFound') || 'История перемещений пуста'}</p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      transfers.filter(transfer => {
                        if (startDate) {
                          const start = new Date(startDate);
                          start.setHours(0, 0, 0, 0);
                          if (new Date(transfer.created_at) < start) return false;
                        }
                        if (endDate) {
                          const end = new Date(endDate);
                          end.setHours(23, 59, 59, 999);
                          if (new Date(transfer.created_at) > end) return false;
                        }
                        if (historySearchTerm) {
                          const search = historySearchTerm.toLowerCase();
                          const fromWH = (transfer.from_warehouse?.name || '').toLowerCase();
                          const toWH = (transfer.to_warehouse?.name || '').toLowerCase();
                          const notes = (transfer.notes || '').toLowerCase();
                          const itemsMatch = transfer.stock_transfer_items?.some(item => {
                            const productName = (item.products?.name || item.ingredients?.name || '').toLowerCase();
                            const barcode = (item.products?.barcode || item.ingredients?.barcode || '').toLowerCase();
                            return productName.includes(search) || barcode.includes(search);
                          });
                          return fromWH.includes(search) || toWH.includes(search) || notes.includes(search) || itemsMatch;
                        }
                        return true;
                      }).map(transfer => (
                        <tr key={transfer.id} className="hover:bg-gray-50/50 transition-colors group border-b border-gray-50">
                          <td className="px-6 py-4">
                            {(() => {
                              const dt = formatHistoryDateTime(null, transfer.created_at);
                              return (
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-bold text-gray-800">{dt.dateStr}</span>
                                  {dt.timeStr && (
                                    <span className="text-[11px] font-bold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100">
                                      {dt.timeStr}
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                            {transfer.notes && <p className="text-[10px] text-gray-400 font-medium max-w-[250px] break-words whitespace-normal mt-0.5">{transfer.notes}</p>}
                          </td>
                          <td className="px-6 py-4">
                            <span className="text-sm font-bold text-gray-600 bg-gray-50 px-2.5 py-1 rounded-lg border border-gray-100">
                              {transfer.from_warehouse?.name || '—'}
                            </span>
                          </td>
                          <td className="px-6 py-4">
                            <span className="text-sm font-bold text-merkez-blue bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-100">
                              {transfer.to_warehouse?.name || '—'}
                            </span>
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex flex-col gap-1">
                              {transfer.stock_transfer_items?.map((item, idx) => (
                                <div key={idx} className="flex flex-col">
                                  <span className="text-sm font-bold text-gray-900">
                                    {item.products?.name || item.ingredients?.name || '—'}
                                  </span>
                                  <span className="text-[10px] text-gray-400 font-mono">
                                    {item.products?.barcode || item.ingredients?.barcode || '—'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </td>
                          <td className="px-6 py-4 text-right">
                            <div className="flex flex-col gap-1">
                              {transfer.stock_transfer_items?.map((item, idx) => (
                                <span key={idx} className="text-sm font-black text-gray-900 block py-1.5">
                                  {item.quantity}
                                </span>
                              ))}
                            </div>
                          </td>
                        </tr>
                      ))
                    )
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : activeTab === 'files' ? (
          <WarehouseFiles />
        ) : activeTab === 'stocktake' ? (
          <WarehouseStocktake warehouseId={currentWarehouseId} warehouses={warehouses} isRestaurantActive={isRestaurantActive} />
        ) : activeTab === 'reports' ? (
          <WarehouseReports
            warehouseId={currentWarehouseId}
            warehouses={warehouses}
            warehouseName={warehouses.find(w => w.id === currentWarehouseId)?.name}
            warehouseAddress={warehouses.find(w => w.id === currentWarehouseId)?.address}
            isRestaurantActive={isRestaurantActive}
            refreshTrigger={reportsRefreshTrigger}
            selectedPeriod={reportsPeriod}
            onSelectPeriod={setReportsPeriod}
            customDateRange={reportsCustomDateRange}
            onChangeCustomDateRange={setReportsCustomDateRange}
            products={products}
            categories={categories}
            suppliers={suppliers}
            ingredients={ingredients}
            dispatches={loadedHistoryKeyRef.current === `${profile?.id}_${currentWarehouseId}` ? dispatches : null}
          />
        ) : (
          <div className="flex flex-1 gap-2 xl:gap-3 2xl:gap-5 overflow-hidden relative">
            {activeTab === 'finished' && (
              <>
                <div
                  id="tour-categories"
                  style={categorySidebarWidth ? { width: `${categorySidebarWidth}px`, minWidth: `${categorySidebarWidth}px` } : undefined}
                  className={`
                  fixed inset-y-0 left-0 z-50 w-80 sm:w-96 shrink-0 bg-white/95 backdrop-blur-md shadow-2xl p-5 lg:p-4 xl:p-5 flex flex-col 
                  lg:static lg:z-auto lg:shadow-none lg:bg-gray-50/30 lg:border lg:border-gray-100 lg:rounded-xl
                  ${categorySidebarWidth ? '' : 'lg:w-fit lg:min-w-[360px] xl:min-w-[390px] 2xl:min-w-[420px] lg:max-w-[600px] 2xl:max-w-[700px]'}
                  border-r border-gray-100 lg:border-r
                  ${isResizingSidebar ? 'select-none transition-none' : 'transition-transform duration-300'}
                  ${showCategorySidebar ? 'translate-x-0 lg:flex' : '-translate-x-full lg:hidden'}
                `}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-merkez-blue/10 flex items-center justify-center">
                        <FolderTree className="w-4 h-4 text-merkez-blue" />
                      </div>
                      <h3 className="text-sm font-black text-gray-900 uppercase tracking-widest">{t('warehouse.categories')}</h3>
                    </div>
                    <button onClick={() => setShowCategorySidebar(false)} className="lg:hidden p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-all">
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Category Search Input */}
                  <div className="relative mb-3 shrink-0">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                    <input
                      type="text"
                      value={categorySearchTerm}
                      onChange={(e) => setCategorySearchTerm(e.target.value)}
                      placeholder={i18n?.language === 'az' ? 'Kateqoriya axtar...' : 'Поиск категорий...'}
                      className="w-full pl-8 pr-8 py-2 bg-white border border-gray-200/90 hover:border-gray-300 focus:border-merkez-blue focus:ring-2 focus:ring-merkez-blue/15 rounded-xl text-xs font-semibold text-gray-800 placeholder:text-gray-400 shadow-sm outline-none transition-all"
                    />
                    {categorySearchTerm && (
                      <button
                        type="button"
                        onClick={() => setCategorySearchTerm('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-all"
                        title={i18n?.language === 'az' ? 'Təmizlə' : 'Очистить'}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5 overflow-y-auto flex-1 pr-2 custom-scrollbar">
                    <div
                      className={`group p-3 rounded-lg cursor-pointer text-sm font-bold transition-all duration-200 flex items-center justify-between ${(!selectedCategory || (Array.isArray(selectedCategory) && selectedCategory.length === 0)) ? 'bg-merkez-blue text-white shadow-lg shadow-blue-600/20' : 'text-gray-500 hover:bg-white hover:text-gray-900 hover:shadow-sm'}`}
                      onClick={() => setSelectedCategory(null)}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-1.5 h-1.5 rounded-full ${(!selectedCategory || (Array.isArray(selectedCategory) && selectedCategory.length === 0)) ? 'bg-white' : 'bg-gray-300 group-hover:bg-merkez-blue'}`} />
                        {t('warehouse.allCategories')}
                      </div>
                    </div>

                    <div className="my-3 border-t border-gray-100/60" />

                    {(() => {
                      const normSearch = (categorySearchTerm || '').trim().toLowerCase()
                        .replace(/i̇/g, 'i').replace(/ı/g, 'i').replace(/ə/g, 'e').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ğ/g, 'g').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ё/g, 'е');

                      let visibleCategoryIds = null;
                      let autoExpandedCategoryIds = new Set();

                      if (normSearch) {
                        visibleCategoryIds = new Set();
                        const parentMap = new Map();
                        const childrenMap = new Map();
                        categories.forEach(c => {
                          if (c.parent_id) {
                            parentMap.set(c.id, c.parent_id);
                            if (!childrenMap.has(c.parent_id)) childrenMap.set(c.parent_id, []);
                            childrenMap.get(c.parent_id).push(c.id);
                          }
                        });

                        const addAllDescendants = (id) => {
                          const children = childrenMap.get(id) || [];
                          children.forEach(childId => {
                            visibleCategoryIds.add(childId);
                            addAllDescendants(childId);
                          });
                        };

                        const matches = (c) => {
                          const raw = (c.name || '').toLowerCase()
                            .replace(/i̇/g, 'i').replace(/ı/g, 'i').replace(/ə/g, 'e').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ğ/g, 'g').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ё/g, 'е');
                          const trans = (t(`categories.${c.name}`, { defaultValue: c.name }) || '').toLowerCase()
                            .replace(/i̇/g, 'i').replace(/ı/g, 'i').replace(/ə/g, 'e').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ğ/g, 'g').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ё/g, 'е');
                          return raw.includes(normSearch) || trans.includes(normSearch);
                        };

                        categories.forEach(c => {
                          if (matches(c)) {
                            visibleCategoryIds.add(c.id);
                            if (childrenMap.has(c.id)) {
                              autoExpandedCategoryIds.add(c.id);
                              addAllDescendants(c.id);
                            }
                            let pId = parentMap.get(c.id);
                            while (pId) {
                              visibleCategoryIds.add(pId);
                              autoExpandedCategoryIds.add(pId);
                              pId = parentMap.get(pId);
                            }
                          }
                        });
                      }

                      const renderCategory = (cat, level = 0, catIdx = 0) => {
                        if (visibleCategoryIds && !visibleCategoryIds.has(cat.id)) {
                          return null;
                        }

                        const subcategories = categories
                          .filter(sub => sub.parent_id === cat.id)
                          .filter(sub => !visibleCategoryIds || visibleCategoryIds.has(sub.id));
                        const hasSubcategories = subcategories.length > 0;
                        const isExpanded = normSearch ? (autoExpandedCategoryIds.has(cat.id) || expandedCategories.includes(cat.id)) : expandedCategories.includes(cat.id);
                        const isActive = Array.isArray(selectedCategory) ? selectedCategory.includes(cat.id) : selectedCategory === cat.id;
                        const catColor = getCategoryDepthColor(level);
                        const count = categoryProductCounts[cat.id] || 0;

                        return (
                          <React.Fragment key={cat.id}>
                            <div
                              className={`group p-2.5 rounded-xl cursor-pointer text-sm flex items-center justify-between font-bold transition-all duration-200 ${isActive ? 'bg-white text-merkez-blue shadow-md border border-blue-50 ring-1 ring-blue-100' : 'text-gray-600 hover:bg-white hover:text-gray-900 hover:shadow-sm'}`}
                              style={{
                                marginLeft: level > 0 ? `${level * 14}px` : '0',
                                borderLeft: level > 0 ? `3px solid ${catColor}` : undefined
                              }}
                              onClick={() => {
                                if (Array.isArray(selectedCategory)) {
                                  if (isActive) {
                                    const next = selectedCategory.filter(id => id !== cat.id);
                                    setSelectedCategory(next.length > 0 ? next : null);
                                  } else {
                                    setSelectedCategory([...selectedCategory, cat.id]);
                                  }
                                } else {
                                  setSelectedCategory(isActive ? null : cat.id);
                                }
                                if (hasSubcategories && !isExpanded) {
                                  setExpandedCategories(prev => [...prev, cat.id]);
                                }
                              }}
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1 mr-2">
                                {hasSubcategories ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setExpandedCategories(prev =>
                                        prev.includes(cat.id) ? prev.filter(id => id !== cat.id) : [...prev, cat.id]
                                      );
                                    }}
                                    className={`p-1 rounded-md transition-colors shrink-0 ${isExpanded ? 'bg-blue-50 text-merkez-blue' : 'bg-gray-100 text-gray-400 group-hover:bg-gray-200'}`}
                                  >
                                    <ChevronRight className={`w-3 h-3 transition-transform duration-300 ${isExpanded ? 'rotate-90' : ''}`} />
                                  </button>
                                ) : (
                                  level > 0 && <div className="w-5 h-5 shrink-0" />
                                )}

                                {hasSubcategories && isExpanded ? (
                                  <FolderOpen
                                    className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover:scale-110"
                                    style={{ color: catColor }}
                                    fill={catColor}
                                    fillOpacity={0.2}
                                  />
                                ) : (
                                  <Folder
                                    className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover:scale-110"
                                    style={{ color: catColor }}
                                    fill={catColor}
                                    fillOpacity={0.2}
                                  />
                                )}

                                <span
                                  className="whitespace-nowrap font-bold text-gray-800 group-hover:text-gray-900"
                                  title={t(`categories.${cat.name}`, { defaultValue: cat.name })}
                                >
                                  {t(`categories.${cat.name}`, { defaultValue: cat.name })}
                                </span>
                              </div>

                              <div className="flex items-center gap-2 shrink-0 ml-auto pl-2">
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); setEditingCategory(cat); }}
                                  className="opacity-0 group-hover:opacity-100 p-1.5 text-gray-400 hover:text-merkez-blue hover:bg-blue-50 rounded-lg transition-all"
                                  title={i18n?.language === 'az' ? 'Redaktə et' : 'Редактировать'}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <span className={`text-[10px] px-2 py-0.5 rounded-full font-black ${isActive ? 'bg-merkez-blue text-white' : 'bg-gray-100 text-gray-500'}`}>
                                  {count}
                                </span>
                              </div>
                            </div>

                            {isExpanded && subcategories
                              .sort((a, b) => a.name.localeCompare(b.name))
                              .map((subcat, subIdx) => renderCategory(subcat, level + 1, subIdx))
                            }
                          </React.Fragment>
                        );
                      };

                      const topLevelCategories = categories
                        .filter(c => !c.parent_id)
                        .filter(c => !visibleCategoryIds || visibleCategoryIds.has(c.id))
                        .sort((a, b) => a.name.localeCompare(b.name));

                      if (normSearch && topLevelCategories.length === 0) {
                        return (
                          <div className="py-8 text-center px-4 flex flex-col items-center justify-center">
                            <div className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center text-gray-400 mb-2">
                              <Folder className="w-5 h-5" />
                            </div>
                            <p className="text-xs font-bold text-gray-700">
                              {i18n?.language === 'az' ? 'Kateqoriya tapılmadı' : 'Категория не найдена'}
                            </p>
                            <p className="text-[11px] text-gray-400 mt-0.5">
                              {i18n?.language === 'az' ? 'Axtarış sorğusunu dəyişin' : 'Попробуйте другой запрос'}
                            </p>
                            <button
                              type="button"
                              onClick={() => setCategorySearchTerm('')}
                              className="mt-3 text-xs font-bold text-merkez-blue hover:underline bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg transition-colors"
                            >
                              {i18n?.language === 'az' ? 'Axtarışı sıfırla' : 'Сбросить поиск'}
                            </button>
                          </div>
                        );
                      }

                      return topLevelCategories.map((cat, idx) => renderCategory(cat, 0, idx));
                    })()}
                  </div>

                  <div className="pt-6 mt-auto border-t border-gray-100/50">
                    <button
                      onClick={() => setShowAddCategory(true)}
                      className="w-full py-3 bg-white border border-gray-200 text-gray-500 rounded-lg text-xs font-black hover:border-merkez-blue hover:text-merkez-blue hover:shadow-lg hover:shadow-blue-600/5 transition-all flex items-center justify-center gap-2 group"
                    >
                      <div className="w-6 h-6 rounded-lg bg-gray-50 flex items-center justify-center group-hover:bg-blue-50 transition-colors">
                        <Plus className="w-3.5 h-3.5" />
                      </div>
                      {t('warehouse.addCategory')}
                    </button>
                  </div>
                </div>
                {/* Desktop Draggable Resize Handle */}
                <div
                  onMouseDown={startResizingSidebar}
                  onDoubleClick={resetSidebarWidth}
                  className="hidden lg:flex w-2.5 -ml-1 cursor-col-resize items-center justify-center group z-10 select-none hover:w-3.5 transition-all"
                  title={i18n?.language === 'az' ? 'Ölçünü dəyişmək üçün dartın (avto-ölçü üçün iki dəfə klikləyin)' : 'Потяните, чтобы изменить ширину (двойной клик для авто-подбора)'}
                >
                  <div className="w-1 h-10 rounded-full bg-gray-200 group-hover:bg-merkez-blue group-hover:h-14 transition-all" />
                </div>
              </>
            )}

            {/* Overlay for mobile sidebar */}
            {activeTab === 'finished' && showCategorySidebar && (
              <div
                className="fixed inset-0 bg-black/20 backdrop-blur-sm z-40 lg:hidden"
                onClick={() => setShowCategorySidebar(false)}
              />
            )}

            {/* Products/Ingredients Table Area */}
            <div className="flex-1 flex flex-col bg-white rounded-lg shadow-[0_2px_10px_-4px_rgba(0,0,0,0.1)] border border-gray-50 overflow-hidden w-full">
              <div className="p-4 border-b border-gray-100 flex flex-col xl:flex-row gap-4 relative z-20 items-center justify-between">
                <div className="flex items-center gap-2 flex-1 w-full xl:max-w-3xl shrink-0">
                  {activeTab === 'finished' && (
                    <button
                      className="p-2 text-gray-500 hover:text-merkez-blue bg-gray-50 hover:bg-blue-50 rounded-lg border border-gray-200 transition-colors shrink-0"
                      onClick={() => setShowCategorySidebar(!showCategorySidebar)}
                    >
                      <Menu className="w-5 h-5" />
                    </button>
                  )}

                  {(activeTab === 'finished' || activeTab === 'raw') && (
                    <form onSubmit={handleMainSearchSubmit} id="tour-search" className="relative w-full flex-1 min-w-[240px] flex items-center gap-2">
                      <div className="relative flex-1">
                        <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 transition-colors ${mainBarcodeMode ? 'text-merkez-blue font-bold' : 'text-gray-400'}`} />
                        <input
                          ref={mainBarcodeInputRef}
                          type="text"
                          placeholder={mainBarcodeMode ? (i18n.language === 'az' ? 'Skaner rejimi: Skan edin...' : 'Режим сканера: Сканируйте...') : (activeTab === 'finished' ? (t('warehouse.searchPlaceholder') || 'Поиск по названию или штрихкоду...') : t('warehouse.searchIngredients'))}
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          className={`w-full pl-10 pr-9 py-2 rounded-lg text-sm transition-all outline-none ${mainBarcodeMode
                              ? 'bg-blue-50/60 border-2 border-merkez-blue text-gray-900 font-bold focus:bg-white focus:ring-2 focus:ring-merkez-blue/20'
                              : 'bg-gray-50 border border-gray-100 focus:border-merkez-blue focus:ring-1 focus:ring-merkez-blue'
                            }`}
                        />
                        {searchTerm && (
                          <button
                            type="button"
                            onClick={() => setSearchTerm('')}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <label className="flex items-center gap-2 cursor-pointer select-none bg-gray-50 border border-gray-100 hover:bg-gray-100 px-3 py-2 rounded-lg shrink-0 transition-colors" title={t('warehouse.barcodeMode') || 'Skaner rejimi'}>
                        <span className="text-xs font-bold text-gray-600 whitespace-nowrap">{t('warehouse.barcodeMode') || 'Skaner rejimi'}</span>
                        <div className="relative">
                          <input
                            type="checkbox"
                            checked={mainBarcodeMode}
                            onChange={(e) => {
                              const isChecked = e.target.checked;
                              setMainBarcodeMode(isChecked);
                              try {
                                localStorage.setItem('crm_scanner_mode', String(isChecked));
                              } catch (err) { }
                              if (isChecked) {
                                const isMobile = typeof window !== 'undefined' && (window.innerWidth <= 768 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent));
                                if (isMobile) {
                                  setShowCameraScanner(true);
                                }
                                setTimeout(() => mainBarcodeInputRef.current?.focus(), 100);
                              }
                            }}
                            className="sr-only peer"
                          />
                          <div className="w-8 h-4 bg-gray-200 rounded-full peer peer-checked:bg-merkez-blue after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:after:translate-x-4"></div>
                        </div>
                      </label>

                      <button
                        type="button"
                        onClick={() => setShowCameraScanner(true)}
                        className="md:hidden flex items-center gap-1.5 bg-blue-50 text-merkez-blue border border-blue-100 hover:bg-blue-100 px-3 py-2 rounded-lg shrink-0 font-bold text-xs transition-colors shadow-sm"
                        title={i18n.language === 'az' ? 'Kamera ilə skan et' : 'Сканировать камерой'}
                      >
                        <Camera className="w-4 h-4" />
                        <span className="hidden sm:inline">{i18n.language === 'az' ? 'Kamera' : 'Камера'}</span>
                      </button>
                    </form>
                  )}

                  {activeTab === 'raw' && isRestaurantActive && canManageProducts && (
                    <button onClick={() => setShowAddIngredient(true)} className="btn-gradient-primary px-4 py-2 rounded-lg text-sm font-bold flex items-center justify-center shrink-0 uppercase active:scale-95">
                      <Plus className="w-4 h-4 mr-1.5 shrink-0" /> {t('warehouse.addIngredient')}
                    </button>
                  )}

                  <div className="relative shrink-0 xl:hidden" ref={filterRef}>
                    <button
                      onClick={() => setShowFilterDropdown(!showFilterDropdown)}
                      className={`border p-2 rounded-lg transition-colors ${statusFilter !== 'all' ? 'bg-blue-50 border-merkez-blue text-merkez-blue' : 'bg-gray-50 border-gray-100 text-gray-500 hover:text-gray-700'}`}
                    >
                      <Filter className="w-5 h-5" />
                    </button>

                    {showFilterDropdown && (
                      <div className="absolute right-0 top-full mt-2 z-50 bg-white border border-gray-100 rounded-lg shadow-xl w-48 py-1.5 animate-in fade-in zoom-in-95">
                        <p className="px-4 py-2 text-[10px] font-black text-gray-400 uppercase tracking-widest border-b border-gray-50 mb-1">{t('retail.filters')}</p>
                        {[
                          { id: 'all', label: t('common.all') },
                          { id: 'in', label: t('warehouse.inStock'), color: 'text-merkez-green' },
                          ...(isAdmin ? [{ id: 'low', label: t('warehouse.lowStock'), color: 'text-merkez-yellow' }] : []),
                          { id: 'out', label: t('warehouse.outOfStock'), color: 'text-merkez-red' },
                          { id: 'bonus', label: i18n.language === 'az' ? 'Bonuslu məhsullar' : 'Бонусные товары', color: 'text-amber-600' }
                        ].map(item => (
                          <button
                            key={item.id}
                            onClick={() => { setStatusFilter(item.id); setShowFilterDropdown(false); }}
                            className={`w-full text-left px-4 py-2 text-sm font-medium hover:bg-gray-50 transition-colors ${statusFilter === item.id ? 'bg-blue-50 text-merkez-blue' : 'text-gray-700'}`}
                          >
                            <div className="flex items-center gap-2">
                              {item.id !== 'all' && <div className={`w-2 h-2 rounded-full ${item.id === 'in' ? 'bg-merkez-green' : item.id === 'low' ? 'bg-merkez-yellow' : item.id === 'bonus' ? 'bg-amber-500' : 'bg-merkez-red'}`} />}
                              {item.label}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {activeTab === 'finished' && (
                  <div className="flex flex-col sm:flex-row gap-2 w-full xl:w-auto xl:ml-auto items-stretch sm:items-center">
                    <div className="w-full sm:w-48 shrink-0">
                      <Dropdown
                        multiple
                        value={selectedCategory || []}
                        onChange={(val) => {
                          if (Array.isArray(val)) {
                            setSelectedCategory(val.length > 0 ? val : null);
                          } else {
                            setSelectedCategory(val === 'all' || !val ? null : val);
                          }
                        }}
                        searchable
                        options={[
                          { value: 'all', label: t('warehouse.allCategories') || 'Bütün kateqoriyalar' },
                          ...hierarchicalCategoryOptions
                        ]}
                        buttonClassName="rounded-lg px-3 py-2 text-sm w-full"
                      />
                    </div>

                    {canViewSuppliers && (
                      <div className="w-full sm:w-56 shrink-0">
                        <Dropdown
                          value={supplierFilter}
                          onChange={setSupplierFilter}
                          searchable
                          searchPlaceholder={i18n.language === 'az' ? 'Tədarükçü axtar...' : 'Поиск поставщика...'}
                          options={[
                            { value: 'all', label: t('warehouse.allSuppliers') || 'Bütün tədarükçülər' },
                            ...suppliers.map(s => ({ value: s.id, label: s.name }))
                          ]}
                          buttonClassName="rounded-lg px-4 py-2 text-sm w-full"
                        />
                      </div>
                    )}

                    {/* Price Range Filter */}
                    <div className="relative shrink-0" ref={priceFilterRef}>
                      {(() => {
                        const activeCurrencySymbol = priceFilter.currency && priceFilter.currency !== 'all'
                          ? getCurrencySymbol(priceFilter.currency)
                          : (priceFilter.type === 'factory' ? '$' : '₼');

                        return (
                          <>
                            <button
                              type="button"
                              onClick={() => setShowPriceFilterDropdown(!showPriceFilterDropdown)}
                              className={`min-h-[38px] px-3.5 py-2 rounded-lg text-sm font-semibold flex items-center justify-between gap-2 border transition-all ${
                                isPriceFilterActive
                                  ? 'bg-blue-50 border-merkez-blue text-merkez-blue ring-1 ring-merkez-blue/30 shadow-sm'
                                  : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50 hover:border-gray-300'
                              }`}
                            >
                              <div className="flex items-center gap-1.5">
                                <DollarSign className={`w-4 h-4 shrink-0 ${isPriceFilterActive ? 'text-merkez-blue' : 'text-gray-400'}`} />
                                <span className="whitespace-nowrap">
                                  {isPriceFilterActive ? (
                                    <>
                                      <span className="text-[11px] font-bold uppercase text-merkez-blue/80 mr-1">
                                        {priceFilter.type === 'cost' 
                                          ? (i18n.language === 'ru' ? 'Себест:' : 'Maya:') 
                                          : priceFilter.type === 'factory' 
                                            ? (i18n.language === 'ru' ? 'Завод:' : 'Zavod:') 
                                            : ''}
                                      </span>
                                      <span>
                                        {priceFilter.min !== '' || priceFilter.max !== '' ? (
                                          `${priceFilter.min || '0'} - ${priceFilter.max || '∞'} ${activeCurrencySymbol}`
                                        ) : (
                                          `${priceFilter.currency} (${getCurrencySymbol(priceFilter.currency)})`
                                        )}
                                      </span>
                                    </>
                                  ) : (
                                    i18n.language === 'ru' ? 'Фильтр цены' : i18n.language === 'en' ? 'Price range' : 'Qiymət aralığı'
                                  )}
                                </span>
                              </div>
                              {isPriceFilterActive ? (
                                <span
                                  role="button"
                                  tabIndex={0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPriceFilter({ min: '', max: '', type: 'sale', currency: 'all' });
                                  }}
                                  className="p-0.5 hover:bg-blue-200/60 rounded-full text-merkez-blue transition-colors ml-1 cursor-pointer"
                                  title={i18n.language === 'ru' ? 'Сбросить' : 'Sıfırla'}
                                >
                                  <X className="w-3.5 h-3.5" />
                                </span>
                              ) : (
                                <ChevronDown className={`w-3.5 h-3.5 text-gray-400 transition-transform ${showPriceFilterDropdown ? 'rotate-180' : ''}`} />
                              )}
                            </button>

                            {showPriceFilterDropdown && (
                              <div className="absolute right-0 top-full mt-2 z-50 bg-white border border-gray-100 rounded-2xl shadow-2xl p-4 w-72 sm:w-80 animate-in fade-in zoom-in-95">
                                <div className="flex items-center justify-between pb-3 border-b border-gray-100 mb-3">
                                  <div className="flex items-center gap-2">
                                    <div className="w-7 h-7 rounded-lg bg-blue-50 text-merkez-blue flex items-center justify-center font-bold text-xs">
                                      {activeCurrencySymbol}
                                    </div>
                                    <div>
                                      <h4 className="text-xs font-black text-gray-800 uppercase tracking-wider">
                                        {i18n.language === 'ru' ? 'Фильтр по цене' : i18n.language === 'en' ? 'Price Filter' : 'Qiymət filtri'}
                                      </h4>
                                      <p className="text-[10px] text-gray-400">
                                        {i18n.language === 'ru' ? 'Фильтрация товаров по сумме и валюте' : 'Məhsulları qiymət və valyutaya görə filterləyin'}
                                      </p>
                                    </div>
                                  </div>
                                  {isPriceFilterActive && (
                                    <button
                                      type="button"
                                      onClick={() => setPriceFilter({ min: '', max: '', type: priceFilter.type, currency: 'all' })}
                                      className="text-[11px] font-bold text-red-500 hover:text-red-700 hover:underline"
                                    >
                                      {i18n.language === 'ru' ? 'Сбросить' : 'Sıfırla'}
                                    </button>
                                  )}
                                </div>

                                {canSeeCostAndFactoryPrices && (
                                  <div className="mb-3">
                                    <label className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1.5 block">
                                      {i18n.language === 'ru' ? 'Тип цены' : 'Qiymət növü'}
                                    </label>
                                    <div className="grid grid-cols-3 gap-1 bg-gray-100 p-1 rounded-xl">
                                      {[
                                        { id: 'sale', label: i18n.language === 'ru' ? 'Продажа' : 'Satış' },
                                        { id: 'cost', label: i18n.language === 'ru' ? 'Себест.' : 'Maya' },
                                        { id: 'factory', label: i18n.language === 'ru' ? 'Завод' : 'Zavod' }
                                      ].map(t => (
                                        <button
                                          key={t.id}
                                          type="button"
                                          onClick={() => setPriceFilter(prev => ({ ...prev, type: t.id }))}
                                          className={`py-1 text-xs font-bold rounded-lg transition-all ${
                                            priceFilter.type === t.id
                                              ? 'bg-white text-merkez-blue shadow-sm'
                                              : 'text-gray-500 hover:text-gray-900'
                                          }`}
                                        >
                                          {t.label}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                {/* Currency Selection Section */}
                                <div className="mb-3">
                                  <label className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1.5 block">
                                    {i18n.language === 'ru' ? 'Валюта' : i18n.language === 'en' ? 'Currency' : 'Valyuta'}
                                  </label>
                                  <div className="grid grid-cols-5 gap-1 bg-gray-100 p-1 rounded-xl">
                                    {[
                                      { code: 'all', label: i18n.language === 'ru' ? 'Все' : 'Bütün', symbol: '' },
                                      { code: 'AZN', label: 'AZN', symbol: '₼' },
                                      { code: 'USD', label: 'USD', symbol: '$' },
                                      { code: 'UAN', label: 'UAN', symbol: '¥' },
                                      { code: 'TRY', label: 'TRY', symbol: '₺' }
                                    ].map(c => {
                                      const isSelected = (priceFilter.currency || 'all') === c.code;
                                      return (
                                        <button
                                          key={c.code}
                                          type="button"
                                          onClick={() => setPriceFilter(prev => ({ ...prev, currency: c.code }))}
                                          className={`py-1 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-0.5 ${
                                            isSelected
                                              ? 'bg-white text-merkez-blue shadow-sm ring-1 ring-black/5'
                                              : 'text-gray-500 hover:text-gray-900'
                                          }`}
                                        >
                                          {c.symbol && <span className="text-[10px] opacity-75">{c.symbol}</span>}
                                          <span>{c.label}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                <div className="grid grid-cols-2 gap-2 mb-3">
                                  <div>
                                    <label className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1 block">
                                      {i18n.language === 'ru' ? 'Мин. цена' : 'Min qiymət'}
                                    </label>
                                    <div className="relative">
                                      <input
                                        type="number"
                                        step="any"
                                        min="0"
                                        placeholder="0"
                                        value={priceFilter.min}
                                        onChange={(e) => setPriceFilter(prev => ({ ...prev, min: e.target.value }))}
                                        className="w-full pl-7 pr-2 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold text-gray-800 focus:bg-white focus:border-merkez-blue focus:ring-1 focus:ring-merkez-blue outline-none transition-all"
                                      />
                                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-xs font-bold pointer-events-none">
                                        {activeCurrencySymbol}
                                      </span>
                                    </div>
                                  </div>
                                  <div>
                                    <label className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1 block">
                                      {i18n.language === 'ru' ? 'Макс. цена' : 'Maks qiymət'}
                                    </label>
                                    <div className="relative">
                                      <input
                                        type="number"
                                        step="any"
                                        min="0"
                                        placeholder="∞"
                                        value={priceFilter.max}
                                        onChange={(e) => setPriceFilter(prev => ({ ...prev, max: e.target.value }))}
                                        className="w-full pl-7 pr-2 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold text-gray-800 focus:bg-white focus:border-merkez-blue focus:ring-1 focus:ring-merkez-blue outline-none transition-all"
                                      />
                                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-xs font-bold pointer-events-none">
                                        {activeCurrencySymbol}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                <div className="mb-4">
                                  <label className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1.5 block">
                                    {i18n.language === 'ru' ? 'Быстрый выбор' : 'Hazır aralıqlar'}
                                  </label>
                                  <div className="flex flex-wrap gap-1.5">
                                    {[
                                      { label: '0 - 50', min: '0', max: '50' },
                                      { label: '50 - 150', min: '50', max: '150' },
                                      { label: '150 - 500', min: '150', max: '500' },
                                      { label: '500+', min: '500', max: '' }
                                    ].map((preset, idx) => {
                                      const isSelected = String(priceFilter.min) === preset.min && String(priceFilter.max) === preset.max;
                                      return (
                                        <button
                                          key={idx}
                                          type="button"
                                          onClick={() => setPriceFilter(prev => ({
                                            ...prev,
                                            min: isSelected ? '' : preset.min,
                                            max: isSelected ? '' : preset.max
                                          }))}
                                          className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-all ${
                                            isSelected
                                              ? 'bg-blue-50 border-merkez-blue text-merkez-blue ring-1 ring-merkez-blue'
                                              : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                                          }`}
                                        >
                                          {preset.label} {activeCurrencySymbol}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 pt-2 border-t border-gray-100">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPriceFilter({ min: '', max: '', type: 'sale', currency: 'all' });
                                      setShowPriceFilterDropdown(false);
                                    }}
                                    className="flex-1 py-2 text-xs font-bold text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-xl transition-all"
                                  >
                                    {i18n.language === 'ru' ? 'Сбросить' : 'Təmizlə'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setShowPriceFilterDropdown(false)}
                                    className="flex-1 py-2 text-xs font-bold text-white bg-merkez-blue hover:bg-blue-700 rounded-xl shadow-md shadow-blue-500/20 transition-all"
                                  >
                                    {i18n.language === 'ru' ? 'Применить' : 'Tətbiq et'}
                                  </button>
                                </div>
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setStatusFilter(statusFilter === 'bonus' ? 'all' : 'bonus')}
                  className={`hidden xl:flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border transition-colors shrink-0 whitespace-nowrap ${
                    statusFilter === 'bonus'
                      ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                      : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  <span>🎁</span>
                  <span>{i18n.language === 'az' ? 'Bonuslu məhsullar' : 'Бонусные товары'}</span>
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                    statusFilter === 'bonus' ? 'bg-white/25 text-white' : 'bg-amber-200/70 text-amber-900'
                  }`}>
                    {(products || []).filter(p => (!currentWarehouseId || p.warehouse_id === currentWarehouseId) && Number(p.bonus_percent || 0) > 0).length}
                  </span>
                </button>

                <div className="relative shrink-0 hidden xl:block" ref={filterRef}>
                  <button
                    id="tour-filter"
                    onClick={() => setShowFilterDropdown(!showFilterDropdown)}
                    className={`border p-2 rounded-lg transition-colors ${statusFilter !== 'all' ? 'bg-blue-50 border-merkez-blue text-merkez-blue' : 'bg-gray-50 border-gray-100 text-gray-500 hover:text-gray-700'}`}
                  >
                    <Filter className="w-5 h-5" />
                  </button>

                  {showFilterDropdown && (
                    <div className="absolute right-0 top-full mt-2 z-50 bg-white border border-gray-100 rounded-lg shadow-xl w-48 py-1.5 animate-in fade-in zoom-in-95">
                      <p className="px-4 py-2 text-[10px] font-black text-gray-400 uppercase tracking-widest border-b border-gray-50 mb-1">{t('retail.filters')}</p>
                      {[
                        { id: 'all', label: t('common.all') },
                        { id: 'in', label: t('warehouse.inStock'), color: 'text-merkez-green' },
                        ...(isAdmin ? [{ id: 'low', label: t('warehouse.lowStock'), color: 'text-merkez-yellow' }] : []),
                        { id: 'out', label: t('warehouse.outOfStock'), color: 'text-merkez-red' },
                        { id: 'bonus', label: i18n.language === 'az' ? 'Bonuslu məhsullar' : 'Бонусные товары', color: 'text-amber-600' }
                      ].map(item => (
                        <button
                          key={item.id}
                          onClick={() => { setStatusFilter(item.id); setShowFilterDropdown(false); }}
                          className={`w-full text-left px-4 py-2 text-sm font-medium hover:bg-gray-50 transition-colors ${statusFilter === item.id ? 'bg-blue-50 text-merkez-blue' : 'text-gray-700'}`}
                        >
                          <div className="flex items-center gap-2">
                            {item.id !== 'all' && <div className={`w-2 h-2 rounded-full ${item.id === 'in' ? 'bg-merkez-green' : item.id === 'low' ? 'bg-merkez-yellow' : item.id === 'bonus' ? 'bg-amber-500' : 'bg-merkez-red'}`} />}
                            {item.label}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-auto" ref={menuRef}>
                {(loading || loadingProducts || isSearchingServer) ? (
                  <WarehouseSkeleton />
                ) : activeTab === 'finished' ? (
                  // Finished Goods Table
                  filteredProducts.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-gray-400 gap-3">
                      <FolderTree className="w-12 h-12 text-gray-200" />
                      <p className="font-medium">{t('warehouse.noProductsFound')}</p>
                      {canManageProducts && (
                        <button onClick={() => setShowAddProduct(true)} className="px-4 py-2 bg-merkez-blue text-white rounded-lg text-sm font-medium hover:bg-blue-600 transition-colors shadow-sm">
                          <Plus className="w-4 h-4 inline mr-1" /> {t('warehouse.addFirstProduct')}
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <table className="hidden md:table w-full text-left border-collapse">
                        <thead className="sticky top-0 bg-gray-50/90 backdrop-blur-sm z-10">
                          <tr className="border-b border-gray-100 text-[10px] uppercase text-gray-500 tracking-wider">
                            <th className="pl-8 pr-2 py-4 w-10">
                              <button
                                id="tour-select-all"
                                onClick={toggleSelectAll}
                                className="text-gray-400 hover:text-merkez-blue transition-colors"
                              >
                                {selectedItems.length === filteredProducts.length && filteredProducts.length > 0 ? (
                                  <CheckSquare className="w-5 h-5 text-merkez-blue" />
                                ) : (
                                  <Square className="w-5 h-5" />
                                )}
                              </button>
                            </th>
                            <th className="font-medium px-2 py-4 whitespace-nowrap">{t('warehouse.thName')}</th>
                            <th className="font-medium px-2 py-4 whitespace-nowrap">{t('warehouse.thBarcode')}</th>
                            <th className="font-medium px-2 py-4 whitespace-nowrap">{t('warehouse.thCategory')}</th>
                            {canViewSuppliers && (
                              <th className="font-medium px-2 py-4 whitespace-nowrap">{i18n.language === 'az' ? 'Tədarükçü' : 'Поставщик'}</th>
                            )}
                            {canSeeCostAndFactoryPrices && (
                              <th className="font-medium px-2 py-4 whitespace-nowrap">{t('warehouse.thFactoryPrice') || 'ZAVOD QİYMƏTİ'}</th>
                            )}
                            {canSeeCostAndFactoryPrices && (
                              <th className="font-medium px-2 py-4 whitespace-nowrap">{t('warehouse.thPurchasePrice')}</th>
                            )}
                            <th className="font-medium px-2 py-4 whitespace-nowrap">{t('warehouse.thPrice')}</th>
                            <th className="font-medium px-2 py-4 whitespace-nowrap">{t('warehouse.thStock')}</th>
                            <th className="font-medium px-2 py-4 whitespace-nowrap">{t('warehouse.thStatus')}</th>
                            <th className="font-medium px-2 py-4 pr-6 text-right whitespace-nowrap"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {paginatedProducts.map((item, index) => (
                            <tr key={item.id} className={`hover:bg-gray-50/50 transition-colors ${selectedItems.includes(item.id) ? 'bg-blue-50/30' : ''}`}>
                              <td className="pl-8 pr-2 py-4">
                                <button
                                  onClick={() => toggleSelectItem(item.id)}
                                  className="text-gray-400 hover:text-merkez-blue transition-colors"
                                >
                                  {selectedItems.includes(item.id) ? (
                                    <CheckSquare className="w-5 h-5 text-merkez-blue" />
                                  ) : (
                                    <Square className="w-5 h-5" />
                                  )}
                                </button>
                              </td>
                              <td className="px-2 py-4">
                                <div className="font-medium text-gray-900 flex items-center gap-2 flex-wrap">
                                  {item.name}
                                  {(item.isOtherWarehouse || (item.warehouse_id && item.warehouse_id !== currentWarehouseId)) && (
                                    <span className="inline-flex items-center bg-purple-100 text-purple-800 text-[10px] font-bold px-1.5 py-0.5 rounded whitespace-nowrap" title={i18n.language === 'az' ? 'Məhsul başqa anbarda yerləşir' : 'Товар на другом складе'}>
                                      📍 {item.warehouseName || warehouses.find(w => w.id === item.warehouse_id)?.name || (i18n.language === 'az' ? 'Başqa anbar' : 'Другой склад')}
                                    </span>
                                  )}
                                  {activeRepairsMap[item.id] && (
                                    <span className="inline-flex items-center bg-orange-100 text-orange-800 text-[10px] font-bold px-1.5 py-0.5 rounded ml-2 whitespace-nowrap">
                                      {i18n.language === 'az' ? 'Təmirdə:' : 'В ремонте:'} {activeRepairsMap[item.id]}
                                    </span>
                                  )}
                                </div>
                                {(() => {
                                  const attrs = parseProductAttributes(item);
                                  if (!attrs || attrs.length === 0) return null;
                                  return (
                                    <div className="flex items-center gap-1.5 flex-wrap mt-1">
                                      {attrs.map((attr, aIdx) => (
                                        <span
                                          key={aIdx}
                                          className="inline-flex items-center text-[10px] font-medium bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-merkez-blue px-2 py-0.5 rounded-md border border-slate-200/80 transition-colors"
                                        >
                                          <span className="text-gray-400 mr-1">{attr.name}:</span>
                                          <span className="font-bold text-gray-800">{attr.value}</span>
                                        </span>
                                      ))}
                                    </div>
                                  );
                                })()}
                              </td>
                              <td className="px-2 py-4">
                                {item.barcode && item.barcode.trim() !== '' ? (
                                  <span className="text-xs font-mono text-gray-500 bg-gray-50 px-2 py-1 rounded">
                                    {item.barcode}
                                  </span>
                                ) : (
                                  <button
                                    onClick={() => handleGenerateBarcodeForProduct(item.id)}
                                    className="text-[11px] font-bold text-merkez-blue bg-blue-50/80 hover:bg-blue-100 px-2 py-1 rounded border border-blue-200 flex items-center gap-1 transition-colors whitespace-nowrap"
                                    title={i18n.language === 'az' ? 'Barkod yarat' : 'Сгенерировать штрихкод'}
                                  >
                                    <Sparkles className="w-3 h-3 text-merkez-blue" />
                                    {i18n.language === 'az' ? 'Barkod yarat' : 'Создать штрихкод'}
                                  </button>
                                )}
                              </td>
                              <td className="px-2 py-4 whitespace-nowrap">
                                <div className="inline-block w-max max-w-none">
                                  {canManageProducts ? (
                                    <Dropdown
                                      value={item.category_id || ''}
                                      onChange={(val) => handleQuickCategoryChange(item.id, val)}
                                      searchable
                                      position="auto"
                                      noTruncate
                                      options={[
                                        { value: '', label: `— ${i18n.language === 'az' ? 'Kateqoriya' : 'Категория'} —` },
                                        ...hierarchicalCategoryOptions
                                      ]}
                                      buttonClassName={`text-xs font-bold px-3 py-1 rounded-full border transition-all h-[28px] whitespace-nowrap ${item.category_id
                                          ? 'bg-blue-50 text-merkez-blue border-blue-100 hover:border-merkez-blue'
                                          : 'bg-gray-50 text-gray-400 border-dashed border-gray-200 hover:border-gray-400 hover:text-gray-600'
                                        }`}
                                    />
                                  ) : (
                                    <div
                                      className={`inline-flex items-center gap-1.5 px-3 h-[28px] rounded-full border text-xs font-bold select-none cursor-default whitespace-nowrap ${item.category_id
                                          ? 'bg-blue-50/70 text-merkez-blue border-blue-100/90'
                                          : 'bg-gray-50 text-gray-400 border-dashed border-gray-200'
                                        }`}
                                      title={i18n.language === 'az' ? 'Dəyişdirmək üçün admin hüququ lazımdır' : 'Для изменения требуются права администратора'}
                                    >
                                      <Folder className="w-3.5 h-3.5 shrink-0 opacity-70" />
                                      <span className="whitespace-nowrap">
                                        {(() => {
                                          const catName = item.categories?.name || (categories || []).find(c => c.id === item.category_id)?.name;
                                          return catName ? (t(`categories.${catName}`, { defaultValue: catName })) : '—';
                                        })()}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </td>
                              {canViewSuppliers && (
                                <td className="px-2 py-4">
                                  <div className="inline-block min-w-[130px]">
                                    {(() => {
                                      const sup = (suppliers || []).find(s => s.id === item.supplier_id);
                                      const supStyle = getSupplierStyle(item.supplier_id);
                                      return (
                                        <Dropdown
                                          value={item.supplier_id || ''}
                                          onChange={(val) => handleQuickSupplierChange(item.id, val)}
                                          searchable
                                          searchPlaceholder={i18n.language === 'az' ? 'Tədarükçü axtar...' : 'Поиск поставщика...'}
                                          position="auto"
                                          options={[
                                            { value: '', label: `— ${i18n.language === 'az' ? 'Tədarükçü' : 'Поставщик'} —` },
                                            ...suppliers.map(s => ({
                                              value: s.id,
                                              label: s.name || s.company_name
                                            }))
                                          ]}
                                          trigger={
                                            item.supplier_id ? (
                                              <div className={`w-full flex items-center justify-between gap-1.5 px-2.5 h-[28px] rounded-full border bg-white ${supStyle.border} ${supStyle.hover} hover:shadow-sm transition-all text-xs font-bold text-gray-800 shadow-sm`}>
                                                <div className="flex items-center gap-1.5 truncate">
                                                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${supStyle.dot}`} />
                                                  <span className="truncate">{sup?.name || sup?.company_name || '—'}</span>
                                                </div>
                                                <ChevronDown className="w-3 h-3 text-gray-400 shrink-0 ml-1" />
                                              </div>
                                            ) : (
                                              <div className="w-full flex items-center justify-between gap-1.5 px-2.5 h-[28px] rounded-full border border-dashed border-gray-200 bg-gray-50/70 hover:bg-white hover:border-gray-300 text-gray-400 hover:text-gray-600 transition-all text-xs font-bold shadow-sm">
                                                <span className="truncate">— {i18n.language === 'az' ? 'Tədarükçü' : 'Поставщик'} —</span>
                                                <ChevronDown className="w-3 h-3 text-gray-400 shrink-0 ml-1" />
                                              </div>
                                            )
                                          }
                                        />
                                      );
                                    })()}
                                  </div>
                                </td>
                              )}
                              {canSeeCostAndFactoryPrices && (
                                <td className="px-2 py-4 text-sm font-bold text-gray-900 whitespace-nowrap">
                                  {getFactoryPrice(item, suppliers) || '—'}
                                </td>
                              )}
                              {canSeeCostAndFactoryPrices && (
                                <td className="px-2 py-4 text-sm text-gray-500">₼{parseFloat(item.purchase_price || 0).toFixed(2)}</td>
                              )}
                              <td className="px-2 py-4 text-sm font-bold text-gray-900">
                                <div>₼{parseFloat(item.price).toFixed(2)}</div>
                                {Number(item.bonus_percent || 0) > 0 && (
                                  <span className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-extrabold text-amber-800 whitespace-nowrap">
                                    🎁 {Number(item.bonus_percent)}% (+₼{((parseFloat(item.price || 0) * Number(item.bonus_percent)) / 100).toFixed(2)})
                                  </span>
                                )}
                              </td>
                              <td className="px-2 py-4 text-sm font-bold text-gray-900 whitespace-nowrap">
                                {parseFloat(item.stock_quantity || 0).toFixed(2)} {formatUnit(item.unit)}
                              </td>
                              <td className="px-2 py-4">
                                <div className="flex items-center justify-center" title={getStatusText(item.stock_quantity, item.critical_stock)}>
                                  {getStatusIcon(item.stock_quantity, item.critical_stock)}
                                </div>
                              </td>
                              <td className="px-2 py-4 pr-6 text-right">
                                <div className="relative inline-block">
                                  <button
                                    onClick={(e) => { e.stopPropagation(); setOpenMenuId(openMenuId === item.id ? null : item.id); }}
                                    className="text-gray-400 hover:text-merkez-blue p-1 rounded-lg hover:bg-gray-100 transition-colors"
                                  >
                                    <MoreVertical className="w-4 h-4" />
                                  </button>
                                  {openMenuId === item.id && (
                                    <div className="absolute right-0 top-full mt-1 z-30 bg-white border border-gray-100 rounded-lg shadow-xl w-44 py-1.5 animate-in fade-in zoom-in-95">
                                      <button
                                        onClick={() => handlePrintProduct(item)}
                                        className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-gray-700 hover:bg-gray-50 transition-colors font-medium whitespace-nowrap"
                                      >
                                        <Printer className="w-3.5 h-3.5 text-gray-500" />
                                        {i18n.language === 'az' ? 'Çap et' : 'Печать'}
                                      </button>
                                      {canManageProducts && (
                                        <>
                                          <div className="mx-3 my-1 border-t border-gray-100" />
                                          <button
                                            onClick={() => handleEdit(item)}
                                            className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-gray-700 hover:bg-gray-50 transition-colors font-medium whitespace-nowrap"
                                          >
                                            <Pencil className="w-3.5 h-3.5 text-merkez-blue" />
                                            {t('warehouse.editProduct')}
                                          </button>
                                          <div className="mx-3 my-1 border-t border-gray-100" />
                                          <button
                                            onClick={() => requestDeleteProduct(item.id)}
                                            className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-red-500 hover:bg-red-50 transition-colors font-medium whitespace-nowrap"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                            {t('warehouse.deleteProduct')}
                                          </button>
                                        </>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      {/* Mobile Products Cards Grid */}
                      <div className="md:hidden divide-y divide-gray-100 overflow-y-auto flex-1">
                        {paginatedProducts.map((item, index) => (
                          <div key={item.id} className={`p-4 flex flex-col gap-2.5 ${selectedItems.includes(item.id) ? 'bg-blue-50/20' : ''}`}>
                            <div className="flex justify-between items-start">
                              <div className="flex gap-2">
                                <button
                                  onClick={() => toggleSelectItem(item.id)}
                                  className="text-gray-400 hover:text-merkez-blue transition-colors mt-0.5"
                                >
                                  {selectedItems.includes(item.id) ? (
                                    <CheckSquare className="w-5 h-5 text-merkez-blue" />
                                  ) : (
                                    <Square className="w-5 h-5" />
                                  )}
                                </button>
                                <div>
                                  <p className="font-bold text-gray-900 text-sm flex items-center gap-2 flex-wrap">
                                    {item.name}
                                    {(item.isOtherWarehouse || (item.warehouse_id && item.warehouse_id !== currentWarehouseId)) && (
                                      <span className="inline-flex items-center bg-purple-100 text-purple-800 text-[10px] font-bold px-1.5 py-0.5 rounded whitespace-nowrap">
                                        📍 {item.warehouseName || warehouses.find(w => w.id === item.warehouse_id)?.name || (i18n.language === 'az' ? 'Başqa anbar' : 'Другой склад')}
                                      </span>
                                    )}
                                    {activeRepairsMap[item.id] && (
                                      <span className="inline-flex items-center bg-orange-100 text-orange-800 text-[10px] font-bold px-1.5 py-0.5 rounded whitespace-nowrap">
                                        {i18n.language === 'az' ? 'Təmirdə:' : 'В ремонте:'} {activeRepairsMap[item.id]}
                                      </span>
                                    )}
                                  </p>
                                  <span className="text-[10px] font-mono text-gray-400 mt-1 block">
                                    {item.barcode || '—'}
                                  </span>
                                  {(() => {
                                    const attrs = parseProductAttributes(item);
                                    if (!attrs || attrs.length === 0) return null;
                                    return (
                                      <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                                        {attrs.map((attr, aIdx) => (
                                          <span
                                            key={aIdx}
                                            className="inline-flex items-center text-[10px] font-medium bg-slate-50 text-slate-700 px-2 py-0.5 rounded border border-slate-200/80"
                                          >
                                            <span className="text-gray-400 mr-1">{attr.name}:</span>
                                            <span className="font-bold text-gray-800">{attr.value}</span>
                                          </span>
                                        ))}
                                      </div>
                                    );
                                  })()}
                                </div>
                              </div>

                              <div className="relative">
                                <button
                                  onClick={(e) => { e.stopPropagation(); setOpenMenuId(openMenuId === item.id ? null : item.id); }}
                                  className="text-gray-400 hover:text-merkez-blue transition-colors p-1"
                                >
                                  <MoreVertical className="w-5 h-5" />
                                </button>
                                {openMenuId === item.id && (
                                  <div className="absolute right-0 top-7 z-30 bg-white border border-gray-100 rounded-lg shadow-xl w-44 py-1.5 animate-in fade-in zoom-in-95">
                                    <button
                                      onClick={() => handlePrintProduct(item)}
                                      className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-gray-700 hover:bg-gray-50 transition-colors font-semibold whitespace-nowrap"
                                    >
                                      <Printer className="w-3.5 h-3.5 text-gray-500" />
                                      {i18n.language === 'az' ? 'Çap et' : 'Печать'}
                                    </button>
                                    {canManageProducts && (
                                      <>
                                        <div className="mx-3 my-1 border-t border-gray-100" />
                                        <button
                                          onClick={() => handleEdit(item)}
                                          className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-gray-700 hover:bg-gray-50 transition-colors font-semibold"
                                        >
                                          <Pencil className="w-3.5 h-3.5 text-merkez-blue" />
                                          {t('warehouse.editProduct') || 'Düzəliş et'}
                                        </button>
                                        <div className="mx-3 my-1 border-t border-gray-100" />
                                        <button
                                          onClick={() => requestDeleteProduct(item.id)}
                                          className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-red-500 hover:bg-red-50 transition-colors font-semibold"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                          {t('warehouse.deleteProduct') || 'Sil'}
                                        </button>
                                      </>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 flex-1 flex-wrap">
                              <span className="text-[10px] bg-blue-50 text-merkez-blue px-2 py-0.5 rounded-full font-bold">
                                {(() => {
                                  const catName = item.categories?.name || (categories || []).find(c => c.id === item.category_id)?.name;
                                  return catName ? (t(`categories.${catName}`, { defaultValue: catName })) : '—';
                                })()}
                              </span>
                              {canViewSuppliers && (() => {
                                const sup = (suppliers || []).find(s => s.id === item.supplier_id);
                                const supStyle = getSupplierStyle(item.supplier_id);
                                return sup ? (
                                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border bg-white ${supStyle.border} text-gray-800 inline-flex items-center gap-1.5 shadow-sm`}>
                                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${supStyle.dot}`} />
                                    {sup.name || sup.company_name}
                                  </span>
                                ) : null;
                              })()}
                              <div className="flex items-center" title={getStatusText(item.stock_quantity, item.critical_stock)}>
                                {getStatusIcon(item.stock_quantity, item.critical_stock)}
                              </div>
                            </div>

                            <div className="flex justify-between items-center bg-gray-50/50 p-2.5 rounded-lg border border-gray-100/50 mt-1">
                              {canSeeCostAndFactoryPrices && getFactoryPrice(item, suppliers) && (
                                <div>
                                  <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest block leading-none mb-1">Zavod</span>
                                  <span className="text-xs font-bold text-gray-900">{getFactoryPrice(item, suppliers)}</span>
                                </div>
                              )}
                              {canSeeCostAndFactoryPrices && (
                                <div>
                                  <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest block leading-none mb-1">{t('warehouse.thPurchasePrice') || 'Alış'}</span>
                                  <span className="text-xs font-bold text-gray-500">₼{parseFloat(item.purchase_price || 0).toFixed(2)}</span>
                                </div>
                              )}
                              <div className="text-center">
                                <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest block leading-none mb-1">{t('warehouse.thPrice') || 'Satış'}</span>
                                <span className="text-xs font-black text-gray-900">₼{parseFloat(item.price).toFixed(2)}</span>
                                {Number(item.bonus_percent || 0) > 0 && (
                                  <span className="block mt-0.5 text-[10px] font-extrabold text-amber-700">
                                    🎁 {Number(item.bonus_percent)}%
                                  </span>
                                )}
                              </div>
                              <div className="text-right">
                                <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest block leading-none mb-1">{t('warehouse.thStock') || 'Stok'}</span>
                                <span className="text-xs font-black text-gray-900">{parseFloat(item.stock_quantity || 0).toFixed(2)} {formatUnit(item.unit)}</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )
                ) : (
                  // Raw Ingredients Table
                  filteredIngredients.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-gray-400 gap-3">
                      <FolderTree className="w-12 h-12 text-gray-200" />
                      <p className="font-medium">{t('warehouse.noIngredientsFound')}</p>
                      <button onClick={() => setShowAddIngredient(true)} className="btn-gradient-primary px-4 py-2 rounded-lg text-sm font-bold flex items-center justify-center shrink-0 uppercase active:scale-95">
                        <Plus className="w-4 h-4 inline mr-1" /> {t('warehouse.addFirstIngredient')}
                      </button>
                    </div>
                  ) : (
                    <>
                      <table className="hidden md:table w-full text-left border-collapse">
                        <thead className="sticky top-0 bg-gray-50/90 backdrop-blur-sm z-10">
                          <tr className="border-b border-gray-100 text-xs uppercase text-gray-500 tracking-wider">
                            <th className="font-medium p-4">{t('warehouse.thName')}</th>
                            <th className="font-medium p-4">{t('warehouse.thUnit')}</th>
                            <th className="font-medium p-4">{t('warehouse.thStock')}</th>
                            <th className="font-medium p-4">{t('warehouse.thCostPrice')}</th>
                            <th className="font-medium p-4">{t('warehouse.thStatus')}</th>
                            <th className="font-medium p-4 text-right">{t('warehouse.thActions')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {filteredIngredients.map(item => (
                            <tr key={item.id} className="hover:bg-gray-50/50 transition-colors">
                              <td className="p-4">
                                <p className="font-medium text-gray-900">{item.name}</p>
                              </td>
                              <td className="p-4 text-sm text-gray-600">{item.unit}</td>
                              <td className="p-4 text-sm font-bold text-gray-900">{parseFloat(item.quantity).toFixed(3)}</td>
                              <td className="p-4 text-sm font-bold text-gray-900">₼{parseFloat(item.cost_price).toFixed(2)}</td>
                              <td className="p-4">
                                <div className={`flex items-center text-sm font-medium ${getStatusColor(item.quantity, item.min_quantity)}`}>
                                  {getStatusIcon(item.quantity, item.min_quantity)}
                                  <span className="ml-2">{getStatusText(item.quantity, item.min_quantity)}</span>
                                </div>
                              </td>
                              <td className="p-4 text-right">
                                <div className="relative inline-block">
                                  <button
                                    onClick={(e) => { e.stopPropagation(); setOpenMenuId(openMenuId === item.id ? null : item.id); }}
                                    className="text-gray-400 hover:text-merkez-green transition-colors p-1.5 rounded-md hover:bg-green-50"
                                  >
                                    <MoreVertical className="w-5 h-5" />
                                  </button>

                                  {openMenuId === item.id && (
                                    <div className="absolute right-0 top-9 z-30 bg-white border border-gray-100 rounded-lg shadow-xl w-56 py-1.5 animate-in fade-in zoom-in-95">
                                      <button
                                        onClick={() => handleEditIngredient(item)}
                                        className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 transition-colors font-medium whitespace-nowrap"
                                      >
                                        <Pencil className="w-4 h-4 text-merkez-green" />
                                        {t('warehouse.editIngredient')}
                                      </button>
                                      <div className="mx-3 my-1 border-t border-gray-100" />
                                      <button
                                        onClick={() => requestDeleteIngredient(item.id)}
                                        className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-red-500 hover:bg-red-50 transition-colors font-medium whitespace-nowrap"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                        {t('warehouse.deleteIngredient')}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      {/* Mobile Ingredients Cards Grid */}
                      <div className="md:hidden divide-y divide-gray-100 overflow-y-auto flex-1">
                        {filteredIngredients.map(item => (
                          <div key={item.id} className="p-4 flex flex-col gap-2.5">
                            <div className="flex justify-between items-start">
                              <div>
                                <p className="font-bold text-gray-900 text-sm">{item.name}</p>
                                <span className="text-[10px] text-gray-500 mt-1 block">
                                  Ölçü vahidi: <strong className="text-gray-700">{item.unit || '—'}</strong>
                                </span>
                              </div>

                              <div className="relative">
                                <button
                                  onClick={(e) => { e.stopPropagation(); setOpenMenuId(openMenuId === item.id ? null : item.id); }}
                                  className="text-gray-400 hover:text-merkez-blue transition-colors p-1"
                                >
                                  <MoreVertical className="w-5 h-5" />
                                </button>
                                {openMenuId === item.id && (
                                  <div className="absolute right-0 top-7 z-30 bg-white border border-gray-100 rounded-lg shadow-xl w-44 py-1.5 animate-in fade-in zoom-in-95">
                                    <button
                                      onClick={() => handleEditIngredient(item)}
                                      className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-gray-700 hover:bg-gray-50 transition-colors font-semibold animate-in fade-in zoom-in-95"
                                    >
                                      <Pencil className="w-3.5 h-3.5 text-merkez-green" />
                                      {t('warehouse.editIngredient') || 'Düzəliş et'}
                                    </button>
                                    <div className="mx-3 my-1 border-t border-gray-100" />
                                    <button
                                      onClick={() => requestDeleteIngredient(item.id)}
                                      className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-red-500 hover:bg-red-50 transition-colors font-semibold"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      {t('warehouse.deleteIngredient') || 'Sil'}
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className={`flex items-center text-[10px] font-bold ${getStatusColor(item.quantity, item.min_quantity)}`}>
                              {getStatusIcon(item.quantity, item.min_quantity)}
                              <span className="ml-1">{getStatusText(item.quantity, item.min_quantity)}</span>
                            </div>

                            <div className="flex justify-between items-center bg-gray-50/50 p-2.5 rounded-lg border border-gray-100/50 mt-1">
                              <div>
                                <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest block leading-none mb-1">{t('warehouse.thCostPrice') || 'Mayə Dəyəri'}</span>
                                <span className="text-xs font-bold text-gray-900">₼{parseFloat(item.cost_price || 0).toFixed(2)}</span>
                              </div>
                              <div className="text-right">
                                <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest block leading-none mb-1">{t('warehouse.thStock') || 'Stok'}</span>
                                <span className="text-xs font-black text-gray-900">{parseFloat(item.quantity || 0).toFixed(3)} {item.unit || ''}</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )
                )}
              </div>

              {/* Fixed Non-Scrolling Pagination Bar at the bottom of the card */}
              {activeTab === 'finished' && !loading && !loadingProducts && !isSearchingServer && filteredProducts.length > 0 && (
                <div className="px-4 py-1.5 bg-white border-t border-gray-100 flex flex-col sm:flex-row items-center justify-between gap-2 shrink-0 z-20 shadow-sm">
                  <div className="flex items-center gap-3 text-xs text-gray-500 font-medium">
                    <span>
                      {i18n.language === 'az' ? 'Göstərilir:' : 'Показано:'}{' '}
                      <strong className="text-gray-900 font-bold">
                        {pageSize === 'all' ? `1 - ${filteredProducts.length}` : `${Math.min((currentPage - 1) * pageSize + 1, filteredProducts.length)} - ${Math.min(currentPage * pageSize, filteredProducts.length)}`}
                      </strong>{' '}
                      / <strong className="text-gray-900 font-bold">{filteredProducts.length}</strong> {i18n.language === 'az' ? 'məhsul' : 'товаров'}
                    </span>
                    <div className="flex items-center gap-1.5 ml-2 border-l border-gray-200 pl-2.5">
                      <span className="text-[11px] text-gray-400">{i18n.language === 'az' ? 'Səhifədə:' : 'На странице:'}</span>
                      <div className="w-[80px]">
                        <Dropdown
                          value={String(pageSize)}
                          onChange={(val) => {
                            setPageSize(val === 'all' ? 'all' : Number(val));
                            setCurrentPage(1);
                          }}
                          position="top"
                          options={[
                            { value: '25', label: '25' },
                            { value: '50', label: '50' },
                            { value: '100', label: '100' },
                            { value: '200', label: '200' },
                            { value: 'all', label: i18n.language === 'az' ? 'Hamısı' : 'Все' }
                          ]}
                          buttonClassName="text-xs font-bold bg-gray-50 border border-gray-200 rounded-lg px-2 py-0.5 h-[26px] text-gray-700 hover:border-merkez-blue"
                        />
                      </div>
                    </div>
                  </div>

                  {pageSize !== 'all' && totalPages > 1 && (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setCurrentPage(1)}
                        disabled={currentPage === 1}
                        className="p-1 rounded-md border border-gray-200 text-gray-500 hover:bg-gray-50 hover:text-merkez-blue disabled:opacity-40 disabled:pointer-events-none transition-colors"
                        title={i18n.language === 'az' ? 'İlk səhifə' : 'Первая страница'}
                      >
                        <ChevronsLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                        disabled={currentPage === 1}
                        className="p-1 rounded-md border border-gray-200 text-gray-500 hover:bg-gray-50 hover:text-merkez-blue disabled:opacity-40 disabled:pointer-events-none transition-colors"
                        title={i18n.language === 'az' ? 'Əvvəlki' : 'Предыдущая'}
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>

                      <div className="flex items-center gap-1 px-1">
                        {(() => {
                          const pages = [];
                          const maxVisiblePages = 5;
                          let startPage = Math.max(1, currentPage - 2);
                          let endPage = Math.min(totalPages, startPage + maxVisiblePages - 1);
                          if (endPage - startPage < maxVisiblePages - 1) {
                            startPage = Math.max(1, endPage - maxVisiblePages + 1);
                          }

                          for (let p = startPage; p <= endPage; p++) {
                            pages.push(
                              <button
                                key={p}
                                onClick={() => setCurrentPage(p)}
                                className={`min-w-[26px] h-6 px-1.5 rounded-md text-xs font-bold transition-all ${currentPage === p
                                    ? 'bg-merkez-blue text-white shadow-sm shadow-blue-500/30'
                                    : 'border border-gray-200 text-gray-600 hover:bg-gray-50 hover:border-gray-300'
                                  }`}
                              >
                                {p}
                              </button>
                            );
                          }
                          return pages;
                        })()}
                      </div>

                      <button
                        onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                        disabled={currentPage === totalPages}
                        className="p-1 rounded-md border border-gray-200 text-gray-500 hover:bg-gray-50 hover:text-merkez-blue disabled:opacity-40 disabled:pointer-events-none transition-colors"
                        title={i18n.language === 'az' ? 'Növbəti' : 'Следующая'}
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setCurrentPage(totalPages)}
                        disabled={currentPage === totalPages}
                        className="p-1 rounded-md border border-gray-200 text-gray-500 hover:bg-gray-50 hover:text-merkez-blue disabled:opacity-40 disabled:pointer-events-none transition-colors"
                        title={i18n.language === 'az' ? 'Son səhifə' : 'Последняя страница'}
                      >
                        <ChevronsRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <AddSupplierModal
        isOpen={showAddSupplier}
        onClose={() => setShowAddSupplier(false)}
        onSupplierAdded={fetchAll}
      />

      {editingSupplier && (
        <EditSupplierModal
          isOpen={!!editingSupplier}
          onClose={() => setEditingSupplier(null)}
          supplier={editingSupplier}
          onSupplierUpdated={fetchAll}
        />
      )}

      <ModalPortal>
        <ReceiveStockModal
          isOpen={showReceiveStock}
          onClose={() => setShowReceiveStock(false)}
          products={activeTab === 'finished' ? products : ingredients}
          suppliers={suppliers}
          categories={categories}
          onStockReceived={fetchAll}
          type={activeTab === 'finished' ? 'product' : 'ingredient'}
          warehouseId={currentWarehouseId}
        />
      </ModalPortal>

      <ModalPortal>
        <DispatchStockModal
          isOpen={showDispatchStock}
          onClose={() => setShowDispatchStock(false)}
          products={activeTab === 'finished' ? products : ingredients}
          categories={categories}
          onStockDispatched={fetchAll}
          type={activeTab === 'finished' ? 'product' : 'ingredient'}
          warehouseId={currentWarehouseId}
        />
      </ModalPortal>

      <ModalPortal>
        <TransferStockModal
          isOpen={showTransferStock}
          onClose={() => setShowTransferStock(false)}
          products={activeTab === 'finished' ? products : ingredients}
          warehouses={warehouses}
          onStockTransferred={fetchAll}
          type={activeTab === 'finished' ? 'product' : 'ingredient'}
        />
      </ModalPortal>

      <ModalPortal>
        <SellProductModal
          isOpen={showSellProduct}
          onClose={() => setShowSellProduct(false)}
          onSaleComplete={() => {
            loadedHistoryKeyRef.current = null;
            fetchProducts(currentWarehouseId);
            setSelectedItems([]);
          }}
          warehouseId={currentWarehouseId}
          activeRepairsMap={activeRepairsMap}
          initialProducts={selectedProductsList}
          products={products}
          categories={categories}
        />
      </ModalPortal>

      <RentProductModal
        isOpen={showRentProduct}
        onClose={() => setShowRentProduct(false)}
        warehouseId={currentWarehouseId}
        selectedProducts={selectedProductsList}
        onSuccess={() => {
          loadedHistoryKeyRef.current = null;
          fetchProducts(currentWarehouseId);
          setSelectedItems([]);
          setShowRentProduct(false);
        }}
      />

      <CashboxExpensesModal
        isOpen={showCashboxModal}
        onClose={() => setShowCashboxModal(false)}
        warehouseId={currentWarehouseId}
        warehouseName={warehouses.find(w => w.id === currentWarehouseId)?.name || 'Əsas Mağaza'}
      />

      <CreditCalculatorModal
        isOpen={showCreditCalculator}
        onClose={() => setShowCreditCalculator(false)}
      />
      {confirmDelete && (
        <ModalPortal>
          <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm z-[9999] flex items-center justify-center p-4" onClick={() => setConfirmDelete(null)}>
            <div className="bg-white rounded-lg shadow-xl w-full max-w-sm overflow-hidden p-6 animate-in fade-in zoom-in-95" onClick={e => e.stopPropagation()}>
              <div className="p-8 flex flex-col items-center text-center">
                <div className="w-20 h-20 rounded-full bg-red-50 flex items-center justify-center mb-6">
                  <Trash2 className="w-10 h-10 text-red-500" />
                </div>
                <h3 className="text-2xl font-black text-gray-900 mb-2">
                  {confirmDelete.type === 'bulk'
                    ? (i18n.language === 'az' ? 'Seçilənləri silmək?' : 'Удалить выбранные?')
                    : t('warehouse.deleteProduct')}
                </h3>
                <p className="text-gray-500 font-medium mb-8">
                  {confirmDelete.type === 'bulk'
                    ? (i18n.language === 'az' ? `${selectedItems.length} məhsul arxivə göndəriləcək. Bu əməliyyat geri qaytarıla bilməz.` : `${selectedItems.length} товаров будут отправлены в архив. Это действие нельзя отменить.`)
                    : t('warehouse.confirmDeleteProduct')}
                </p>

                <div className="flex gap-4 w-full">
                  <button
                    onClick={() => setConfirmDelete(null)}
                    className="flex-1 py-4 bg-gray-50 text-gray-500 rounded-lg font-black hover:bg-gray-100 transition-all"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    onClick={confirmDelete.type === 'bulk' ? handleBulkDelete : executeDelete}
                    className="flex-1 py-4 bg-red-500 text-white rounded-lg font-black shadow-lg shadow-red-500/20 hover:bg-red-600 transition-all"
                  >
                    {t('common.delete')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      <ConfirmModal
        isOpen={!!receiptToDelete}
        onClose={() => setReceiptToDelete(null)}
        onConfirm={confirmDeleteReceipt}
        title={i18n.language === 'az' ? 'Qəbul yazısını sil' : 'Удалить запись приёмки'}
        message={i18n.language === 'az' ? 'Bu qəbul yazısını silmək və stok miqdarını geri qaytarmaq istədiyinizdən əminsiniz?' : 'Вы уверены, что хотите удалить эту запись приёмки и вернуть количество товара на складе?'}
        confirmText={i18n.language === 'az' ? 'Sil' : 'Удалить'}
        cancelText={i18n.language === 'az' ? 'Ləğv et' : 'Отмена'}
        isDanger={true}
      />

      <ConfirmModal
        isOpen={!!dispatchToDelete}
        onClose={() => setDispatchToDelete(null)}
        onConfirm={confirmDeleteDispatch}
        title={
          dispatchToDelete?.reason === 'sale'
            ? (i18n.language === 'az' ? 'Satış yazısını sil' : i18n.language === 'ru' ? 'Удалить запись продажи' : 'Delete Sale Record')
            : (i18n.language === 'az' ? 'Silinmə yazısını sil' : i18n.language === 'ru' ? 'Удалить запись списания' : 'Delete Dispatch Record')
        }
        message={
          dispatchToDelete?._groupDispatches?.length > 1
            ? (i18n.language === 'az'
              ? `Bu çeki (${dispatchToDelete._groupDispatches.length} məhsul) tam silmək və bütün məhsulların sayını anbara geri qaytarmaq istədiyinizdən əminsiniz?`
              : `Вы уверены, что хотите полностью удалить этот чек (${dispatchToDelete._groupDispatches.length} поз.) и вернуть товары на склад?`)
            : dispatchToDelete?.reason === 'sale'
            ? (i18n.language === 'az'
              ? 'Bu satış yazısını silmək və məhsulun sayını anbara geri qaytarmaq istədiyinizdən əminsiniz?'
              : i18n.language === 'ru'
                ? 'Вы уверены, что хотите удалить эту запись продажи и вернуть количество товара на склад?'
                : 'Are you sure you want to delete this sale record and restore product quantity to warehouse?')
            : (i18n.language === 'az'
              ? 'Bu silinmə yazısını silmək və məhsulun sayını anbara geri qaytarmaq istədiyinizdən əminsiniz?'
              : i18n.language === 'ru'
                ? 'Вы уверены, что хотите удалить эту запись списания и вернуть количество товара на склад?'
                : 'Are you sure you want to delete this dispatch record and restore product quantity to warehouse?')
        }
        confirmText={i18n.language === 'az' ? 'Sil' : i18n.language === 'ru' ? 'Удалить' : 'Delete'}
        cancelText={i18n.language === 'az' ? 'Ləğv et' : i18n.language === 'ru' ? 'Отмена' : 'Cancel'}
        isDanger={true}
      />

      <SaleDetailModal
        isOpen={!!selectedSaleDetail}
        onClose={() => setSelectedSaleDetail(null)}
        sale={selectedSaleDetail}
        warehouseName={warehouses.find(w => w.id === (selectedSaleDetail?.warehouse_id || currentWarehouseId))?.name}
        categoryName={categories.find(c => c.id === (selectedSaleDetail?.products?.category_id))?.name}
        onDelete={handleDeleteDispatch}
        canDelete={canDeleteHistory}
        canEditMeta={canEditSalePaymentAndChannel}
        customChannels={Array.isArray(profile?.custom_channels) ? profile.custom_channels : []}
        currentStaff={currentStaff}
        onOpenReturnModal={(sale) => setSaleToReturn(sale)}
        onUpdateSale={(updated) => {
          if (updated) setSelectedSaleDetail(updated);
          fetchDispatches();
        }}
      />

      <ProductReturnModal
        isOpen={!!saleToReturn}
        onClose={() => setSaleToReturn(null)}
        sale={saleToReturn}
        warehouseId={currentWarehouseId}
        currentStaff={currentStaff}
        availableProducts={products}
        onReturnComplete={() => {
          fetchDispatches();
          fetchProducts();
          fetchReceipts();
          fetchAll();
        }}
      />

      {showDailySalesReportModal && canViewDailyZReport && (
        <DailySalesReportModal
          isOpen={showDailySalesReportModal}
          onClose={() => setShowDailySalesReportModal(false)}
          warehouseId={currentWarehouseId}
          warehouseName={warehouses.find(w => w.id === currentWarehouseId)?.name}
          warehouseAddress={warehouses.find(w => w.id === currentWarehouseId)?.address}
        />
      )}

      <WarehouseTour
        isOpen={showTour}
        onClose={() => setShowTour(false)}
      />

      {printingItems && (
        <ProductStickerTemplate 
          items={printingItems} 
          defaultStoreName={warehouses.find(w => w.id === currentWarehouseId)?.name || 'MƏRKƏZ'}
          onPrintComplete={() => setPrintingItems(null)} 
        />
      )}

      <CameraScannerModal
        isOpen={showCameraScanner}
        onClose={() => setShowCameraScanner(false)}
        onScan={(scannedBarcode) => {
          setSearchTerm(scannedBarcode);
          const matchedProduct = (products || []).find(p =>
            p.barcode === scannedBarcode || (p.barcode && p.barcode.toLowerCase() === scannedBarcode.toLowerCase())
          );
          if (matchedProduct) {
            setSupplierFilter('all');
            setSelectedCategory(null);
            setStatusFilter('all');
            playBeep(true);
            toast.success(`${matchedProduct.name} (${matchedProduct.barcode})`);
          } else {
            playBeep(false);
            toast.error(i18n.language === 'az' ? 'Məhsul tapılmadı' : 'Товар не найден');
          }
        }}
        title={i18n.language === 'az' ? 'Məhsul Ştrixkodunu Skan Et' : 'Сканировать штрихкод товара'}
      />

      {showBulkCategoryModal && (
        <ModalPortal>
          <div className="fixed inset-0 bg-gray-900/60 backdrop-blur-sm z-[10000] flex items-center justify-center p-4" onClick={() => setShowBulkCategoryModal(false)}>
            <div className="bg-white rounded-[2.5rem] w-full max-w-md relative z-10 p-8 shadow-2xl animate-in zoom-in-95" onClick={e => e.stopPropagation()}>
              <button
                onClick={() => setShowBulkCategoryModal(false)}
                className="absolute top-6 right-6 w-10 h-10 bg-gray-50 text-gray-500 rounded-full flex items-center justify-center hover:bg-gray-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="flex flex-col items-center text-center">
                <div className="w-16 h-16 bg-blue-50 text-merkez-blue rounded-2xl flex items-center justify-center mb-6">
                  <FolderTree className="w-8 h-8" />
                </div>
                <h2 className="text-2xl font-black text-gray-900 mb-2">
                  {i18n.language === 'az' ? 'Kateqoriya Təyin Et' : 'Назначить категорию'}
                </h2>
                <p className="text-gray-500 text-sm mb-6">
                  {i18n.language === 'az'
                    ? `Seçilmiş ${selectedItems.length} məhsul üçün kateqoriya seçin:`
                    : `Выберите категорию для ${selectedItems.length} выбранных товаров:`}
                </p>

                <div className="w-full mb-8 text-left">
                  <Dropdown
                    value={bulkSelectedCategoryId}
                    onChange={val => setBulkSelectedCategoryId(val)}
                    searchable
                    options={[
                      { value: '', label: i18n.language === 'az' ? '— Kateqoriya seçin —' : '— Выберите категорию —' },
                      ...hierarchicalCategoryOptions
                    ]}
                    buttonClassName="rounded-xl px-4 py-3 text-sm w-full font-bold"
                  />
                </div>

                <div className="flex gap-3 w-full">
                  <button
                    onClick={() => setShowBulkCategoryModal(false)}
                    className="flex-1 px-6 py-4 bg-gray-50 text-gray-600 rounded-2xl text-sm font-bold hover:bg-gray-100 transition-all"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    onClick={() => handleBulkCategoryAssign(bulkSelectedCategoryId)}
                    className="flex-1 px-6 py-4 bg-merkez-blue text-white rounded-2xl text-sm font-bold shadow-lg shadow-blue-600/20 hover:bg-blue-600 transition-all"
                  >
                    {t('common.save') || 'Yadda saxla'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {showBulkSupplierModal && (
        <ModalPortal>
          <div className="fixed inset-0 bg-gray-900/60 backdrop-blur-sm z-[10000] flex items-center justify-center p-4" onClick={() => setShowBulkSupplierModal(false)}>
            <div className="bg-white rounded-[2.5rem] w-full max-w-md relative z-10 p-8 shadow-2xl animate-in zoom-in-95" onClick={e => e.stopPropagation()}>
              <button
                onClick={() => setShowBulkSupplierModal(false)}
                className="absolute top-6 right-6 w-10 h-10 bg-gray-50 text-gray-500 rounded-full flex items-center justify-center hover:bg-gray-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="flex flex-col items-center text-center">
                <div className="w-16 h-16 bg-purple-50 text-purple-600 rounded-2xl flex items-center justify-center mb-6">
                  <Truck className="w-8 h-8" />
                </div>
                <h2 className="text-2xl font-black text-gray-900 mb-2">
                  {i18n.language === 'az' ? 'Tədarükçü Təyin Et' : i18n.language === 'ru' ? 'Назначить поставщика' : 'Assign Supplier'}
                </h2>
                <p className="text-gray-500 text-sm mb-6">
                  {i18n.language === 'az'
                    ? `Seçilmiş ${selectedItems.length} məhsul üçün tədarükçü seçin:`
                    : i18n.language === 'ru'
                      ? `Выберите поставщика для ${selectedItems.length} выбранных товаров:`
                      : `Select supplier for ${selectedItems.length} selected products:`}
                </p>

                <div className="w-full mb-8 text-left">
                  <Dropdown
                    value={bulkSelectedSupplierId}
                    onChange={val => setBulkSelectedSupplierId(val)}
                    searchable
                    searchPlaceholder={i18n.language === 'az' ? 'Tədarükçü axtar...' : 'Поиск поставщика...'}
                    options={[
                      { value: '', label: i18n.language === 'az' ? '— Tədarükçü seçin (yoxdur) —' : '— Выберите поставщика (нет) —' },
                      ...suppliers.map(s => ({
                        value: s.id,
                        label: s.name || s.company_name
                      }))
                    ]}
                    buttonClassName="rounded-xl px-4 py-3 text-sm w-full font-bold"
                  />
                </div>

                <div className="flex gap-3 w-full">
                  <button
                    onClick={() => setShowBulkSupplierModal(false)}
                    className="flex-1 px-6 py-4 bg-gray-50 text-gray-600 rounded-2xl text-sm font-bold hover:bg-gray-100 transition-all"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    onClick={() => handleBulkSupplierAssign(bulkSelectedSupplierId)}
                    className="flex-1 px-6 py-4 bg-purple-600 text-white rounded-2xl text-sm font-bold shadow-lg shadow-purple-600/20 hover:bg-purple-700 transition-all"
                  >
                    {t('common.save') || 'Yadda saxla'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {showBulkPriceModal && (
        <ModalPortal>
          <div className="fixed inset-0 bg-gray-900/60 backdrop-blur-sm z-[10000] flex items-center justify-center p-4" onClick={() => setShowBulkPriceModal(false)}>
            <div className="bg-white rounded-[2.5rem] w-full max-w-lg relative z-10 p-8 shadow-2xl animate-in zoom-in-95" onClick={e => e.stopPropagation()}>
              <button
                onClick={() => setShowBulkPriceModal(false)}
                className="absolute top-6 right-6 w-10 h-10 bg-gray-50 text-gray-500 rounded-full flex items-center justify-center hover:bg-gray-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="flex flex-col items-center text-center">
                <div className="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center mb-4">
                  <DollarSign className="w-8 h-8" />
                </div>
                <h2 className="text-2xl font-black text-gray-900 mb-1">
                  {i18n.language === 'az' ? 'Qiymətləri Kütləvi Dəyiş' : i18n.language === 'ru' ? 'Массовое изменение цен' : 'Bulk Price Update'}
                </h2>
                <p className="text-gray-500 text-xs mb-6">
                  {i18n.language === 'az'
                    ? `Seçilmiş ${selectedItems.length} məhsul üçün qiymət tənzimləməsi:`
                    : i18n.language === 'ru'
                      ? `Настройка цен для ${selectedItems.length} выбранных товаров:`
                      : `Adjust prices for ${selectedItems.length} selected products:`}
                </p>

                {/* Mode tabs */}
                <div className="w-full bg-gray-100 p-1 rounded-2xl flex items-center gap-1 mb-6">
                  <button
                    type="button"
                    onClick={() => setBulkPriceTab('exact')}
                    className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-all ${bulkPriceTab === 'exact'
                        ? 'bg-white text-gray-900 shadow-sm'
                        : 'text-gray-500 hover:text-gray-800'
                      }`}
                  >
                    {i18n.language === 'az' ? 'Dəqiq Qiymət' : i18n.language === 'ru' ? 'Точная цена' : 'Exact Price'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBulkPriceTab('relative')}
                    className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-all ${bulkPriceTab === 'relative'
                        ? 'bg-white text-gray-900 shadow-sm'
                        : 'text-gray-500 hover:text-gray-800'
                      }`}
                  >
                    {i18n.language === 'az' ? 'Faiz / Məbləğlə' : i18n.language === 'ru' ? 'На % или сумму' : 'By % or Amount'}
                  </button>
                </div>

                {bulkPriceTab === 'exact' ? (
                  <div className="w-full flex flex-col gap-4 text-left mb-6">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1.5">
                        {i18n.language === 'az' ? 'Satış qiyməti' : i18n.language === 'ru' ? 'Цена продажи' : 'Selling Price'} (₼)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 font-bold text-sm">₼</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={bulkExactPrices.price}
                          onChange={e => setBulkExactPrices(prev => ({ ...prev, price: e.target.value }))}
                          placeholder={i18n.language === 'az' ? 'Dəyişməmək üçün boş qoyun' : 'Оставьте пустым, чтобы не менять'}
                          className="w-full pl-8 pr-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-900 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/10 transition-all outline-none"
                        />
                      </div>
                    </div>

                    {canSeeCostAndFactoryPrices && (
                      <>
                        <div>
                          <label className="block text-xs font-bold text-gray-700 mb-1.5">
                            {i18n.language === 'az' ? 'Maya / Alış qiyməti' : i18n.language === 'ru' ? 'Себестоимость / Закупка' : 'Cost Price'} (₼)
                          </label>
                          <div className="relative">
                            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 font-bold text-sm">₼</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={bulkExactPrices.purchase_price}
                              onChange={e => setBulkExactPrices(prev => ({ ...prev, purchase_price: e.target.value }))}
                              placeholder={i18n.language === 'az' ? 'Dəyişməmək üçün boş qoyun' : 'Оставьте пустым, чтобы не менять'}
                              className="w-full pl-8 pr-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-900 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/10 transition-all outline-none"
                            />
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <label className="block text-xs font-bold text-gray-700">
                              {i18n.language === 'az' ? 'Zavod qiyməti və Valyuta' : i18n.language === 'ru' ? 'Заводская цена и Валюта' : 'Factory Price & Currency'}
                            </label>
                            {bulkExactPrices.currency && (
                              <button
                                type="button"
                                onClick={() => setBulkExactPrices(prev => ({ ...prev, currency: '' }))}
                                className="text-[10px] text-gray-400 hover:text-red-500 font-bold transition-colors"
                              >
                                {i18n.language === 'az' ? 'Sıfırla' : 'Сбросить'}
                              </button>
                            )}
                          </div>

                          <div className="flex items-center rounded-xl bg-gray-50 border border-gray-200 focus-within:bg-white focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/10 transition-all overflow-hidden">
                            <Dropdown
                              value={bulkExactPrices.currency}
                              onChange={(val) => setBulkExactPrices(prev => ({ ...prev, currency: val }))}
                              menuWidth={160}
                              trigger={
                                <div className="flex items-center gap-1.5 px-3 py-3 bg-gray-100/90 hover:bg-gray-200/80 border-r border-gray-200 transition-colors select-none cursor-pointer">
                                  <span className="text-xs font-black text-gray-800">
                                    {bulkExactPrices.currency ? `${getCurrencySymbol(bulkExactPrices.currency)} ${bulkExactPrices.currency}` : (i18n.language === 'az' ? 'Valyuta' : 'Валюта')}
                                  </span>
                                  <ChevronDown className="w-3.5 h-3.5 text-gray-500" />
                                </div>
                              }
                              options={[
                                { value: '', label: i18n.language === 'az' ? 'Cari valyutanı saxla' : 'Оставить текущую' },
                                ...CURRENCY_OPTIONS.map((c) => ({
                                  value: c.code,
                                  label: `${c.symbol} ${c.code}`
                                }))
                              ]}
                            />
                            <input
                              type="text"
                              value={bulkExactPrices.factory_price}
                              onChange={e => setBulkExactPrices(prev => ({ ...prev, factory_price: e.target.value }))}
                              placeholder={
                                bulkExactPrices.currency
                                  ? (i18n.language === 'az' ? `Məbləğ (boş qalsa, yalnız valyuta ${bulkExactPrices.currency} olacaq)` : `Сумма (если пусто, сменится только валюта на ${bulkExactPrices.currency})`)
                                  : (i18n.language === 'az' ? 'Məbləğ və ya boş qoyun' : 'Сумма или оставьте пустым')
                              }
                              className="w-full px-3.5 py-3 bg-transparent text-sm font-bold text-gray-900 focus:outline-none"
                            />
                          </div>
                          <p className="text-[10px] text-gray-400 font-medium mt-1">
                            💡 {i18n.language === 'az'
                              ? 'Valyutanı seçib qiyməti boş qoysanız, bütün seçilmiş məhsulların mövcud zavod qiymətləri yeni valyutaya keçiriləcək.'
                              : 'Если выбрать валюту и оставить поле суммы пустым, для всех выбранных товаров текущие заводские цены переключатся на выбранную валюту.'}
                          </p>
                        </div>
                      </>
                    )}

                    <p className="text-[11px] text-gray-400 font-medium">
                      ℹ️ {i18n.language === 'az' ? 'Yalnız doldurulan qiymətlər dəyişdiriləcək.' : 'Будут изменены только заполненные поля.'}
                    </p>
                  </div>
                ) : (
                  <div className="w-full flex flex-col gap-4 text-left mb-6">
                    {canSeeCostAndFactoryPrices && (
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1.5">
                          {i18n.language === 'az' ? 'Hansı qiymət?' : i18n.language === 'ru' ? 'Какая цена?' : 'Target Price'}
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                          <button
                            type="button"
                            onClick={() => setBulkRelativeConfig(prev => ({ ...prev, target: 'price' }))}
                            className={`py-2 px-2 text-center rounded-xl text-xs font-bold border transition-all ${bulkRelativeConfig.target === 'price'
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                                : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
                              }`}
                          >
                            {i18n.language === 'az' ? 'Satış' : i18n.language === 'ru' ? 'Продажа' : 'Sale'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setBulkRelativeConfig(prev => ({ ...prev, target: 'purchase_price' }))}
                            className={`py-2 px-2 text-center rounded-xl text-xs font-bold border transition-all ${bulkRelativeConfig.target === 'purchase_price'
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                                : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
                              }`}
                          >
                            {i18n.language === 'az' ? 'Maya' : i18n.language === 'ru' ? 'Себестоимость' : 'Cost'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setBulkRelativeConfig(prev => ({ ...prev, target: 'both' }))}
                            className={`py-2 px-2 text-center rounded-xl text-xs font-bold border transition-all ${bulkRelativeConfig.target === 'both'
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                                : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
                              }`}
                          >
                            {i18n.language === 'az' ? 'Hər ikisi' : i18n.language === 'ru' ? 'Обе' : 'Both'}
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1.5">
                          {i18n.language === 'az' ? 'Əməliyyat' : i18n.language === 'ru' ? 'Действие' : 'Action'}
                        </label>
                        <div className="grid grid-cols-2 gap-1 bg-gray-100 p-1 rounded-xl">
                          <button
                            type="button"
                            onClick={() => setBulkRelativeConfig(prev => ({ ...prev, action: 'increase' }))}
                            className={`py-2 rounded-lg text-xs font-bold transition-all ${bulkRelativeConfig.action === 'increase'
                                ? 'bg-white text-emerald-700 shadow-sm'
                                : 'text-gray-500 hover:text-gray-800'
                              }`}
                          >
                            + {i18n.language === 'az' ? 'Artır' : i18n.language === 'ru' ? 'Увеличить' : 'Increase'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setBulkRelativeConfig(prev => ({ ...prev, action: 'decrease' }))}
                            className={`py-2 rounded-lg text-xs font-bold transition-all ${bulkRelativeConfig.action === 'decrease'
                                ? 'bg-white text-red-600 shadow-sm'
                                : 'text-gray-500 hover:text-gray-800'
                              }`}
                          >
                            - {i18n.language === 'az' ? 'Azalt' : i18n.language === 'ru' ? 'Уменьшить' : 'Decrease'}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1.5">
                          {i18n.language === 'az' ? 'Növ' : i18n.language === 'ru' ? 'Тип' : 'Type'}
                        </label>
                        <div className="grid grid-cols-2 gap-1 bg-gray-100 p-1 rounded-xl">
                          <button
                            type="button"
                            onClick={() => setBulkRelativeConfig(prev => ({ ...prev, type: 'percent' }))}
                            className={`py-2 rounded-lg text-xs font-bold transition-all ${bulkRelativeConfig.type === 'percent'
                                ? 'bg-white text-emerald-700 shadow-sm'
                                : 'text-gray-500 hover:text-gray-800'
                              }`}
                          >
                            % {i18n.language === 'az' ? 'Faiz' : i18n.language === 'ru' ? 'Процент' : 'Percent'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setBulkRelativeConfig(prev => ({ ...prev, type: 'amount' }))}
                            className={`py-2 rounded-lg text-xs font-bold transition-all ${bulkRelativeConfig.type === 'amount'
                                ? 'bg-white text-emerald-700 shadow-sm'
                                : 'text-gray-500 hover:text-gray-800'
                              }`}
                          >
                            ₼ {i18n.language === 'az' ? 'Məbləğ' : i18n.language === 'ru' ? 'Сумма' : 'Amount'}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1.5">
                        {i18n.language === 'az' ? 'Dəyər' : i18n.language === 'ru' ? 'Значение' : 'Value'} ({bulkRelativeConfig.type === 'percent' ? '%' : '₼'})
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={bulkRelativeConfig.value}
                        onChange={e => setBulkRelativeConfig(prev => ({ ...prev, value: e.target.value }))}
                        placeholder={bulkRelativeConfig.type === 'percent' ? 'Məs: 10 (%)' : 'Məs: 2.50 (₼)'}
                        className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-900 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/10 transition-all outline-none"
                      />
                    </div>

                    {/* Live Preview of first item */}
                    {(() => {
                      const sampleProduct = products.find(p => selectedItems.includes(p.id));
                      if (!sampleProduct || !bulkRelativeConfig.value) return null;
                      const val = parseFloat(bulkRelativeConfig.value);
                      if (isNaN(val) || val <= 0) return null;

                      const isPercent = bulkRelativeConfig.type === 'percent';
                      const isIncrease = bulkRelativeConfig.action === 'increase';
                      const curPrice = parseFloat(sampleProduct.price || 0);
                      const nextPrice = isPercent
                        ? (isIncrease ? curPrice * (1 + val / 100) : curPrice * (1 - val / 100))
                        : (isIncrease ? curPrice + val : curPrice - val);

                      return (
                        <div className="bg-emerald-50/80 border border-emerald-200/60 rounded-xl p-3 text-xs text-emerald-900 flex items-center justify-between shadow-sm">
                          <span className="font-semibold truncate max-w-[200px] text-emerald-950">
                            {sampleProduct.name}
                          </span>
                          <span className="font-bold flex items-center gap-1.5 shrink-0">
                            <span className="text-gray-400 line-through">₼{curPrice.toFixed(2)}</span>
                            <span>➔</span>
                            <span className="text-emerald-700 font-black">₼{Math.max(0, nextPrice).toFixed(2)}</span>
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                )}

                <div className="flex gap-3 w-full">
                  <button
                    onClick={() => setShowBulkPriceModal(false)}
                    className="flex-1 px-6 py-4 bg-gray-50 text-gray-600 rounded-2xl text-sm font-bold hover:bg-gray-100 transition-all"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    onClick={handleBulkPriceUpdate}
                    className="flex-1 px-6 py-4 bg-emerald-600 text-white rounded-2xl text-sm font-bold shadow-lg shadow-emerald-600/20 hover:bg-emerald-700 transition-all"
                  >
                    {t('common.save') || 'Yadda saxla'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {showBulkRenameModal && (
        <BulkRenameModal
          isOpen={showBulkRenameModal}
          onClose={() => setShowBulkRenameModal(false)}
          selectedProducts={products.filter(p => selectedItems.includes(p.id))}
          onSuccess={(updatedMap) => {
            setProducts(prev => prev.map(p => updatedMap[p.id] ? { ...p, name: updatedMap[p.id] } : p));
            setServerSearchResults(prev => prev.map(p => updatedMap[p.id] ? { ...p, name: updatedMap[p.id] } : p));
            setSelectedItems([]);
            fetchProducts();
          }}
        />
      )}

      {/* FLOATING BOTTOM ACTION BAR FOR SELECTED PRODUCTS (İcarəyə Ver & Məhsul Sat) - DRAGGABLE */}
      {selectedItems.length > 0 && activeTab === 'finished' && (canSellProducts || canViewRepairsAndRentals) && (
        <div
          ref={floatingBarRef}
          onPointerDown={handlePointerDownFloatingBar}
          style={floatingBarPos ? {
            position: 'fixed',
            left: `${floatingBarPos.x}px`,
            top: `${floatingBarPos.y}px`,
            bottom: 'auto',
            right: 'auto',
            touchAction: 'none',
            userSelect: 'none'
          } : {
            touchAction: 'none',
            userSelect: 'none'
          }}
          className={`fixed bottom-12 sm:bottom-16 right-6 md:right-[75px] z-[60] bg-slate-900/95 text-white backdrop-blur-md pl-2.5 pr-4 py-2.5 rounded-2xl shadow-2xl border border-slate-700/80 flex items-center gap-2.5 cursor-grab active:cursor-grabbing select-none ${floatingBarPos ? '' : 'animate-in slide-in-from-bottom-5 duration-200'}`}
        >
          {/* Drag Handle */}
          <div 
            className="flex items-center text-slate-500 hover:text-slate-300 transition-colors p-1 cursor-grab active:cursor-grabbing shrink-0"
            title={i18n.language === 'az' ? 'İstənilən yerə sürükləyə bilərsiniz' : i18n.language === 'ru' ? 'Перетащите в любое место на экране' : 'Drag to move anywhere'}
          >
            <GripVertical className="w-4 h-4" />
          </div>

          <div className="flex items-center gap-2 pr-3 border-r border-slate-700 text-xs font-semibold text-slate-300 cursor-grab active:cursor-grabbing">
            <span className="w-6 h-6 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30 flex items-center justify-center font-bold text-xs">
              {selectedItems.length}
            </span>
            <span>
              {i18n.language === 'az' ? 'məhsul seçildi' : i18n.language === 'ru' ? 'товаров выбрано' : 'items selected'}
            </span>
          </div>

          {/* İcarəyə Ver */}
          {canViewRepairsAndRentals && (
            <button
              type="button"
              onClick={() => {
                if (isDraggingBarRef.current) return;
                setShowRentProduct(true);
              }}
              className="bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 shadow-lg shadow-indigo-600/30 active:scale-95 transition-all uppercase tracking-wide cursor-pointer select-none"
            >
              <KeyRound className="w-4 h-4 shrink-0" />
              <span>{i18n.language === 'az' ? 'İcarəyə Ver' : i18n.language === 'ru' ? 'В аренду' : 'Rent'}</span>
              <span className="bg-white/20 text-white text-[10px] px-1.5 py-0.5 rounded-full font-black">
                {selectedItems.length}
              </span>
            </button>
          )}

          {/* Məhsul Sat */}
          {canSellProducts && (
            <button
              type="button"
              onClick={() => {
                if (isDraggingBarRef.current) return;
                setShowSellProduct(true);
              }}
              className="btn-gradient-primary text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 shadow-lg shadow-emerald-600/30 active:scale-95 transition-all uppercase tracking-wide cursor-pointer select-none"
            >
              <DollarSign className="w-4 h-4 shrink-0" />
              <span>{i18n.language === 'az' ? 'Məhsul Sat' : i18n.language === 'ru' ? 'Продать товар' : 'Sell Product'}</span>
              <span className="bg-white/20 text-white text-[10px] px-1.5 py-0.5 rounded-full font-black">
                {selectedItems.length}
              </span>
            </button>
          )}

          {/* Deselect / Cancel */}
          <button
            type="button"
            onClick={() => {
              if (isDraggingBarRef.current) return;
              setSelectedItems([]);
            }}
            className="w-7 h-7 rounded-xl bg-red-500 hover:bg-red-600 active:scale-90 text-white flex items-center justify-center transition-all shadow-md shadow-red-500/30 ml-1 shrink-0 cursor-pointer select-none"
            title={i18n.language === 'az' ? 'Seçimi ləğv et' : 'Снять выделение'}
          >
            <X className="w-4 h-4 stroke-[2.5]" />
          </button>
        </div>
      )}

    </div>
  );
};

export default WarehouseModule;
