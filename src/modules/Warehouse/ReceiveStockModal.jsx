import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Plus, Save, Package, User, Calendar, DollarSign, Loader2, Trash2, ShoppingCart, Search, ChevronRight, Camera } from 'lucide-react'; 
import { supabase } from '../../supabaseClient';
import ModalPortal from '../../components/Common/ModalPortal';
import { useUser } from '../../core/UserContext';
import { toast } from 'react-hot-toast';
import Dropdown from '../../components/Common/Dropdown';
import DatePicker from '../../components/Common/DatePicker';
import { formatCategoriesHierarchically } from './categoryUtils';
import CameraScannerModal from '../../components/Common/CameraScannerModal';
import { dedupeRowsById } from '../../services/warehouseLocalBackup';
import { adjustProductStockAtomic } from '../../services/stockService';

const getTodayLocalDate = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const ReceiveStockModal = ({
  isOpen,
  onClose,
  onStockReceived,
  type = 'product',
  warehouseId,
  products: propProducts = [],
  suppliers: propSuppliers = [],
  categories: propCategories = []
}) => {
  if (!isOpen) return null;

  const { t, i18n } = useTranslation();
  const { profile } = useUser();
  const [loading, setLoading] = useState(false);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [barcodeMode, setBarcodeMode] = useState(() => {
    try {
      return localStorage.getItem('crm_scanner_mode') !== 'false';
    } catch (e) {
      return true;
    }
  });
  const [showCameraScanner, setShowCameraScanner] = useState(false);
  const [barcodeBuffer, setBarcodeBuffer] = useState('');
  const barcodeInputRef = React.useRef(null);
  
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

  // Header info
  const [headerData, setHeaderData] = useState({
    supplier_id: '',
    received_at: getTodayLocalDate(),
    notes: ''
  });

  // Items in the "cart"
  const [items, setItems] = useState([]);

  // Current item being added
  const [currentItem, setCurrentItem] = useState({
    product_id: '',
    quantity: '',
    unit_price: ''
  });

  useEffect(() => {
    if (isOpen) {
      if (Array.isArray(propCategories) && propCategories.length > 0) {
        setCategories(propCategories);
      } else {
        fetchCategories();
      }

      if (Array.isArray(propSuppliers) && propSuppliers.length > 0) {
        setSuppliers(propSuppliers);
      } else {
        fetchSuppliers();
      }

      const hasMatchingProps =
        Array.isArray(propProducts) &&
        propProducts.length > 0 &&
        (type !== 'product' || propProducts.every(p => !p?.warehouse_id || p.warehouse_id === warehouseId));

      if (hasMatchingProps) {
        const normalized = dedupeRowsById(propProducts)
          .map(p => ({
            ...p,
            stock_quantity: p.stock_quantity ?? p.quantity ?? 0,
            purchase_price: p.purchase_price ?? p.cost_price ?? 0
          }))
          .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        setProducts(normalized);
      } else {
        fetchProducts();
      }
      setItems([]);
      setSelectedCategoryId('');
      const savedScannerMode = (() => {
        try { return localStorage.getItem('crm_scanner_mode') !== 'false'; } catch (e) { return true; }
      })();
      setBarcodeMode(savedScannerMode);
      if (savedScannerMode) {
        setTimeout(() => barcodeInputRef.current?.focus(), 150);
      }
      setBarcodeBuffer('');
      setHeaderData({
        supplier_id: '',
        received_at: getTodayLocalDate(),
        notes: ''
      });
      setCurrentItem({
        product_id: '',
        quantity: '',
        unit_price: ''
      });
    }
  }, [isOpen, warehouseId, type]);

  const fetchCategories = async () => {
    if (!profile?.id) return;
    try {
      const { data } = await supabase.from('categories').select('id, name, parent_id').eq('user_id', profile.id).order('name');
      if (data) setCategories(data);
    } catch (e) {}
  };

  const fetchSuppliers = async () => {
    if (!profile?.id) return;
    try {
      const { data } = await supabase.from('suppliers').select('id, name').eq('user_id', profile.id).order('name');
      if (data) setSuppliers(data);
    } catch (e) {}
  };

  const fetchProducts = async () => {
    if (!profile?.id) return;
    try {
      if (type === 'product') {
        if (!warehouseId) return;
        let allProducts = [];
        let from = 0;
        const step = 1000;
        let hasMore = true;

        while (hasMore) {
          const { data, error } = await supabase
            .from('products')
            .select('id, name, barcode, purchase_price, price, supplier_id, category_id, stock_quantity')
            .eq('user_id', profile.id)
            .eq('warehouse_id', warehouseId)
            .eq('is_deleted', false)
            .order('name', { ascending: true })
            .order('id', { ascending: true })
            .range(from, from + step - 1);

          if (error) {
            console.error('fetchProducts error:', error);
            break;
          }

          if (data && data.length > 0) {
            allProducts = [...allProducts, ...data.map(p => ({ ...p, stock_quantity: p.stock_quantity || 0 }))];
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
      } else {
        const { data, error } = await supabase
          .from('ingredients')
          .select('id, name, cost_price, quantity, category_id')
          .eq('user_id', profile.id)
          .order('name');

        if (error) {
          console.error('fetchIngredients error:', error);
          return;
        }
        if (data) {
          setProducts(data.map(i => ({
            id: i.id,
            name: i.name,
            barcode: '',
            purchase_price: i.cost_price || 0,
            price: i.cost_price || 0,
            category_id: i.category_id,
            stock_quantity: i.quantity || 0
          })));
        }
      }
    } catch (e) {
      console.error('fetchProducts exception:', e);
    }
  };

  const handleCategoryChange = (val) => {
    setSelectedCategoryId(val);
    setCurrentItem(prev => ({ ...prev, product_id: '' }));
  };

  const handleProductChange = (productId) => {
    const product = (products || []).find(p => p.id === productId);
    const salePrice = product?.price ?? product?.sale_price ?? product?.sell_price ?? product?.purchase_price ?? 0;
    setCurrentItem(prev => ({
      ...prev,
      product_id: productId,
      unit_price: salePrice ? salePrice.toString() : '0'
    }));

    // Auto-fill supplier if not set
    if (product?.supplier_id && !headerData.supplier_id) {
      setHeaderData(prev => ({ ...prev, supplier_id: product.supplier_id }));
    }
  };

  const handleBarcodeSubmit = (e) => {
    e.preventDefault();
    const barcode = barcodeBuffer.trim();
    if (!barcode) return;

    const product = (products || []).find(p => p.barcode === barcode);
    if (product) {
      setItems(prevItems => {
        const existingIndex = prevItems.findIndex(item => item.product_id === product.id);
        if (existingIndex > -1) {
          const newItems = [...prevItems];
          newItems[existingIndex].quantity = (parseFloat(newItems[existingIndex].quantity) + 1).toString();
          return newItems;
        } else {
          const salePrice = product.price ?? product.sale_price ?? product.sell_price ?? product.purchase_price ?? 0;
          return [...prevItems, {
            product_id: product.id,
            quantity: '1',
            unit_price: salePrice ? salePrice.toString() : '0',
            productName: product.name,
            barcode: product.barcode
          }];
        }
      });
      playBeep(true);
      toast.success(`${product.name} (+1)`);
      if (product.supplier_id && !headerData.supplier_id) {
        setHeaderData(prev => ({ ...prev, supplier_id: product.supplier_id }));
      }
    } else {
      playBeep(false);
      toast.error(t('warehouse.productNotFoundByBarcode') || 'Məhsul tapılmadı');
    }
    setBarcodeBuffer('');
    setTimeout(() => {
      barcodeInputRef.current?.focus();
    }, 50);
  };

  const handleCameraScan = (barcodeText) => {
    const product = (products || []).find(p => p.barcode === barcodeText);
    if (product) {
      const salePrice = product.price ?? product.sale_price ?? product.sell_price ?? product.purchase_price ?? 0;
      setItems(prevItems => {
        const existingIndex = prevItems.findIndex(item => item.product_id === product.id);
        if (existingIndex > -1) {
          const newItems = [...prevItems];
          newItems[existingIndex].quantity += 1;
          return newItems;
        } else {
          return [...prevItems, {
            product_id: product.id,
            quantity: 1,
            unit_price: salePrice ? salePrice.toString() : '0',
            productName: product.name,
            barcode: product.barcode
          }];
        }
      });
      playBeep(true);
      toast.success(`${product.name} (+1 qəbul)`);
      if (product.supplier_id && !headerData.supplier_id) {
        setHeaderData(prev => ({ ...prev, supplier_id: product.supplier_id }));
      }
    } else {
      playBeep(false);
      toast.error(t('warehouse.productNotFoundByBarcode') || 'Məhsul tapılmadı');
    }
  };

  const filteredProducts = (products || []).filter(p => {
    if (headerData.supplier_id && p.supplier_id && p.supplier_id !== headerData.supplier_id) {
      return false;
    }
    if (!selectedCategoryId) return true;
    if (p.category_id === selectedCategoryId) return true;
    const subIds = (categories || []).filter(c => c.parent_id === selectedCategoryId).map(c => c.id);
    return subIds.includes(p.category_id);
  });

  const addItem = () => {
    if (!currentItem.product_id || !currentItem.quantity) {
        toast.error(t('warehouse.selectProductAndQty') || 'Выберите товар и укажите количество');
        return;
    }
    
    const product = (products || []).find(p => p.id === currentItem.product_id);
    const existingIndex = items.findIndex(item => item.product_id === currentItem.product_id);

    if (existingIndex > -1) {
        // Update existing
        const newItems = [...items];
        newItems[existingIndex].quantity = (parseFloat(newItems[existingIndex].quantity) + parseFloat(currentItem.quantity)).toString();
        newItems[existingIndex].unit_price = currentItem.unit_price;
        setItems(newItems);
    } else {
        // Add new
        setItems([...items, { ...currentItem, productName: product?.name, barcode: product?.barcode }]);
    }

    // Reset current item
    setCurrentItem({
        product_id: '',
        quantity: '',
        unit_price: ''
    });
  };

  const removeItem = (index) => {
    setItems(items.filter((_, i) => i !== index));
  };

  const calculateTotal = () => {
    return items.reduce((sum, item) => sum + (parseFloat(item.quantity || 0) * parseFloat(item.unit_price || 0)), 0);
  };

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (items.length === 0) {
        toast.error(t('warehouse.noItemsToReceive') || 'Добавьте хотя бы один товар');
        return;
    }
    
    setLoading(true);
    const targetTable = type === 'product' ? 'products' : 'ingredients';
    
    try {
      // Process each item
      for (const item of items) {
        // 1. Record the receipt
        const receiptPayload = { 
          supplier_id: headerData.supplier_id || null,
          quantity: parseFloat(item.quantity),
          unit_price: item.unit_price ? parseFloat(item.unit_price) : null,
          received_at: headerData.received_at,
          notes: headerData.notes,
          user_id: profile?.id,
          warehouse_id: warehouseId
        };
        if (type === 'product') {
          receiptPayload.product_id = item.product_id;
        } else {
          receiptPayload.ingredient_id = item.product_id;
        }

        const { error: receiptError } = await supabase
          .from('stock_receipts')
          .insert([receiptPayload]);

        if (receiptError) throw receiptError;

        // 2. Update the stock quantity atomically for products
        const qtyDelta = parseFloat(item.quantity);
        if (targetTable === 'products') {
          const { data: beforeData } = await supabase
            .from('products')
            .select('stock_quantity, purchase_price')
            .eq('id', item.product_id)
            .single();

          const { error: atomicErr } = await adjustProductStockAtomic(supabase, item.product_id, qtyDelta);
          if (atomicErr) throw atomicErr;

          if (item.unit_price) {
            const currentQty = Number(beforeData?.stock_quantity || 0);
            const currentCost = Number(beforeData?.purchase_price || 0);
            const newQuantity = currentQty + qtyDelta;
            let newCost = parseFloat(item.unit_price);
            if (currentQty > 0 && currentCost > 0 && newQuantity > 0) {
              newCost = ((currentQty * currentCost) + (qtyDelta * parseFloat(item.unit_price))) / newQuantity;
            }
            const { error: costErr } = await supabase
              .from('products')
              .update({ purchase_price: parseFloat(newCost.toFixed(2)) })
              .eq('id', item.product_id);
            if (costErr) throw costErr;
          }
        } else {
          const { data: currentItemData } = await supabase
            .from(targetTable)
            .select('stock_quantity, quantity, purchase_price, cost_price')
            .eq('id', item.product_id)
            .single();

          const currentQtyField = type === 'product' ? 'stock_quantity' : 'quantity';
          const currentQty = (currentItemData?.[currentQtyField] || 0);
          const newQuantity = currentQty + qtyDelta;

          const updatePayload = {
              [currentQtyField]: newQuantity
          };

          if (item.unit_price) {
            const currentPriceField = type === 'product' ? 'purchase_price' : 'cost_price';
            const currentCost = (currentItemData?.[currentPriceField] || 0);
            let newCost = parseFloat(item.unit_price);
            if (currentQty > 0 && currentCost > 0) {
              newCost = ((currentQty * currentCost) + (qtyDelta * parseFloat(item.unit_price))) / newQuantity;
            }
            updatePayload[currentPriceField] = parseFloat(newCost.toFixed(2));
          }

          const { error: updateError } = await supabase
            .from(targetTable)
            .update(updatePayload)
            .eq('id', item.product_id);

          if (updateError) throw updateError;
        }
      }

      toast.success(t('warehouse.stockReceivedSuccess') || 'Приемка успешно завершена');
      onStockReceived();
      onClose();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm z-[9999] flex flex-col overflow-hidden" onClick={onClose}>
        <div 
          className="bg-white w-full h-full max-w-full max-h-full flex-1 flex flex-col overflow-hidden animate-in fade-in"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex justify-between items-center px-4 py-3 sm:px-6 sm:py-4 border-b border-gray-100 bg-gray-50/50 shrink-0">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-green-100 text-merkez-green flex items-center justify-center shrink-0">
                <ShoppingCart className="w-5 h-5 sm:w-6 sm:h-6" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg lg:text-xl font-bold text-gray-900 leading-tight">{t('warehouse.receiveStock') || 'Многопозиционная приемка'}</h3>
                <p className="text-[11px] sm:text-xs text-gray-500 font-medium">{t('warehouse.receiveStockDesc') || 'Добавьте все товары из накладной'}</p>
              </div>
            </div>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors p-2 rounded-xl hover:bg-gray-100">
              <X className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 lg:p-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Main Info */}
              <div className="lg:col-span-1 space-y-6">
                <div className="bg-gray-50/50 p-6 rounded-3xl border border-gray-100 space-y-4">
                  <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest px-1">{t('warehouse.coreSettings') || 'Данные накладной'}</h4>
                  
                  <div>
                    <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2 px-1">{t('warehouse.supplier')}</label>
                    <Dropdown 
                      value={headerData.supplier_id}
                      onChange={val => setHeaderData({...headerData, supplier_id: val})}
                      searchable
                      searchPlaceholder={i18n?.language === 'az' ? 'Tədarükçü axtar...' : 'Поиск поставщика...'}
                      options={[
                        { value: '', label: t('warehouse.selectSupplier') },
                        ...suppliers.map(s => ({ value: s.id, label: s.name }))
                      ]}
                    />
                  </div>

                  <DatePicker 
                    label={t('warehouse.receivedDate')}
                    value={headerData.received_at}
                    onChange={val => setHeaderData({...headerData, received_at: val})}
                  />
                  
                  <div>
                    <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2 px-1">{t('common.notes')}</label>
                    <textarea 
                      value={headerData.notes}
                      onChange={e => setHeaderData({...headerData, notes: e.target.value})}
                      className="w-full bg-white border border-gray-100 rounded-2xl px-5 py-3 outline-none transition-all font-medium resize-none h-24 text-sm focus:border-merkez-blue shadow-sm"
                      placeholder={t('warehouse.notesPlaceholder')}
                    />
                  </div>
                </div>

                <div className="bg-merkez-blue/5 p-6 rounded-3xl border border-merkez-blue/10">
                    <div className="flex justify-between items-center mb-2">
                        <span className="text-xs font-bold text-gray-500">{t('common.total') || 'Итого позиции'}:</span>
                        <span className="font-black text-merkez-blue">{items.length}</span>
                    </div>
                    <div className="flex justify-between items-center">
                        <span className="text-xs font-bold text-gray-500">{t('common.sum') || 'Сумма закупки'}:</span>
                        <span className="text-lg font-black text-merkez-blue">₼{calculateTotal().toFixed(2)}</span>
                    </div>
                </div>
              </div>

              {/* Items Section */}
              <div className="lg:col-span-2 space-y-6">
                {/* Add Item Form */}
                <div className="bg-white border-2 border-dashed border-gray-200 rounded-[2rem] p-6">
                  <div className="flex justify-between items-center mb-6 border-b border-gray-50 pb-3">
                    <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{t('warehouse.addItem') || 'Məhsul əlavə et'}</span>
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
                          className="w-full bg-gray-50 border border-2 border-merkez-blue/30 rounded-2xl pl-12 pr-4 py-4 text-sm font-bold focus:bg-white focus:border-merkez-blue outline-none transition-all"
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
                        <div className="md:col-span-6 flex flex-col gap-1.5">
                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">{t('common.category') || 'Категория'}</label>
                            <Dropdown 
                                value={selectedCategoryId}
                                onChange={handleCategoryChange}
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
                        <div className="md:col-span-6 flex flex-col gap-1.5">
                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">{t('warehouse.product') || 'Товар'}</label>
                            <Dropdown 
                                value={currentItem.product_id}
                                onChange={handleProductChange}
                                options={[
                                    { value: '', label: t('warehouse.selectProduct') },
                                    ...filteredProducts.map(p => ({ value: p.id, label: `${p.name} (${p.barcode}) — ${p.stock_quantity || 0} ${t('common.unit') || 'шт'}` }))
                                ]}
                                searchable={true}
                            />
                        </div>
                        <div className="md:col-span-6 flex flex-col gap-1.5">
                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">{t('warehouse.quantity') || 'Количество'}</label>
                            <div className="relative">
                                <Package className="w-4 h-4 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
                                <input 
                                    type="number" 
                                    value={currentItem.quantity}
                                    onChange={e => setCurrentItem({...currentItem, quantity: e.target.value})}
                                    placeholder={t('warehouse.quantity')}
                                    className="w-full bg-gray-50 border border-transparent rounded-xl pl-10 pr-4 py-3 text-sm focus:bg-white focus:border-merkez-blue outline-none transition-all font-bold"
                                />
                            </div>
                        </div>
                        <div className="md:col-span-6 flex flex-col gap-1.5">
                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">{t('warehouse.unitPrice') || 'Цена за единицу'}</label>
                            <div className="relative">
                                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 text-xs font-bold">₼</span>
                                <input 
                                    type="number" 
                                    value={currentItem.unit_price}
                                    onChange={e => setCurrentItem({...currentItem, unit_price: e.target.value})}
                                    placeholder={t('warehouse.unitPrice')}
                                    className="w-full bg-gray-50 border border-transparent rounded-xl pl-9 pr-4 py-3 text-sm focus:bg-white focus:border-merkez-blue outline-none transition-all font-bold"
                                />
                            </div>
                        </div>
                      </div>
                      
                      <button 
                        type="button"
                        onClick={addItem}
                        className="w-full mt-4 bg-gray-900 text-white py-3 rounded-xl text-xs font-black uppercase tracking-widest hover:bg-black transition-all flex items-center justify-center gap-2 shadow-lg shadow-gray-200"
                      >
                        <Plus className="w-4 h-4" /> {t('common.add')}
                      </button>
                    </>
                  )}
                </div>

                {/* Items List */}
                <div className="space-y-3">
                  {items.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-gray-400 gap-3 bg-gray-50/50 rounded-[2rem] border border-gray-100">
                      <ShoppingCart className="w-10 h-10 text-gray-200" />
                      <p className="text-sm font-medium">{t('warehouse.receiptEmpty') || 'Список приемки пуст'}</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {items.map((item, index) => (
                        <div key={index} className="flex items-center justify-between p-4 bg-white border border-gray-100 rounded-2xl hover:shadow-md transition-shadow group">
                          <div className="flex items-center gap-4 flex-1">
                            <div className="w-10 h-10 rounded-xl bg-gray-50 flex items-center justify-center text-gray-400 group-hover:bg-merkez-blue group-hover:text-white transition-colors">
                              <Package className="w-5 h-5" />
                            </div>
                            <div>
                              <h5 className="text-sm font-bold text-gray-900 leading-none mb-1">{item.productName}</h5>
                              <p className="text-[10px] text-gray-400 font-bold uppercase tracking-tight">{item.barcode}</p>
                            </div>
                          </div>
                          
                          <div className="flex items-center gap-8 mr-6">
                            <div className="text-right">
                                <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest leading-none mb-1">{t('warehouse.quantity')}</p>
                                <input 
                                  type="number"
                                  value={item.quantity}
                                  onChange={(e) => {
                                    const newItems = [...items];
                                    newItems[index].quantity = e.target.value;
                                    setItems(newItems);
                                  }}
                                  className="w-16 bg-gray-50 border border-gray-100 rounded-lg px-2 py-1 text-xs font-bold text-right outline-none focus:border-merkez-blue focus:bg-white"
                                />
                            </div>
                            <div className="text-right">
                                <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest leading-none mb-1">{t('warehouse.unitPrice')}</p>
                                <div className="relative flex items-center">
                                  <span className="absolute left-2 text-[10px] font-bold text-gray-400">₼</span>
                                  <input 
                                    type="number"
                                    value={item.unit_price}
                                    onChange={(e) => {
                                      const newItems = [...items];
                                      newItems[index].unit_price = e.target.value;
                                      setItems(newItems);
                                    }}
                                    className="w-20 bg-gray-50 border border-gray-100 rounded-lg pl-5 pr-2 py-1 text-xs font-bold text-right outline-none focus:border-merkez-blue focus:bg-white"
                                  />
                                </div>
                            </div>
                            <div className="text-right w-24">
                                <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest leading-none mb-1">{t('common.total')}</p>
                                <p className="text-sm font-black text-gray-900">₼{(parseFloat(item.quantity || 0) * parseFloat(item.unit_price || 0)).toFixed(2)}</p>
                            </div>
                          </div>

                          <button 
                            onClick={() => removeItem(index)}
                            className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-4 py-2.5 sm:px-6 sm:py-3.5 border-t border-gray-100 flex flex-col-reverse sm:flex-row gap-2.5 sm:gap-4 shrink-0 bg-gray-50/30">
            <button 
              type="button" 
              onClick={onClose} 
              className="flex-1 py-2.5 sm:py-3 text-xs sm:text-sm font-bold text-gray-500 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 transition-all shadow-sm"
            >
              {t('common.cancel')}
            </button>
            <button 
              onClick={handleSubmit}
              disabled={loading || items.length === 0} 
              className="flex-[2] py-2.5 sm:py-3 btn-gradient-primary rounded-xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 disabled:opacity-50 shadow-sm"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {t('warehouse.completeReceipt') || 'Завершить приемку'}
            </button>
          </div>
        </div>
      </div>

      <CameraScannerModal
        isOpen={showCameraScanner}
        onClose={() => setShowCameraScanner(false)}
        onScan={handleCameraScan}
        title={i18n.language === 'az' ? 'Məhsul Qəbulu — Kamera Skanı' : 'Приёмка — Сканирование камерой'}
      />
    </ModalPortal>
  );
};

export default ReceiveStockModal;
