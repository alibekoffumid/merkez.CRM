import React, { useState, useEffect } from 'react';
import { supabase } from '../../supabaseClient';
import { useUser } from '../../core/UserContext';
import { useTranslation } from 'react-i18next';
import { 
  DollarSign, 
  Package, 
  AlertTriangle, 
  TrendingUp, 
  Loader2, 
  Download, 
  Copy, 
  Search,
  ShoppingCart,
  FileSpreadsheet,
  Receipt,
  FileText
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import WarehouseEfficiencyCharts from './WarehouseEfficiencyCharts';
import { formatUnitName } from './SaleDetailModal';
import DailySalesReportModal from '../../components/Reports/DailySalesReportModal';
import { dedupeRowsById } from '../../services/warehouseLocalBackup';

const WarehouseReports = ({
  warehouseId,
  warehouses = [],
  warehouseName = '',
  warehouseAddress = '',
  isRestaurantActive = false,
  refreshTrigger = 0,
  products: propProducts = [],
  categories: propCategories = [],
  suppliers: propSuppliers = [],
  ingredients: propIngredients = [],
  dispatches: propDispatches = null
}) => {
  const { t, i18n } = useTranslation();
  const { profile, currentStaff } = useUser();
  const canSeeCostAndFactoryPrices = !currentStaff || currentStaff?.role === 'Admin' || currentStaff?.role?.toLowerCase() === 'admin' || currentStaff?.role?.toLowerCase() === 'owner';
  
  const [loading, setLoading] = useState(true);
  const [reportType, setReportType] = useState('product'); // 'product' or 'ingredient'
  const [products, setProducts] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [categories, setCategories] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [dispatches, setDispatches] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [showDailyReportModal, setShowDailyReportModal] = useState(false);

  // Dashboard Stats
  const [stats, setStats] = useState({
    totalCost: 0,
    totalRetail: 0,
    potentialProfit: 0,
    totalItems: 0,
    lowStockItemsCount: 0
  });

  const prevRefreshRef = React.useRef(refreshTrigger);

  useEffect(() => {
    if (profile?.id && warehouseId) {
      const forceRefresh = refreshTrigger !== prevRefreshRef.current;
      prevRefreshRef.current = refreshTrigger;
      fetchReportData(forceRefresh);
    }
  }, [profile?.id, warehouseId, refreshTrigger]);

  const fetchReportData = async (forceRefresh = false) => {
    // Only show full-screen loader on initial mount if we don't have products yet
    const hasMatchingPropProducts =
      !forceRefresh &&
      Array.isArray(propProducts) &&
      propProducts.length > 0 &&
      propProducts.every(p => !p?.warehouse_id || p.warehouse_id === warehouseId);

    if (products.length === 0 && !hasMatchingPropProducts) {
      setLoading(true);
    }
    try {
      // Reuse categories from parent if already loaded
      if (!forceRefresh && Array.isArray(propCategories) && propCategories.length > 0) {
        setCategories(propCategories);
      } else {
        const { data: cats } = await supabase
          .from('categories')
          .select('id, name')
          .eq('user_id', profile.id);
        setCategories(cats || []);
      }

      // Reuse suppliers from parent if already loaded
      if (!forceRefresh && Array.isArray(propSuppliers) && propSuppliers.length > 0) {
        setSuppliers(propSuppliers);
      } else {
        const { data: sups } = await supabase
          .from('suppliers')
          .select('id, name')
          .eq('user_id', profile.id);
        setSuppliers(sups || []);
      }

      // Reuse already-loaded warehouse products or fetch with deterministic pagination
      if (hasMatchingPropProducts) {
        setProducts(dedupeRowsById(propProducts));
      } else {
        let allProducts = [];
        let from = 0;
        const step = 1000;
        let hasMore = true;

        const productCols = canSeeCostAndFactoryPrices
          ? 'id, name, barcode, stock_quantity, critical_stock, purchase_price, price, category_id, supplier_id, unit'
          : 'id, name, barcode, stock_quantity, critical_stock, price, category_id, supplier_id, unit';

        while (hasMore) {
          let { data: prods, error: prodErr } = await supabase
            .from('products')
            .select(productCols)
            .eq('user_id', profile.id)
            .eq('warehouse_id', warehouseId)
            .eq('is_deleted', false)
            .order('name', { ascending: true })
            .order('id', { ascending: true })
            .range(from, from + step - 1);

          if (prodErr && !canSeeCostAndFactoryPrices) {
            const fallbackRes = await supabase
              .from('products')
              .select('*')
              .eq('user_id', profile.id)
              .eq('warehouse_id', warehouseId)
              .eq('is_deleted', false)
              .order('name', { ascending: true })
              .order('id', { ascending: true })
              .range(from, from + step - 1);
            prods = fallbackRes.data;
            prodErr = fallbackRes.error;
          }

          if (prodErr) break;

          if (prods && prods.length > 0) {
            if (!canSeeCostAndFactoryPrices) {
              prods.forEach(p => {
                delete p.purchase_price;
                delete p.factory_price;
              });
            }
            allProducts = [...allProducts, ...prods];
            if (prods.length < step) {
              hasMore = false;
            } else {
              from += step;
            }
          } else {
            hasMore = false;
          }
        }
        setProducts(dedupeRowsById(allProducts));
      }

      // Reuse already-loaded dispatches when available, otherwise fetch with deterministic pagination
      if (!forceRefresh && Array.isArray(propDispatches)) {
        setDispatches(dedupeRowsById(propDispatches));
      } else {
        let allDispatches = [];
        let dFrom = 0;
        const dStep = 1000;
        let dHasMore = true;
        while (dHasMore) {
          const { data: dChunk, error: dispErr } = await supabase
            .from('stock_dispatches')
            .select('id, product_id, quantity, reason, notes, issued_at, created_at')
            .eq('user_id', profile.id)
            .eq('warehouse_id', warehouseId)
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .range(dFrom, dFrom + dStep - 1);

          if (dispErr) {
            console.warn('WarehouseReports fetch dispatches error:', dispErr);
            break;
          }
          if (dChunk && dChunk.length > 0) {
            allDispatches.push(...dChunk);
            if (dChunk.length < dStep) dHasMore = false;
            else dFrom += dStep;
          } else {
            dHasMore = false;
          }
        }
        setDispatches(dedupeRowsById(allDispatches));
      }

      // Fetch ingredients only when restaurant module is active
      if (!isRestaurantActive) {
        setIngredients([]);
      } else if (!forceRefresh && Array.isArray(propIngredients) && propIngredients.length > 0) {
        setIngredients(propIngredients);
      } else {
        const { data: ings } = await supabase
          .from('ingredients')
          .select('id, name, quantity, min_quantity, cost_price, category_id')
          .eq('user_id', profile.id)
          .eq('warehouse_id', warehouseId)
          .eq('is_deleted', false);
        setIngredients(ings || []);
      }

    } catch (err) {
      console.error('Error fetching reports data:', err);
      toast.error('Məlumat yüklənərkən xəta baş verdi');
    } finally {
      setLoading(false);
    }
  };

  // Recalculate stats whenever products, ingredients or reportType change
  useEffect(() => {
    if (reportType === 'product') {
      const totalCost = canSeeCostAndFactoryPrices ? products.reduce((sum, p) => {
        const qty = parseFloat(p.stock_quantity || 0);
        const price = parseFloat(p.purchase_price || 0);
        if (qty > 1000000 || price > 1000000) return sum;
        return sum + (qty * price);
      }, 0) : null;

      const totalRetail = products.reduce((sum, p) => {
        const qty = parseFloat(p.stock_quantity || 0);
        const price = parseFloat(p.price || 0);
        if (qty > 1000000 || price > 1000000) return sum;
        return sum + (qty * price);
      }, 0);

      const lowStock = products.filter(p => parseFloat(p.stock_quantity || 0) < parseFloat(p.critical_stock || 15));
      
      setStats({
        totalCost,
        totalRetail,
        potentialProfit: canSeeCostAndFactoryPrices && totalCost !== null ? totalRetail - totalCost : null,
        totalItems: products.length,
        lowStockItemsCount: lowStock.length
      });
    } else {
      const totalCost = canSeeCostAndFactoryPrices ? ingredients.reduce((sum, i) => sum + (parseFloat(i.quantity || 0) * parseFloat(i.cost_price || 0)), 0) : null;
      const lowStock = ingredients.filter(i => parseFloat(i.quantity || 0) < parseFloat(i.min_quantity || 10));
      
      setStats({
        totalCost,
        totalRetail: 0, // Ingredients don't have retail price
        potentialProfit: null,
        totalItems: ingredients.length,
        lowStockItemsCount: lowStock.length
      });
    }
  }, [reportType, products, ingredients, canSeeCostAndFactoryPrices]);

  const getLowStockList = () => {
    if (reportType === 'product') {
      return products.filter(p => parseFloat(p.stock_quantity || 0) < parseFloat(p.critical_stock || 15));
    } else {
      return ingredients.filter(i => parseFloat(i.quantity || 0) < parseFloat(i.min_quantity || 10));
    }
  };

  const getFilteredLowStockList = () => {
    const list = getLowStockList();
    if (!searchQuery) return list;
    return list.filter(item => 
      item.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
      (item.barcode && item.barcode.includes(searchQuery))
    );
  };

  const exportPurchaseOrder = () => {
    const list = getLowStockList();
    if (list.length === 0) {
      toast.error('Kritik həddə olan məhsul tapılmadı');
      return;
    }

    let text = `MƏRKƏZ ANBAR - SİFARİŞ SİYAHISI\nTarix: ${new Date().toLocaleDateString()}\n\n`;
    
    if (reportType === 'product') {
      text += `Məhsul Adı | Barkod | Anbarda | Kritik Hədd | ${canSeeCostAndFactoryPrices ? 'Cari Qiymət | ' : ''}Təchizatçı\n`;
      text += `--------------------------------------------------------------------------\n`;
      list.forEach(item => {
        const supName = suppliers.find(s => s.id === item.supplier_id)?.name || '-';
        const priceCol = canSeeCostAndFactoryPrices ? `₼${item.purchase_price || 0} | ` : '';
        text += `${item.name} | ${item.barcode || '-'} | ${item.stock_quantity} | ${item.critical_stock} | ${priceCol}${supName}\n`;
      });
    } else {
      text += `İnqrediyent Adı | Anbarda | Kritik Hədd${canSeeCostAndFactoryPrices ? ' | Cari Qiymət' : ''}\n`;
      text += `--------------------------------------------------------\n`;
      list.forEach(item => {
        const priceCol = canSeeCostAndFactoryPrices ? ` | ₼${item.cost_price || 0}` : '';
        text += `${item.name} | ${item.quantity} | ${item.min_quantity}${priceCol}\n`;
      });
    }

    navigator.clipboard.writeText(text);
    toast.success('Sifariş siyahısı panoya kopyalandı!');
  };

  if (loading) {
    return (
      <div className="flex-1 bg-white rounded-lg shadow-sm border border-gray-100 p-12 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-merkez-blue" />
      </div>
    );
  }

  const lowStockItems = getFilteredLowStockList();

  return (
    <div className="flex-1 space-y-6 overflow-y-auto pr-2 custom-scrollbar">

      {/* Top Daily Sales Report Banner */}
      <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 rounded-3xl p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg shadow-blue-500/15">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center text-white shrink-0 shadow-inner">
            <Receipt className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base sm:text-lg font-black tracking-tight">Gün Sonu Satış Hesabatı (Z-Hesabat)</h3>
            </div>
            <p className="text-xs text-blue-100 font-medium mt-0.5">Günün yekun kassa dövriyyəsi, nağd/kart bölgüsü, satılan məhsullar və rəsmi PDF çapı</p>
          </div>
        </div>
        <button
          onClick={() => setShowDailyReportModal(true)}
          className="px-5 py-2.5 rounded-2xl bg-white text-blue-600 hover:bg-blue-50 font-black text-xs transition-all flex items-center justify-center gap-2 shadow-md active:scale-95 shrink-0"
        >
          <FileText className="w-4 h-4" />
          <span>Hesabatı Çıxar / PDF Çap</span>
        </button>
      </div>

      {/* Sales and Efficiency Analytics Section (FIRST on page) */}
      {reportType === 'product' && (
        <WarehouseEfficiencyCharts 
          dispatches={dispatches}
          products={products}
          categories={categories}
          canSeeCostAndProfitProp={canSeeCostAndFactoryPrices}
        />
      )}

      {/* Dashboard Cards in One Line */}
      <div className={`grid gap-3.5 sm:gap-4 ${
        reportType === 'product' 
          ? (canSeeCostAndFactoryPrices ? 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5' : 'grid-cols-1 sm:grid-cols-3') 
          : (canSeeCostAndFactoryPrices ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2')
      }`}>
        {/* Cost (Admin / Owner only) */}
        {canSeeCostAndFactoryPrices && (
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-gray-100/90 shadow-sm flex items-center gap-3.5 sm:gap-4 hover:shadow-md transition-all">
            <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-500 flex items-center justify-center shrink-0">
              <DollarSign className="w-5 h-5" />
            </div>
            <div className="min-w-0 overflow-hidden">
              <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-none mb-1 truncate">Məhsul Mayası</p>
              <h4 className="text-lg sm:text-xl font-black text-gray-900 truncate">₼{(stats.totalCost || 0).toFixed(2)}</h4>
            </div>
          </div>
        )}

        {/* Retail */}
        {reportType === 'product' && (
          <>
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-gray-100/90 shadow-sm flex items-center gap-3.5 sm:gap-4 hover:shadow-md transition-all">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-500 flex items-center justify-center shrink-0">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div className="min-w-0 overflow-hidden">
                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-none mb-1 truncate">Satış Dəyəri</p>
                <h4 className="text-lg sm:text-xl font-black text-gray-900 truncate">₼{stats.totalRetail.toFixed(2)}</h4>
              </div>
            </div>

            {/* Profit (Admin / Owner only) */}
            {canSeeCostAndFactoryPrices && (
              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-gray-100/90 shadow-sm flex items-center gap-3.5 sm:gap-4 hover:shadow-md transition-all">
                <div className="w-11 h-11 rounded-xl bg-blue-50 text-merkez-blue flex items-center justify-center shrink-0">
                  <DollarSign className="w-5 h-5" />
                </div>
                <div className="min-w-0 overflow-hidden">
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-none mb-1 truncate">Gözlənilən Qazanc</p>
                  <h4 className="text-lg sm:text-xl font-black text-gray-900 truncate">₼{(stats.potentialProfit || 0).toFixed(2)}</h4>
                </div>
              </div>
            )}
          </>
        )}

        {/* Total Items */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-gray-100/90 shadow-sm flex items-center gap-3.5 sm:gap-4 hover:shadow-md transition-all">
          <div className="w-11 h-11 rounded-xl bg-gray-50 text-gray-500 flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
          <div className="min-w-0 overflow-hidden">
            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-none mb-1 truncate">Cəmi Çeşid</p>
            <h4 className="text-lg sm:text-xl font-black text-gray-900 truncate">{stats.totalItems}</h4>
          </div>
        </div>

        {/* Low Stock count */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-gray-100/90 shadow-sm flex items-center gap-3.5 sm:gap-4 hover:shadow-md transition-all">
          <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${stats.lowStockItemsCount > 0 ? 'bg-red-50 text-red-500 animate-pulse' : 'bg-green-50 text-green-500'}`}>
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="min-w-0 overflow-hidden">
            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-none mb-1 truncate">Kritik Həddə Olanlar</p>
            <h4 className="text-lg sm:text-xl font-black text-gray-900 truncate">{stats.lowStockItemsCount}</h4>
          </div>
        </div>
      </div>

      {/* Low Stock Report Section */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-gray-50 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-black text-gray-900 tracking-tight">Kritik Hədd Hesabatı</h3>
            <p className="text-xs text-gray-500 font-medium">Anbarda təyin olunmuş minimum miqdardan az qalan məhsullar</p>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Axtar..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-4 py-2 border border-gray-100 rounded-lg text-xs font-bold outline-none focus:border-merkez-blue bg-gray-50/50 focus:bg-white transition-all w-48"
              />
            </div>

            <button
              onClick={exportPurchaseOrder}
              className="px-4 py-2 bg-merkez-blue text-white rounded-lg text-xs font-black uppercase tracking-widest hover:bg-blue-600 transition-all flex items-center gap-2 shadow-md shadow-blue-600/10"
            >
              <Copy className="w-3.5 h-3.5" />
              Sifariş Siyahısı
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          {lowStockItems.length === 0 ? (
            <div className="p-12 text-center text-gray-400 flex flex-col items-center justify-center gap-3">
              <Package className="w-10 h-10 text-gray-200" />
              <p className="text-xs font-bold">Kritik həddə olan heç bir məhsul tapılmadı.</p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-50 bg-gray-50/40">
                  <th className="p-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Adı</th>
                  <th className="p-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Kategoriya</th>
                  <th className="p-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-center">Anbarda</th>
                  <th className="p-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-center">Minimum limit</th>
                  <th className="p-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-right">Alış Qiyməti</th>
                  {reportType === 'product' && (
                    <>
                      <th className="p-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-right">Satış Qiyməti</th>
                      <th className="p-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Təchizatçı</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {lowStockItems.map((item) => (
                  <tr key={item.id} className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
                    <td className="p-4">
                      <div className="font-bold text-gray-900 text-sm">{item.name}</div>
                      {item.barcode && <div className="text-[10px] text-gray-400 font-bold uppercase tracking-tight">{item.barcode}</div>}
                    </td>
                    <td className="p-4 text-xs font-bold text-gray-500">
                      {categories.find(c => c.id === item.category_id)?.name || '-'}
                    </td>
                    <td className="p-4 text-center">
                      <span className="inline-block px-2.5 py-1 rounded-full text-xs font-black bg-red-50 text-red-500 border border-red-100">
                        {reportType === 'product' ? `${item.stock_quantity} ${formatUnitName(item.unit, i18n.language)}` : item.quantity}
                      </span>
                    </td>
                    <td className="p-4 text-xs font-bold text-gray-500 text-center">
                      {reportType === 'product' ? item.critical_stock : item.min_quantity}
                    </td>
                    <td className="p-4 text-xs font-bold text-gray-900 text-right">
                      ₼{reportType === 'product' ? (item.purchase_price || 0).toFixed(2) : (item.cost_price || 0).toFixed(2)}
                    </td>
                    {reportType === 'product' && (
                      <>
                        <td className="p-4 text-xs font-bold text-emerald-600 text-right">
                          ₼{(item.price || 0).toFixed(2)}
                        </td>
                        <td className="p-4 text-xs font-bold text-gray-500">
                          {suppliers.find(s => s.id === item.supplier_id)?.name || '-'}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Daily Sales Report Modal */}
      <DailySalesReportModal
        isOpen={showDailyReportModal}
        onClose={() => setShowDailyReportModal(false)}
        warehouseId={warehouseId}
        warehouseName={warehouseName || warehouses?.find(w => w.id === warehouseId)?.name}
        warehouseAddress={warehouseAddress || warehouses?.find(w => w.id === warehouseId)?.address}
      />
    </div>
  );
};

export default WarehouseReports;
