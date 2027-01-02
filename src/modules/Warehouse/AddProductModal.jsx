import React, { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Plus, Save, Image as ImageIcon, Upload, Loader2, ChevronDown, RotateCcw, UserCheck } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useUser } from '../../core/UserContext';
import { supabase } from '../../supabaseClient';
import Dropdown from '../../components/Common/Dropdown';
import ModalPortal from '../../components/Common/ModalPortal';

import { formatCategoriesHierarchically, getSupplierCurrency, CURRENCY_OPTIONS, getCurrencySymbol } from './categoryUtils';
import ProductCharacteristicsEditor from './ProductCharacteristicsEditor';
import { cleanAttributesForSave, formatAttributesForDescription } from './productAttributesHelper';

const AddProductModal = ({ isOpen, onClose, categories = [], suppliers = [], onProductAdded, initialCategoryId, warehouseId }) => {
  const { t, i18n } = useTranslation();

  // Format categories for hierarchical dropdown
  const hierarchicalCategories = React.useMemo(() =>
    formatCategoriesHierarchically(categories, null, t),
    [categories, t]
  );

  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const { profile, currentStaff } = useUser();
  const canSeeCostAndFactoryPrices = !currentStaff || currentStaff?.role === 'Admin' || currentStaff?.role?.toLowerCase() === 'admin' || currentStaff?.role?.toLowerCase() === 'owner';
  const isAdmin = !currentStaff || currentStaff?.role === 'Manager' || currentStaff?.role === 'Admin';
  const [settings, setSettings] = useState(null);
  const [availableUnits, setAvailableUnits] = useState(['pcs', 'kg', 'liter', 'g', 'ml', 'pack', 'bottle', 'm', 'm2']);
  const [factoryCurrency, setFactoryCurrency] = useState('USD');
  const [isSecondHand, setIsSecondHand] = useState(false);
  const [sellerName, setSellerName] = useState('');
  const [sellerPhone, setSellerPhone] = useState('');
  const [sellerFin, setSellerFin] = useState('');
  const [formData, setFormData] = useState({
    name: '',
    price: '',
    purchase_price: '',
    factory_price: '',
    barcode: '',
    category_id: '',
    stock_quantity: '0',
    critical_stock: '5',
    supplier_id: '',
    unit: 'pcs',
    bonus_percent: ''
  });
  const [attributes, setAttributes] = useState([]);

  React.useEffect(() => {
    if (isOpen) {
      setIsSecondHand(false);
      setSellerName('');
      setSellerPhone('');
      setSellerFin('');
      const saved = localStorage.getItem('merkez_warehouse_settings');
      let parsed = null;
      if (saved) {
        try { parsed = JSON.parse(saved); setSettings(parsed); } catch (e) { }
      }

      const rawPrefix = parsed?.barcodePrefix || '20';
      const cleanPrefix = rawPrefix.replace(/\D/g, '') || '20';
      const timestamp = Date.now().toString().slice(-7);
      const randomNum = Math.floor(1000 + Math.random() * 9000);
      const autoBarcode = `${cleanPrefix}${timestamp}${randomNum}`;

      if (parsed?.availableUnits && parsed.availableUnits.length > 0) {
        setAvailableUnits(parsed.availableUnits);
      }

      setFormData(prev => ({
        ...prev,
        critical_stock: parsed?.lowStockThreshold || '5',
        barcode: prev.barcode || autoBarcode,
        category_id: initialCategoryId || '',
        unit: parsed?.defaultUnit || (parsed?.availableUnits && parsed.availableUnits[0]) || 'pcs'
      }));
      setAttributes([]);
      setFactoryCurrency('USD');
    } else {
      setFormData({
        name: '', price: '', purchase_price: '', factory_price: '', barcode: '',
        category_id: '', stock_quantity: '0', critical_stock: '5', supplier_id: '', unit: 'pcs', bonus_percent: ''
      });
      setAttributes([]);
      setFactoryCurrency('USD');
      setIsSecondHand(false);
      setSellerName('');
      setSellerPhone('');
      setSellerFin('');
    }
  }, [isOpen, initialCategoryId]);

  React.useEffect(() => {
    if (formData.supplier_id) {
      const currentSup = (suppliers || []).find(s => s.id === formData.supplier_id);
      const curr = getSupplierCurrency(currentSup?.name || currentSup?.company_name);
      if (curr === '₼') setFactoryCurrency('AZN');
      else if (curr === '¥' || curr === '￥') setFactoryCurrency('UAN');
      else if (curr === '₺') setFactoryCurrency('TRY');
      else if (curr === '$') setFactoryCurrency('USD');
    }
  }, [formData.supplier_id, suppliers]);

  if (!isOpen) return null;

  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setImageFile(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const uploadImage = async (file) => {
    try {
      setUploading(true);
      const ALLOWED_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
      const rawExt = String(file?.name || '').split('.').pop()?.toLowerCase();
      const fileExt = ALLOWED_EXTS.find(ext => ext === rawExt) || 'jpg';
      const safeRandom = Math.random().toString(36).substring(2, 9).replace(/[^a-z0-9]/g, '');
      const filePath = `products/${Date.now()}_${safeRandom}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('product-images')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('product-images')
        .getPublicUrl(filePath);

      return publicUrl;
    } catch (error) {
      console.error('Error uploading image:', error);
      return null;
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name || !formData.price) {
      toast.error(t('warehouse.fillRequiredFields') || 'Məhsul adı və qiyməti mütləqdir');
      return;
    }

    setLoading(true);

    let imageUrl = '';
    if (imageFile) {
      imageUrl = await uploadImage(imageFile);
    }

    let finalBarcode = formData.barcode?.trim();
    if (!finalBarcode) {
      const rawPrefix = settings?.barcodePrefix || '20';
      const cleanPrefix = rawPrefix.replace(/\D/g, '') || '20';
      const timestamp = Date.now().toString().slice(-7);
      const randomNum = Math.floor(1000 + Math.random() * 9000);
      finalBarcode = `${cleanPrefix}${timestamp}${randomNum}`;
    }

    const cleanAttrs = cleanAttributesForSave(attributes);
    const trimmedSellerName = sellerName.trim();
    const trimmedSellerPhone = sellerPhone.trim();
    const trimmedSellerFin = sellerFin.trim().toUpperCase();

    let desc = '';
    if (isSecondHand) {
      desc += 'İkinci əl məhsul\n';
      if (trimmedSellerName) desc += 'Satan şəxs: ' + trimmedSellerName + '\n';
      if (trimmedSellerPhone) desc += 'Əlaqə nömrəsi: ' + trimmedSellerPhone + '\n';
      if (trimmedSellerFin) desc += 'FİN kod: ' + trimmedSellerFin + '\n';
    } else if (canSeeCostAndFactoryPrices && formData.factory_price && formData.factory_price.trim()) {
      const cleanNum = formData.factory_price.trim().replace(/[₼$￥¥€₺\s]/g, '');
      const sym = getCurrencySymbol(factoryCurrency);
      const valToSave = cleanNum ? `${sym}${cleanNum}` : formData.factory_price.trim();
      desc += 'Zavod qiyməti: ' + valToSave + '\n';
    }
    const attrDesc = formatAttributesForDescription(cleanAttrs);
    if (attrDesc) {
      desc += (desc ? '\n' : '') + attrDesc;
    }

    const productPayload = {
      name: formData.name,
      price: parseFloat(formData.price),
      purchase_price: isSecondHand ? (parseFloat(formData.purchase_price) || 0) : (canSeeCostAndFactoryPrices ? parseFloat(formData.purchase_price || 0) : 0),
      barcode: finalBarcode,
      category_id: formData.category_id || null,
      stock_quantity: parseFloat(formData.stock_quantity || 0),
      critical_stock: parseFloat(formData.critical_stock || 5),
      description: desc.trim() || null,
      image_url: imageUrl,
      supplier_id: formData.supplier_id || null,
      user_id: profile?.id,
      warehouse_id: warehouseId,
      unit: formData.unit,
      bonus_percent: Math.max(0, parseFloat(formData.bonus_percent || 0) || 0),
      attributes: cleanAttrs,
      ...(isSecondHand && trimmedSellerName ? { seller_name: trimmedSellerName } : {}),
      ...(isSecondHand && trimmedSellerPhone ? { seller_phone: trimmedSellerPhone } : {}),
      ...(isSecondHand && trimmedSellerFin ? { seller_fin: trimmedSellerFin } : {})
    };

    let { data, error } = await supabase
      .from('products')
      .insert([productPayload])
      .select('*, categories(name)');

    let addAttempts = 0;
    while (
      error &&
      addAttempts < 5 &&
      (error.message.includes('attributes') ||
        error.message.includes('seller_fin') ||
        error.message.includes('seller_name') ||
        error.message.includes('seller_phone') ||
        error.message.includes('bonus_percent') ||
        error.message.includes('schema cache') ||
        error.message.includes('column'))
    ) {
      addAttempts += 1;
      const match = error.message.match(/Could not find the '([^']+)' column/i);
      if (match && match[1] && productPayload[match[1]] !== undefined) {
        delete productPayload[match[1]];
      } else if (productPayload.attributes !== undefined) {
        delete productPayload.attributes;
      } else if (
        productPayload.seller_name !== undefined ||
        productPayload.seller_phone !== undefined ||
        productPayload.seller_fin !== undefined
      ) {
        delete productPayload.seller_name;
        delete productPayload.seller_phone;
        delete productPayload.seller_fin;
      } else {
        break;
      }
      const retryRes = await supabase
        .from('products')
        .insert([productPayload])
        .select('*, categories(name)');
      data = retryRes.data;
      error = retryRes.error;
    }

    if (error) {
      toast.error(error.message);
      setLoading(false);
      return;
    }

    setLoading(false);
    if (!error && data) {
      // Auto-replicate new product across all other warehouses of the user with stock 0
      try {
        const { data: allWhs } = await supabase
          .from('warehouses')
          .select('id')
          .eq('user_id', profile?.id);

        const otherWhs = (allWhs || []).filter(w => w.id && w.id !== warehouseId);
        if (otherWhs.length > 0) {
          const otherPayloads = otherWhs.map(ow => ({
            ...productPayload,
            warehouse_id: ow.id,
            stock_quantity: 10000
          }));
          await supabase.from('products').insert(otherPayloads);
        }
      } catch (replicaErr) {
        console.warn('Could not auto-replicate product to other warehouses:', replicaErr);
      }

      onProductAdded(data[0]);
      onClose();
      setImageFile(null);
      setImagePreview(null);
      setAttributes([]);
      setIsSecondHand(false);
      setSellerName('');
      setSellerPhone('');
      setSellerFin('');
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 bg-gray-900/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-3 sm:p-5" onClick={onClose}>
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-3xl shadow-2xl w-full max-w-5xl max-h-[92vh] overflow-hidden animate-in fade-in zoom-in-95 flex flex-col border border-gray-100"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex justify-between items-center px-6 py-4 sm:px-7 sm:py-4 border-b border-gray-100 bg-gray-50/70 shrink-0">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-merkez-blue/10 flex items-center justify-center text-merkez-blue shadow-xs">
                <Plus className="w-6 h-6 text-merkez-blue" />
              </div>
              <div>
                <h3 className="text-xl font-bold text-gray-900 tracking-tight">{t('warehouse.addProduct')}</h3>
                <p className="text-xs text-gray-500 font-medium">
                  {i18n.language === 'az' ? 'Yeni məhsulun məlumatlarını və qiymətlərini daxil edin' : 'Введите параметры, цены и характеристики нового товара'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => setIsSecondHand(!isSecondHand)}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all border flex items-center gap-1.5 ${
                  isSecondHand
                    ? 'bg-amber-500 text-white border-amber-600 shadow-md shadow-amber-500/20'
                    : 'bg-amber-50 text-amber-700 hover:bg-amber-100 border-amber-200'
                }`}
              >
                <RotateCcw className="w-4 h-4" />
                {i18n.language === 'az' ? 'İkinci əl məhsul' : 'Б/У товар'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-sm font-bold text-gray-600 hover:text-gray-900 hover:bg-gray-200/60 transition-colors"
              >
                {i18n.language === 'az' ? 'İmtina' : 'Отмена'}
              </button>
              <button
                type="submit"
                disabled={loading}
                className="btn-gradient-primary px-5 py-2.5 rounded-xl text-sm font-bold flex items-center justify-center disabled:opacity-50 shadow-md shadow-merkez-blue/20"
              >
                {loading ? (
                  <Loader2 className="w-5 h-5 animate-spin mr-2" />
                ) : (
                  <Save className="w-5 h-5 mr-2" />
                )}
                {t('warehouse.saveProduct')}
              </button>
              <button 
                type="button"
                onClick={onClose} 
                className="w-10 h-10 rounded-xl bg-white hover:bg-gray-100 text-gray-400 hover:text-gray-700 flex items-center justify-center transition-colors border border-gray-200 shadow-xs ml-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="p-6 sm:p-7 overflow-y-auto flex-1 custom-scrollbar">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

                {/* Left Column (Core Info, Pricing, Stocks & Barcode) */}
                <div className="lg:col-span-7 space-y-4">
                  
                  {/* Name */}
                  <div>
                    <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-2">
                      {t('warehouse.thName')} <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      autoFocus
                      className="w-full px-5 py-3 bg-gray-50 border border-gray-100 hover:border-merkez-blue hover:bg-white transition-all rounded-xl text-sm font-semibold focus:outline-none focus:border-merkez-blue focus:bg-white shadow-xs"
                      placeholder={t('warehouse.productNamePlaceholder')}
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    />
                  </div>

                  {/* Category & Unit */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-2">{t('warehouse.thCategory')}</label>
                      <Dropdown
                        value={formData.category_id}
                        onChange={val => setFormData({ ...formData, category_id: val })}
                        buttonClassName="rounded-xl px-4 py-3"
                        searchable
                        options={[
                          { value: '', label: t('warehouse.selectCategory') },
                          ...hierarchicalCategories.map(cat => ({
                            value: cat.id,
                            label: cat.label,
                            rawName: cat.rawName,
                            parentName: cat.parentName,
                            level: cat.level,
                            color: cat.color
                          }))
                        ]}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-2">{t('warehouse.thUnit') || 'Ед. измерения'}</label>
                      <Dropdown
                        value={formData.unit}
                        onChange={val => setFormData({ ...formData, unit: val })}
                        buttonClassName="rounded-xl px-4 py-3"
                        options={availableUnits.map(u => ({ value: u, label: t('restaurant.' + u) || u }))}
                      />
                    </div>
                  </div>

                  {/* Pricing (Factory, Purchase, Retail OR Second-hand mode) */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="block text-xs font-black text-gray-400 uppercase tracking-widest">
                        {i18n.language === 'az' ? 'QİYMƏTLƏR' : 'ЦЕНЫ'}
                      </label>
                      {isSecondHand && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 animate-pulse">
                          {i18n.language === 'az' ? 'İkinci əl rejimi aktivdir' : 'Режим Б/У товара активен'}
                        </span>
                      )}
                    </div>

                    {isSecondHand ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                          {/* Alış qiyməti */}
                          <div>
                            <div className="flex items-center rounded-xl bg-amber-50/60 border border-amber-300 hover:border-amber-500 focus-within:border-amber-500 focus-within:bg-white transition-all shadow-xs overflow-hidden">
                              <span className="flex items-center justify-center px-3 py-3 text-xs font-black text-amber-700 border-r border-amber-200 bg-amber-100/60 select-none">
                                ₼
                              </span>
                              <input
                                type="number"
                                step="0.01"
                                required
                                placeholder="0.00"
                                className="w-full px-2.5 py-3 bg-transparent text-sm focus:outline-none font-bold text-gray-900"
                                value={formData.purchase_price}
                                onChange={(e) => setFormData({ ...formData, purchase_price: e.target.value })}
                              />
                            </div>
                            <span className="text-[10px] text-amber-700 font-bold ml-1 mt-1 block uppercase">
                              {i18n.language === 'az' ? 'Alış qiyməti' : 'Цена покупки'} <span className="text-red-500">*</span>
                            </span>
                          </div>

                          {/* Satış qiyməti */}
                          <div>
                            <div className="flex items-center rounded-xl bg-gray-50 border border-gray-100 hover:border-merkez-blue focus-within:border-merkez-blue focus-within:bg-white transition-all shadow-xs overflow-hidden">
                              <span className="flex items-center justify-center px-3 py-3 text-xs font-black text-merkez-blue border-r border-gray-200/70 bg-gray-100/50 select-none">
                                ₼
                              </span>
                              <input
                                type="number"
                                step="0.01"
                                required
                                placeholder="0.00"
                                className="w-full px-2.5 py-3 bg-transparent text-sm focus:outline-none font-bold text-merkez-blue"
                                value={formData.price}
                                onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                              />
                            </div>
                            <span className="text-[10px] text-merkez-blue font-bold ml-1 mt-1 block uppercase">
                              {t('warehouse.thPrice')} <span className="text-red-500">*</span>
                            </span>
                          </div>
                        </div>

                        {/* Seller details */}
                        <div className="p-3.5 bg-amber-50/70 border border-amber-200/80 rounded-2xl space-y-2.5">
                          <div className="flex items-center gap-1.5 text-amber-800 text-xs font-bold uppercase tracking-wider">
                            <UserCheck className="w-3.5 h-3.5 text-amber-600" />
                            {i18n.language === 'az' ? 'Məhsulu satan şəxs (Müştəri)' : 'Информация о продавце (клиенте)'}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">
                                {i18n.language === 'az' ? 'Ad, Soyad' : 'Имя, Фамилия'}
                              </label>
                              <input
                                type="text"
                                placeholder={i18n.language === 'az' ? 'Məsələn: Əli Məmmədov' : 'Например: Али Мамедов'}
                                className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-sm font-semibold text-gray-900 focus:outline-none focus:border-amber-500 shadow-xs"
                                value={sellerName}
                                onChange={(e) => setSellerName(e.target.value)}
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">
                                {i18n.language === 'az' ? 'Əlaqə nömrəsi' : 'Номер телефона'}
                              </label>
                              <input
                                type="tel"
                                placeholder={i18n.language === 'az' ? 'Məsələn: +994 50 123 45 67' : 'Например: +994 50 123 45 67'}
                                className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-sm font-semibold text-gray-900 focus:outline-none focus:border-amber-500 shadow-xs"
                                value={sellerPhone}
                                onChange={(e) => setSellerPhone(e.target.value)}
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">
                                {i18n.language === 'az' ? 'FİN kod' : 'FIN код'}
                              </label>
                              <input
                                type="text"
                                maxLength={12}
                                placeholder={i18n.language === 'az' ? 'Məsələn: 5AB1C2D' : 'Например: 5AB1C2D'}
                                className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-sm font-mono font-bold uppercase text-gray-900 focus:outline-none focus:border-amber-500 shadow-xs"
                                value={sellerFin}
                                onChange={(e) => setSellerFin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/gi, ''))}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className={`grid ${canSeeCostAndFactoryPrices ? 'grid-cols-3' : 'grid-cols-1'} gap-3`}>
                        {canSeeCostAndFactoryPrices && (
                          <>
                            <div>
                              <div className="flex items-center rounded-xl bg-gray-50 border border-gray-100 hover:border-merkez-blue focus-within:border-merkez-blue focus-within:bg-white transition-all shadow-xs overflow-hidden">
                                <Dropdown
                                  value={factoryCurrency}
                                  onChange={(val) => setFactoryCurrency(val)}
                                  menuWidth={130}
                                  trigger={
                                    <div className="flex items-center gap-1.5 px-3 py-3 bg-gray-100/80 hover:bg-gray-200/70 border-r border-gray-200 transition-colors select-none cursor-pointer">
                                      <span className="text-xs font-black text-gray-800">
                                        {getCurrencySymbol(factoryCurrency)} {factoryCurrency}
                                      </span>
                                      <ChevronDown className="w-3.5 h-3.5 text-gray-500" />
                                    </div>
                                  }
                                  options={CURRENCY_OPTIONS.map((c) => ({
                                    value: c.code,
                                    label: `${c.symbol} ${c.code}`
                                  }))}
                                />
                                <input
                                  type="text"
                                  placeholder={t('warehouse.thFactoryPrice') || "Zavod"}
                                  className="w-full px-2.5 py-3 bg-transparent text-sm focus:outline-none font-bold text-gray-900"
                                  value={formData.factory_price}
                                  onChange={(e) => setFormData({ ...formData, factory_price: e.target.value })}
                                />
                              </div>
                              <span className="text-[10px] text-gray-400 font-bold ml-1 mt-1 block uppercase">
                                {t('warehouse.thFactoryPrice') || 'Zavod'}
                              </span>
                            </div>

                            <div>
                              <div className="flex items-center rounded-xl bg-gray-50 border border-gray-100 hover:border-merkez-blue focus-within:border-merkez-blue focus-within:bg-white transition-all shadow-xs overflow-hidden">
                                <span className="flex items-center justify-center px-3 py-3 text-xs font-black text-gray-400 border-r border-gray-200/70 bg-gray-100/50 select-none">
                                  ₼
                                </span>
                                <input
                                  type="number"
                                  step="0.01"
                                  placeholder="0.00"
                                  className="w-full px-2.5 py-3 bg-transparent text-sm focus:outline-none font-bold text-gray-900"
                                  value={formData.purchase_price}
                                  onChange={(e) => setFormData({ ...formData, purchase_price: e.target.value })}
                                />
                              </div>
                              <span className="text-[10px] text-gray-400 font-bold ml-1 mt-1 block uppercase">
                                {t('warehouse.thPurchasePrice')}
                              </span>
                            </div>
                          </>
                        )}

                        <div>
                          <div className="flex items-center rounded-xl bg-gray-50 border border-gray-100 hover:border-merkez-blue focus-within:border-merkez-blue focus-within:bg-white transition-all shadow-xs overflow-hidden">
                            <span className="flex items-center justify-center px-3 py-3 text-xs font-black text-merkez-blue border-r border-gray-200/70 bg-gray-100/50 select-none">
                              ₼
                            </span>
                            <input
                              type="number"
                              step="0.01"
                              required
                              placeholder="0.00"
                              className="w-full px-2.5 py-3 bg-transparent text-sm focus:outline-none font-bold text-merkez-blue"
                              value={formData.price}
                              onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                            />
                          </div>
                          <span className="text-[10px] text-merkez-blue font-bold ml-1 mt-1 block uppercase">
                            {t('warehouse.thPrice')} <span className="text-red-500">*</span>
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Stocks */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-2">{t('warehouse.initialStock')}</label>
                      <input
                        type="number"
                        step="0.001"
                        className="w-full px-5 py-3 bg-gray-50 border border-gray-100 hover:border-merkez-blue hover:bg-white transition-all rounded-xl text-sm font-semibold focus:outline-none focus:border-merkez-blue focus:bg-white shadow-xs"
                        value={formData.stock_quantity}
                        onChange={(e) => setFormData({ ...formData, stock_quantity: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-2">{t('warehouse.criticalStock')}</label>
                      <input
                        type="number"
                        step="0.001"
                        className="w-full px-5 py-3 bg-gray-50 border border-gray-100 hover:border-merkez-blue hover:bg-white transition-all rounded-xl text-sm font-semibold focus:outline-none focus:border-merkez-blue focus:bg-white shadow-xs"
                        value={formData.critical_stock}
                        onChange={(e) => setFormData({ ...formData, critical_stock: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Staff Bonus (%) */}
                  <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200/70">
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-black text-amber-800 uppercase tracking-widest">
                        {i18n.language === 'az' ? 'Heyət Bonusu (%)' : i18n.language === 'ru' ? 'Бонус персонала (%)' : 'Staff Bonus (%)'}
                      </label>
                      {Number(formData.bonus_percent || 0) > 0 && Number(formData.price || 0) > 0 && (
                        <span className="text-xs font-extrabold text-amber-700">
                          +{((Number(formData.price) * Number(formData.bonus_percent)) / 100).toFixed(2)} ₼ / {formData.unit || 'əd'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center rounded-xl bg-white border border-amber-200 focus-within:border-amber-500 transition-all overflow-hidden">
                      <span className="px-3 py-2.5 text-xs font-black text-amber-600 bg-amber-50 border-r border-amber-200 select-none">%</span>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="100"
                        placeholder="0"
                        className="w-full px-3 py-2.5 bg-transparent text-sm font-bold text-gray-900 focus:outline-none"
                        value={formData.bonus_percent}
                        onChange={(e) => setFormData({ ...formData, bonus_percent: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Barcode & Supplier */}
                  <div className={`grid ${isAdmin ? 'grid-cols-2' : 'grid-cols-1'} gap-4`}>
                    <div>
                      <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-2">{t('warehouse.thBarcode')}</label>
                      <input
                        type="text"
                        className="w-full px-5 py-3 bg-gray-50 border border-gray-100 hover:border-merkez-blue hover:bg-white transition-all rounded-xl text-sm focus:outline-none focus:border-merkez-blue focus:bg-white font-mono shadow-xs font-semibold"
                        placeholder={settings?.autoGenerateBarcode ? `${settings.barcodePrefix || ''}XXXXXX (Авто)` : "000000000"}
                        value={formData.barcode}
                        onChange={(e) => setFormData({ ...formData, barcode: e.target.value })}
                      />
                    </div>
                    {isAdmin && (
                      <div>
                        <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-2">{t('warehouse.supplier')}</label>
                        <Dropdown
                          value={formData.supplier_id}
                          onChange={val => setFormData({ ...formData, supplier_id: val })}
                          searchable
                          searchPlaceholder={i18n?.language === 'az' ? 'Tədarükçü axtar...' : 'Поиск поставщика...'}
                          buttonClassName="rounded-xl px-4 py-3"
                          options={[
                            { value: '', label: t('warehouse.selectSupplier') || 'Select Supplier' },
                            ...suppliers.map(s => ({ value: s.id, label: s.name }))
                          ]}
                        />
                      </div>
                    )}
                  </div>

                </div>

                {/* Right Column (Characteristics & Optional Photo) */}
                <div className="lg:col-span-5 space-y-4 flex flex-col">
                  {/* Characteristics Editor */}
                  <div className="flex-1">
                    <ProductCharacteristicsEditor
                      attributes={attributes}
                      onChange={setAttributes}
                    />
                  </div>

                  {/* Photo Upload Box */}
                  <div className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-black text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                        <ImageIcon className="w-3.5 h-3.5 text-merkez-blue" />
                        {i18n.language === 'az' ? 'Məhsul Şəkli' : 'Фотография товара'}
                      </span>
                      {imagePreview && (
                        <button
                          type="button"
                          onClick={() => { setImageFile(null); setImagePreview(null); }}
                          className="text-[11px] font-bold text-red-500 hover:text-red-700 transition-colors"
                        >
                          {i18n.language === 'az' ? 'Şəkli sil' : 'Удалить'}
                        </button>
                      )}
                    </div>
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      className="border-2 border-dashed border-gray-200 hover:border-merkez-blue bg-white rounded-xl p-3 flex flex-col items-center justify-center cursor-pointer transition-all min-h-[95px]"
                    >
                      <input
                        type="file"
                        ref={fileInputRef}
                        onChange={handleImageChange}
                        accept="image/*"
                        className="hidden"
                      />
                      {imagePreview ? (
                        <img src={imagePreview} alt="Preview" className="h-20 object-contain rounded-lg shadow-xs" />
                      ) : (
                        <div className="flex items-center gap-2 text-gray-400 hover:text-gray-600">
                          <Upload className="w-4 h-4 text-gray-400" />
                          <span className="text-xs font-medium">
                            {i18n.language === 'az' ? 'Şəkil yüklə (istəyə görə)' : 'Загрузить фото (необязательно)'}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

              </div>
            </div>
          </form>
        </div>
      </ModalPortal>
  );
};

export default AddProductModal;
