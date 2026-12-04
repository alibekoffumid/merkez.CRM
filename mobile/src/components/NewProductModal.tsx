import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { X, Barcode, Sparkles, Check, Plus, RotateCcw, ChevronDown, Folder } from 'lucide-react-native';
import { Product, Category, ProductAttribute } from '../types';
import { productService, getActiveUserId } from '../services/productService';
import { getLocalDateStr } from '../services/openingCashService';
import { supabase } from '../config/supabase';
import { ProductCharacteristicsSection } from './ProductCharacteristicsSection';
import { CategoryPickerModal } from './CategoryPickerModal';
import { formatCategoriesHierarchically } from '../utils/categoryUtils';

interface NewProductModalProps {
  visible: boolean;
  onClose: () => void;
  onCreated: (newProduct: Product) => void;
  initialBarcode?: string;
  onOpenScanner?: () => void;
  warehouseId?: string;
}

export const NewProductModal: React.FC<NewProductModalProps> = ({
  visible,
  onClose,
  onCreated,
  initialBarcode = '',
  onOpenScanner,
  warehouseId,
}) => {
  const [name, setName] = useState('');
  const [barcode, setBarcode] = useState(initialBarcode);
  const [article, setArticle] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [factoryPrice, setFactoryPrice] = useState('');
  const [factoryCurrency, setFactoryCurrency] = useState<'AZN' | 'USD' | 'UAN' | 'TRY'>('USD');
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const [isSecondHand, setIsSecondHand] = useState(false);
  const [sellerName, setSellerName] = useState('');
  const [sellerPhone, setSellerPhone] = useState('');
  const [stockQuantity, setStockQuantity] = useState('0');
  const [criticalStock, setCriticalStock] = useState('5');
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [categoryPickerVisible, setCategoryPickerVisible] = useState(false);
  const [attributes, setAttributes] = useState<ProductAttribute[]>([]);
  const [saving, setSaving] = useState(false);

  const cachedProducts = useMemo(() => {
    return productService.getCachedProducts() || [];
  }, [visible]);

  const hierarchicalCategories = useMemo(() => {
    return formatCategoriesHierarchically(categories);
  }, [categories]);

  const selectedCategoryObj = useMemo(() => {
    return (
      hierarchicalCategories.find((c) => c.id === selectedCategoryId) ||
      categories.find((c) => c.id === selectedCategoryId)
    );
  }, [hierarchicalCategories, categories, selectedCategoryId]);

  const categoryColor = (selectedCategoryObj as any)?.color || '#10B981';
  const categoryName = selectedCategoryObj?.name || 'Kateqoriya seçin...';

  useEffect(() => {
    if (visible) {
      setBarcode(initialBarcode || '');
      setSelectedCategoryId('');
      setCriticalStock('5');
      setFactoryCurrency('USD');
      setIsSecondHand(false);
      setSellerName('');
      setSellerPhone('');
      loadCategories();
    }
  }, [visible, initialBarcode]);

  const loadCategories = async () => {
    const list = await productService.getCategories();
    setCategories(list);
  };

  const generateBarcode = () => {
    // Generate EAN-13-like random internal code starting with 20
    const randomDigits = Math.floor(1000000000 + Math.random() * 9000000000);
    setBarcode(`20${randomDigits}`);
  };

  const handleCreate = async () => {
    if (!name.trim()) {
      Alert.alert('Xəta', 'Məhsulun adını daxil edin');
      return;
    }

    try {
      setSaving(true);
      let formattedFactoryPrice = factoryPrice.trim();
      if (!isSecondHand && formattedFactoryPrice) {
        const cleanNum = formattedFactoryPrice.replace(/[₼$￥¥€₺\s]/g, '');
        const sym = factoryCurrency === 'USD' ? '$' : factoryCurrency === 'UAN' ? '¥' : factoryCurrency === 'TRY' ? '₺' : '₼';
        formattedFactoryPrice = cleanNum ? `${sym}${cleanNum}` : formattedFactoryPrice;
      }

      let extraDesc = '';
      if (isSecondHand) {
        extraDesc = 'İkinci əl məhsul\n';
        if (sellerName.trim()) extraDesc += `Satan: ${sellerName.trim()}\n`;
        if (sellerPhone.trim()) extraDesc += `Tel: ${sellerPhone.trim()}\n`;
      }

      const cleanAttrs = attributes.filter(a => a.name.trim() || a.value.trim());

      const newProd = await productService.saveProduct({
        name: name.trim(),
        barcode: barcode.trim() || article.trim() || undefined,
        warehouse_id: warehouseId,
        category_id: selectedCategoryId || undefined,
        sale_price: parseFloat(salePrice) || 0,
        purchase_price: parseFloat(purchasePrice) || 0,
        factory_price: isSecondHand ? undefined : (formattedFactoryPrice || undefined),
        stock_quantity: parseFloat(stockQuantity) || 0,
        critical_stock: parseFloat(criticalStock) || 5,
        unit: 'əd.',
        description: extraDesc.trim() || undefined,
        attributes: cleanAttrs,
      });

      // Record second-hand purchase expense in cashbox
      if (isSecondHand) {
        const expenseAmt = parseFloat(purchasePrice) || 0;
        if (expenseAmt > 0) {
          try {
            const userId = await getActiveUserId();
            const todayStr = getLocalDateStr();
            let sellerInfo = '';
            if (sellerName.trim()) sellerInfo += ` [Satan: ${sellerName.trim()}]`;
            if (sellerPhone.trim()) sellerInfo += ` [Tel: ${sellerPhone.trim()}]`;
            const fullDesc = `İkinci əl: ${name.trim()}${sellerInfo} [Xərcləyən: ${sellerName.trim() || 'Müştəri'}] [Mənbə: Kassa]`;

            await supabase.from('business_expenses').insert([{
              user_id: userId,
              category: 'İkinci əl alış',
              description: fullDesc,
              amount: expenseAmt,
              expense_date: todayStr
            }]);
          } catch (expErr) {
            console.warn('Could not record mobile second hand expense:', expErr);
          }
        }
      }

      Alert.alert('Uğur', 'Məhsul uğurla əlavə edildi!');
      onCreated(newProd);
      onClose();
      // Reset
      setName('');
      setBarcode('');
      setArticle('');
      setSalePrice('');
      setPurchasePrice('');
      setFactoryPrice('');
      setStockQuantity('0');
      setAttributes([]);
      setIsSecondHand(false);
      setSellerName('');
      setSellerPhone('');
    } catch (e: any) {
      Alert.alert('Xəta', e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerTitleWrap}>
              <View style={styles.iconCircle}>
                <Plus size={20} color="#10B981" />
              </View>
              <Text style={styles.title}>Yeni məhsul</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TouchableOpacity
                style={[
                  styles.secondHandBtn,
                  isSecondHand && styles.secondHandBtnActive
                ]}
                onPress={() => setIsSecondHand(!isSecondHand)}
              >
                <RotateCcw size={13} color={isSecondHand ? '#FFFFFF' : '#B45309'} />
                <Text style={[styles.secondHandBtnText, isSecondHand && styles.secondHandBtnTextActive]}>
                  İkinci əl
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
                <X size={20} color="#6B7280" />
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            {/* Name */}
            <View style={styles.group}>
              <Text style={styles.label}>Məhsulun adı *</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="Məsələn: Mühərrik yağı 5W-40"
              />
            </View>

            {/* Barcode & Generation */}
            <View style={styles.group}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>Barkod</Text>
                <TouchableOpacity style={styles.genBtn} onPress={generateBarcode}>
                  <Sparkles size={12} color="#4F46E5" />
                  <Text style={styles.genBtnText}>Avtomatik yarat</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.barcodeInputRow}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={barcode}
                  onChangeText={setBarcode}
                  placeholder="EAN-13 barkod və ya artikul"
                  keyboardType="default"
                  autoCapitalize="characters"
                />
                {onOpenScanner && (
                  <TouchableOpacity style={styles.scanBtn} onPress={onOpenScanner}>
                    <Barcode size={18} color="#fff" />
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* Category selection dropdown */}
            <View style={styles.group}>
              <View style={styles.categoryHeaderRow}>
                <Text style={styles.label}>Kateqoriya</Text>
                {selectedCategoryId ? (
                  <TouchableOpacity onPress={() => setSelectedCategoryId('')}>
                    <Text style={styles.categoryClearText}>Təmizlə</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              <TouchableOpacity
                style={[
                  styles.categoryPickerBtn,
                  selectedCategoryId ? { borderColor: categoryColor, backgroundColor: '#FFFFFF' } : null,
                ]}
                onPress={() => setCategoryPickerVisible(true)}
                activeOpacity={0.7}
              >
                <View style={styles.categoryPickerLeft}>
                  <View
                    style={[
                      styles.categoryIconWrap,
                      { backgroundColor: selectedCategoryId ? `${categoryColor}18` : '#F3F4F6' },
                    ]}
                  >
                    <Folder size={18} color={selectedCategoryId ? categoryColor : '#9CA3AF'} />
                  </View>
                  <Text
                    style={[
                      styles.categoryPickerValue,
                      !selectedCategoryId && { color: '#9CA3AF', fontWeight: '500' },
                    ]}
                    numberOfLines={1}
                  >
                    {categoryName}
                  </Text>
                </View>
                <ChevronDown size={18} color="#6B7280" />
              </TouchableOpacity>
            </View>

            {/* Prices */}
            {isSecondHand ? (
              <View style={styles.secondHandBox}>
                <Text style={styles.secondHandBoxTitle}>İkinci əl məhsul qeydiyyatı</Text>
                <View style={styles.row}>
                  <View style={[styles.group, { flex: 1 }]}>
                    <Text style={styles.label}>Alış qiyməti (₼) *</Text>
                    <TextInput
                      style={[styles.input, { borderColor: '#F59E0B', backgroundColor: '#FEF3C7' }]}
                      value={purchasePrice}
                      onChangeText={setPurchasePrice}
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                    />
                  </View>
                  <View style={[styles.group, { flex: 1 }]}>
                    <Text style={styles.label}>Satış qiyməti (₼) *</Text>
                    <TextInput
                      style={styles.input}
                      value={salePrice}
                      onChangeText={setSalePrice}
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                    />
                  </View>
                </View>

                {/* Seller info */}
                <View style={styles.group}>
                  <Text style={styles.label}>Satan şəxs (Ad, Soyad)</Text>
                  <TextInput
                    style={styles.input}
                    value={sellerName}
                    onChangeText={setSellerName}
                    placeholder="Məsələn: Əli Məmmədov"
                  />
                </View>
                <View style={styles.group}>
                  <Text style={styles.label}>Əlaqə nömrəsi</Text>
                  <TextInput
                    style={styles.input}
                    value={sellerPhone}
                    onChangeText={setSellerPhone}
                    keyboardType="phone-pad"
                    placeholder="Məsələn: +994 50 123 45 67"
                  />
                </View>
              </View>
            ) : (
              <>
                <View style={styles.row}>
                  <View style={[styles.group, { flex: 1 }]}>
                    <Text style={styles.label}>Zavod qiyməti</Text>
                    <View style={styles.currencyInputContainer}>
                      <TouchableOpacity
                        style={styles.currencyDropdownBtn}
                        onPress={() => setCurrencyPickerOpen(true)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.currencySymbolText}>
                          {factoryCurrency === 'AZN' ? '₼' : factoryCurrency === 'USD' ? '$' : factoryCurrency === 'TRY' ? '₺' : '¥'}
                        </Text>
                        <ChevronDown size={13} color="#6B7280" />
                      </TouchableOpacity>
                      <TextInput
                        style={styles.currencyTextInput}
                        value={factoryPrice}
                        onChangeText={setFactoryPrice}
                        keyboardType="decimal-pad"
                        placeholder="0.00"
                        placeholderTextColor="#9CA3AF"
                      />
                    </View>
                  </View>
                  <View style={[styles.group, { flex: 1 }]}>
                    <Text style={styles.label}>Maya qiyməti (₼)</Text>
                    <TextInput
                      style={styles.input}
                      value={purchasePrice}
                      onChangeText={setPurchasePrice}
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                      placeholderTextColor="#9CA3AF"
                    />
                  </View>
                </View>

                <View style={styles.group}>
                  <Text style={styles.label}>Satış qiyməti (₼) *</Text>
                  <TextInput
                    style={styles.input}
                    value={salePrice}
                    onChangeText={setSalePrice}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                  />
                </View>
              </>
            )}

            {/* Stock */}
            <View style={styles.row}>
              <View style={[styles.group, { flex: 1 }]}>
                <Text style={styles.label}>İlkin qalıq</Text>
                <TextInput
                  style={styles.input}
                  value={stockQuantity}
                  onChangeText={setStockQuantity}
                  keyboardType="numeric"
                  placeholder="0"
                />
              </View>
              <View style={[styles.group, { flex: 1 }]}>
                <Text style={styles.label}>Kritik qalıq</Text>
                <TextInput
                  style={styles.input}
                  value={criticalStock}
                  onChangeText={setCriticalStock}
                  keyboardType="numeric"
                  placeholder="5"
                />
              </View>
            </View>

            {/* Product Characteristics */}
            <ProductCharacteristicsSection
              attributes={attributes}
              onChange={setAttributes}
            />

            <TouchableOpacity
              style={styles.createBtn}
              onPress={handleCreate}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Check size={18} color="#fff" />
                  <Text style={styles.createBtnText}>Yarat və anbara əlavə et</Text>
                </>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>

        {/* Currency Dropdown Picker Modal (Symbols Only) */}
        <Modal
          visible={currencyPickerOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setCurrencyPickerOpen(false)}
        >
          <TouchableOpacity
            style={styles.currencyModalBackdrop}
            activeOpacity={1}
            onPress={() => setCurrencyPickerOpen(false)}
          >
            <View style={styles.currencyModalCard}>
              <Text style={styles.currencyModalTitle}>Valyuta seçin</Text>
              <View style={styles.currencySymbolsRow}>
                {(['AZN', 'USD', 'UAN', 'TRY'] as const).map((curr) => {
                  const sym = curr === 'AZN' ? '₼' : curr === 'USD' ? '$' : curr === 'TRY' ? '₺' : '¥';
                  const isSel = factoryCurrency === curr;
                  return (
                    <TouchableOpacity
                      key={curr}
                      style={[styles.currencySymbolTile, isSel && styles.currencySymbolTileActive]}
                      onPress={() => {
                        setFactoryCurrency(curr);
                        setCurrencyPickerOpen(false);
                      }}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.currencySymbolLarge, isSel && styles.currencySymbolLargeActive]}>
                        {sym}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </TouchableOpacity>
        </Modal>
        {/* Category Selection Modal with Full Tree Hierarchy & Depth Colors */}
        <CategoryPickerModal
          visible={categoryPickerVisible}
          onClose={() => setCategoryPickerVisible(false)}
          categories={categories}
          selectedCategoryId={selectedCategoryId}
          onSelectCategory={(id) => {
            setSelectedCategoryId(id || '');
          }}
          products={cachedProducts}
          canViewStockStats={true}
          hideAllOption={true}
        />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    paddingBottom: 30,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#ECFDF5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: '#111827',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  body: {
    padding: 20,
  },
  group: {
    marginBottom: 16,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4B5563',
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  genBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  genBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4F46E5',
  },
  input: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#111827',
  },
  barcodeInputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  scanBtn: {
    backgroundColor: '#111827',
    width: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  categoryClearText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#EF4444',
  },
  categoryPickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F9FAFB',
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 50,
  },
  categoryPickerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  categoryIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  categoryPickerValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111827',
    flex: 1,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  createBtn: {
    backgroundColor: '#10B981',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: 16,
    marginTop: 10,
    marginBottom: 20,
  },
  createBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  secondHandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  secondHandBtnActive: {
    backgroundColor: '#F59E0B',
    borderColor: '#D97706',
  },
  secondHandBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#B45309',
  },
  secondHandBtnTextActive: {
    color: '#FFFFFF',
  },
  secondHandBox: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 14,
    padding: 12,
    gap: 10,
    marginBottom: 14,
  },
  secondHandBoxTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#92400E',
    textTransform: 'uppercase',
  },
  secondHandNote: {
    fontSize: 11,
    color: '#B45309',
    lineHeight: 15,
  },
  currencyInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    overflow: 'hidden',
  },
  currencyDropdownBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 12,
    backgroundColor: '#F3F4F6',
    borderRightWidth: 1,
    borderRightColor: '#E5E7EB',
  },
  currencySymbolText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#111827',
  },
  currencyTextInput: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 12,
    fontSize: 15,
    color: '#111827',
    fontWeight: '600',
  },
  currencyModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  currencyModalCard: {
    width: '100%',
    maxWidth: 300,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  currencyModalTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#6B7280',
    marginBottom: 16,
  },
  currencySymbolsRow: {
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'center',
    width: '100%',
  },
  currencySymbolTile: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: '#F3F4F6',
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    justifyContent: 'center',
    alignItems: 'center',
  },
  currencySymbolTileActive: {
    backgroundColor: '#EEF2FF',
    borderColor: '#4F46E5',
  },
  currencySymbolLarge: {
    fontSize: 22,
    fontWeight: '900',
    color: '#374151',
  },
  currencySymbolLargeActive: {
    color: '#4F46E5',
  },
});
