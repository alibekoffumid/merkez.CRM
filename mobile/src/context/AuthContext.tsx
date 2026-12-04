import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../config/supabase';
import { User, Session } from '@supabase/supabase-js';
import { StaffMember, StaffPermissions } from '../types';
import { staffService } from '../services/staffService';
import { fetchMobileRolePermissionsMap, RolePermissionsMap } from '../services/permissionsService';
import { productService } from '../services/productService';
import { movementService } from '../services/movementService';

export interface UserProfile {
  id: string;
  email?: string;
  full_name?: string;
  business_id?: string;
  admin_pin?: string;
  role?: string;
  role_permissions?: Record<string, any> | null;
}

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  session: Session | null;
  loading: boolean;
  currentStaff: StaffMember | 'owner' | null;
  permissions: StaffPermissions;
  rolePermissionsMap: RolePermissionsMap;
  isStaffLocked: boolean;
  staffList: StaffMember[];
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  selectStaff: (staff: StaffMember | 'owner', pin: string) => Promise<{ success: boolean; error?: string }>;
  loginByPin: (pin: string) => Promise<{ success: boolean; error?: string; multipleMatches?: Array<StaffMember | 'owner'> }>;
  lockStaff: () => void;
  lockAfterSale: () => Promise<void>;
  unlockStaff: () => void;
  refreshStaffList: () => Promise<void>;
}

const defaultPermissions: StaffPermissions = staffService.computePermissions(null, {});

const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  session: null,
  loading: true,
  currentStaff: null,
  permissions: defaultPermissions,
  rolePermissionsMap: {},
  isStaffLocked: false,
  staffList: [],
  login: async () => ({ success: false }),
  logout: async () => {},
  selectStaff: async () => ({ success: false }),
  loginByPin: async () => ({ success: false }),
  lockStaff: () => {},
  lockAfterSale: async () => {},
  unlockStaff: () => {},
  refreshStaffList: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  // Staff and Role state
  const [currentStaff, setCurrentStaff] = useState<StaffMember | 'owner' | null>(null);
  const [isStaffLocked, setIsStaffLocked] = useState(false);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [rolePermissionsMap, setRolePermissionsMap] = useState<RolePermissionsMap>({});
  const initInFlightRef = useRef<{ userId: string; promise: Promise<void> } | null>(null);

  const clearLocalSessionCaches = async () => {
    productService.invalidateCache();
    await productService.clearStoredWarehouse();
    movementService.invalidateCache();
    try {
      await AsyncStorage.multiRemove(['@merkez_rentals_cache_v1', '@merkez_custom_sales_channels']);
    } catch (e) {}
  };

  useEffect(() => {
    // Restore existing session
    supabase.auth.getSession().then(async ({ data: { session: initialSession } }) => {
      setSession(initialSession);
      setUser(initialSession?.user ?? null);
      if (initialSession?.user) {
        await initUserAndStaff(initialSession.user.id);
      } else {
        setLoading(false);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, currentSession) => {
      setSession(currentSession);
      setUser(currentSession?.user ?? null);
      if (currentSession?.user) {
        await initUserAndStaff(currentSession.user.id);
      } else {
        await clearLocalSessionCaches();
        setProfile(null);
        setCurrentStaff(null);
        setStaffList([]);
        setRolePermissionsMap({});
        setIsStaffLocked(false);
        setLoading(false);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const initUserAndStaff = async (userId: string) => {
    if (initInFlightRef.current && initInFlightRef.current.userId === userId) {
      return initInFlightRef.current.promise;
    }

    const task = (async () => {
      try {
        const [, list] = await Promise.all([
          fetchProfile(userId),
          fetchStaffList(userId),
        ]);

        // Check if there was a saved staff session
        const saved = await staffService.loadSavedStaffSession();
        if (saved) {
          if (saved !== 'owner' && Array.isArray(list)) {
            const fresh = list.find((s) => s.id === saved.id);
            if (fresh) {
              setCurrentStaff(fresh);
              setIsStaffLocked(false);
            } else {
              // Deleted or deactivated staff must be locked out immediately
              setCurrentStaff(null);
              await staffService.saveCurrentStaffSession(null);
              setIsStaffLocked(true);
            }
          } else {
            setCurrentStaff(saved);
            setIsStaffLocked(false);
          }
        } else {
          // By default prompt who is working
          setCurrentStaff(null);
          setIsStaffLocked(true);
        }
      } catch (e) {
        console.warn('initUserAndStaff error:', e);
      } finally {
        if (initInFlightRef.current?.userId === userId) {
          initInFlightRef.current = null;
        }
        setLoading(false);
      }
    })();

    initInFlightRef.current = { userId, promise: task };
    return task;
  };

  const fetchProfile = async (userId: string) => {
    try {
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (data) {
        setProfile(data);
        const permMap = await fetchMobileRolePermissionsMap((data as any).tenant_id || data.business_id || userId, data);
        setRolePermissionsMap(permMap || {});
      } else {
        const permMap = await fetchMobileRolePermissionsMap(userId, null);
        setRolePermissionsMap(permMap || {});
      }
    } catch (e) {
      console.warn('Could not fetch user profile:', e);
    }
  };

  const fetchStaffList = async (userId: string): Promise<StaffMember[]> => {
    const list = await staffService.getActiveStaff(userId);
    setStaffList(list);
    setCurrentStaff((prev) => {
      if (prev && prev !== 'owner') {
        const fresh = list.find((s) => s.id === prev.id);
        if (!fresh) {
          staffService.saveCurrentStaffSession(null);
          setIsStaffLocked(true);
          return null;
        }
        return fresh;
      }
      return prev;
    });
    return list;
  };

  const refreshStaffList = async () => {
    if (user?.id) {
      await Promise.all([
        fetchProfile(user.id),
        fetchStaffList(user.id),
      ]);
    }
  };

  const login = async (email: string, password: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password: password,
      });

      if (error) {
        return { success: false, error: error.message };
      }

      setSession(data.session);
      setUser(data.user);
      if (data.user) {
        await initUserAndStaff(data.user.id);
      }
      return { success: true };
    } catch (e: any) {
      console.error('Sign in exception:', e);
      return { success: false, error: e.message || 'Giriş xətası' };
    }
  };

  const logout = async () => {
    try {
      await staffService.saveCurrentStaffSession(null);
      await clearLocalSessionCaches();
      await supabase.auth.signOut();
      setSession(null);
      setUser(null);
      setProfile(null);
      setCurrentStaff(null);
      setStaffList([]);
      setRolePermissionsMap({});
      setIsStaffLocked(false);
    } catch (e) {
      console.error('Logout error:', e);
    }
  };

  const selectStaff = async (
    staff: StaffMember | 'owner',
    pin: string
  ): Promise<{ success: boolean; error?: string }> => {
    const isValid = staffService.verifyPin(staff, pin, profile?.admin_pin);
    if (!isValid) {
      return { success: false, error: 'Daxil edilən PIN kod yanlışdır' };
    }

    setCurrentStaff(staff);
    setIsStaffLocked(false);
    await staffService.saveCurrentStaffSession(staff);
    return { success: true };
  };

  const loginByPin = async (
    pin: string
  ): Promise<{ success: boolean; error?: string; multipleMatches?: Array<StaffMember | 'owner'> }> => {
    const matches = staffService.findStaffByPin(pin, staffList, profile?.admin_pin);
    if (matches.length === 0) {
      return { success: false, error: 'Bu PIN koda uyğun əməkdaş tapılmadı' };
    }
    if (matches.length > 1) {
      return { success: false, multipleMatches: matches };
    }

    const matched = matches[0];
    setCurrentStaff(matched);
    setIsStaffLocked(false);
    await staffService.saveCurrentStaffSession(matched);
    return { success: true };
  };

  const lockStaff = () => {
    setIsStaffLocked(true);
  };

  const lockAfterSale = async () => {
    setCurrentStaff(null);
    await staffService.saveCurrentStaffSession(null);
    setIsStaffLocked(true);
  };

  const unlockStaff = () => {
    setIsStaffLocked(false);
  };

  const permissions = staffService.computePermissions(currentStaff, rolePermissionsMap);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        session,
        loading,
        currentStaff,
        permissions,
        rolePermissionsMap,
        isStaffLocked,
        staffList,
        login,
        logout,
        selectStaff,
        loginByPin,
        lockStaff,
        lockAfterSale,
        unlockStaff,
        refreshStaffList,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
