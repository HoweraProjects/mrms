'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { authApi, type ChangePasswordRequest, type LoginRequest } from '@/lib/api/auth';
import {
  clearTokens,
  getRefreshToken,
  hasSession,
  onSessionEnded,
  setTokens,
} from '@/lib/auth/token-store';
import type { AuthUser } from '@/types/models';

interface AuthContextValue {
  user: AuthUser | null;
  /** True while the initial session bootstrap is running. */
  initializing: boolean;
  isAuthenticated: boolean;
  login(body: LoginRequest): Promise<AuthUser>;
  logout(): Promise<void>;
  changePassword(body: ChangePasswordRequest): Promise<void>;
  refreshMe(): Promise<void>;
  /** Permission checks against the current user's permission codes. */
  has(code: string): boolean;
  hasAll(codes: string[]): boolean;
  hasAny(codes: string[]): boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [initializing, setInitializing] = useState(true);
  const permSet = useRef<Set<string>>(new Set());

  const applyUser = useCallback((next: AuthUser | null) => {
    setUser(next);
    permSet.current = new Set(next?.permissions ?? []);
  }, []);

  // Bootstrap: tokens are in-memory only, so a hard reload has no session.
  useEffect(() => {
    let active = true;
    async function bootstrap() {
      if (!hasSession()) {
        setInitializing(false);
        return;
      }
      try {
        const me = await authApi.me();
        if (active) applyUser(me);
      } catch {
        clearTokens();
        if (active) applyUser(null);
      } finally {
        if (active) setInitializing(false);
      }
    }
    void bootstrap();
    return () => {
      active = false;
    };
  }, [applyUser]);

  // When a token refresh fails, drop the session.
  useEffect(() => {
    onSessionEnded(() => applyUser(null));
    return () => onSessionEnded(null);
  }, [applyUser]);

  const login = useCallback(
    async (body: LoginRequest) => {
      const payload = await authApi.login(body);
      setTokens(payload);
      applyUser(payload.user);
      return payload.user;
    },
    [applyUser],
  );

  const logout = useCallback(async () => {
    const refreshToken = getRefreshToken();
    if (refreshToken) {
      try {
        await authApi.logout(refreshToken);
      } catch {
        // best-effort; clear locally regardless
      }
    }
    clearTokens();
    applyUser(null);
  }, [applyUser]);

  const changePassword = useCallback(async (body: ChangePasswordRequest) => {
    await authApi.changePassword(body);
    // After a successful change the forced flag no longer applies.
    setUser((prev) => (prev ? { ...prev, mustChangePassword: false } : prev));
  }, []);

  const refreshMe = useCallback(async () => {
    const me = await authApi.me();
    applyUser(me);
  }, [applyUser]);

  const has = useCallback((code: string) => permSet.current.has(code), []);
  const hasAll = useCallback((codes: string[]) => codes.every((c) => permSet.current.has(c)), []);
  const hasAny = useCallback((codes: string[]) => codes.some((c) => permSet.current.has(c)), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      initializing,
      isAuthenticated: Boolean(user),
      login,
      logout,
      changePassword,
      refreshMe,
      has,
      hasAll,
      hasAny,
    }),
    [user, initializing, login, logout, changePassword, refreshMe, has, hasAll, hasAny],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
