import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@exam-portal/types';
import { api, ApiError, setApiToken, setUnauthorizedHandler } from '../lib/api';

const STORAGE_KEY = 'examinery_auth_token';
const USER_CACHE_KEY = 'examinery_auth_user';

function cacheUser(user: User): void {
  try {
    localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user));
  } catch {
    // storage unavailable — session still works for this run
  }
}

function readCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

function clearCachedUser(): void {
  try {
    localStorage.removeItem(USER_CACHE_KEY);
  } catch {
    // ignore
  }
}

type AuthState = {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const userRef = useRef<User | null>(null);
  userRef.current = user;

  const logout = useCallback(async () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // storage unavailable — still clear in-memory state
    }
    clearCachedUser();
    setApiToken(null);
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      void logout();
    });
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  useEffect(() => {
    (async () => {
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          setApiToken(stored);
          try {
            const me = await api.auth.me();
            setToken(stored);
            setUser(me);
            cacheUser(me);
          } catch (err) {
            if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
              // Token is invalid/expired — the server said so; drop the session.
              try {
                localStorage.removeItem(STORAGE_KEY);
              } catch {
                // ignore
              }
              clearCachedUser();
              setApiToken(null);
            } else {
              // Network failure (offline) — keep the token so offline exams
              // stay usable, and restore the last known user profile.
              setToken(stored);
              const cached = readCachedUser();
              if (cached) setUser(cached);
            }
          }
        }
      } catch {
        // unexpected storage failure — nothing to restore
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.auth.login({ email, password });
    localStorage.setItem(STORAGE_KEY, res.token);
    cacheUser(res.user);
    setApiToken(res.token);
    setToken(res.token);
    setUser(res.user);
  }, []);

  const register = useCallback(async (name: string, email: string, password: string) => {
    const res = await api.auth.register({ name, email, password });
    localStorage.setItem(STORAGE_KEY, res.token);
    cacheUser(res.user);
    setApiToken(res.token);
    setToken(res.token);
    setUser(res.user);
  }, []);

  const value = useMemo(
    () => ({ user, token, isLoading, login, register, logout }),
    [user, token, isLoading, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
