import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { dbGet, dbRemove, dbSet, dbUpdate } from '@/lib/firebase';

export type AuthRole = 'admin' | 'user';

export type AuthAccount = {
  username: string;
  password: string;
  role: AuthRole;
  email?: string;
};

type AuthUser = {
  username: string;
  role: AuthRole;
};

type AuthContextValue = {
  user: AuthUser | null;
  accounts: AuthAccount[];
  login: (username: string, password: string) => Promise<{ ok: boolean; message?: string }>;
  logout: () => void;
  createAccount: (account: AuthAccount) => Promise<void>;
  updateAccount: (username: string, updates: Partial<Omit<AuthAccount, 'username'>>) => Promise<void>;
  deleteAccount: (username: string) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const normalizeAccounts = (data: unknown): AuthAccount[] => {
  if (!data || typeof data !== 'object') return [];
  return Object.values(data as Record<string, AuthAccount>);
};

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [accounts, setAccounts] = useState<AuthAccount[]>([]);
  // Only explicit admin sign-in loads accounts. A legacy localStorage role
  // is neither needed for standard pages nor proof of administrator access.
  const [adminUsername, setAdminUsername] = useState<string | null>(null);
  const user = useMemo(() => {
    const admin = accounts.find(account => account.username === adminUsername && account.role === 'admin');
    return admin ? { username: admin.username, role: admin.role } : null;
  }, [accounts, adminUsername]);

  const login = useCallback(async (username: string, password: string) => {
    try {
      const latestAccounts = normalizeAccounts(await dbGet('authAccounts'));
      const admin = latestAccounts.find(account => account.role === 'admin' && account.username === username.trim());
      if (!admin || !password || admin.password !== password) {
        return { ok: false, message: 'Invalid admin username or password.' };
      }
      setAccounts(latestAccounts);
      setAdminUsername(admin.username);
      return { ok: true };
    } catch (error) {
      console.error(error);
      return { ok: false, message: 'Unable to reach authentication service.' };
    }
  }, []);

  const logout = useCallback(() => {
    setAdminUsername(null);
    setAccounts([]);
  }, []);

  const createAccount = useCallback(async (account: AuthAccount) => {
    await dbSet(`authAccounts/${account.username}`, account as unknown as Record<string, unknown>);
    setAccounts((prev) => [...prev, account]);
  }, []);

  const updateAccount = useCallback(async (username: string, updates: Partial<Omit<AuthAccount, 'username'>>) => {
    await dbUpdate(`authAccounts/${username}`, updates as unknown as Record<string, unknown>);
    setAccounts((prev) =>
      prev.map((account) => (account.username === username ? { ...account, ...updates } : account))
    );
  }, []);

  const deleteAccount = useCallback(async (username: string) => {
    await dbRemove(`authAccounts/${username}`);
    setAccounts((prev) => prev.filter((account) => account.username !== username));
    if (user?.username === username) {
      logout();
    }
  }, [logout, user?.username]);

  const value = useMemo(
    () => ({
      user,
      accounts,
      login,
      logout,
      createAccount,
      updateAccount,
      deleteAccount,
    }),
    [
      accounts,
      createAccount,
      deleteAccount,
      login,
      logout,
      updateAccount,
      user,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};
