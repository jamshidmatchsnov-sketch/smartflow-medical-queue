import React, { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { adminApi, isSuperAdminPortalPath } from '../api/client';
import type { User } from '../api/types';

interface AdminAuthContextType {
  user: User | null;
  loading: boolean;
  isSuperPortal: boolean;
  login: (phone: string, pass: string) => Promise<void>;
  setStaffUser: (user: User) => void;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextType | undefined>(undefined);

export const AdminAuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const isSuperPortal = isSuperAdminPortalPath();

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.pathname === '/') {
      window.history.replaceState(null, '', '/admin');
    }
  }, []);

  const isAllowedForCurrentPortal = (role: User['role']): boolean => {
    if (isSuperPortal) {
      return role === 'SUPER_ADMIN';
    }
    return ['HOSPITAL_ADMIN', 'DIRECTOR', 'REGISTRAR', 'DOCTOR'].includes(role);
  };

  const refreshUser = async () => {
    try {
      if (adminApi.getToken()) {
        const currentUser = await adminApi.getMe();
        if (isAllowedForCurrentPortal(currentUser.role)) {
          setUser(currentUser);
        } else {
          setUser(null);
          adminApi.setToken(null);
        }
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
      adminApi.setToken(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const login = async (phone: string, pass: string) => {
    const res = await adminApi.login(phone, pass);
    if (!isAllowedForCurrentPortal(res.user.role)) {
      adminApi.setToken(null);
      if (isSuperPortal) {
        throw new Error('Bu sahifa faqat Super Admin uchun! Klinika admini va xodimlar /admin manzilidan kiradi.');
      }
      if (res.user.role === 'SUPER_ADMIN') {
        throw new Error('Super Admin hisobi uchun alohida manzil: /super-admin');
      }
      throw new Error('Bu sahifa faqat klinika admini va xodimlari uchun.');
    }
    setUser(res.user);
  };

  const setStaffUser = (newUser: User) => {
    setUser(newUser);
  };

  const logout = async () => {
    await adminApi.logout();
    setUser(null);
  };

  return (
    <AdminAuthContext.Provider
      value={{ user, loading, isSuperPortal, login, setStaffUser, logout, refreshUser }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
};

export const useAdminAuth = () => {
  const context = useContext(AdminAuthContext);
  if (!context) {
    throw new Error('useAdminAuth must be used within AdminAuthProvider');
  }
  return context;
};
