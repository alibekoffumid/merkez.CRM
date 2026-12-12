import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Alert,
  ActivityIndicator,
  Keyboard,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  Package,
  Layers,
  ShoppingBag,
  Radio,
  Barcode,
  Wrench,
  Settings,
  TrendingUp,
  FileText,
} from 'lucide-react-native';

import { AuthProvider, useAuth } from './src/context/AuthContext';
import { LoginScreen } from './src/screens/LoginScreen';
import { WarehouseScreen } from './src/screens/WarehouseScreen';
import { OperationsScreen } from './src/screens/OperationsScreen';
import { POSScreen } from './src/screens/POSScreen';
import { RepairsScreen } from './src/screens/RepairsScreen';
import { PCGunScreen } from './src/screens/PCGunScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { ReportsScreen } from './src/screens/ReportsScreen';
import { ScannerModal, ScannerMode } from './src/components/ScannerModal';
import { StaffPinGuardModal } from './src/components/StaffPinGuardModal';
import { DailySalesReportModal } from './src/components/DailySalesReportModal';
import { Product, POSCartItem } from './src/types';
import { productService } from './src/services/productService';
import { scannerSyncService } from './src/services/scannerSyncService';

type Tab = 'warehouse' | 'operations' | 'pos' | 'reports' | 'repairs' | 'pcgun' | 'settings';

// Main Application entry point

function MainApp() {
  const insets = useSafeAreaInsets();
  const { session, loading, currentStaff, permissions, isStaffLocked, unlockStaff } = useAuth();
  const [currentTab, setCurrentTab] = useState<Tab>('warehouse');
  const [loadedTabs, setLoadedTabs] = useState<Set<Tab>>(new Set(['warehouse']));
  const [scannerVisible, setScannerVisible] = useState(false);
  const [scannerMode, setScannerMode] = useState<ScannerMode>('terminal');
  const [isKeyboardVisible, setKeyboardVisible] = useState(false);
  const [standaloneZReportVisible, setStandaloneZReportVisible] = useState(false);
  const [standaloneWhId, setStandaloneWhId] = useState<string | null>(null);

  React.useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => setKeyboardVisible(true)
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKeyboardVisible(false)
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const handleTabPress = (tab: Tab) => {
    setLoadedTabs((prev) => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
    setCurrentTab(tab);
  };

  // Switch default tab if Master or if non-owner is on restricted tab
  React.useEffect(() => {
    if (permissions.isMaster) {
      handleTabPress('repairs');
    } else if (!permissions.canViewHistory && currentTab === 'operations') {
      handleTabPress('pos');
    } else if (currentStaff !== 'owner' && !permissions.canViewReports && currentTab === 'reports') {
      handleTabPress('warehouse');
    }
  }, [permissions.isMaster, permissions.canViewHistory, permissions.canViewReports, currentStaff, currentTab]);

  // Global POS Cart
  const [cart, setCart] = useState<POSCartItem[]>([]);

  // Pass scanned barcode to warehouse screen
  const [externalBarcode, setExternalBarcode] = useState<string | null>(null);
  const [lastBeamedBarcode, setLastBeamedBarcode] = useState<string | null>(null);

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#10B981" />
        <Text style={styles.loadingText}>Merkez sistemi yüklənir...</Text>
      </View>
    );
  }

  if (!session) {
    return <LoginScreen />;
  }

  const handleOpenScanner = (mode: ScannerMode = 'terminal') => {
    setScannerMode(mode);
    setScannerVisible(true);
  };

  const handleScanResult = async (barcode: string, mode: ScannerMode) => {
    if (mode === 'gun') {
      // Beam straight to PC
      setLastBeamedBarcode(barcode);
      await scannerSyncService.beamBarcodeToPC('merkez-pc-1', barcode);
    } else if (mode === 'pos') {
      // Lookup product and add to cart
      const prod = await productService.lookupByBarcode(barcode);
      if (prod) {
        addToCart(prod);
      } else {
        Alert.alert('Məhsul tapılmadı', `${barcode} barkodu bazada qeydiyyatda deyil`);
      }
    } else if (mode === 'stocktake') {
      // Count stocktake
      const prod = await productService.lookupByBarcode(barcode);
      if (prod) {
        try {
          await productService.updateStock(prod.id, (prod.stock_quantity || 0) + 1);
          productService.invalidateCache();
        } catch (err: any) {
          Alert.alert('Xəta', err?.message || 'Sayım yenilənə bilmədi');
        }
      } else {
        Alert.alert('Məhsul tapılmadı', `${barcode} barkodu bazada qeydiyyatda deyil`);
      }
    } else {
      // Terminal: pass barcode to warehouse screen to open product details
      setExternalBarcode(barcode);
      handleTabPress('warehouse');
    }
  };

  const addToCart = (product: Product) => {
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === product.id);
      if (idx > -1) {
        const next = [...prev];
        next[idx].quantity += 1;
        return next;
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateCartQuantity = (productId: string, delta: number) => {
    setCart((prev) => {
      return prev
        .map((item) => {
          if (item.product.id === productId) {
            const nextQty = item.quantity + delta;
            return nextQty > 0 ? { ...item, quantity: nextQty } : null;
          }
          return item;
        })
        .filter(Boolean) as POSCartItem[];
    });
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((i) => i.product.id !== productId));
  };

  const updateItemPrice = (
    productId: string,
    customPrice?: number,
    discount?: number,
    discountType?: 'percent' | 'fixed'
  ) => {
    setCart((prev) =>
      prev.map((item) =>
        item.product.id === productId
          ? { ...item, customPrice, discount, discountType, isGift: false }
          : item
      )
    );
  };

  const toggleItemGift = (productId: string) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.product.id === productId) {
          const nextIsGift = !item.isGift;
          const basePrice = item.product.sale_price ?? item.product.price ?? 0;
          const origPrice = item.originalPrice ?? item.customPrice ?? basePrice;
          return {
            ...item,
            isGift: nextIsGift,
            originalPrice: origPrice,
            customPrice: nextIsGift
              ? 0
              : Math.abs(origPrice - basePrice) > 0.005
              ? origPrice
              : undefined,
          };
        }
        return item;
      })
    );
  };

  const totalCartCount = cart.reduce((acc, i) => acc + i.quantity, 0);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />

      {/* Screen Views - Preserved in memory once loaded for instant 0ms tab switching */}
      <View style={styles.screenArea}>
        {loadedTabs.has('warehouse') && (
          <View style={[styles.screenTab, currentTab !== 'warehouse' && styles.screenHidden]}>
            <WarehouseScreen
              onOpenScanner={handleOpenScanner}
              onAddToCart={addToCart}
              externalScannedBarcode={externalBarcode}
              onClearScannedBarcode={() => setExternalBarcode(null)}
            />
          </View>
        )}

        {loadedTabs.has('operations') && (
          <View style={[styles.screenTab, currentTab !== 'operations' && styles.screenHidden]}>
            <OperationsScreen />
          </View>
        )}

        {loadedTabs.has('pos') && (
          <View style={[styles.screenTab, currentTab !== 'pos' && styles.screenHidden]}>
            <POSScreen
              cart={cart}
              onUpdateQuantity={updateCartQuantity}
              onRemoveItem={removeFromCart}
              onClearCart={() => setCart([])}
              onOpenScanner={handleOpenScanner}
              onUpdateItemPrice={updateItemPrice}
              onToggleItemGift={toggleItemGift}
            />
          </View>
        )}

        {(currentStaff === 'owner' || permissions.canViewReports) && loadedTabs.has('reports') && (
          <View style={[styles.screenTab, currentTab !== 'reports' && styles.screenHidden]}>
            <ReportsScreen isActive={currentTab === 'reports'} />
          </View>
        )}

        {loadedTabs.has('repairs') && (
          <View style={[styles.screenTab, currentTab !== 'repairs' && styles.screenHidden]}>
            <RepairsScreen />
          </View>
        )}

        {loadedTabs.has('pcgun') && (
          <View style={[styles.screenTab, currentTab !== 'pcgun' && styles.screenHidden]}>
            <PCGunScreen
              onOpenScanner={handleOpenScanner}
              lastBeamedBarcode={lastBeamedBarcode}
            />
          </View>
        )}

        {loadedTabs.has('settings') && (
          <View style={[styles.screenTab, currentTab !== 'settings' && styles.screenHidden]}>
            <SettingsScreen
              onBack={() => handleTabPress('warehouse')}
              onOpenScanner={handleOpenScanner}
              lastBeamedBarcode={lastBeamedBarcode}
            />
          </View>
        )}
      </View>

      {/* Bottom Navigation Bar */}
      {!isKeyboardVisible && (
        <View
          style={[
            styles.bottomNav,
            {
              paddingBottom: Math.max(insets.bottom, 6),
              height: 56 + Math.max(insets.bottom, 6),
            },
          ]}
        >
        {/* Tab 1: Warehouse */}
        {(!permissions.isMaster || permissions.canManageProducts || permissions.canPerformMovements || permissions.canSellProducts) && (
          <TouchableOpacity
            style={styles.navItem}
            onPress={() => handleTabPress('warehouse')}
          >
            <Package
              size={22}
              color={currentTab === 'warehouse' ? '#10B981' : '#9CA3AF'}
            />
            <Text
              style={[
                styles.navLabel,
                currentTab === 'warehouse' && styles.navLabelActive,
              ]}
            >
              Anbar
            </Text>
          </TouchableOpacity>
        )}

        {/* Tab 2: Operations (Tarixçə) */}
        {permissions.canViewHistory && (
          <TouchableOpacity
            style={styles.navItem}
            onPress={() => handleTabPress('operations')}
          >
            <Layers
              size={22}
              color={currentTab === 'operations' ? '#10B981' : '#9CA3AF'}
            />
            <Text
              style={[
                styles.navLabel,
                currentTab === 'operations' && styles.navLabelActive,
              ]}
            >
              Tarixçə
            </Text>
          </TouchableOpacity>
        )}

        {/* Tab 3: POS (Kassa) */}
        {permissions.canSellProducts && (
          <TouchableOpacity
            style={styles.navItem}
            onPress={() => handleTabPress('pos')}
          >
            <View>
              <ShoppingBag
                size={22}
                color={currentTab === 'pos' ? '#10B981' : '#9CA3AF'}
              />
              {totalCartCount > 0 && (
                <View style={styles.cartBadge}>
                  <Text style={styles.cartBadgeText}>{totalCartCount}</Text>
                </View>
              )}
            </View>
            <Text
              style={[styles.navLabel, currentTab === 'pos' && styles.navLabelActive]}
            >
              Kassa
            </Text>
          </TouchableOpacity>
        )}

        {/* Tab: Reports (Hesabatlar) */}
        {permissions.canViewReports && (
          <TouchableOpacity
            style={styles.navItem}
            onPress={() => handleTabPress('reports')}
          >
            <TrendingUp
              size={21}
              color={currentTab === 'reports' ? '#10B981' : '#9CA3AF'}
            />
            <Text
              style={[
                styles.navLabel,
                currentTab === 'reports' && styles.navLabelActive,
              ]}
            >
              Hesabat
            </Text>
          </TouchableOpacity>
        )}

        {/* Standalone Z-Hesabat Tab ONLY when user lacks both Reports & History yet has canViewDailyZReport */}
        {!permissions.canViewReports && !permissions.canViewHistory && permissions.canViewDailyZReport && (
          <TouchableOpacity
            style={styles.navItem}
            onPress={async () => {
              const whId = await productService.getActiveWarehouseId();
              setStandaloneWhId(whId);
              setStandaloneZReportVisible(true);
            }}
          >
            <FileText size={21} color="#2563EB" />
            <Text style={[styles.navLabel, { color: '#2563EB' }]}>Z-Hesabat</Text>
          </TouchableOpacity>
        )}

        {/* Tab 4: Repairs */}
        {permissions.canViewRepairsAndRentals && (
          <TouchableOpacity
            style={styles.navItem}
            onPress={() => handleTabPress('repairs')}
          >
            <Wrench
              size={22}
              color={currentTab === 'repairs' ? '#10B981' : '#9CA3AF'}
            />
            <Text
              style={[
                styles.navLabel,
                currentTab === 'repairs' && styles.navLabelActive,
              ]}
            >
              Təmir
            </Text>
          </TouchableOpacity>
        )}
      </View>
      )}

      {/* Floating Scanner Action Button (Right Edge above bottom menu) - hidden on POS, Settings and Reports screens */}
      {currentTab !== 'pos' && currentTab !== 'settings' && currentTab !== 'reports' && (
        <TouchableOpacity
          style={[
            styles.floatingScannerFab,
            {
              bottom: 68 + Math.max(insets.bottom, 6),
            },
          ]}
          onPress={() => handleOpenScanner(permissions.isCashier ? 'pos' : 'terminal')}
          activeOpacity={0.85}
        >
          <Barcode size={26} color="#fff" />
        </TouchableOpacity>
      )}

      {/* Camera Barcode Scanner Modal */}
      <ScannerModal
        visible={scannerVisible}
        onClose={() => setScannerVisible(false)}
        onScan={handleScanResult}
        initialMode={scannerMode}
        pcConnected={true}
      />

      {/* Staff Role PIN Guard Modal */}
      <StaffPinGuardModal
        visible={isStaffLocked}
        canCancel={!!currentStaff}
        onClose={unlockStaff}
        onOpenSettings={() => {
          unlockStaff();
          handleTabPress('settings');
        }}
      />
      {permissions.canViewDailyZReport && standaloneZReportVisible && (
        <DailySalesReportModal
          visible={standaloneZReportVisible}
          onClose={() => setStandaloneZReportVisible(false)}
          warehouseId={standaloneWhId}
        />
      )}
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <MainApp />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    color: '#6B7280',
    fontWeight: '600',
  },
  screenArea: {
    flex: 1,
  },
  screenTab: {
    flex: 1,
  },
  screenHidden: {
    display: 'none',
  },
  bottomNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    paddingTop: 6,
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 8,
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  navLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#9CA3AF',
  },
  navLabelActive: {
    color: '#10B981',
  },
  floatingScannerFab: {
    position: 'absolute',
    right: 18,
    bottom: Platform.OS === 'ios' ? 96 : 82,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#10B981',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 10,
    zIndex: 50,
    borderWidth: 3,
    borderColor: '#fff',
  },
  cartBadge: {
    position: 'absolute',
    top: -4,
    right: -8,
    backgroundColor: '#EF4444',
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  cartBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '900',
  },
});
