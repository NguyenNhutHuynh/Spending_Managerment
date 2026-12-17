import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { AuthUser, Setting, Transaction } from '../types';
import { getAuthSession, getSettings, logoutAuth } from '../database/db';

export type AppTab = 'home' | 'stats' | 'add' | 'goals' | 'settings' | 'locket';

interface AppContextType {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  dataVersion: number;
  notifyDataChanged: () => void;
  settings: Setting;
  reloadSettings: () => void;
  editingTransaction: Transaction | null;
  setEditingTransaction: (transaction: Transaction | null) => void;
  startEditTransaction: (transaction: Transaction) => void;
  duplicatingTransaction: Transaction | null;
  setDuplicatingTransaction: (transaction: Transaction | null) => void;
  startDuplicateTransaction: (transaction: Transaction) => void;
  prefilledDate: string | null;
  setPrefilledDate: (dateStr: string | null) => void;
  startAddForDate: (dateStr: string) => void;
  authUser: AuthUser | null;
  refreshAuth: () => void;
  logout: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [dataVersion, setDataVersion] = useState<number>(0);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [duplicatingTransaction, setDuplicatingTransaction] = useState<Transaction | null>(null);
  const [prefilledDate, setPrefilledDate] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [settings, setSettings] = useState<Setting>({
    id: 1,
    initial_balance: 0,
    cycle_start_day: 1,
    reminder_enabled: 0,
    monthly_budget: 0,
  });

  const reloadSettings = useCallback(() => {
    try {
      const s = getSettings();
      setSettings(s);
    } catch (e) {
      console.warn('Lỗi tải cài đặt:', e);
    }
  }, []);

  const notifyDataChanged = useCallback(() => {
    setDataVersion((v) => v + 1);
    reloadSettings();
  }, [reloadSettings]);

  const startEditTransaction = useCallback((transaction: Transaction) => {
    setDuplicatingTransaction(null);
    setPrefilledDate(null);
    setEditingTransaction(transaction);
    setActiveTab('add');
  }, []);

  const startDuplicateTransaction = useCallback((transaction: Transaction) => {
    setEditingTransaction(null);
    setPrefilledDate(null);
    setDuplicatingTransaction(transaction);
    setActiveTab('add');
  }, []);

  const startAddForDate = useCallback((dateStr: string) => {
    setEditingTransaction(null);
    setDuplicatingTransaction(null);
    setPrefilledDate(dateStr);
    setActiveTab('add');
  }, []);

  const refreshAuth = useCallback(() => {
    try {
      const session = getAuthSession();
      setAuthUser(session);
    } catch (e) {
      console.warn('Lỗi tải phiên đăng nhập:', e);
    }
  }, []);

  const logout = useCallback(() => {
    try {
      logoutAuth();
      setAuthUser(null);
      setActiveTab('home');
    } catch (e) {
      console.warn('Lỗi đăng xuất:', e);
    }
  }, []);

  useEffect(() => {
    reloadSettings();
    refreshAuth();
  }, [reloadSettings, refreshAuth]);

  return (
    <AppContext.Provider
      value={{
        activeTab,
        setActiveTab,
        dataVersion,
        notifyDataChanged,
        settings,
        reloadSettings,
        editingTransaction,
        setEditingTransaction,
        startEditTransaction,
        duplicatingTransaction,
        setDuplicatingTransaction,
        startDuplicateTransaction,
        prefilledDate,
        setPrefilledDate,
        startAddForDate,
        authUser,
        refreshAuth,
        logout,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextType {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp phải được sử dụng bên trong AppProvider');
  }
  return context;
}
