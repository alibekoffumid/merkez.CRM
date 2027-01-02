import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Minus, Plus, Save, Package, User, Calendar, AlertCircle, Loader2, Trash2, ShoppingCart, Search, CreditCard, DollarSign, Camera, PlusCircle, Tag, CheckCircle2, Printer, Receipt, Gift } from 'lucide-react'; 
import { supabase } from '../../supabaseClient';
import ModalPortal from '../../components/Common/ModalPortal';
import { useUser } from '../../core/UserContext';
import { toast } from 'react-hot-toast';
import Dropdown from '../../components/Common/Dropdown';
import DatePicker from '../../components/Common/DatePicker';
import QuickAddCustomerModal from './QuickAddCustomerModal';
import AnimatedNumber from '../../components/Common/AnimatedNumber';
import CameraScannerModal from '../../components/Common/CameraScannerModal';
import { formatCategoriesHierarchically } from './categoryUtils';
import { printThermalReceipt57mm } from './thermalReceiptService';
import {
  createWarehousePrintJob,
  isCentralWarehouseName,
  resolveWarehouseAutoSend,
} from '../../services/printJobService';
import { dedupeRowsById } from '../../services/warehouseLocalBackup';
import { adjustProductStockAtomic } from '../../services/stockService';
import { accrueProductBonuses } from '../../services/bonusService';
import { BANK_RATES, BANK_LIST, MARKUP_RATES, getMergedBankList } from './paymentCalculators';

const getTodayLocalDate = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const SellProductModal = ({
  isOpen,
  onClose,
  onSaleComplete,
  warehouseId,
  activeRepairsMap = {},
  initialProducts = [],
  products: propProducts = [],
  categories: propCategories = []
}) => {
  const { t, i18n } = useTranslation();
  const { profile, currentStaff } = useUser();
  const [loading, setLoading] = useState(false);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [barcodeMode, setBarcodeMode] = useState(() => {
    try {
      return localStorage.getItem('crm_scanner_mode') !== 'false';
    } catch (e) {
      return true;
    }
  });
  const [barcodeBuffer, setBarcodeBuffer] = useState('');
  const barcodeInputRef = useRef(null);
  const [showCameraScanner, setShowCameraScanner] = useState(false);

  // Sale metadata - use local date instead of UTC to prevent off-by-one day bug past midnight
  const [saleDate, setSaleDate] = useState(getTodayLocalDate);
  const [selectedCustomerId, setSelectedCustomerId] = useState(''); // Empty string = Walk-in guest
  const [paymentMethod, setPaymentMethod] = useState('cash'); // 'cash' | 'card' | 'terminal' | 'credit' | 'split' | 'birmarket'
  const [advanceAmount, setAdvanceAmount] = useState('');
  const [advanceRecipient, setAdvanceRecipient] = useState('');
  const [staffAndMasters, setStaffAndMasters] = useState([]);
  const [notes, setNotes] = useState('');
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [installmentMonths, setInstallmentMonths] = useState(12);
  const [basePriceInput, setBasePriceInput] = useState(0);
  const [extraMarkup, setExtraMarkup] = useState(0);
  const [selectedBank, setSelectedBank] = useState('Birkart');
  const [bankSettings, setBankSettings] = useState([]);
  const [activeTariff, setActiveTariff] = useState(null);
  const [birmarketCategory, setBirmarketCategory] = useState('Alətlər'); // 'Alətlər' | 'Aksesuarlar'
  const [birmarketNoCommission, setBirmarketNoCommission] = useState(false);
  const [salesChannel, setSalesChannel] = useState('Mağaza');
  const [completedSaleReceipt, setCompletedSaleReceipt] = useState(null);
  const [currentWarehouseName, setCurrentWarehouseName] = useState('Əsas Anbar / Mağaza');

  // Downpayment for Credit
  const [downpaymentAmount, setDownpaymentAmount] = useState('');
  const [downpaymentMethod, setDownpaymentMethod] = useState('cash'); // 'cash' | 'card' | 'terminal'

  // Split payment state
  const [splitCash, setSplitCash] = useState('');
  const [splitCard, setSplitCard] = useState('');
  const [splitTerminal, setSplitTerminal] = useState('');
  const [splitCredit, setSplitCredit] = useState('');
  const [splitCreditBank, setSplitCreditBank] = useState('Birkart');
  const [splitCreditMonths, setSplitCreditMonths] = useState(12);

  // Zero-interest toggles per bank (e.g. { 'Birkart': true, 'Tamkart': false })
  const [zeroInterestBanks, setZeroInterestBanks] = useState(() => {
    try {
      const saved = localStorage.getItem('crm_zero_interest_banks');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });

  const toggleZeroInterest = (bankName) => {
    setZeroInterestBanks(prev => {
      const next = { ...prev, [bankName]: !prev[bankName] };
      try {
        localStorage.setItem('crm_zero_interest_banks', JSON.stringify(next));
      } catch (e) {}
      return next;
    });
  };

  const isZeroInterest = paymentMethod === 'credit' && Boolean(zeroInterestBanks[selectedBank]);
  const isSplitZeroInterest = paymentMethod === 'split' && Boolean(zeroInterestBanks[splitCreditBank]);

  const [warehouseAutoSend, setWarehouseAutoSend] = useState(true);

  useEffect(() => {
    if (!warehouseId) return;
    const fetchWh = async () => {
      try {
        const [{ data }, profRes] = await Promise.all([
          supabase.from('warehouses').select('*').eq('id', warehouseId).maybeSingle(),
          profile?.id
            ? supabase.from('profiles').select('role_permissions').eq('id', profile.id).maybeSingle()
            : Promise.resolve({ data: null }),
        ]);
        if (data?.name) setCurrentWarehouseName(data.name);
        const rolePerms = profRes?.data?.role_permissions || profile?.role_permissions || null;
        const autoSend = resolveWarehouseAutoSend(data || { id: warehouseId }, rolePerms, warehouseId);
        setWarehouseAutoSend(autoSend);
      } catch (e) {
        setWarehouseAutoSend(true);
      }
    };
    fetchWh();
  }, [warehouseId, profile?.id]);

  // Custom channels — stored in Supabase profiles.custom_channels + localStorage cache
  const STORAGE_KEY = 'crm_custom_sales_channels';
  const DEFAULT_CHANNELS = [
    { value: 'Mağaza', label: i18n.language === 'az' ? 'Mağaza' : 'Магазин' },
    { value: 'Instagram', label: 'Instagram' },
    { value: 'Web site', label: 'Web site' },
    { value: 'Birmarket', label: 'Birmarket' },
    { value: 'Tap.az', label: 'Tap.az' },
    { value: 'Lalafo', label: 'Lalafo' },
    { value: 'TikTok', label: 'TikTok' },
  ];
  const [customChannels, setCustomChannels] = useState(() => {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); } catch { return []; }
  });
  const [showAddChannel, setShowAddChannel] = useState(false);
  const [newChannelName, setNewChannelName] = useState('');
  const newChannelInputRef = useRef(null);

  // Load custom channels from Supabase on mount
  useEffect(() => {
    const loadChannelsFromDB = async () => {
      if (!profile?.id) return;
      const { data, error } = await supabase
        .from('profiles')
        .select('custom_channels')
        .eq('id', profile.id)
        .single();
      if (!error && data?.custom_channels) {
        const dbChannels = Array.isArray(data.custom_channels) ? data.custom_channels : [];
        setCustomChannels(dbChannels);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(dbChannels));
      }
    };
    loadChannelsFromDB();
  }, [profile?.id]);

  // Save channels to Supabase + localStorage
  const saveChannelsToDB = async (updated) => {
    setCustomChannels(updated);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    if (profile?.id) {
      const { error } = await supabase
        .from('profiles')
        .update({ custom_channels: updated })
        .eq('id', profile.id);
      if (error) console.error('Failed to save channels to DB:', error.message);
    }
  };

  const allChannels = [
    ...DEFAULT_CHANNELS,
    ...customChannels.map(ch => ({ value: ch, label: ch }))
  ];

  const handleAddChannel = async () => {
    const name = newChannelName.trim();
    if (!name) return;
    const already = allChannels.some(c => c.value.toLowerCase() === name.toLowerCase());
    if (already) { toast.error(i18n.language === 'az' ? 'Bu kanal artıq mövcuddur' : 'Канал уже существует'); return; }
    const updated = [...customChannels, name];
    await saveChannelsToDB(updated);
    setSalesChannel(name);
    setNewChannelName('');
    setShowAddChannel(false);
    toast.success(i18n.language === 'az' ? `"${name}" kanalı əlavə edildi` : `Канал "${name}" добавлен`);
  };

  const handleDeleteCustomChannel = async (ch) => {
    const updated = customChannels.filter(c => c !== ch);
    await saveChannelsToDB(updated);
    if (salesChannel === ch) setSalesChannel('Mağaza');
  };

  const handleCustomerAdded = (newCust) => {
    setCustomers(prev => [newCust, ...prev]);
    setSelectedCustomerId(newCust.id);
  };

  // Cart items
  const [cart, setCart] = useState([]);

  // Current item selectors
  const [currentItem, setCurrentItem] = useState({
    product_id: '',
    quantity: '1'
  });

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
    } catch (e) {}
  };

  const prevIsOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && warehouseId) {
      if (Array.isArray(propCategories) && propCategories.length > 0) {
        setCategories(propCategories);
      } else {
        fetchCategories();
      }

      const hasMatchingProps =
        Array.isArray(propProducts) &&
        propProducts.length > 0 &&
        propProducts.every(p => !p?.warehouse_id || p.warehouse_id === warehouseId);

      if (hasMatchingProps) {
        const normalized = dedupeRowsById(propProducts)
          .slice()
          .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        setProducts(normalized);
      } else {
        fetchProducts();
      }

      fetchCustomers();
      fetchStaffAndMasters();
      fetchBankSettings();

      const wasClosed = !prevIsOpenRef.current;
      prevIsOpenRef.current = true;

      if (wasClosed) {
        // Auto-populate cart with initially selected products
        if (initialProducts && initialProducts.length > 0) {
          const initialCart = initialProducts.map(p => ({
            product_id: p.id,
            quantity: 1,
            productName: p.name,
            price: Number(p.price || p.sale_price || 0),
            originalPrice: Number(p.price || p.sale_price || 0),
            discount: 0,
            discountType: 'fixed',
            isGift: false,
            bonusPercent: Number(p.bonus_percent || 0),
            currentStock: p.stock_quantity
          }));
          setCart(initialCart);
          if (initialProducts.length === 1) {
            setCurrentItem({
              product_id: initialProducts[0].id,
              quantity: '1'
            });
            if (initialProducts[0].category_id) {
              setSelectedCategoryId(initialProducts[0].category_id);
            }
          } else {
            setCurrentItem({ product_id: '', quantity: '1' });
          }
        } else {
          setCart([]);
          setSelectedCategoryId('');
          setCurrentItem({
            product_id: '',
            quantity: '1'
          });
        }

        const savedScannerMode = (() => {
          try { return localStorage.getItem('crm_scanner_mode') !== 'false'; } catch (e) { return true; }
        })();
        setBarcodeMode(savedScannerMode);
        if (savedScannerMode) {
          setTimeout(() => barcodeInputRef.current?.focus(), 150);
        }
        setBarcodeBuffer('');
        setSaleDate(getTodayLocalDate());
        setSelectedCustomerId('');
        setPaymentMethod('cash');
        setAdvanceAmount('');
        setAdvanceRecipient('');
        setNotes('');
        setDiscount('0');
        setBirmarketCategory('Alətlər');
        setSalesChannel('Mağaza');
      }
    } else {
      prevIsOpenRef.current = false;
    }
  }, [isOpen, warehouseId, initialProducts]);

  useEffect(() => {
    if (isOpen) {
      fetchActiveTariff();
    }
  }, [selectedBank, installmentMonths, isOpen]);

  useEffect(() => {
    const months = bankSettings.length > 0
      ? Array.from(new Set(bankSettings.filter(s => s.bank_name.toLowerCase() === selectedBank.toLowerCase()).map(s => s.months))).sort((a, b) => a - b)
      : Object.keys(BANK_RATES[selectedBank] || {}).map(Number).sort((a, b) => a - b);

    if (months.length > 0 && !months.includes(installmentMonths)) {
      setInstallmentMonths(months[0]);
    }
  }, [selectedBank, bankSettings]);

  useEffect(() => {
    const months = bankSettings.length > 0
      ? Array.from(new Set(bankSettings.filter(s => s.bank_name.toLowerCase() === splitCreditBank.toLowerCase()).map(s => s.months))).sort((a, b) => a - b)
      : Object.keys(BANK_RATES[splitCreditBank] || {}).map(Number).sort((a, b) => a - b);

    if (months.length > 0 && !months.includes(splitCreditMonths)) {
      setSplitCreditMonths(months[0]);
    }
  }, [splitCreditBank, bankSettings]);

  const fetchCategories = async () => {
    if (!profile?.id) return;
    const { data } = await supabase
      .from('categories')
      .select('id, name, parent_id')
      .eq('user_id', profile.id)
      .order('name');
    if (data) setCategories(data);
  };

  const fetchProducts = async () => {
    if (!profile?.id || !warehouseId) return;
    try {
      let allProducts = [];
      let from = 0;
      const step = 1000;
      let hasMore = true;

      while (hasMore) {
        let { data, error } = await supabase
          .from('products')
          .select('id, name, barcode, stock_quantity, price, category_id, bonus_percent')
          .eq('user_id', profile.id)
          .eq('warehouse_id', warehouseId)
          .eq('is_deleted', false)
          .order('name', { ascending: true })
          .order('id', { ascending: true })
          .range(from, from + step - 1);

        if (error && String(error.message || '').includes('bonus_percent')) {
          const fb = await supabase
            .from('products')
            .select('id, name, barcode, stock_quantity, price, category_id')
            .eq('user_id', profile.id)
            .eq('warehouse_id', warehouseId)
            .eq('is_deleted', false)
            .order('name', { ascending: true })
            .order('id', { ascending: true })
            .range(from, from + step - 1);
          data = fb.data;
          error = fb.error;
        }

        if (error) {
          console.error('Error fetching products in SellProductModal:', error);
          break;
        }

        if (data && data.length > 0) {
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

      setProducts(dedupeRowsById(allProducts));
    } catch (err) {
      console.error('Error in fetchProducts SellProductModal:', err);
    }
  };

  const fetchCustomers = async () => {
    if (!profile?.id) return;
    const { data: custData } = await supabase
      .from('customers')
      .select('id, name, phone, debt_balance')
      .eq('user_id', profile.id)
      .order('name');
      
    const { data: staffData } = await supabase
      .from('staff')
      .select('id, name')
      .eq('user_id', profile.id)
      .order('name');

    let combined = custData ? [...custData] : [];
    
    if (staffData) {
      staffData.forEach(staff => {
        const exists = combined.find(c => c.name.toLowerCase().trim() === staff.name.toLowerCase().trim());
        if (!exists) {
          combined.push({
            id: `staff_${staff.id}`,
            name: `${staff.name} (Usta)`,
            phone: '',
            debt_balance: 0,
            isStaffVirtual: true,
            originalStaffName: staff.name
          });
        }
      });
    }
    
    combined.sort((a, b) => a.name.localeCompare(b.name));
    setCustomers(combined);
  };

  const fetchStaffAndMasters = async () => {
    if (!profile?.id) return;
    try {
      const { data: staffData } = await supabase
        .from('staff')
        .select('id, name, role')
        .eq('user_id', profile.id)
        .order('name');

      const { data: mastersData } = await supabase
        .from('warehouse_masters')
        .select('id, name')
        .eq('user_id', profile.id)
        .order('name');

      const list = [];
      const seen = new Set();

      if (staffData) {
        staffData.forEach(s => {
          if (s.name && !seen.has(s.name.toLowerCase().trim())) {
            seen.add(s.name.toLowerCase().trim());
            const role = s.role ? ` (${s.role})` : ' (İşçi)';
            list.push({
              id: `staff_${s.id}`,
              name: s.name,
              displayName: `${s.name}${role}`
            });
          }
        });
      }

      if (mastersData) {
        mastersData.forEach(m => {
          if (m.name && !seen.has(m.name.toLowerCase().trim())) {
            seen.add(m.name.toLowerCase().trim());
            list.push({
              id: `master_${m.id}`,
              name: m.name,
              displayName: `${m.name} (Usta)`
            });
          }
        });
      }

      list.sort((a, b) => a.displayName.localeCompare(b.displayName));
      setStaffAndMasters(list);
    } catch (err) {
      console.warn('Error fetching staff and masters:', err);
    }
  };

  const fetchBankSettings = async () => {
    const { data } = await supabase
      .from('bank_credit_tariffs')
      .select('bank_name, months, bank_percent, tax_percent, store_percent');
    if (data) setBankSettings(data);
  };

  const fetchActiveTariff = async () => {
    const { data } = await supabase
      .from('bank_credit_tariffs')
      .select('bank_percent, tax_percent, store_percent')
      .eq('bank_name', selectedBank)
      .eq('months', installmentMonths)
      .maybeSingle();
    if (data) {
      setActiveTariff(data);
    } else {
      setActiveTariff(null);
    }
  };

  const handleCategoryChange = (val) => {
    setSelectedCategoryId(val);
    setCurrentItem(prev => ({ ...prev, product_id: '' }));
  };

  const handleProductChange = (productId) => {
    setCurrentItem(prev => ({
      ...prev,
      product_id: productId
    }));
  };

  const handleBarcodeSubmit = (e) => {
    e.preventDefault();
    const barcode = barcodeBuffer.trim();
    if (!barcode) return;

    const product = products.find(p => p.barcode === barcode);
    if (product) {
      const existingItem = cart.find(item => item.product_id === product.id);
      const currentQtyInCart = existingItem ? existingItem.quantity : 0;
      const itemsInRepair = activeRepairsMap[product.id] || 0;
      const availableStock = (product.stock_quantity || 0) - itemsInRepair;
      
      if (currentQtyInCart + 1 > availableStock) {
        playBeep(false);
        toast.error(`${t('warehouse.insufficientStock') || 'Məhsul anbarda kifayət deyil'}: ${availableStock} ${itemsInRepair > 0 ? `(${itemsInRepair} ${i18n.language === 'az' ? 'təmirdə' : 'в ремонте'})` : ''}`);
        setBarcodeBuffer('');
        return;
      }

      setCart(prevCart => {
        const existingIndex = prevCart.findIndex(item => item.product_id === product.id);
        if (existingIndex > -1) {
          const newCart = [...prevCart];
          newCart[existingIndex].quantity += 1;
          return newCart;
        } else {
          return [...prevCart, {
            product_id: product.id,
            quantity: 1,
            productName: product.name,
            price: Number(product.price || 0),
            originalPrice: Number(product.price || 0),
            discount: 0,
            discountType: 'fixed',
            isGift: false,
            currentStock: product.stock_quantity
          }];
        }
      });
      playBeep(true);
      toast.success(`${product.name} (+1)`);
    } else {
      playBeep(false);
      toast.error(t('warehouse.productNotFoundByBarcode') || 'Məhsul tapılmadı');
    }
    setBarcodeBuffer('');
    setTimeout(() => {
      barcodeInputRef.current?.focus();
    }, 50);
  };

  const handleCameraScan = (scannedBarcode) => {
    const product = products.find(p => p.barcode === scannedBarcode);
    if (product) {
      const existingItem = cart.find(item => item.product_id === product.id);
      const currentQtyInCart = existingItem ? existingItem.quantity : 0;
      const itemsInRepair = activeRepairsMap[product.id] || 0;
      const availableStock = (product.stock_quantity || 0) - itemsInRepair;
      
      if (currentQtyInCart + 1 > availableStock) {
        playBeep(false);
        toast.error(`${t('warehouse.insufficientStock') || 'Məhsul anbarda kifayət deyil'}: ${availableStock}`);
        return;
      }

      setCart(prevCart => {
        const existingIndex = prevCart.findIndex(item => item.product_id === product.id);
        if (existingIndex > -1) {
          const newCart = [...prevCart];
          newCart[existingIndex].quantity += 1;
          return newCart;
        } else {
          return [...prevCart, {
            product_id: product.id,
            quantity: 1,
            productName: product.name,
            price: Number(product.price || 0),
            originalPrice: Number(product.price || 0),
            discount: 0,
            discountType: 'fixed',
            isGift: false,
            currentStock: product.stock_quantity
          }];
        }
      });
      playBeep(true);
      toast.success(`${product.name} (+1)`);
    } else {
      playBeep(false);
      toast.error(t('warehouse.productNotFoundByBarcode') || 'Məhsul tapılmadı');
    }
  };

  const filteredProducts = products.filter(p => {
    if (!selectedCategoryId) return true;
    if (p.category_id === selectedCategoryId) return true;
    const subIds = categories.filter(c => c.parent_id === selectedCategoryId).map(c => c.id);
    return subIds.includes(p.category_id);
  });

  const addToCart = () => {
    if (!currentItem.product_id || !currentItem.quantity) {
      toast.error(t('warehouse.selectProductAndQty') || 'Məhsulu və sayı seçin');
      return;
    }
    
    const qty = parseFloat(currentItem.quantity);
    if (qty <= 0) {
      toast.error(t('warehouse.invalidQuantity') || 'Düzgün say daxil edin');
      return;
    }

    const product = products.find(p => p.id === currentItem.product_id);
    if (!product) return;

    const existingItem = cart.find(item => item.product_id === currentItem.product_id);
    const newTotal = (existingItem ? existingItem.quantity : 0) + qty;
    
    const itemsInRepair = activeRepairsMap[product.id] || 0;
    const availableStock = (product.stock_quantity || 0) - itemsInRepair;

    if (newTotal > availableStock) {
      toast.error(`${t('warehouse.insufficientStock') || 'Недостаточно товара на складе'}: ${availableStock} ${itemsInRepair > 0 ? `(${itemsInRepair} ${i18n.language === 'az' ? 'təmirdə' : 'в ремонте'})` : ''}`);
      return;
    }

    const existingIndex = cart.findIndex(item => item.product_id === currentItem.product_id);
    if (existingIndex > -1) {
      const newCart = [...cart];
      newCart[existingIndex].quantity = newTotal;
      setCart(newCart);
    } else {
      setCart([...cart, {
        product_id: product.id,
        quantity: qty,
        productName: product.name,
        price: Number(product.price || 0),
        originalPrice: Number(product.price || 0),
        discount: 0,
        discountType: 'fixed',
        isGift: false,
        bonusPercent: Number(product.bonus_percent || 0),
        currentStock: product.stock_quantity
      }]);
    }

    setCurrentItem({
      product_id: '',
      quantity: '1'
    });
  };

  const removeFromCart = (index) => {
    setCart(cart.filter((_, i) => i !== index));
  };

  const toggleGift = (index) => {
    setCart(prev => {
      const newCart = [...prev];
      const item = { ...newCart[index] };
      if (item.isGift) {
        item.isGift = false;
        item.price = item.originalPrice !== undefined ? item.originalPrice : (products.find(p => p.id === item.product_id)?.price || 0);
        toast.success(i18n.language === 'az' ? `${item.productName}: Hədiyyə ləğv edildi` : `${item.productName}: Подарок отменен`);
      } else {
        item.isGift = true;
        if (item.originalPrice === undefined || item.originalPrice === 0) {
          item.originalPrice = item.price > 0 ? item.price : (products.find(p => p.id === item.product_id)?.price || 0);
        }
        item.price = 0;
        item.discount = 0;
        toast.success(i18n.language === 'az' ? `🎁 ${item.productName} hədiyyə olaraq qeyd edildi!` : `🎁 ${item.productName} оформлен как подарок!`);
      }
      newCart[index] = item;
      return newCart;
    });
  };

  const [discount, setDiscount] = useState('0');
  const [discountType, setDiscountType] = useState('fixed'); // 'fixed' | 'percent'

  const getItemBaseGross = (item) => {
    if (item?.isGift) return 0;
    return Math.max(0, (parseFloat(item?.price) || 0) * (parseFloat(item?.quantity) || 0));
  };

  const getItemPerDiscount = (item) => {
    if (item?.isGift) return 0;
    const gross = getItemBaseGross(item);
    const dVal = parseFloat(item?.discount) || 0;
    if (dVal <= 0 || gross <= 0) return 0;
    if (item?.discountType === 'percent') {
      return (gross * Math.min(100, Math.max(0, dVal))) / 100;
    }
    return Math.min(gross, Math.max(0, dVal));
  };

  const grossCartTotal = useMemo(() => {
    return cart.reduce((acc, item) => acc + getItemBaseGross(item), 0);
  }, [cart]);

  const itemDiscountsTotal = useMemo(() => {
    return cart.reduce((acc, item) => acc + getItemPerDiscount(item), 0);
  }, [cart]);

  const netAfterItemDiscounts = useMemo(() => {
    return Math.max(0, grossCartTotal - itemDiscountsTotal);
  }, [grossCartTotal, itemDiscountsTotal]);

  const discountVal = parseFloat(discount) || 0;
  const globalDiscountAmount = useMemo(() => {
    if (discountVal <= 0 || netAfterItemDiscounts <= 0) return 0;
    if (discountType === 'percent') {
      return (netAfterItemDiscounts * Math.min(100, Math.max(0, discountVal))) / 100;
    }
    return Math.min(netAfterItemDiscounts, Math.max(0, discountVal));
  }, [netAfterItemDiscounts, discountVal, discountType]);

  const discountAmount = Number((itemDiscountsTotal + globalDiscountAmount).toFixed(2));
  const finalTotal = Math.max(0, Number((netAfterItemDiscounts - globalDiscountAmount).toFixed(2)));

  const cartItemCalculations = useMemo(() => {
    const activeIndices = cart.reduce((acc, it, idx) => {
      if (!it.isGift && Math.max(0, getItemBaseGross(it) - getItemPerDiscount(it)) > 0) {
        acc.push(idx);
      }
      return acc;
    }, []);
    const lastActiveIdx = activeIndices.length > 0 ? activeIndices[activeIndices.length - 1] : -1;
    let allocatedGlobal = 0;

    return cart.map((item, idx) => {
      const itGross = getItemBaseGross(item);
      if (item.isGift) {
        return { itGross: 0, itPerDisc: 0, itGlobalShare: 0, itTotalDisc: 0, itFinalTotal: 0 };
      }
      const itPerDisc = getItemPerDiscount(item);
      const itNetAfterPer = Math.max(0, itGross - itPerDisc);
      let itGlobalShare = 0;
      if (globalDiscountAmount > 0 && netAfterItemDiscounts > 0 && itNetAfterPer > 0) {
        if (idx === lastActiveIdx) {
          itGlobalShare = Math.max(0, globalDiscountAmount - allocatedGlobal);
        } else {
          itGlobalShare = (itNetAfterPer / netAfterItemDiscounts) * globalDiscountAmount;
          allocatedGlobal += itGlobalShare;
        }
      }
      const itTotalDisc = Number((itPerDisc + itGlobalShare).toFixed(2));
      const itFinalTotal = Math.max(0, Number((itGross - itTotalDisc).toFixed(2)));
      return { itGross, itPerDisc, itGlobalShare, itTotalDisc, itFinalTotal };
    });
  }, [cart, globalDiscountAmount, netAfterItemDiscounts]);

  const calculateTotal = () => {
    return finalTotal;
  };

  useEffect(() => {
    setBasePriceInput(finalTotal);
  }, [finalTotal]);

  const getBankPercentForMonth = (m) => {
    if (isZeroInterest) return 0;
    const setting = bankSettings.find(
      s => s.bank_name.toLowerCase() === selectedBank.toLowerCase() && s.months === m
    );
    if (setting) return Number(setting.bank_percent);
    return (BANK_RATES[selectedBank]?.[m] || 0) * 100;
  };

  const selectedBankSettings = bankSettings.filter(s => s.bank_name.toLowerCase() === selectedBank.toLowerCase());
  const activeMonths = selectedBankSettings.length > 0
    ? Array.from(new Set(selectedBankSettings.map(s => s.months))).sort((a, b) => a - b)
    : Object.keys(BANK_RATES[selectedBank] || {}).map(Number).sort((a, b) => a - b);

  const splitBankSettings = bankSettings.filter(s => s.bank_name.toLowerCase() === splitCreditBank.toLowerCase());
  const splitActiveMonths = splitBankSettings.length > 0
    ? Array.from(new Set(splitBankSettings.map(s => s.months))).sort((a, b) => a - b)
    : Object.keys(BANK_RATES[splitCreditBank] || {}).map(Number).sort((a, b) => a - b);

  const rawBasePrice = (Number(basePriceInput) || 0) + ((paymentMethod === 'birmarket' && birmarketNoCommission) ? 0 : (Number(extraMarkup) || 0));
  const numDownpayment = (paymentMethod === 'credit' && downpaymentAmount) ? (parseFloat(downpaymentAmount) || 0) : 0;
  // If downpayment is provided, credit is financed on the remaining principal
  const netAmount = Math.max(0, rawBasePrice - numDownpayment);

  // Split payment computations
  const numSplitCash = parseFloat(splitCash) || 0;
  const numSplitCard = parseFloat(splitCard) || 0;
  const numSplitTerminal = parseFloat(splitTerminal) || 0;
  const numSplitCredit = parseFloat(splitCredit) || 0;
  const currentSplitSum = Number((numSplitCash + numSplitCard + numSplitTerminal + numSplitCredit).toFixed(2));
  const remainingSplit = Number((finalTotal - currentSplitSum).toFixed(2));

  const fillRemainingSplit = (type) => {
    const otherSum = (type !== 'cash' ? numSplitCash : 0) +
                     (type !== 'card' ? numSplitCard : 0) +
                     (type !== 'terminal' ? numSplitTerminal : 0) +
                     (type !== 'credit' ? numSplitCredit : 0);
    const rem = Math.max(0, Number((finalTotal - otherSum).toFixed(2)));
    if (type === 'cash') setSplitCash(rem > 0 ? rem.toString() : '');
    else if (type === 'card') setSplitCard(rem > 0 ? rem.toString() : '');
    else if (type === 'terminal') setSplitTerminal(rem > 0 ? rem.toString() : '');
    else if (type === 'credit') setSplitCredit(rem > 0 ? rem.toString() : '');
  };

  // Retrieve rates dynamically from dynamic activeTariff query or Birmarket category commission
  let bankPercent = 0;
  let taxPercent = 4.0;
  let storePercent = 0;

  if (paymentMethod === 'birmarket') {
    const siteCommission = birmarketNoCommission ? 0 : (birmarketCategory === 'Alətlər' ? 10 : 15);
    bankPercent = siteCommission;
    taxPercent = birmarketNoCommission ? 0 : 4.0;
    storePercent = 0;
  } else if (isZeroInterest) {
    bankPercent = 0;
    taxPercent = 0;
    storePercent = 0;
  } else {
    bankPercent = activeTariff ? Number(activeTariff.bank_percent) : ((BANK_RATES[selectedBank]?.[installmentMonths] || 0) * 100);
    taxPercent = activeTariff ? Number(activeTariff.tax_percent) : 4.0;
    // Ferrum Standart, Ferrum Fast, Ferrum DTI have default_shop = 1.65%, others have 1.5%
    const defaultShop = selectedBank.toLowerCase().includes('ferrum') ? 1.65 : 1.5;
    storePercent = activeTariff ? Number(activeTariff.store_percent) : defaultShop;
  }

  // Parallel vs Successive subtraction of percentages formula:
  const dBank = bankPercent / 100;
  const dTax = taxPercent / 100;
  const dStore = storePercent / 100;

  const isFeeDeductedFromGross = paymentMethod === 'credit' && !isZeroInterest && (selectedBank.toLowerCase().includes('ferrum') || selectedBank.toLowerCase().includes('abb'));

  const denominator = isFeeDeductedFromGross
    ? (1 - dBank) * (1 - dTax - dStore)
    : (1 - dBank - dTax - dStore);

  const rawGross = paymentMethod === 'birmarket'
    ? (birmarketNoCommission ? netAmount : (birmarketCategory === 'Alətlər' ? Math.floor(netAmount * 1.1751 * 100) / 100 : (netAmount * 1.245)))
    : (isZeroInterest ? netAmount : (denominator > 0 ? (netAmount / denominator) : netAmount));

  const exactMarkup = (paymentMethod === 'credit' && !isZeroInterest) ? MARKUP_RATES[selectedBank]?.[installmentMonths] : (isZeroInterest ? 0 : undefined);

  const contractTotal = isZeroInterest 
    ? Number(netAmount.toFixed(2))
    : (exactMarkup !== undefined 
      ? Number((netAmount * (1 + exactMarkup)).toFixed(2))
      : (isFeeDeductedFromGross 
        ? Math.ceil(rawGross)
        : (paymentMethod === 'credit' ? Math.ceil(rawGross) : rawGross)));

  const currentBankCommission = isZeroInterest ? 0 : dBank;

  const kapital35KreditMebleg = isZeroInterest ? netAmount : Math.ceil(netAmount * 1.0575);

  const grossAmount = paymentMethod === 'credit'
    ? (isZeroInterest 
        ? netAmount
        : (selectedBank === 'Kapital Kredit 35' || selectedBank === 'Ideal Kredit'
            ? kapital35KreditMebleg
            : (selectedBank.toLowerCase() === 'birkart' || selectedBank.toLowerCase() === 'tamkart' 
                ? Math.ceil(contractTotal) 
                : Math.ceil(contractTotal) * (1 - currentBankCommission))))
    : contractTotal;

  const calculatedNet = isZeroInterest 
    ? netAmount 
    : (paymentMethod === 'credit'
        ? grossAmount * (1 - dTax - dStore)
        : contractTotal * (1 - currentBankCommission - dTax - dStore));

  const pureProfit = netAmount;

  const monthlyPayment = installmentMonths > 0 
    ? (paymentMethod === 'credit' 
        ? (isZeroInterest ? Number((netAmount / installmentMonths).toFixed(2)) : Math.ceil(contractTotal) / installmentMonths) 
        : grossAmount / installmentMonths) 
    : grossAmount;

  const commissionRateDisplay = isZeroInterest 
    ? 0 
    : (exactMarkup !== undefined
        ? exactMarkup * 100
        : (netAmount > 0 ? (((contractTotal - netAmount) / netAmount) * 100) : 0));

  // Split credit calculation if part of split is credit (matching standard credit calculation logic)
  const splitBankTariff = bankSettings.find(s => 
    s.bank_name.toLowerCase() === splitCreditBank.toLowerCase() && 
    Number(s.months) === Number(splitCreditMonths)
  );
  const splitBankPercent = isSplitZeroInterest ? 0 : (splitBankTariff 
    ? Number(splitBankTariff.bank_percent) 
    : ((BANK_RATES[splitCreditBank]?.[splitCreditMonths] || 0) * 100));
  const splitTaxPercent = isSplitZeroInterest ? 0 : (splitBankTariff ? Number(splitBankTariff.tax_percent) : 4.0);
  const splitDefaultShop = splitCreditBank.toLowerCase().includes('ferrum') ? 1.65 : 1.5;
  const splitStorePercent = isSplitZeroInterest ? 0 : (splitBankTariff ? Number(splitBankTariff.store_percent) : splitDefaultShop);

  const dSplitBank = splitBankPercent / 100;
  const dSplitTax = splitTaxPercent / 100;
  const dSplitStore = splitStorePercent / 100;

  const isSplitFeeDeductedFromGross = !isSplitZeroInterest && (splitCreditBank.toLowerCase().includes('ferrum') || splitCreditBank.toLowerCase().includes('abb'));

  const splitDenominator = isSplitFeeDeductedFromGross
    ? (1 - dSplitBank) * (1 - dSplitTax - dSplitStore)
    : (1 - dSplitBank - dSplitTax - dSplitStore);

  const rawSplitGross = isSplitZeroInterest ? numSplitCredit : (splitDenominator > 0 ? (numSplitCredit / splitDenominator) : numSplitCredit);

  const splitExactMarkup = isSplitZeroInterest ? 0 : MARKUP_RATES[splitCreditBank]?.[splitCreditMonths];
  const splitCreditContract = isSplitZeroInterest
    ? Number(numSplitCredit.toFixed(2))
    : (splitExactMarkup !== undefined
        ? Number((numSplitCredit * (1 + splitExactMarkup)).toFixed(2))
        : (isSplitFeeDeductedFromGross ? Math.ceil(rawSplitGross) : Math.ceil(rawSplitGross)));

  const splitKapital35KreditMebleg = isSplitZeroInterest ? numSplitCredit : Math.ceil(numSplitCredit * 1.0575);

  const splitGrossAmount = isSplitZeroInterest
    ? numSplitCredit
    : (splitCreditBank === 'Kapital Kredit 35' || splitCreditBank === 'Ideal Kredit'
        ? splitKapital35KreditMebleg
        : (splitCreditBank.toLowerCase() === 'birkart' || splitCreditBank.toLowerCase() === 'tamkart'
            ? Math.ceil(splitCreditContract)
            : Math.ceil(splitCreditContract) * (1 - dSplitBank)));

  const splitMonthlyPayment = splitCreditMonths > 0
    ? (isSplitZeroInterest ? Number((numSplitCredit / splitCreditMonths).toFixed(2)) : (Math.ceil(splitCreditContract) / splitCreditMonths))
    : splitCreditContract;

  const splitCommissionRateDisplay = isSplitZeroInterest
    ? 0
    : (splitExactMarkup !== undefined
        ? splitExactMarkup * 100
        : (numSplitCredit > 0 ? (((splitCreditContract - numSplitCredit) / numSplitCredit) * 100) : 0));

  const splitCreditMonthly = splitMonthlyPayment;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (cart.length === 0) {
      toast.error(t('warehouse.noItemsToDispatch') || 'Siyahı boşdur');
      return;
    }

    if ((paymentMethod === 'debt' || paymentMethod === 'credit' || (paymentMethod === 'split' && numSplitCredit > 0)) && !selectedCustomerId) {
      toast.error(i18n.language === 'az' ? 'Kredit satışı üçün müştəri seçilməlidir' : 'Для продажи в кредит необходимо выбрать клиента');
      return;
    }

    if (paymentMethod === 'split') {
      if (Math.abs(remainingSplit) >= 0.01) {
        toast.error(
          i18n.language === 'az'
            ? `Qarışıq ödəniş məbləğləri yekun məbləğə (₼${finalTotal.toFixed(2)}) bərabər olmalıdır. Qalıq: ₼${remainingSplit.toFixed(2)}`
            : `Сумма раздельных платежей должна быть равна итогу (₼${finalTotal.toFixed(2)}). Остаток: ₼${remainingSplit.toFixed(2)}`
        );
        return;
      }
    }

    if (paymentMethod === 'credit' && numDownpayment > 0) {
      if (numDownpayment >= finalTotal) {
        toast.error(
          i18n.language === 'az'
            ? 'İlkin ödəniş ümumi məbləğdən az olmalıdır (tam ödənişdirsə Nağd və ya Kart seçin)'
            : 'Первоначальный взнос должен быть меньше общей суммы'
        );
        return;
      }
    }

    setLoading(true);

    const isFerrum = selectedBank?.toLowerCase().includes('ferrum');

    try {
      let finalCustomerId = selectedCustomerId;

      if (finalCustomerId?.startsWith('staff_')) {
        const staffObj = customers.find(c => c.id === finalCustomerId);
        if (staffObj) {
          const { data: newCust, error: custErr } = await supabase
            .from('customers')
            .insert([{
              name: staffObj.originalStaffName,
              type: 'Client',
              status: 'Active',
              user_id: profile.id
            }])
            .select('id')
            .single();
            
          if (custErr) throw custErr;
          finalCustomerId = newCust.id;
        }
      }

      const totalAmount = calculateTotal();

      // Validate advance inputs if payment method is deposit (Beh / Avans)
      if (paymentMethod === 'deposit') {
        const advVal = parseFloat(advanceAmount);
        if (!advanceAmount || isNaN(advVal) || advVal <= 0) {
          toast.error(i18n.language === 'az' ? 'Avans məbləğini daxil edin' : 'Введите сумму аванса');
          return;
        }
        if (advVal > finalTotal) {
          toast.error(i18n.language === 'az' ? 'Avans məbləği ümumi məbləğdən çox ola bilməz' : 'Сумма аванса не может превышать общую сумму');
          return;
        }
        if (!advanceRecipient) {
          toast.error(i18n.language === 'az' ? 'Avans kimə verilir (İşçi və ya Usta) seçilməlidir' : 'Выберите сотрудника или мастера, которому выдается аванс');
          return;
        }
      }

      // 1. Sync sale to retail_sales for unified CRM reporting & analytics first
      let createdSaleId = null;
      try {
        if (profile?.id) {
          const { data: saleRec, error: saleErr } = await supabase
            .from('retail_sales')
            .insert([{
              user_id: profile.id,
              total_amount: finalTotal,
              tax_amount: 0,
              payment_method: paymentMethod,
              discount_amount: discountAmount,
              discount_type: itemDiscountsTotal > 0 && globalDiscountAmount === 0 ? 'per_item' : discountType,
              is_hidden: false,
              created_at: new Date().toISOString(),
            }])
            .select('id')
            .maybeSingle();

          if (saleErr) {
            console.warn('retail_sales insert error:', saleErr);
          } else if (saleRec?.id) {
            createdSaleId = saleRec.id;
            const saleItems = cart.map((it, idx) => {
              const itPrice = Number(it.price) || 0;
              const calc = cartItemCalculations[idx] || { itGross: 0, itPerDisc: 0, itTotalDisc: 0, itFinalTotal: 0 };
              const qtyNum = Number(it.quantity) || 1;
              return {
                sale_id: saleRec.id,
                product_id: it.product_id,
                product_name: it.isGift ? `[🎁 Hədiyyə] ${it.productName}` : it.productName,
                quantity: it.quantity,
                price_at_sale: it.isGift ? 0 : Math.max(0, Number((calc.itFinalTotal / qtyNum).toFixed(2))),
                base_price: it.isGift ? Number(it.originalPrice || 0) : itPrice,
                discount_amount: it.isGift ? Number(it.originalPrice || 0) * qtyNum : calc.itTotalDisc,
                discount_type: it.isGift ? 'gift' : (calc.itPerDisc > 0 ? (it.discountType || 'fixed') : discountType),
                total: it.isGift ? 0 : calc.itFinalTotal,
                created_at: new Date().toISOString(),
              };
            });
            const { error: saleItemsErr } = await supabase.from('retail_sale_items').insert(saleItems);
            if (saleItemsErr) {
              console.warn('retail_sale_items insert error:', saleItemsErr);
            }
          }
        }
      } catch (e) {
        console.warn('retail_sales sync optional write error:', e);
      }

      // 2. Process each item in stock_dispatches and decrement stock
      for (let itemIdx = 0; itemIdx < cart.length; itemIdx++) {
        const item = cart[itemIdx];
        // Log dispatch transaction (with reason 'sale')
        let channelPrefix = '';
        if (paymentMethod === 'birmarket') {
          channelPrefix = '[Kanal: Birmarket] ';
        } else if (paymentMethod === 'credit') {
          channelPrefix = `[Kanal: ${salesChannel || 'Mağaza'}] [Bank: ${selectedBank}] `;
        } else {
          channelPrefix = `[Kanal: ${salesChannel}] `;
        }

        const payName = paymentMethod === 'cash' ? 'Nağd' :
          paymentMethod === 'card' ? 'Kartdan karta' :
          paymentMethod === 'terminal' ? 'POS Terminal' :
          paymentMethod === 'split' ? 'Qarışıq' :
          paymentMethod === 'debt' ? 'Nisyə' :
          paymentMethod === 'deposit' ? 'Beh' :
          paymentMethod === 'credit' ? 'Kredit' : paymentMethod;

        const userCustomNote = String(notes || '').trim();
        let dispatchNote = '';
        if (paymentMethod === 'birmarket') {
          const catLabel = birmarketCategory + (birmarketNoCommission ? ' - Komissiyasız' : '');
          dispatchNote = `Satış (${catLabel}): Kassaya/Saytda: ₼${grossAmount.toFixed(2)}, Mənfəət: ₼${pureProfit.toFixed(2)} (Ödəniş: Birmarket)`;
        } else if (paymentMethod === 'credit') {
          let crNote = isFerrum
            ? `Kredit Satışı (${selectedBank} - ${installmentMonths} ay): Müqavilə: ₼${contractTotal.toFixed(2)}, Aylıq: ₼${monthlyPayment.toFixed(2)}, Kassaya: ₼${grossAmount.toFixed(2)}, Mənfəət: ₼${pureProfit.toFixed(2)} (Ödəniş: Kredit)`
            : `Kredit Satışı (${selectedBank} - ${installmentMonths} ay): Müqavilə: ₼${contractTotal.toFixed(2)}, Aylıq: ₼${monthlyPayment.toFixed(2)}, Mənfəət: ₼${pureProfit.toFixed(2)} (Ödəniş: Kredit)`;
          if (numDownpayment > 0) {
            const downLabel = downpaymentMethod === 'card' ? 'Kartdan karta' : downpaymentMethod === 'terminal' ? 'POS Terminal' : 'Nağd';
            crNote += ` [İlkin ödəniş: ₼${numDownpayment.toFixed(2)} (${downLabel})] [Kreditə qalan: ₼${netAmount.toFixed(2)}]`;
          }
          dispatchNote = crNote;
        } else if (paymentMethod === 'split') {
          let spText = `[Qarışıq: Nağd: ₼${numSplitCash.toFixed(2)}, Kartdan karta: ₼${numSplitCard.toFixed(2)}, POS Terminal: ₼${numSplitTerminal.toFixed(2)}`;
          if (numSplitCredit > 0) {
            spText += `, Kredit: ₼${numSplitCredit.toFixed(2)} (${splitCreditBank} - ${splitCreditMonths} ay, Müqavilə: ₼${splitCreditContract.toFixed(2)})`;
          }
          spText += ']';
          dispatchNote = `Məhsul Satışı (Ödəniş: Qarışıq) ${spText}`;
        } else {
          dispatchNote = `Məhsul Satışı (Ödəniş: ${payName})`;
        }

        if (userCustomNote) {
          dispatchNote += ` [Qeyd: ${userCustomNote}]`;
        }

        // Append advance details if deposit
        if (paymentMethod === 'deposit') {
          const advNum = parseFloat(advanceAmount) || 0;
          dispatchNote += ` [Avans: ₼${advNum.toFixed(2)}] [Avans Alan: ${advanceRecipient}]`;
        }

        // Append seller info (authenticated staff or owner fallback)
        const sellerLabel = (currentStaff && currentStaff !== 'owner')
          ? (currentStaff.name || currentStaff.username)
          : (profile?.full_name || profile?.name || 'Sahib / İdarəçi');
        if (sellerLabel) {
          dispatchNote += ` [Satıcı: ${sellerLabel}]`;
        }

        // Append customer info if selected
        if (finalCustomerId) {
          const customerObj = customers.find(c => c.id === finalCustomerId);
          if (customerObj) {
            dispatchNote += ` [Müştəri: ${customerObj.name}${customerObj.phone ? ` (${customerObj.phone})` : ''}]`;
          }
        }

        // Append price and total info for full audit & history tracking
        const itemPrice = Number(item.price) || 0;
        const calc = cartItemCalculations[itemIdx] || { itGross: 0, itPerDisc: 0, itGlobalShare: 0, itTotalDisc: 0, itFinalTotal: 0 };
        const itemGross = calc.itGross;
        const itemDiscount = calc.itTotalDisc;
        const itemFinalTotal = calc.itFinalTotal;

        if (item.isGift) {
          dispatchNote += ` [🎁 HƏDİYYƏ (Dəyəri: ₼${Number(item.originalPrice || 0).toFixed(2)})]`;
        }
        dispatchNote += ` [Qiymət: ₼${itemPrice.toFixed(2)}]`;
        if (itemDiscount > 0) {
          if (calc.itPerDisc > 0 && calc.itGlobalShare === 0 && item.discountType === 'percent' && parseFloat(item.discount) > 0) {
            dispatchNote += ` [Endirim: ${parseFloat(item.discount)}% (-₼${itemDiscount.toFixed(2)})] [Məbləğ: ₼${itemFinalTotal.toFixed(2)}]`;
          } else {
            dispatchNote += ` [Endirim: ₼${itemDiscount.toFixed(2)}] [Məbləğ: ₼${itemFinalTotal.toFixed(2)}]`;
          }
        } else {
          dispatchNote += ` [Məbləğ: ₼${itemGross.toFixed(2)}]`;
        }

        // Link with created retail_sales ID for deletion & cancellation synchronization
        if (createdSaleId) {
          dispatchNote += ` [SaleID: ${createdSaleId}]`;
        }

        dispatchNote = channelPrefix + dispatchNote;

        const todayStr = getTodayLocalDate();
        const effectiveIssuedAt = (saleDate === todayStr) ? new Date().toISOString() : (saleDate || new Date().toISOString());

        const { error: dispatchError } = await supabase
          .from('stock_dispatches')
          .insert([{ 
            product_id: item.product_id,
            quantity: item.quantity,
            issued_at: effectiveIssuedAt,
            reason: 'sale',
            notes: dispatchNote,
            user_id: profile?.id,
            warehouse_id: warehouseId
          }]);

        if (dispatchError) throw dispatchError;

        // Update product stock quantity atomically
        const { error: updateError } = await adjustProductStockAtomic(
          supabase,
          item.product_id,
          -Number(item.quantity || 0)
        );

        if (updateError) throw updateError;
      }

      // 2. If payment method is Debt, Credit, or Split with credit portion
      if (paymentMethod === 'debt' || paymentMethod === 'credit' || (paymentMethod === 'split' && numSplitCredit > 0)) {
        const customer = customers.find(c => c.id === finalCustomerId);
        const currentDebt = Number(customer?.debt_balance || 0);
        
        const amountToLog = paymentMethod === 'credit' ? contractTotal : (paymentMethod === 'split' ? splitCreditContract : totalAmount);
        const newDebt = currentDebt + amountToLog;

        const productNames = cart.map(i => i.productName).join(', ');
        let descriptionText = `Satış (${productNames}). Borc yazıldı.`;
        if (paymentMethod === 'credit') {
          descriptionText = isFerrum 
            ? `Kredit (${selectedBank} - ${installmentMonths} ay) [${productNames}]: Müqavilə: ₼${contractTotal}, Kassaya: ₼${grossAmount.toFixed(2)}, Mənfəət: ₼${pureProfit.toFixed(2)}, Faiz: ${commissionRateDisplay.toFixed(3).replace(/\.?0+$/, '')}%`
            : `Kredit (${selectedBank} - ${installmentMonths} ay) [${productNames}]: Kassaya: ₼${grossAmount.toFixed(2)}, Mənfəət: ₼${pureProfit.toFixed(2)}, Faiz: ${commissionRateDisplay.toFixed(3).replace(/\.?0+$/, '')}%`;
          if (numDownpayment > 0) {
            const downLabel = downpaymentMethod === 'card' ? 'Kartdan karta' : downpaymentMethod === 'terminal' ? 'POS Terminal' : 'Nağd';
            descriptionText += ` (İlkin ödəniş: ₼${numDownpayment.toFixed(2)} [${downLabel}], Qalıq kredit: ₼${netAmount.toFixed(2)})`;
          }
        } else if (paymentMethod === 'split') {
          descriptionText = `Qarışıq Satışda Kredit Payı (${splitCreditBank} - ${splitCreditMonths} ay) [${productNames}]: Müqavilə: ₼${splitCreditContract.toFixed(2)}, Kassaya: ₼${splitGrossAmount.toFixed(2)}, Faiz: ${splitCommissionRateDisplay.toFixed(3).replace(/\.?0+$/, '')}%`;
        }

        // Log to customer_debts
        const { error: debtLogError } = await supabase
          .from('customer_debts')
          .insert([{
            user_id: profile?.id,
            customer_id: finalCustomerId,
            type: 'debt',
            amount: amountToLog,
            description: descriptionText
          }]);

        if (debtLogError) throw debtLogError;

        // Update customer balance
        const { error: custUpdateError } = await supabase
          .from('customers')
          .update({ debt_balance: newDebt })
          .eq('id', finalCustomerId);

        if (custUpdateError) throw custUpdateError;

        // Create credit contract & installments in DB
        if (paymentMethod === 'credit' || (paymentMethod === 'split' && numSplitCredit > 0)) {
          const cTotal = paymentMethod === 'credit' ? contractTotal : splitCreditContract;
          const cMonths = paymentMethod === 'credit' ? installmentMonths : splitCreditMonths;
          const cMonthly = paymentMethod === 'credit' ? monthlyPayment : splitCreditMonthly;
          const cBank = paymentMethod === 'credit' ? selectedBank : splitCreditBank;

          const { data: creditData, error: creditError } = await supabase
            .from('customer_credits')
            .insert([{
              user_id: profile?.id,
              customer_id: finalCustomerId,
              total_amount: cTotal,
              months: cMonths,
              monthly_payment: cMonthly,
              remaining_months: cMonths,
              notes: notes || (paymentMethod === 'split'
                ? `Qarışıq Satış Kredit Payı | Məhsul(lar): ${productNames} | Bank: ${cBank}, Müqavilə: ₼${cTotal}, Kassaya: ₼${splitGrossAmount.toFixed(2)}, Faiz: ${splitCommissionRateDisplay.toFixed(3).replace(/\.?0+$/, '')}%`
                : (isFerrum 
                    ? `Məhsul(lar): ${productNames} | Bank: ${cBank}, Müqavilə: ₼${cTotal}${numDownpayment > 0 ? ` (İlkin ödəniş: ₼${numDownpayment})` : ''}, Mənfəət: ₼${pureProfit.toFixed(2)}, Faiz: ${commissionRateDisplay.toFixed(3).replace(/\.?0+$/, '')}%`
                    : `Məhsul(lar): ${productNames} | Bank: ${cBank}, Müqavilə: ₼${cTotal}${numDownpayment > 0 ? ` (İlkin ödəniş: ₼${numDownpayment})` : ''}, Mənfəət: ₼${pureProfit.toFixed(2)}, Faiz: ${commissionRateDisplay.toFixed(3).replace(/\.?0+$/, '')}%`)),
              status: 'active'
            }])
            .select()
            .single();

          if (creditError) throw creditError;

          const installmentsToInsert = [];
          for (let i = 1; i <= cMonths; i++) {
            const dueDate = new Date();
            dueDate.setDate(dueDate.getDate() + (30 * i));
            installmentsToInsert.push({
              credit_id: creditData.id,
              month_number: i,
              amount: cMonthly,
              due_date: dueDate.toISOString().split('T')[0],
              status: 'unpaid'
            });
          }

          const { error: instError } = await supabase
            .from('customer_credit_installments')
            .insert(installmentsToInsert);

          if (instError) throw instError;
        }
      }

      const custObj = customers.find(c => c.id === finalCustomerId);
      const finalReceiptTotal = paymentMethod === 'credit' 
        ? (numDownpayment > 0 ? (contractTotal + numDownpayment) : contractTotal) 
        : (paymentMethod === 'birmarket' ? grossAmount : finalTotal);
      const receiptData = {
        receiptNumber: `${Date.now().toString().slice(-4)}`,
        transactionId: createdSaleId || Date.now().toString().slice(-6),
        date: saleDate ? new Date(saleDate) : new Date(),
        storeName: 'Rast musiqi alətləri mağazası',
        warehouseName: currentWarehouseName || 'Əsas Anbar / Mağaza',
        customerName: custObj?.name || (finalCustomerId ? 'Müştəri' : ''),
        customerPhone: custObj?.phone || '',
        paymentMethod,
        channel: paymentMethod === 'credit' ? `${salesChannel || 'Mağaza'} (Kredit - ${selectedBank})` : paymentMethod === 'birmarket' ? 'Birmarket' : salesChannel,
        items: cart.map((item, idx) => {
          const itemPrice = Number(item.price) || 0;
          const calc = cartItemCalculations[idx] || { itTotalDisc: 0, itFinalTotal: 0 };
          return {
            name: item.name || item.productName || 'Məhsul',
            barcode: item.barcode || '',
            quantity: item.quantity || 1,
            unit: item.unit || 'əd',
            price: itemPrice,
            originalPrice: item.originalPrice || itemPrice,
            isGift: Boolean(item.isGift),
            total: item.isGift ? 0 : calc.itFinalTotal,
            discount: item.isGift ? (item.originalPrice || itemPrice) : calc.itTotalDisc
          };
        }),
        subtotal: grossCartTotal,
        discountAmount: discountAmount,
        total: finalReceiptTotal,
        creditDetails: paymentMethod === 'credit' ? {
          bank: selectedBank,
          months: installmentMonths,
          monthlyPayment: monthlyPayment,
          markupPercent: commissionRateDisplay || 0,
          contractTotal: contractTotal
        } : null,
        splitDetails: paymentMethod === 'split' ? {
          cash: numSplitCash,
          card: numSplitCard,
          terminal: numSplitTerminal,
          credit: numSplitCredit,
          creditBank: splitCreditBank,
          creditMonths: splitCreditMonths,
          creditContract: splitCreditContract
        } : null,
        downpaymentDetails: (paymentMethod === 'credit' && numDownpayment > 0) ? {
          amount: numDownpayment,
          method: downpaymentMethod === 'card' ? 'Kartdan karta' : downpaymentMethod === 'terminal' ? 'POS Terminal' : 'Nağd',
          financedAmount: netAmount
        } : null,
        notes: notes || '',
        depositDetails: paymentMethod === 'deposit' ? {
          advanceAmount: parseFloat(advanceAmount) || 0,
          advanceRecipient: advanceRecipient || '',
          remainingBalance: Math.max(0, finalReceiptTotal - (parseFloat(advanceAmount) || 0))
        } : null,
        paperWidth: '57mm'
      };

      toast.success(t('retail.saleSuccess') || 'Satış uğurla başa çatdı');
      onSaleComplete();

      // Auto send to warehouse order / assembly queue if enabled for this store branch (never for direct Anbar sales)
      if (warehouseAutoSend && !isCentralWarehouseName(currentWarehouseName)) {
        try {
          const orderItems = cart.map((item, idx) => {
            const itemPrice = Number(item.price) || 0;
            const calc = cartItemCalculations[idx] || { itFinalTotal: 0 };
            const itemFinal = calc.itFinalTotal;
            return {
              product_id: item.product_id,
              name: item.name || item.productName || 'Məhsul',
              barcode: item.barcode || item.article_number || '',
              article: item.article_number || item.barcode || '',
              quantity: Number(item.quantity || 1),
              unit: item.unit || 'əd',
              price: itemPrice,
              total: item.isGift ? 0 : itemFinal,
              channel: paymentMethod === 'credit' ? `${salesChannel || 'Mağaza'} (Kredit - ${selectedBank})` : paymentMethod === 'birmarket' ? 'Birmarket' : salesChannel,
              saleRef: createdSaleId ? `#SALE-${createdSaleId}` : '',
              sellerName: currentStaff?.name || currentStaff?.username || profile?.full_name || 'Kassir',
              date: new Date()
            };
          });

          createWarehousePrintJob({
            warehouseId,
            warehouseName: currentWarehouseName || 'Anbar',
            staffName: currentStaff?.name || currentStaff?.username || profile?.full_name || 'Kassir',
            items: orderItems,
            userId: profile?.id
          }).catch(err => console.warn('Auto warehouse print job background err:', err));
        } catch (jobErr) {
          console.warn('Could not queue warehouse print job:', jobErr);
        }
      }

      try {
        printThermalReceipt57mm(receiptData);
      } catch (printErr) {
        console.warn('Auto print notice:', printErr);
      }

      // Accrue staff product bonuses for any bonus items sold
      const bonusRes = await accrueProductBonuses(supabase, {
        userId: profile?.id,
        staffId: (currentStaff && currentStaff !== 'owner') ? currentStaff.id : null,
        sellerName: (currentStaff && currentStaff !== 'owner')
          ? (currentStaff.name || currentStaff.username || '')
          : '',
        saleId: createdSaleId,
        items: cart.map((it, idx) => ({
          productName: it.productName,
          quantity: it.quantity,
          bonusPercent: Number(
            it.bonusPercent ||
            (products.find((p) => p.id === it.product_id)?.bonus_percent) ||
            0
          ),
          isGift: Boolean(it.isGift),
          netTotal: it.isGift ? 0 : Number(cartItemCalculations[idx]?.itFinalTotal ?? 0),
        })),
      });
      if (bonusRes?.accrued > 0) {
        toast.success(
          i18n.language === 'az'
            ? `Heyət bonusu hesablandı: +₼${bonusRes.accrued.toFixed(2)}`
            : `Начислен бонус сотруднику: +₼${bonusRes.accrued.toFixed(2)}`
        );
      }

      setCompletedSaleReceipt(receiptData);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  };

  const paymentMethods = [
    { value: 'cash', label: i18n.language === 'az' ? 'Nağd' : i18n.language === 'ru' ? 'Наличные' : 'Cash' },
    { value: 'card', label: i18n.language === 'az' ? 'Kartdan karta' : i18n.language === 'ru' ? 'С карты на карту' : 'Card to card' },
    { value: 'terminal', label: i18n.language === 'az' ? 'POS Terminal' : i18n.language === 'ru' ? 'POS Терминал' : 'POS Terminal' },
    { value: 'split', label: i18n.language === 'az' ? 'Qarışıq (Bölünmüş)' : i18n.language === 'ru' ? 'Разделение платежа' : 'Split Payment' },
    { value: 'credit', label: i18n.language === 'az' ? 'Kredit (Hissə-hissə)' : i18n.language === 'ru' ? 'В кредит (Рассрочка)' : 'Credit (Installments)' },
    { value: 'birmarket', label: 'Birmarket' }
  ];

  const handleModalClose = () => {
    setCompletedSaleReceipt(null);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm z-[9999] flex flex-col overflow-hidden" onClick={handleModalClose}>
        <div 
          className="bg-white w-full h-full max-w-full max-h-full flex-1 flex flex-col overflow-hidden animate-in fade-in"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex justify-between items-center px-4 py-3 sm:px-6 sm:py-4 border-b border-gray-100 bg-gray-50/50 shrink-0">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-blue-100 text-merkez-blue flex items-center justify-center shrink-0">
                <DollarSign className="w-5 h-5 sm:w-6 sm:h-6" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg lg:text-xl font-bold text-gray-900 leading-tight">{i18n.language === 'az' ? 'Məhsul Satışı' : i18n.language === 'ru' ? 'Продажа товара' : 'Sell Product'}</h3>
                <p className="text-[11px] sm:text-xs text-gray-500 font-medium">{i18n.language === 'az' ? 'Məhsul satışını rəsmiləşdirin və anbardan çıxarın' : i18n.language === 'ru' ? 'Оформите продажу товаров со склада' : 'Register warehouse product sale'}</p>
              </div>
            </div>
            <button onClick={handleModalClose} className="text-gray-400 hover:text-gray-600 transition-colors p-2 rounded-xl hover:bg-gray-100">
              <X className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 lg:p-6 flex flex-col">
            <div className="flex flex-col lg:grid lg:grid-cols-12 gap-4 lg:gap-6 flex-1 min-h-0">
              {/* Sidebar Info (Sale Parameters) */}
              <div className="lg:col-span-5 space-y-4 lg:overflow-y-auto pr-1 pb-4 lg:max-h-full shrink-0 lg:shrink">
                <div className="bg-gray-50/50 p-4 sm:p-5 rounded-2xl border border-gray-100 space-y-3.5">
                  <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest px-1">{i18n.language === 'az' ? 'Satış Parametrləri' : i18n.language === 'ru' ? 'Параметры продажи' : 'Sale Parameters'}</h4>
                  
                  <DatePicker 
                    label={i18n.language === 'az' ? 'Satış Tarixi' : i18n.language === 'ru' ? 'Дата продажи' : 'Sale Date'}
                    value={saleDate}
                    onChange={val => setSaleDate(val)}
                  />

                  <div>
                    <div className="flex items-center justify-between mb-2 px-1">
                      <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest">{i18n.language === 'az' ? 'Müştəri' : i18n.language === 'ru' ? 'Клиент' : 'Customer'}</label>
                      <button
                        type="button"
                        onClick={() => setShowAddCustomer(true)}
                        className="text-[10px] font-black text-merkez-blue hover:text-blue-700 uppercase tracking-widest"
                      >
                        + {i18n.language === 'az' ? 'Yeni Müştəri' : i18n.language === 'ru' ? 'Новый клиент' : 'New Customer'}
                      </button>
                    </div>
                    <Dropdown 
                      value={selectedCustomerId}
                      onChange={val => setSelectedCustomerId(val)}
                      buttonClassName="rounded-xl px-5 py-3"
                      options={[
                        { value: '', label: i18n.language === 'az' ? 'Anonim Müştəri' : i18n.language === 'ru' ? 'Анонимный клиент' : 'Walk-in Guest' },
                        ...customers.map(c => ({ 
                          value: c.id, 
                          label: `${c.name} (${c.phone || '—'}) — Borc: ₼${Number(c.debt_balance || 0).toFixed(2)}` 
                        }))
                      ]}
                      searchable={true}
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2 px-1">{i18n.language === 'az' ? 'Ödəniş növü' : i18n.language === 'ru' ? 'Способ оплаты' : 'Payment Method'}</label>
                    <Dropdown 
                      value={paymentMethod}
                      onChange={val => setPaymentMethod(val)}
                      buttonClassName="rounded-xl px-5 py-3"
                      options={paymentMethods}
                    />
                  </div>

                  {paymentMethod !== 'birmarket' && (
                    <div>
                      <div className="flex items-center justify-between mb-2 px-1">
                        <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest">
                          {i18n.language === 'az' ? 'Satış kanalı' : 'Канал продажи'}
                        </label>
                        <button
                          type="button"
                          onClick={() => { setShowAddChannel(v => !v); setTimeout(() => newChannelInputRef.current?.focus(), 50); }}
                          className="flex items-center gap-1 text-[10px] font-bold text-blue-600 hover:text-blue-700 transition-colors"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          {i18n.language === 'az' ? 'Yeni kanal' : 'Новый канал'}
                        </button>
                      </div>

                      {/* Add new channel inline form */}
                      {showAddChannel && (
                        <div className="flex gap-2 mb-2 animate-in fade-in slide-in-from-top-1 duration-150">
                          <input
                            ref={newChannelInputRef}
                            type="text"
                            value={newChannelName}
                            onChange={e => setNewChannelName(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') handleAddChannel(); if (e.key === 'Escape') { setShowAddChannel(false); setNewChannelName(''); } }}
                            placeholder={i18n.language === 'az' ? 'Kanal adı...' : 'Название канала...'}
                            className="flex-1 rounded-lg border border-blue-200 bg-blue-50/40 px-3 py-2 text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-400"
                          />
                          <button
                            type="button"
                            onClick={handleAddChannel}
                            className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-black transition-colors"
                          >
                            {i18n.language === 'az' ? 'Əlavə et' : 'Добавить'}
                          </button>
                          <button
                            type="button"
                            onClick={() => { setShowAddChannel(false); setNewChannelName(''); }}
                            className="px-2 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-500 transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      )}

                      <Dropdown
                        value={salesChannel}
                        onChange={val => setSalesChannel(val)}
                        buttonClassName="rounded-xl px-5 py-3"
                        options={allChannels}
                      />

                      {/* Show delete button for custom channels */}
                      {customChannels.includes(salesChannel) && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomChannel(salesChannel)}
                          className="mt-1.5 flex items-center gap-1 text-[10px] font-bold text-rose-500 hover:text-rose-700 transition-colors px-1"
                        >
                          <Trash2 className="w-3 h-3" />
                          {i18n.language === 'az' ? `"${salesChannel}" kanalını sil` : `Удалить канал "${salesChannel}"`}
                        </button>
                      )}
                    </div>
                  )}

                  {paymentMethod === 'split' && (
                    <div className="bg-gradient-to-br from-indigo-50/60 to-blue-50/40 border border-indigo-100/80 p-4 rounded-2xl space-y-3.5 animate-in fade-in slide-in-from-top-2">
                      <div className="flex items-center justify-between pb-2 border-b border-indigo-100/60">
                        <div>
                          <h5 className="text-xs font-black text-gray-900 uppercase tracking-wider flex items-center gap-1.5">
                            <CreditCard className="w-4 h-4 text-indigo-600" />
                            {i18n.language === 'az' ? 'Qarışıq Ödəniş Bölgüsü' : 'Разделение платежа'}
                          </h5>
                          <p className="text-[10px] text-gray-500 font-medium">
                            {i18n.language === 'az' ? 'Məbləği ödəniş növləri üzrə bölün' : 'Распределите сумму по видам оплаты'}
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] font-bold text-gray-400 block uppercase tracking-wider">
                            {i18n.language === 'az' ? 'Yekun' : 'Итого'}
                          </span>
                          <span className="text-sm font-black text-gray-900">
                            ₼{finalTotal.toFixed(2)}
                          </span>
                        </div>
                      </div>

                      {/* 1. Nağd */}
                      <div>
                        <div className="flex items-center justify-between mb-1 px-1">
                          <label className="text-[11px] font-black text-gray-700 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            {i18n.language === 'az' ? 'Nağd' : 'Наличные'}
                          </label>
                          {remainingSplit > 0 && numSplitCash === 0 && (
                            <button
                              type="button"
                              onClick={() => fillRemainingSplit('cash')}
                              className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100/70 px-2 py-0.5 rounded-md transition-colors"
                            >
                              {i18n.language === 'az' ? '+ Qalığı yaz' : '+ Остаток'} (₼{remainingSplit.toFixed(2)})
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">₼</span>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            placeholder="0.00"
                            value={splitCash}
                            onChange={(e) => setSplitCash(e.target.value)}
                            className="w-full pl-7 pr-3 py-2 bg-white border border-gray-200/80 rounded-xl text-xs font-bold text-gray-900 focus:outline-none focus:border-indigo-500 shadow-sm"
                          />
                        </div>
                      </div>

                      {/* 2. Kartdan karta */}
                      <div>
                        <div className="flex items-center justify-between mb-1 px-1">
                          <label className="text-[11px] font-black text-gray-700 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-blue-500" />
                            {i18n.language === 'az' ? 'Kartdan karta' : 'С карты на карту'}
                          </label>
                          {remainingSplit > 0 && numSplitCard === 0 && (
                            <button
                              type="button"
                              onClick={() => fillRemainingSplit('card')}
                              className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100/70 px-2 py-0.5 rounded-md transition-colors"
                            >
                              {i18n.language === 'az' ? '+ Qalığı yaz' : '+ Остаток'} (₼{remainingSplit.toFixed(2)})
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">₼</span>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            placeholder="0.00"
                            value={splitCard}
                            onChange={(e) => setSplitCard(e.target.value)}
                            className="w-full pl-7 pr-3 py-2 bg-white border border-gray-200/80 rounded-xl text-xs font-bold text-gray-900 focus:outline-none focus:border-indigo-500 shadow-sm"
                          />
                        </div>
                      </div>

                      {/* 3. POS Terminal */}
                      <div>
                        <div className="flex items-center justify-between mb-1 px-1">
                          <label className="text-[11px] font-black text-gray-700 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-cyan-500" />
                            {i18n.language === 'az' ? 'POS Terminal' : 'POS Терминал'}
                          </label>
                          {remainingSplit > 0 && numSplitTerminal === 0 && (
                            <button
                              type="button"
                              onClick={() => fillRemainingSplit('terminal')}
                              className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100/70 px-2 py-0.5 rounded-md transition-colors"
                            >
                              {i18n.language === 'az' ? '+ Qalığı yaz' : '+ Остаток'} (₼{remainingSplit.toFixed(2)})
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">₼</span>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            placeholder="0.00"
                            value={splitTerminal}
                            onChange={(e) => setSplitTerminal(e.target.value)}
                            className="w-full pl-7 pr-3 py-2 bg-white border border-gray-200/80 rounded-xl text-xs font-bold text-gray-900 focus:outline-none focus:border-indigo-500 shadow-sm"
                          />
                        </div>
                      </div>

                      {/* 4. Kredit hissəsi */}
                      <div className="pt-2 border-t border-indigo-100/60">
                        <div className="flex items-center justify-between mb-1 px-1">
                          <label className="text-[11px] font-black text-gray-700 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-purple-500" />
                            {i18n.language === 'az' ? 'Kredit payı (istəyə görə)' : 'Доля в кредит (опционально)'}
                          </label>
                          {remainingSplit > 0 && numSplitCredit === 0 && (
                            <button
                              type="button"
                              onClick={() => fillRemainingSplit('credit')}
                              className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100/70 px-2 py-0.5 rounded-md transition-colors"
                            >
                              {i18n.language === 'az' ? '+ Qalığı yaz' : '+ Остаток'} (₼{remainingSplit.toFixed(2)})
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">₼</span>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            placeholder="0.00"
                            value={splitCredit}
                            onChange={(e) => setSplitCredit(e.target.value)}
                            className="w-full pl-7 pr-3 py-2 bg-white border border-gray-200/80 rounded-xl text-xs font-bold text-gray-900 focus:outline-none focus:border-indigo-500 shadow-sm"
                          />
                        </div>

                        {numSplitCredit > 0 && (
                          <div className="mt-2.5 p-3 rounded-xl bg-white border border-indigo-100 space-y-2">
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="block text-[9px] font-black text-gray-400 uppercase tracking-widest">
                                    {i18n.language === 'az' ? 'Bank' : 'Банк'}
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => toggleZeroInterest(splitCreditBank)}
                                    className={`px-1.5 py-0.5 rounded text-[8.5px] font-bold transition-all ${
                                      isSplitZeroInterest ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                                    }`}
                                    title={isSplitZeroInterest ? 'Faizsiz rejimi söndür' : '0% Faizsiz aktivləşdir'}
                                  >
                                    {isSplitZeroInterest ? '✓ 0% Faizsiz' : '0% et'}
                                  </button>
                                </div>
                                <Dropdown
                                  value={splitCreditBank}
                                  onChange={(val) => setSplitCreditBank(val)}
                                  menuWidth={170}
                                  buttonClassName="w-full rounded-lg px-2.5 py-1.5 text-xs font-bold text-gray-700 bg-gray-50 border border-gray-100 shadow-sm"
                                  options={getMergedBankList(bankSettings).map(b => ({
                                    value: b,
                                    label: `${b}${zeroInterestBanks[b] ? ' (0%)' : ''}`
                                  }))}
                                />
                              </div>
                              <div>
                                <label className="block text-[9px] font-black text-gray-400 uppercase tracking-widest mb-1">
                                  {i18n.language === 'az' ? 'Müddət' : 'Срок'}
                                </label>
                                <Dropdown
                                  value={splitCreditMonths}
                                  onChange={(val) => setSplitCreditMonths(Number(val))}
                                  menuWidth={110}
                                  buttonClassName="w-full rounded-lg px-2.5 py-1.5 text-xs font-bold text-gray-700 bg-gray-50 border border-gray-100 shadow-sm"
                                  options={(splitActiveMonths.length > 0 ? splitActiveMonths : [2, 3, 6, 9, 12, 18, 24]).map(m => ({
                                    value: m,
                                    label: `${m} ay`
                                  }))}
                                />
                              </div>
                            </div>

                            {/* Detailed Calculations Panel for Split Credit */}
                            <div className="bg-gray-50/80 border border-indigo-100/80 p-3.5 rounded-xl space-y-2.5 text-xs font-bold text-gray-500 shadow-xs">
                              <div className="flex justify-between items-center">
                                <span>{i18n.language === 'az' ? 'Məhsulun dəyəri:' : 'Стоимость товара:'}</span>
                                <span className="text-gray-900 font-black text-xs">₼<AnimatedNumber value={numSplitCredit} /></span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span>{i18n.language === 'az' ? 'Faiz dərəcəsi:' : 'Процентная ставка:'}</span>
                                <span className={`${isSplitZeroInterest ? 'text-emerald-600' : 'text-orange-500'} font-black text-xs`}>
                                  {isSplitZeroInterest ? '0.00% (Faizsiz)' : <><AnimatedNumber value={splitCommissionRateDisplay} format={v => v.toFixed(3).replace(/\.?0+$/, '')} />%</>}
                                </span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span>{i18n.language === 'az' ? 'Cəmi:' : 'Итого (Цена + Процент):'}</span>
                                <span className="text-gray-900 font-black text-xs">₼<AnimatedNumber value={splitCreditContract} /></span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span>{i18n.language === 'az' ? 'Faiz məbləği (Manatla):' : 'Сумма процента (В манатах):'}</span>
                                <span className="text-orange-500 font-black text-xs">₼<AnimatedNumber value={splitCreditContract - numSplitCredit} /></span>
                              </div>

                              {splitCreditBank === 'Kapital Kredit 35' || splitCreditBank === 'Ideal Kredit' ? (
                                <>
                                  <div className="flex justify-between items-center border-t border-gray-100 pt-2">
                                    <span className="text-gray-900 font-black text-xs">{i18n.language === 'az' ? 'Aylıq ödəniş:' : 'Ежемесячный платеж:'}</span>
                                    <span className="text-merkez-blue font-black text-sm">₼<AnimatedNumber value={splitMonthlyPayment} /> / {i18n.language === 'az' ? 'ay' : 'мес'}</span>
                                  </div>
                                  <div className="flex justify-between items-center">
                                    <span className="text-gray-900 font-black text-xs">{i18n.language === 'az' ? 'Kredit şöbəsinə göndərilən məbləğ:' : 'Сумма отправленная в кредит. отдел:'}</span>
                                    <span className="text-gray-900 font-black text-xs">₼<AnimatedNumber value={splitKapital35KreditMebleg} /></span>
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div className="flex justify-between items-center border-t border-gray-100 pt-2">
                                    <span className="text-gray-900 font-black text-xs">{i18n.language === 'az' ? 'Kredit şöbəsinə göndərilən məbləğ:' : 'Сумма отправленная в кредит. отдел:'}</span>
                                    <span className="text-gray-900 font-black text-xs">₼<AnimatedNumber value={Math.ceil(splitCreditContract)} /></span>
                                  </div>
                                  <div className="flex justify-between items-center">
                                    <span className="text-gray-900 font-black text-xs">{i18n.language === 'az' ? 'Aylıq ödəniş:' : 'Ежемесячный платеж:'}</span>
                                    <span className="text-merkez-blue font-black text-sm">₼<AnimatedNumber value={splitMonthlyPayment} /> / {i18n.language === 'az' ? 'ay' : 'мес'}</span>
                                  </div>
                                </>
                              )}

                              <div className="flex justify-between items-center">
                                <span className="text-gray-900 font-black text-xs">{i18n.language === 'az' ? 'Kassaya vurulan məbləğ:' : 'Сумма в кассу:'}</span>
                                <span className="text-gray-900 font-black text-xs">₼<AnimatedNumber value={splitGrossAmount} /></span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span className="text-gray-955 font-black text-xs">{i18n.language === 'az' ? 'Alver cədvəlinə yazılan məbləğ:' : 'Сумма записи в торговлю:'}</span>
                                <span className="text-gray-900 font-black text-xs">₼<AnimatedNumber value={numSplitCredit} /></span>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Live Status indicator */}
                      <div className={`p-2.5 rounded-xl border flex items-center justify-between text-xs transition-colors ${
                        Math.abs(remainingSplit) < 0.01
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : remainingSplit > 0
                            ? 'bg-amber-50 border-amber-200 text-amber-800'
                            : 'bg-red-50 border-red-200 text-red-800'
                      }`}>
                        <span className="font-bold flex items-center gap-1.5">
                          {Math.abs(remainingSplit) < 0.01 ? (
                            <>
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                              {i18n.language === 'az' ? 'Məbləğ tam bölüşdürüldü' : 'Сумма распределена полностью'}
                            </>
                          ) : remainingSplit > 0 ? (
                            <>
                              <AlertCircle className="w-4 h-4 text-amber-600" />
                              {i18n.language === 'az' ? 'Çatışmayan qalıq:' : 'Не хватает:'}
                            </>
                          ) : (
                            <>
                              <AlertCircle className="w-4 h-4 text-red-600" />
                              {i18n.language === 'az' ? 'Artıq daxil edilib:' : 'Переплата:'}
                            </>
                          )}
                        </span>
                        <span className="font-black text-sm">
                          {Math.abs(remainingSplit) < 0.01
                            ? `₼${finalTotal.toFixed(2)}`
                            : `₼${Math.abs(remainingSplit).toFixed(2)}`
                          }
                        </span>
                      </div>
                    </div>
                  )}

                  {paymentMethod === 'credit' && (
                    <div className="bg-blue-50/40 border border-blue-100/50 p-4 rounded-xl space-y-4 animate-in fade-in slide-in-from-top-2">
                      <div className="grid grid-cols-2 gap-3 items-end">
                        <div className={birmarketNoCommission ? 'col-span-2' : ''}>
                          <label className="block text-[10px] font-black uppercase tracking-widest mb-1.5 px-1 flex items-center justify-between">
                            <span className={birmarketNoCommission ? 'text-emerald-700' : 'text-gray-400'}>
                              {birmarketNoCommission
                                ? (i18n.language === 'az' ? 'Satış qiyməti (Birmarket)' : 'Цена продажи (Birmarket)')
                                : (i18n.language === 'az' ? 'Məhsulun ana dəyəri' : 'Базовая цена')}
                            </span>
                            {birmarketNoCommission && (
                              <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                                {i18n.language === 'az' ? 'Əl ilə daxil edilir' : 'Вручную'}
                              </span>
                            )}
                          </label>
                          <input
                            type="number"
                            step="any"
                            value={basePriceInput}
                            onChange={(e) => setBasePriceInput(e.target.value)}
                            onFocus={e => { if (e.target.value === '0' || e.target.value === 0) setBasePriceInput(''); }}
                            className={`w-full px-3 py-2 bg-white border rounded-xl text-xs font-bold focus:outline-none focus:border-merkez-blue shadow-sm ${
                              birmarketNoCommission 
                                ? 'border-emerald-300 ring-2 ring-emerald-100/70 text-emerald-900 font-black text-sm' 
                                : 'border-gray-100'
                            }`}
                          />
                        </div>

                        {!birmarketNoCommission && (
                          <div>
                            <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5 px-1">
                              {i18n.language === 'az' ? 'Əlavə qiymət' : 'Доп. наценка'}
                            </label>
                            <input
                              type="number"
                              step="any"
                              value={extraMarkup}
                              onChange={(e) => setExtraMarkup(e.target.value)}
                              onFocus={e => { if (e.target.value === '0' || e.target.value === 0) setExtraMarkup(''); }}
                              className="w-full px-3 py-2 bg-white border border-gray-100 rounded-xl text-xs font-bold focus:outline-none focus:border-merkez-blue shadow-sm"
                            />
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5 px-1">
                          <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                            {i18n.language === 'az' ? 'Seçilən Bank' : 'Выбор Банка'}
                          </label>
                          <button
                            type="button"
                            onClick={() => toggleZeroInterest(selectedBank)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-bold transition-all shadow-xs ${
                              isZeroInterest
                                ? 'bg-emerald-600 text-white ring-2 ring-emerald-300'
                                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                            }`}
                            title={isZeroInterest ? 'Faizsiz rejimi söndür' : '0% Faizsiz aktivləşdir'}
                          >
                            <span>{isZeroInterest ? '✓ 0% Faizsiz' : '0% Faizsiz et'}</span>
                            <span className={`w-6 h-3.5 flex items-center rounded-full p-0.5 transition-colors ${isZeroInterest ? 'bg-emerald-800 justify-end' : 'bg-gray-300 justify-start'}`}>
                              <span className="w-2.5 h-2.5 rounded-full bg-white shadow-xs"></span>
                            </span>
                          </button>
                        </div>
                        <Dropdown
                          value={selectedBank}
                          onChange={(val) => setSelectedBank(val)}
                          buttonClassName="w-full rounded-xl px-4 py-2.5 text-xs font-bold text-gray-700 bg-white border border-gray-100 hover:border-merkez-blue shadow-sm"
                          options={getMergedBankList(bankSettings).map(b => ({
                            value: b,
                            label: `${b}${zeroInterestBanks[b] ? ' (0% Faizsiz)' : ''}`
                          }))}
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5 px-1">
                          {i18n.language === 'az' ? 'Kredit müddəti' : 'Срок кредита'}
                        </label>
                        <Dropdown
                          value={installmentMonths}
                          onChange={(val) => setInstallmentMonths(Number(val))}
                          buttonClassName="w-full rounded-xl px-4 py-2.5 text-xs font-bold text-gray-700 bg-white border border-gray-100 hover:border-merkez-blue shadow-sm"
                          options={activeMonths.map(m => {
                            const pct = getBankPercentForMonth(m);
                            const pctStr = pct > 0 ? ` (${pct.toFixed(2).replace(/\.?0+$/, '')}%)` : '';
                            return {
                              value: m,
                              label: (i18n.language === 'az' ? `${m} ay` : `${m} ${m === 1 ? 'месяц' : m >= 2 && m <= 4 ? 'месяца' : 'месяцев'}`) + pctStr
                            };
                          })}
                        />
                      </div>

                      {/* Downpayment for Credit */}
                      <div className="pt-3 border-t border-blue-100/70 space-y-2">
                        <div className="grid grid-cols-2 gap-3 items-end">
                          <div>
                            <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1.5 px-1">
                              {i18n.language === 'az' ? 'İlkin ödəniş (varsa)' : 'Первоначальный взнос'}
                            </label>
                            <div className="relative">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">₼</span>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                max={rawBasePrice}
                                placeholder="0.00"
                                value={downpaymentAmount}
                                onChange={(e) => setDownpaymentAmount(e.target.value)}
                                className="w-full pl-7 pr-3 py-2 bg-white border border-gray-100 rounded-xl text-xs font-bold text-gray-900 focus:outline-none focus:border-merkez-blue shadow-sm"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1.5 px-1">
                              {i18n.language === 'az' ? 'İlkin ödəniş üsulu' : 'Способ взноса'}
                            </label>
                            <Dropdown
                              value={downpaymentMethod}
                              onChange={(val) => setDownpaymentMethod(val)}
                              menuWidth={140}
                              buttonClassName="w-full rounded-xl px-3 py-2 text-xs font-bold text-gray-700 bg-white border border-gray-100 hover:border-merkez-blue shadow-sm"
                              options={[
                                { value: 'cash', label: i18n.language === 'az' ? 'Nağd' : 'Наличные' },
                                { value: 'card', label: i18n.language === 'az' ? 'Kartdan karta' : 'С карты на карту' },
                                { value: 'terminal', label: i18n.language === 'az' ? 'POS Terminal' : 'POS Терминал' }
                              ]}
                            />
                          </div>
                        </div>

                        {numDownpayment > 0 && (
                          <div className="p-2.5 rounded-xl bg-blue-100/70 border border-blue-200/60 flex items-center justify-between text-xs font-bold">
                            <span className="text-gray-700">
                              {i18n.language === 'az' ? 'Kreditə verilən qalıq məbləğ:' : 'Сумма в кредит:'}
                            </span>
                            <span className="text-merkez-blue font-black text-sm">
                              ₼{netAmount.toFixed(2)}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Calculations Panel */}
                      <div className="bg-white/80 border border-blue-100/30 p-4 rounded-xl space-y-3 text-sm font-bold text-gray-500">
                        {isZeroInterest && (
                          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold animate-fadeIn">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>{i18n.language === 'az' ? '0% Faizsiz Kredit Aksiyası: Bank faizi və komissiya 0 ₼ hesablanır.' : '0% Беспроцентная акция: Комиссия и проценты банка 0 ₼.'}</span>
                          </div>
                        )}
                        {numDownpayment > 0 && (
                          <div className="flex justify-between items-center text-xs font-bold text-emerald-700 bg-emerald-50/80 p-2.5 rounded-xl border border-emerald-100">
                            <span>{i18n.language === 'az' ? 'İlkin ödəniş (Nağd/Kart):' : 'Первоначальный взнос:'}</span>
                            <span className="font-black text-sm">₼{numDownpayment.toFixed(2)} ({downpaymentMethod === 'card' ? 'Kartdan karta' : downpaymentMethod === 'terminal' ? 'POS Terminal' : 'Nağd'})</span>
                          </div>
                        )}
                        <div className="flex justify-between items-center">
                          <span>{i18n.language === 'az' ? (numDownpayment > 0 ? 'Kreditə verilən məbləğ:' : 'Məhsulun dəyəri:') : (numDownpayment > 0 ? 'Сумма в кредит:' : 'Стоимость товара:')}</span>
                          <span className="text-gray-900 font-black text-sm">₼<AnimatedNumber value={netAmount} /></span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span>{i18n.language === 'az' ? 'Faiz dərəcəsi:' : 'Процентная ставка:'}</span>
                          <span className={`${isZeroInterest ? 'text-emerald-600' : 'text-orange-500'} font-black text-sm`}>
                            {isZeroInterest ? '0.00% (Faizsiz)' : <><AnimatedNumber value={commissionRateDisplay} format={v => v.toFixed(3).replace(/\.?0+$/, '')} />%</>}
                          </span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span>{i18n.language === 'az' ? 'Cəmi:' : 'Итого (Цена + Процент):'}</span>
                          <span className="text-gray-900 font-black text-sm">₼<AnimatedNumber value={contractTotal} /></span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span>{i18n.language === 'az' ? 'Faiz məbləği (Manatla):' : 'Сумма процента (В манатах):'}</span>
                          <span className={`${isZeroInterest ? 'text-emerald-600' : 'text-orange-500'} font-black text-sm`}>
                            ₼<AnimatedNumber value={contractTotal - netAmount} />
                          </span>
                        </div>
                        {selectedBank === 'Kapital Kredit 35' || selectedBank === 'Ideal Kredit' ? (
                          <>
                            <div className="flex justify-between items-center border-t border-gray-100 pt-2.5">
                              <span className="text-gray-900 font-black text-sm">{i18n.language === 'az' ? 'Aylıq ödəniş:' : 'Ежемесячный платеж:'}</span>
                              <span className="text-merkez-blue font-black text-lg">₼<AnimatedNumber value={monthlyPayment} /> / {i18n.language === 'az' ? 'ay' : 'мес'}</span>
                            </div>
                            <div className="flex justify-between items-center">
                              <span className="text-gray-900 font-black text-sm">{i18n.language === 'az' ? 'Kredit şöbəsinə göndərilən məbləğ:' : 'Сумма отправленная в кредит. отдел:'}</span>
                              <span className="text-gray-900 font-black text-base">₼<AnimatedNumber value={kapital35KreditMebleg} /></span>
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="flex justify-between items-center border-t border-gray-100 pt-2.5">
                              <span className="text-gray-900 font-black text-sm">{i18n.language === 'az' ? 'Kredit şöbəsinə göndərilən məbləğ:' : 'Сумма отправленная в кредит. отдел:'}</span>
                              <span className="text-gray-900 font-black text-base">₼<AnimatedNumber value={Math.ceil(contractTotal)} /></span>
                            </div>
                            <div className="flex justify-between items-center">
                              <span className="text-gray-900 font-black text-sm">{i18n.language === 'az' ? 'Aylıq ödəniş:' : 'Ежемесячный платеж:'}</span>
                              <span className="text-merkez-blue font-black text-lg">₼<AnimatedNumber value={monthlyPayment} /> / {i18n.language === 'az' ? 'ay' : 'мес'}</span>
                            </div>
                          </>
                        )}
                        <div className="flex justify-between items-center">
                          <span className="text-gray-900 font-black text-sm">{i18n.language === 'az' ? 'Kassaya vurulan məbləğ:' : 'Сумма в кассу:'}</span>
                          <span className="text-gray-900 font-black text-base">₼<AnimatedNumber value={grossAmount} /></span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-gray-955 font-black text-sm">{i18n.language === 'az' ? 'Alver cədvəlinə yazılan məbləğ:' : 'Сумма записи в торговлю:'}</span>
                          <span className="text-gray-900 font-black text-base">₼<AnimatedNumber value={netAmount} /></span>
                        </div>
                      </div>
                    </div>
                  )}

                  {paymentMethod === 'birmarket' && (
                    <div className="bg-blue-50/40 border border-blue-100/50 p-4 rounded-xl space-y-4 animate-in fade-in slide-in-from-top-2">
                      <div className="grid grid-cols-2 gap-3 items-end">
                        <div className={birmarketNoCommission ? 'col-span-2' : ''}>
                          <label className="block text-[10px] font-black uppercase tracking-widest mb-1.5 px-1 flex items-center justify-between">
                            <span className={birmarketNoCommission ? 'text-emerald-700' : 'text-gray-400'}>
                              {birmarketNoCommission
                                ? (i18n.language === 'az' ? 'Satış qiyməti (Birmarket)' : 'Цена продажи (Birmarket)')
                                : (i18n.language === 'az' ? 'Məhsulun ana dəyəri' : 'Базовая цена')}
                            </span>
                            {birmarketNoCommission && (
                              <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                                {i18n.language === 'az' ? 'Əl ilə daxil edilir' : 'Вручную'}
                              </span>
                            )}
                          </label>
                          <input
                            type="number"
                            step="any"
                            value={basePriceInput}
                            onChange={(e) => setBasePriceInput(e.target.value)}
                            onFocus={e => { if (e.target.value === '0' || e.target.value === 0) setBasePriceInput(''); }}
                            className={`w-full px-3 py-2 bg-white border rounded-xl text-xs font-bold focus:outline-none focus:border-merkez-blue shadow-sm ${
                              birmarketNoCommission 
                                ? 'border-emerald-300 ring-2 ring-emerald-100/70 text-emerald-900 font-black text-sm' 
                                : 'border-gray-100'
                            }`}
                          />
                        </div>

                        {!birmarketNoCommission && (
                          <div>
                            <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5 px-1">
                              {i18n.language === 'az' ? 'Əlavə qiymət' : 'Доп. наценка'}
                            </label>
                            <input
                              type="number"
                              step="any"
                              value={extraMarkup}
                              onChange={(e) => setExtraMarkup(e.target.value)}
                              onFocus={e => { if (e.target.value === '0' || e.target.value === 0) setExtraMarkup(''); }}
                              className="w-full px-3 py-2 bg-white border border-gray-100 rounded-xl text-xs font-bold focus:outline-none focus:border-merkez-blue shadow-sm"
                            />
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5 px-1">
                          <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest">
                            {i18n.language === 'az' ? 'Məhsul Kateqoriyası' : 'Категория товара'}
                          </label>
                          <button
                            type="button"
                            onClick={() => setBirmarketNoCommission(!birmarketNoCommission)}
                            className={`text-xs font-bold px-2.5 py-1 rounded-lg border transition-all flex items-center gap-1.5 active:scale-95 ${
                              birmarketNoCommission 
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-300 shadow-sm' 
                                : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'
                            }`}
                          >
                            <span className={`w-2 h-2 rounded-full ${birmarketNoCommission ? 'bg-emerald-500 animate-pulse' : 'bg-gray-300'}`} />
                            {birmarketNoCommission ? '✓ 0% Komissiyasız' : 'Komissiyanı söndür (0%)'}
                          </button>
                        </div>
                        <Dropdown
                          value={birmarketCategory}
                          onChange={(val) => setBirmarketCategory(val)}
                          buttonClassName="w-full rounded-xl px-4 py-2.5 text-xs font-bold text-gray-700 bg-white border border-gray-100 hover:border-merkez-blue shadow-sm"
                          options={[
                            { value: 'Alətlər', label: birmarketNoCommission ? 'Alətlər (0% komissiya)' : 'Alətlər (10%)' },
                            { value: 'Aksesuarlar', label: birmarketNoCommission ? 'Aksesuarlar (0% komissiya)' : 'Aksesuarlar (15%)' }
                          ]}
                        />
                      </div>

                      {/* Birmarket Calculations Panel */}
                      <div className="bg-white/80 border border-blue-100/30 p-4 rounded-xl space-y-3 text-sm font-bold text-gray-500">
                        <div className="flex justify-between items-center">
                          <span>{i18n.language === 'az' ? 'Məhsulun dəyəri:' : 'Стоимость товара:'}</span>
                          <span className="text-gray-900 font-black text-sm">₼<AnimatedNumber value={netAmount} /></span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span>{i18n.language === 'az' ? 'Faiz dərəcəsi:' : 'Процентная ставка:'}</span>
                          <span className="text-orange-500 font-black text-sm">{birmarketNoCommission ? '0% (Komissiyasız)' : (birmarketCategory === 'Alətlər' ? '17.51%' : '24.5%')}</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span>{i18n.language === 'az' ? 'Cəmi:' : 'Итого:'}</span>
                          <span className="text-gray-900 font-black text-sm">₼<AnimatedNumber value={grossAmount} /></span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-gray-900 font-black text-sm">{i18n.language === 'az' ? 'Sayta göndərilən məbləğ:' : 'Сумма отправленная на сайт:'}</span>
                          <span className="text-gray-900 font-black text-base">₼<AnimatedNumber value={grossAmount} /></span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-gray-900 font-black text-sm">{i18n.language === 'az' ? 'Kassaya vurulan məbləğ:' : 'Сумма в кассу:'}</span>
                          <span className="text-gray-900 font-black text-base">₼<AnimatedNumber value={grossAmount} /></span>
                        </div>
                        <div className="flex justify-between items-center border-t border-gray-100 pt-2.5">
                          <span className="text-gray-900 font-black text-sm">{i18n.language === 'az' ? 'Alver cədvəlinə yazılan məbləğ:' : 'Сумма записи в торговлю:'}</span>
                          <span className="text-gray-900 font-black text-base">₼<AnimatedNumber value={netAmount} /></span>
                        </div>
                      </div>
                    </div>
                  )}
                  
                  <div>
                    <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2 px-1">{t('common.notes')}</label>
                    <textarea 
                      value={notes}
                      onChange={e => setNotes(e.target.value)}
                      className="w-full bg-white border border-gray-100 rounded-xl px-5 py-3 outline-none transition-all font-medium resize-none h-20 text-sm focus:border-merkez-blue shadow-sm"
                      placeholder={t('warehouse.notesPlaceholder')}
                    />
                  </div>
                </div>

                <div className="bg-blue-50/70 p-6 rounded-2xl border border-blue-100">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-xs font-bold text-gray-500">{i18n.language === 'az' ? 'Məhsul sayı' : i18n.language === 'ru' ? 'Количество товаров' : 'Items count'}:</span>
                    <span className="font-black text-merkez-blue"><AnimatedNumber value={cart.reduce((sum, i) => sum + i.quantity, 0)} format={v => Math.round(v)} /></span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-bold text-gray-500">{i18n.language === 'az' ? 'Toplam məbləğ' : i18n.language === 'ru' ? 'Toplam сумма' : 'Total Amount'}:</span>
                    <span className="text-xl font-black text-merkez-blue">₼<AnimatedNumber value={paymentMethod === 'credit' ? contractTotal : (paymentMethod === 'birmarket' ? grossAmount : calculateTotal())} /></span>
                  </div>
                </div>
              </div>

              {/* Cart / Products Panel */}
              <div className="lg:col-span-7 space-y-4 flex flex-col lg:h-full lg:min-h-0 lg:overflow-hidden mt-4 lg:mt-0">
                {/* Add Item Form */}
                <div className="bg-white border-2 border-dashed border-gray-200 rounded-2xl p-4 sm:p-5 shrink-0">
                  <div className="flex justify-between items-center mb-4 border-b border-gray-50 pb-2">
                    <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{i18n.language === 'az' ? 'Məhsul əlavə edin' : i18n.language === 'ru' ? 'Добавьте товар в корзину' : 'Add product to sale'}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowCameraScanner(true)}
                        className="md:hidden flex items-center gap-1 bg-blue-50 text-merkez-blue border border-blue-100 hover:bg-blue-100 px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow-sm"
                        title={i18n.language === 'az' ? 'Kamera ilə skan et' : 'Сканировать камерой'}
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>{i18n.language === 'az' ? 'Kamera' : 'Камера'}</span>
                      </button>

                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <span className="text-xs font-bold text-gray-500">{t('warehouse.barcodeMode') || 'Skaner rejimi'}</span>
                        <div className="relative">
                          <input 
                            type="checkbox"
                            checked={barcodeMode}
                            onChange={(e) => {
                              const isChecked = e.target.checked;
                              setBarcodeMode(isChecked);
                              try {
                                localStorage.setItem('crm_scanner_mode', String(isChecked));
                              } catch (err) {}
                              if (isChecked) {
                                const isMobile = typeof window !== 'undefined' && (window.innerWidth <= 768 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent));
                                if (isMobile) {
                                  setShowCameraScanner(true);
                                }
                                setTimeout(() => barcodeInputRef.current?.focus(), 100);
                              }
                            }}
                            className="sr-only peer"
                          />
                          <div className="w-8 h-4 bg-gray-200 rounded-full peer peer-checked:bg-merkez-blue after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:after:translate-x-4"></div>
                        </div>
                      </label>
                    </div>
                  </div>
                  
                  {barcodeMode ? (
                    <form onSubmit={handleBarcodeSubmit} className="space-y-4">
                      <div className="relative">
                        <Search className="w-5 h-5 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
                        <input
                          ref={barcodeInputRef}
                          type="text"
                          value={barcodeBuffer}
                          onChange={(e) => setBarcodeBuffer(e.target.value)}
                          placeholder={t('warehouse.scanBarcodePlaceholder') || 'Skan edin...'}
                          className="w-full bg-gray-50 border-2 border-merkez-blue/30 rounded-xl pl-12 pr-4 py-3 text-sm font-bold focus:bg-white focus:border-merkez-blue outline-none transition-all"
                          autoFocus
                        />
                      </div>
                      <p className="text-[10px] text-gray-400 font-medium text-center">
                        {t('warehouse.scanBarcodeHint') || 'Skaneri məhsula yönəldin və oxudun. O, siyahıya avtomatik əlavə olunacaq.'}
                      </p>
                    </form>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                        <div className="md:col-span-5 flex flex-col gap-1.5">
                          <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">{t('common.category') || 'Категория'}</label>
                          <Dropdown 
                            value={selectedCategoryId}
                            onChange={handleCategoryChange}
                            buttonClassName="rounded-xl px-5 py-3"
                            searchable
                            options={[
                              { value: '', label: t('warehouse.allCategories') || 'Bütün Kateqoriyalar' },
                              ...formatCategoriesHierarchically(categories, null, t).map(c => ({
                                value: c.id,
                                label: c.label,
                                rawName: c.rawName,
                                parentName: c.parentName,
                                level: c.level,
                                color: c.color
                              }))
                            ]}
                          />
                        </div>
                        <div className="md:col-span-5 flex flex-col gap-1.5">
                          <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">{t('warehouse.product') || 'Товар'}</label>
                          <Dropdown 
                            value={currentItem.product_id}
                            onChange={handleProductChange}
                            buttonClassName="rounded-xl px-5 py-3"
                            options={[
                              { value: '', label: t('warehouse.selectProduct') },
                              ...filteredProducts.map(p => ({ 
                                value: p.id, 
                                label: `${p.name} (₼${Number(p.price).toFixed(2)}) — Stok: ${p.stock_quantity}`
                              }))
                            ]}
                            searchable={true}
                          />
                        </div>
                        <div className="md:col-span-2 flex flex-col gap-1.5">
                          <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">{t('warehouse.quantity') || 'Количество'}</label>
                          <input 
                            type="number" 
                            value={currentItem.quantity}
                            onChange={e => setCurrentItem({...currentItem, quantity: e.target.value})}
                            placeholder="1"
                            className="w-full bg-gray-50 border border-gray-100 rounded-xl px-4 py-3 text-sm focus:bg-white focus:border-merkez-blue outline-none transition-all font-bold"
                        />
                      </div>
                    </div>
                      
                    {currentItem.product_id && (() => {
                        const prod = products.find(p => p.id === currentItem.product_id);
                        if (!prod) return null;
                        return (
                          <div className="mt-4 bg-gray-50 border border-gray-100 rounded-xl p-3 flex justify-between items-center animate-in fade-in slide-in-from-top-1">
                            <div className="flex flex-col">
                              <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{t('warehouse.price') || 'Qiymət'}</span>
                              <span className="text-sm font-black text-gray-900">₼{Number(prod.price || 0).toFixed(2)}</span>
                            </div>
                            <div className="flex flex-col text-right">
                              <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{t('warehouse.stock') || 'Stok'}</span>
                              <span className={`text-xs font-bold ${prod.stock_quantity > 0 ? 'text-green-600' : 'text-red-500'}`}>
                                {prod.stock_quantity} {i18n.language === 'az' ? 'ədəd' : 'шт'}
                              </span>
                            </div>
                          </div>
                        );
                      })()}
                      
                      <button 
                        type="button"
                        onClick={addToCart}
                        className="w-full mt-4 bg-gray-900 text-white py-3 rounded-xl text-xs font-black uppercase tracking-widest hover:bg-black transition-all flex items-center justify-center gap-2 shadow-lg shadow-gray-200"
                      >
                        <Plus className="w-4 h-4" /> {i18n.language === 'az' ? 'Səbətə əlavə et' : i18n.language === 'ru' ? 'Добавить в корзину' : 'Add to Cart'}
                      </button>
                    </>
                  )}
                </div>

                {/* Cart list table */}
                <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto border border-gray-100 rounded-2xl">
                  {cart.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full py-12 text-gray-400 gap-3 bg-gray-50/20">
                      <ShoppingCart className="w-10 h-10 text-gray-200" />
                      <p className="text-sm font-medium">{i18n.language === 'az' ? 'Səbət boşdur' : i18n.language === 'ru' ? 'Корзина пуста' : 'Cart is empty'}</p>
                    </div>
                  ) : (
                    <table className="w-full text-left border-collapse min-w-[600px]">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-100">
                          <th className="px-5 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider">{t('warehouse.thName')}</th>
                          <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider text-center">{t('warehouse.thPrice')}</th>
                          <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider text-center">{t('warehouse.quantity')}</th>
                          <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider text-center">{i18n.language === 'az' ? 'Endirim' : 'Скидка'}</th>
                          <th className="px-5 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider text-right">{t('common.total') || 'Total'}</th>
                          <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider text-right"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {cart.map((item, idx) => (
                          <tr key={idx} className={`hover:bg-gray-50/30 transition-colors ${item.isGift ? 'bg-purple-50/20' : ''}`}>
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-bold text-gray-900">{item.productName}</span>
                                {item.isGift && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 border border-purple-200 shadow-2xs">
                                    🎁 {i18n.language === 'az' ? 'HƏDİYYƏ' : 'ПОДАРОК'}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-6 py-4 text-center">
                              {item.isGift ? (
                                <div className="flex flex-col items-center">
                                  {Number(item.originalPrice || 0) > 0 && (
                                    <span className="text-[10px] line-through text-gray-400 font-bold">
                                      ₼{Number(item.originalPrice).toFixed(2)}
                                    </span>
                                  )}
                                  <span className="text-xs font-black text-purple-700 bg-purple-50 px-2.5 py-0.5 rounded-lg border border-purple-200 shadow-2xs">
                                    0.00 ₼
                                  </span>
                                </div>
                              ) : (
                                <div className="relative inline-flex items-center justify-center">
                                  <span className="absolute left-2 text-[10px] font-bold text-gray-400">₼</span>
                                  <input 
                                    type="number"
                                    step="any"
                                    value={item.price}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setCart(prev => {
                                        const newCart = [...prev];
                                        const parsed = val === '' ? '' : (parseFloat(val) || 0);
                                        newCart[idx].price = parsed;
                                        if (parsed !== '') {
                                          newCart[idx].originalPrice = parsed;
                                        }
                                        return newCart;
                                      });
                                    }}
                                    onFocus={(e) => e.target.select()}
                                    className="w-24 bg-gray-50 border border-gray-200 rounded-lg pl-5 pr-2 py-1 text-xs font-bold text-right outline-none focus:border-merkez-blue focus:bg-white"
                                  />
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-4 text-center">
                              <input 
                                type="number"
                                min="1"
                                value={item.quantity}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 1;
                                  setCart(prev => {
                                    const newCart = [...prev];
                                    newCart[idx].quantity = val;
                                    return newCart;
                                  });
                                }}
                                className="w-16 bg-gray-50 border border-gray-200 rounded-lg px-2 py-1 text-xs font-bold text-center outline-none focus:border-merkez-blue focus:bg-white"
                              />
                            </td>
                            <td className="px-4 py-4 text-center">
                              {item.isGift ? (
                                <span className="text-xs font-bold text-gray-300">—</span>
                              ) : (
                                <div className="inline-flex flex-col items-center gap-1">
                                  <div className="inline-flex items-center bg-gray-50 border border-gray-200 rounded-lg p-0.5 focus-within:border-emerald-500 focus-within:bg-white">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCart(prev => {
                                          const newCart = [...prev];
                                          newCart[idx] = { ...newCart[idx], discountType: 'fixed' };
                                          return newCart;
                                        });
                                      }}
                                      className={`px-1.5 py-0.5 text-[10px] font-black rounded transition-all ${(item.discountType || 'fixed') === 'fixed' ? 'bg-white text-emerald-700 shadow-2xs' : 'text-gray-400 hover:text-gray-600'}`}
                                    >
                                      ₼
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCart(prev => {
                                          const newCart = [...prev];
                                          newCart[idx] = { ...newCart[idx], discountType: 'percent' };
                                          return newCart;
                                        });
                                      }}
                                      className={`px-1.5 py-0.5 text-[10px] font-black rounded transition-all ${item.discountType === 'percent' ? 'bg-white text-emerald-700 shadow-2xs' : 'text-gray-400 hover:text-gray-600'}`}
                                    >
                                      %
                                    </button>
                                    <input
                                      type="number"
                                      min="0"
                                      step="any"
                                      value={item.discount ?? ''}
                                      placeholder="0"
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        setCart(prev => {
                                          const newCart = [...prev];
                                          newCart[idx] = {
                                            ...newCart[idx],
                                            discount: raw === '' ? '' : Math.max(0, parseFloat(raw) || 0),
                                          };
                                          return newCart;
                                        });
                                      }}
                                      onFocus={(e) => e.target.select()}
                                      className="w-12 bg-transparent text-xs font-bold text-right px-1.5 py-0.5 outline-none text-emerald-700"
                                    />
                                  </div>
                                  {(cartItemCalculations[idx]?.itPerDisc || 0) > 0 && (
                                    <span className="text-[10px] font-bold text-emerald-600">
                                      -₼{cartItemCalculations[idx].itPerDisc.toFixed(2)}
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="px-5 py-4 text-right">
                              {item.isGift ? (
                                <div className="flex flex-col items-end">
                                  {Number(item.originalPrice || 0) > 0 && (
                                    <span className="text-xs line-through text-gray-400 font-medium">
                                      ₼{(Number(item.originalPrice) * Number(item.quantity || 1)).toFixed(2)}
                                    </span>
                                  )}
                                  <span className="text-xs font-black text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                                    0.00 ₼ ({i18n.language === 'az' ? 'Hədiyyə' : 'Подарок'})
                                  </span>
                                </div>
                              ) : (cartItemCalculations[idx]?.itTotalDisc || 0) > 0 ? (
                                <div className="flex flex-col items-end">
                                  <span className="text-xs line-through text-gray-400 font-medium">
                                    ₼{cartItemCalculations[idx].itGross.toFixed(2)}
                                  </span>
                                  <span className="text-sm font-black text-emerald-600">
                                    ₼{cartItemCalculations[idx].itFinalTotal.toFixed(2)}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-sm font-black text-gray-900">
                                  ₼{((parseFloat(item.price) || 0) * (parseFloat(item.quantity) || 0)).toFixed(2)}
                                </span>
                              )}
                            </td>
                            <td className="px-6 py-4 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => toggleGift(idx)}
                                  title={item.isGift ? (i18n.language === 'az' ? 'Hədiyyəni ləğv et' : 'Отменить подарок') : (i18n.language === 'az' ? 'Hədiyyə et (0 ₼)' : 'Сделать подарком (0 ₼)')}
                                  className={`p-1.5 rounded-xl transition-all flex items-center gap-1 text-xs font-bold ${
                                    item.isGift
                                      ? 'bg-purple-100 text-purple-700 hover:bg-purple-200 ring-1 ring-purple-300 shadow-2xs'
                                      : 'text-gray-400 hover:text-purple-600 hover:bg-purple-50'
                                  }`}
                                >
                                  <Gift className="w-4 h-4" />
                                  <span className="hidden sm:inline text-[11px]">
                                    {item.isGift ? (i18n.language === 'az' ? 'Hədiyyə' : 'Подарок') : (i18n.language === 'az' ? '+ Hədiyyə' : '+ Подарок')}
                                  </span>
                                </button>
                                <button onClick={() => removeFromCart(idx)} className="text-red-400 hover:text-red-600 p-1.5 rounded-lg hover:bg-red-50 transition-all" title={i18n.language === 'az' ? 'Sil' : 'Удалить'}>
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t-2 border-gray-100 bg-gray-50/50">
                          <td colSpan={4} className="px-5 py-2.5 text-xs font-bold text-gray-500 uppercase tracking-wider text-right">
                            {i18n.language === 'az' ? 'Ara Cəm:' : i18n.language === 'ru' ? 'Сумма товаров:' : 'Subtotal:'}
                          </td>
                          <td className="px-5 py-2.5 text-right">
                            <span className="text-sm font-bold text-gray-700">₼{grossCartTotal.toFixed(2)}</span>
                          </td>
                          <td></td>
                        </tr>
                        {discountAmount > 0 && (
                          <tr className="bg-emerald-50/50">
                            <td colSpan={4} className="px-5 py-2 text-xs font-black text-emerald-600 uppercase tracking-wider text-right">
                              <span className="inline-flex items-center gap-1.5">
                                <Tag className="w-3.5 h-3.5 text-emerald-600" />
                                {i18n.language === 'az' ? 'Endirim' : i18n.language === 'ru' ? 'Скидка' : 'Discount'}
                                {globalDiscountAmount > 0 && discountType === 'percent' && itemDiscountsTotal === 0 ? ` (${discountVal}%)` : ''}:
                              </span>
                            </td>
                            <td className="px-5 py-2 text-right">
                              <span className="text-sm font-black text-emerald-600">-₼{discountAmount.toFixed(2)}</span>
                            </td>
                            <td></td>
                          </tr>
                        )}
                        <tr className="border-t border-gray-200 bg-gray-100/60">
                          <td colSpan={4} className="px-5 py-3 text-xs font-black text-gray-900 uppercase tracking-widest text-right">
                            {i18n.language === 'az' ? 'Yekun Məbləğ:' : i18n.language === 'ru' ? 'Итого к оплате:' : 'Total To Pay:'}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <span className="text-base font-black text-gray-900">
                              ₼{finalTotal.toFixed(2)}
                            </span>
                          </td>
                          <td></td>
                        </tr>
                      </tfoot>
                    </table>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Footer actions */}
          <div className="px-4 py-2.5 sm:px-6 sm:py-3.5 border-t border-gray-100 bg-gray-50/50 shrink-0 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-4">
            {/* Live total display */}
            <div className="flex items-center gap-3 bg-white border border-gray-100 rounded-xl px-3 py-1.5 sm:px-4 sm:py-2 shadow-sm">
              <div className="flex flex-col">
                <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                  {i18n.language === 'az' ? 'Yekun Məbləğ' : i18n.language === 'ru' ? 'Итого к оплате' : 'Total'}
                </span>
                <div className="flex items-baseline gap-2">
                  {discountAmount > 0 && (
                    <span className="text-xs line-through text-gray-400 font-bold">
                      ₼{grossCartTotal.toFixed(2)}
                    </span>
                  )}
                  <span className="text-base sm:text-xl font-black text-merkez-blue">
                    ₼{finalTotal.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center justify-end gap-2.5 sm:gap-4 ml-auto">
              {/* Discount Input with Fixed/Percent Switcher */}
              <div className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-xl p-1 shadow-sm">
                <div className="flex items-center gap-1 pl-2">
                  <Tag className="w-3.5 h-3.5 text-gray-400" />
                  <span className="text-[10px] sm:text-xs font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">
                    {i18n.language === 'az' ? 'Endirim' : i18n.language === 'ru' ? 'Скидка' : 'Discount'}
                  </span>
                </div>
                <div className="flex bg-gray-100 rounded-lg p-0.5">
                  <button
                    type="button"
                    onClick={() => setDiscountType('fixed')}
                    className={`px-2 py-1 text-xs font-bold rounded-md transition-all ${discountType === 'fixed' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-400 hover:text-gray-700'}`}
                  >
                    ₼
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiscountType('percent')}
                    className={`px-2 py-1 text-xs font-bold rounded-md transition-all ${discountType === 'percent' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-400 hover:text-gray-700'}`}
                  >
                    %
                  </button>
                </div>
                <input 
                  type="number"
                  min="0"
                  step="any"
                  value={discount}
                  onChange={e => setDiscount(e.target.value)}
                  onFocus={e => { if (e.target.value === '0' || e.target.value === 0) setDiscount(''); }}
                  onBlur={e => { if (e.target.value === '') setDiscount('0'); }}
                  className="w-16 sm:w-20 bg-transparent outline-none font-bold text-sm text-right px-2 focus:text-merkez-blue"
                  placeholder="0"
                />
                <span className="pr-2 font-bold text-xs text-gray-400">
                  {discountType === 'percent' ? '%' : '₼'}
                </span>
              </div>

              <button 
                type="button" 
                onClick={onClose}
                className="px-4 sm:px-5 py-2.5 sm:py-3 bg-white border border-gray-200 text-gray-500 rounded-xl font-bold hover:bg-gray-50 transition-all text-xs sm:text-sm shadow-sm"
              >
                {t('common.cancel')}
              </button>
              <button 
                type="button" 
                disabled={loading || cart.length === 0}
                onClick={handleSubmit}
                className="px-5 sm:px-8 py-2.5 sm:py-3 btn-gradient-primary rounded-xl font-bold disabled:opacity-50 text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>
                  {i18n.language === 'az'
                    ? `Satışı Tamamla (₼${finalTotal.toFixed(2)})`
                    : i18n.language === 'ru'
                    ? `Завершить продажу (₼${finalTotal.toFixed(2)})`
                    : `Complete Sale (₼${finalTotal.toFixed(2)})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <QuickAddCustomerModal 
        isOpen={showAddCustomer}
        onClose={() => setShowAddCustomer(false)}
        onCustomerAdded={handleCustomerAdded}
      />

      <CameraScannerModal
        isOpen={showCameraScanner}
        onClose={() => setShowCameraScanner(false)}
        onScan={handleCameraScan}
        title={i18n.language === 'az' ? 'Məhsul Satışı — Kamera Skanı' : 'Продажа — Сканирование камерой'}
      />

      {/* 57mm Thermal Receipt Confirmation / Print Modal */}
      {completedSaleReceipt && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[10000] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6 text-center animate-in zoom-in-95 duration-200 border border-gray-100">
            <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center mx-auto mb-4 shadow-sm">
              <CheckCircle2 className="w-9 h-9" />
            </div>

            <h3 className="text-xl font-black text-gray-900 tracking-tight mb-1">
              {i18n.language === 'az' ? 'Satış Uğurla Tamamlandı!' : i18n.language === 'ru' ? 'Продажа успешно завершена!' : 'Sale Completed!'}
            </h3>
            <p className="text-xs text-gray-500 font-medium mb-5">
              {i18n.language === 'az' ? 'Məhsullar anbardan çıxarıldı və qeydiyyata alındı' : i18n.language === 'ru' ? 'Товары списаны со склада, чек готов к печати' : 'Products dispatched successfully'}
            </p>

            <div className="bg-gray-50/80 rounded-2xl p-4 mb-5 border border-gray-100 text-left space-y-2 text-xs">
              <div className="flex justify-between items-center text-gray-500">
                <span>{i18n.language === 'az' ? 'Çek nömrəsi:' : 'Номер чека:'}</span>
                <span className="font-bold font-mono text-gray-900">{completedSaleReceipt.receiptNumber}</span>
              </div>
              {completedSaleReceipt.customerName && (
                <div className="flex justify-between items-center text-gray-500">
                  <span>{i18n.language === 'az' ? 'Müştəri:' : 'Клиент:'}</span>
                  <span className="font-bold text-gray-900">{completedSaleReceipt.customerName}</span>
                </div>
              )}
              <div className="flex justify-between items-center text-gray-500">
                <span>{i18n.language === 'az' ? 'Məhsul sayı:' : 'Позиций в чеке:'}</span>
                <span className="font-bold text-gray-900">{completedSaleReceipt.items.length} {i18n.language === 'az' ? 'növ' : 'поз.'}</span>
              </div>
              <div className="flex justify-between items-center text-gray-500">
                <span>{i18n.language === 'az' ? 'Ödəniş:' : 'Оплата:'}</span>
                <span className="font-bold text-gray-900">
                  {completedSaleReceipt.paymentMethod === 'cash' ? (i18n.language === 'az' ? 'Nağd' : 'Наличные')
                    : completedSaleReceipt.paymentMethod === 'card' ? (i18n.language === 'az' ? 'Kartdan karta' : 'С карты на карту')
                    : completedSaleReceipt.paymentMethod === 'terminal' ? (i18n.language === 'az' ? 'POS Terminal' : 'POS Терминал')
                    : completedSaleReceipt.paymentMethod === 'split' ? (i18n.language === 'az' ? 'Qarışıq (Bölünmüş)' : 'Разделение')
                    : completedSaleReceipt.paymentMethod === 'credit' ? (i18n.language === 'az' ? 'Kredit' : 'Кредит')
                    : completedSaleReceipt.paymentMethod === 'debt' ? (i18n.language === 'az' ? 'Nisyə' : 'В долг')
                    : completedSaleReceipt.paymentMethod === 'birmarket' ? 'Birmarket'
                    : completedSaleReceipt.paymentMethod}
                </span>
              </div>
              {completedSaleReceipt.splitDetails && (
                <div className="py-2 border-y border-gray-200/80 space-y-1 text-[11px] text-gray-600">
                  <div className="font-bold text-gray-700">{i18n.language === 'az' ? 'Bölgü:' : 'Разделение:'}</div>
                  {completedSaleReceipt.splitDetails.cash > 0 && (
                    <div className="flex justify-between">
                      <span>• {i18n.language === 'az' ? 'Nağd' : 'Наличные'}:</span>
                      <span className="font-bold">₼{completedSaleReceipt.splitDetails.cash.toFixed(2)}</span>
                    </div>
                  )}
                  {completedSaleReceipt.splitDetails.card > 0 && (
                    <div className="flex justify-between">
                      <span>• {i18n.language === 'az' ? 'Kartdan karta' : 'С карты на карту'}:</span>
                      <span className="font-bold">₼{completedSaleReceipt.splitDetails.card.toFixed(2)}</span>
                    </div>
                  )}
                  {completedSaleReceipt.splitDetails.terminal > 0 && (
                    <div className="flex justify-between">
                      <span>• {i18n.language === 'az' ? 'POS Terminal' : 'POS Терминал'}:</span>
                      <span className="font-bold">₼{completedSaleReceipt.splitDetails.terminal.toFixed(2)}</span>
                    </div>
                  )}
                  {completedSaleReceipt.splitDetails.credit > 0 && (
                    <div className="flex justify-between text-purple-700">
                      <span>• {i18n.language === 'az' ? 'Kredit payı' : 'Кредит'}:</span>
                      <span className="font-bold">₼{completedSaleReceipt.splitDetails.credit.toFixed(2)}</span>
                    </div>
                  )}
                </div>
              )}
              {completedSaleReceipt.downpaymentDetails && completedSaleReceipt.downpaymentDetails.amount > 0 && (
                <div className="py-2 border-y border-gray-200/80 space-y-1 text-[11px] text-gray-600">
                  <div className="flex justify-between text-emerald-700 font-bold">
                    <span>{i18n.language === 'az' ? 'İlkin ödəniş' : 'Первоначальный взнос'} ({completedSaleReceipt.downpaymentDetails.method}):</span>
                    <span>₼{completedSaleReceipt.downpaymentDetails.amount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-gray-500">
                    <span>{i18n.language === 'az' ? 'Kreditə gedən məbləğ' : 'Сумма в кредит'}:</span>
                    <span>₼{completedSaleReceipt.downpaymentDetails.financedAmount.toFixed(2)}</span>
                  </div>
                </div>
              )}
              <div className="flex justify-between items-center text-sm font-black text-gray-900 pt-2 border-t border-gray-200">
                <span>{i18n.language === 'az' ? 'Yekun Məbləğ:' : 'Итого к оплате:'}</span>
                <span className="text-emerald-600 text-base font-black">₼{Number(completedSaleReceipt.total).toFixed(2)}</span>
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => printThermalReceipt57mm(completedSaleReceipt)}
                className="w-full py-3.5 bg-gray-900 hover:bg-black text-white rounded-xl text-sm font-black flex items-center justify-center gap-2.5 shadow-lg shadow-gray-900/20 active:scale-95 transition-all"
              >
                <Printer className="w-5 h-5 text-emerald-400" />
                <span>{i18n.language === 'az' ? 'Çap Et (57mm Xprinter)' : i18n.language === 'ru' ? 'Печать чека (57мм Xprinter)' : 'Print Thermal Receipt (57mm)'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCompletedSaleReceipt(null);
                  onClose();
                }}
                className="w-full py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-colors"
              >
                {i18n.language === 'az' ? 'Tamamla və Bağla' : i18n.language === 'ru' ? 'Завершить и закрыть' : 'Done & Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ModalPortal>
  );
};

export default SellProductModal;
