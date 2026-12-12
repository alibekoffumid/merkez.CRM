import React, { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Header from './Header';
import { useOperationalDigest } from '../hooks/useOperationalDigest';
import WebShimmerSkeleton from '../components/Common/WebShimmerSkeleton';

const CoreLayout = () => {
  const location = useLocation();
  const [isSidebarExpanded, setIsSidebarExpanded] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Trigger Operational Digest if enabled
  useOperationalDigest();

  const isDashboard = location.pathname === '/' || location.pathname === '/dashboard';
  const isFullScreen = location.pathname.startsWith('/retail') || location.pathname.includes('/map');
  const toggleMobileSidebar = () => setIsMobileSidebarOpen(!isMobileSidebarOpen);

  return (
    <div className="h-screen w-full bg-gray-50 flex relative overflow-hidden">
      {/* Sidebar - Desktop and Mobile */}
      <Sidebar 
        onHoverChange={setIsSidebarExpanded} 
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
      />
      
      {/* Mobile Overlay */}
      {isMobileSidebarOpen && (
        <div 
          className="fixed inset-0 bg-gray-900/40 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setIsMobileSidebarOpen(false)}
        />
      )}
 
      {/* Main Content Area */}
      <div className={`flex-1 flex flex-col h-screen overflow-hidden overflow-x-hidden transition-all duration-300 bg-gray-50 ${
        isSidebarExpanded ? 'lg:filter lg:blur-sm lg:brightness-90 lg:pointer-events-none' : ''
      }`}>
        {isDashboard && <Header onMenuClick={toggleMobileSidebar} />}
        <main className={`flex-1 min-h-0 overflow-hidden ${!isDashboard ? 'h-full pt-0' : ''}`}>
          <div className="h-full overflow-y-auto overflow-x-hidden no-scrollbar">
            <div className={`${isFullScreen ? 'pl-14 lg:pl-20 h-full' : isDashboard ? 'p-4 sm:p-6 lg:p-10 lg:pl-24' : 'p-2 pt-4 pl-20 lg:pl-24'} w-full h-full`}>
              <React.Suspense fallback={<WebShimmerSkeleton variant="page" />}>
                <Outlet />
              </React.Suspense>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};

export default CoreLayout;
