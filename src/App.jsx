import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import CoreLayout from './core/CoreLayout';
import { UserProvider, useUser } from './core/UserContext';
import Auth from './modules/Auth/Auth';
import AuthGuard from './components/Auth/AuthGuard';
import PinGuard from './components/PinGuard';
import { MODULE_REGISTRY } from './config/moduleRegistry';
import { Toaster, toast } from 'react-hot-toast';
import { useClapDetector } from './components/AirMouse/useClapDetector';
import AirMouseReceiver from './components/AirMouse/AirMouseReceiver';

// Lazy-loaded modules for bundle code-splitting and faster initial page loads
const ETaxesModule = lazy(() => import('./modules/ETaxes'));
const CRMModule = lazy(() => import('./modules/CRM'));
const WarehouseModule = lazy(() => import('./modules/Warehouse'));
const RestaurantModule = lazy(() => import('./modules/Restaurant'));
const PublicMenu = lazy(() => import('./modules/Restaurant/PublicMenu'));
const CallCenterModule = lazy(() => import('./modules/CallCenter'));
const Profile = lazy(() => import('./modules/Profile'));
const FinanceModule = lazy(() => import('./modules/Finance'));
const DentalModule = lazy(() => import('./modules/Dental'));
const EducationModule = lazy(() => import('./modules/Education'));
const IntegrationsModule = lazy(() => import('./modules/Integrations'));
const RetailModule = lazy(() => import('./modules/Retail'));
const FleetModule = lazy(() => import('./modules/Fleet'));
const ScannerModule = lazy(() => import('./modules/Scanner'));
const HotelsModule = lazy(() => import('./modules/Hotels'));
const CyberCafeModule = lazy(() => import('./modules/CyberCafe'));
const RepairReceipt = lazy(() => import('./modules/Warehouse/RepairReceipt'));
const SaleReceipt = lazy(() => import('./modules/Warehouse/SaleReceipt'));
const ModuleStore = lazy(() => import('./pages/ModuleStore'));
const Landing = lazy(() => import('./pages/Landing'));

const PageLoader = () => (
  <div className="flex items-center justify-center h-full min-h-[300px] w-full">
    <div className="w-8 h-8 border-4 border-gray-200 border-t-blue-600 rounded-full animate-spin"></div>
  </div>
);

const isAppDomain = window.location.hostname.startsWith('saas.');

// Guard component that checks if a specific module is active
const ModuleGuard = ({ moduleId, children }) => {
  const { activeModules, modulesLoading } = useUser();
  
  if (modulesLoading && activeModules.length === 0) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="w-8 h-8 border-4 border-gray-200 border-t-blue-600 rounded-full animate-spin"></div>
      </div>
    );
  }
  
  if (!activeModules.includes(moduleId)) {
    return <Navigate to="/modules" replace />;
  }
  
  return children;
};

// Onboarding guard: redirects to module store if no modules are selected
const OnboardingGuard = ({ children }) => {
  const { profile, needsOnboarding, modulesLoading, loading } = useUser();
  
  if ((loading || modulesLoading) && !profile) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-50">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-gray-200 border-t-blue-600 rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-500 font-medium">Loading...</p>
        </div>
      </div>
    );
  }
  
  if (needsOnboarding) {
    return <Navigate to="/modules" replace />;
  }
  
  return children;
};

// Redirects native mobile apps directly to the scanner
const NativeRedirect = ({ children }) => {
  const [isNative, setIsNative] = React.useState(() => {
    // Check if we already know the platform from a previous detection
    const saved = localStorage.getItem('merkez_is_native');
    return saved === 'true' ? true : saved === 'false' ? false : null;
  });

  React.useEffect(() => {
    if (isNative !== null) return;
    
    import('@capacitor/core').then(({ Capacitor }) => {
      const native = Capacitor.isNativePlatform();
      setIsNative(native);
      localStorage.setItem('merkez_is_native', native.toString());
    });
  }, [isNative]);

  if (isNative === null) return children; // Don't block UI if detection is in progress

  if (isNative) {
    return <Navigate to="/scanner" replace />;
  }

  return children;
};

// Dynamic landing page redirect based on active modules
const DynamicRedirect = () => {
  const { activeModules } = useUser();
  
  if (activeModules.length > 0) {
    // Redirect to the first active module's path
    const firstModuleId = activeModules[0];
    const module = MODULE_REGISTRY[firstModuleId];
    if (module) {
      return <Navigate to={module.path} replace />;
    }
  }
  
  return <Navigate to="/modules" replace />;
};

// Wrapper to hide AirMouse on public pages
const ConditionalAirMouse = ({ enabled, device, sessionCode }) => {
  if (window.location.pathname.startsWith('/repair-receipt') || window.location.pathname.startsWith('/receipt') || window.location.pathname.startsWith('/m/')) {
    return null;
  }
  return <AirMouseReceiver enabled={enabled} device={device} sessionCode={sessionCode} />;
};

function App() {
  React.useEffect(() => {
    // Listen for deep links (e.g. returning from Google Auth)
    const setupListener = async () => {
      try {
        const { App: CapacitorApp } = await import('@capacitor/app');
        await CapacitorApp.addListener('appUrlOpen', (event) => {
          try {
            const url = new URL(event.url);
            if (url.hash) {
              window.location.hash = url.hash;
            }
          } catch (e) {
            console.error('Invalid deep link URL', e);
          }
        });
      } catch (e) {
        // Fallback if @capacitor/app is not available or not on native
        console.log('Capacitor App plugin not available');
      }
    };
    setupListener();
  }, []);

  const [airMouseEnabled, setAirMouseEnabled] = React.useState(() => {
    return localStorage.getItem('merkez_airmouse') === 'true';
  });

  const [airMouseDevice, setAirMouseDevice] = React.useState(() => {
    return localStorage.getItem('merkez_airmouse_device') || 'phone';
  });

  const [clapActivationEnabled, setClapActivationEnabled] = React.useState(() => {
    return localStorage.getItem('merkez_airmouse_clap_toggle') === 'true';
  });

  React.useEffect(() => {
    const handleToggle = () => {
      setAirMouseEnabled(localStorage.getItem('merkez_airmouse') === 'true');
      setAirMouseDevice(localStorage.getItem('merkez_airmouse_device') || 'phone');
      setClapActivationEnabled(localStorage.getItem('merkez_airmouse_clap_toggle') === 'true');
    };
    window.addEventListener('merkez_airmouse_toggled', handleToggle);
    return () => window.removeEventListener('merkez_airmouse_toggled', handleToggle);
  }, []);

  useClapDetector(clapActivationEnabled, React.useCallback(() => {
    const newVal = localStorage.getItem('merkez_airmouse') !== 'true';
    localStorage.setItem('merkez_airmouse', newVal ? 'true' : 'false');
    window.dispatchEvent(new Event('merkez_airmouse_toggled'));
    
    if (newVal) {
      toast.success('Air Mouse включен хлопком! 🖐️✨', {
        icon: '👏',
        style: {
          borderRadius: '16px',
          background: '#07071a',
          color: '#fff',
          border: '1px solid rgba(99,102,241,0.5)',
          fontWeight: 'bold',
        }
      });
    } else {
      toast.success('Air Mouse выключен хлопком! 🤫', {
        icon: '👏',
        style: {
          borderRadius: '16px',
          background: '#07071a',
          color: '#fff',
          border: '1px solid rgba(239,68,68,0.5)',
          fontWeight: 'bold',
        }
      });
    }
  }, []));

  return (
    <UserProvider>
      <BrowserRouter>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            {/* Digital Receipt Routes */}
        <Route path="/repair-receipt/:id" element={<RepairReceipt />} />
        <Route path="/receipt/:id" element={<SaleReceipt />} />
        
        {/* Public Routes */}
        <Route path="/" element={isAppDomain ? <Navigate to="/dashboard" replace /> : <Landing />} />
        <Route path="/auth" element={<Auth />} />
        <Route path="/m/:businessId" element={<PublicMenu />} />
        
        {/* Module Store — accessible always (after auth) */}
        <Route path="/modules" element={
          <AuthGuard>
            <NativeRedirect>
              <ModuleStore />
            </NativeRedirect>
          </AuthGuard>
        } />

        {/* Mobile Scanner — standalone layout, no sidebar/header */}
        <Route path="/scanner/*" element={
          <AuthGuard>
            <ScannerModule />
          </AuthGuard>
        } />

        {/* Main App Layout */}
        <Route 
          path="/dashboard" 
          element={
            <AuthGuard>
              <NativeRedirect>
                <OnboardingGuard>
                  <CoreLayout />
                </OnboardingGuard>
              </NativeRedirect>
            </AuthGuard>
          }
        >
          <Route index element={<DynamicRedirect />} />
          <Route path="e-taxes" element={
            <ModuleGuard moduleId="eTaxes"><ETaxesModule /></ModuleGuard>
          } />
        </Route>

        <Route 
          path="/" 
          element={
            <AuthGuard>
              <NativeRedirect>
                <OnboardingGuard>
                  <CoreLayout />
                </OnboardingGuard>
              </NativeRedirect>
            </AuthGuard>
          }
        >
          <Route path="crm" element={
            <ModuleGuard moduleId="crm"><CRMModule /></ModuleGuard>
          } />
          <Route path="warehouse" element={
            <ModuleGuard moduleId="warehouse">
              <PinGuard moduleId="warehouse">
                <WarehouseModule />
              </PinGuard>
            </ModuleGuard>
          } />
          <Route path="finance" element={
            <ModuleGuard moduleId="finance"><FinanceModule /></ModuleGuard>
          } />
          <Route path="restaurant" element={
            <ModuleGuard moduleId="restaurant"><RestaurantModule /></ModuleGuard>
          } />
          <Route path="call-center" element={
            <ModuleGuard moduleId="callCenter"><CallCenterModule /></ModuleGuard>
          } />
          <Route path="dental" element={
            <ModuleGuard moduleId="dental"><DentalModule /></ModuleGuard>
          } />
          <Route path="education" element={
            <ModuleGuard moduleId="education"><EducationModule /></ModuleGuard>
          } />
          <Route path="integrations" element={
            <ModuleGuard moduleId="integrations"><IntegrationsModule /></ModuleGuard>
          } />
          <Route path="fleet/*" element={
            <ModuleGuard moduleId="fleet"><FleetModule /></ModuleGuard>
          } />
          <Route path="retail/*" element={
            <ModuleGuard moduleId="retail"><RetailModule /></ModuleGuard>
          } />
          <Route path="hotels/*" element={
            <ModuleGuard moduleId="hotels"><HotelsModule /></ModuleGuard>
          } />
          <Route path="cyber-cafe/*" element={
            <ModuleGuard moduleId="cyberCafe"><CyberCafeModule /></ModuleGuard>
          } />
          <Route path="settings" element={<Profile />} />
          <Route path="profile" element={<Profile />} />
          <Route path="*" element={
            <div className="flex items-center justify-center h-full text-gray-500">
              Module not found
            </div>
          } />
        </Route>
          </Routes>
        </Suspense>
        <Toaster position="top-right" containerStyle={{ zIndex: 9999999 }} />
      <ConditionalAirMouse 
        sessionCode={localStorage.getItem('merkez_airmouse_session')}
        enabled={airMouseEnabled}
        device={airMouseDevice}
      />
    </BrowserRouter>
    </UserProvider>
  );
}

export default App;
