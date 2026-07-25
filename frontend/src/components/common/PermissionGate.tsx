'use client';

import type { ReactNode } from 'react';

import { useAuth } from '@/lib/auth/AuthContext';

interface PermissionGateProps {
  /** Require ALL of these codes (AND). */
  all?: string[];
  /** Require ANY of these codes (OR). */
  any?: string[];
  /** A single required code (shorthand). */
  code?: string;
  fallback?: ReactNode;
  children: ReactNode;
}

/**
 * Conditionally render children based on the current user's permissions.
 * With no requirement props it always renders.
 */
export function PermissionGate({ all, any, code, fallback = null, children }: PermissionGateProps) {
  const { hasAll, hasAny, has } = useAuth();

  const allowed =
    (code ? has(code) : true) &&
    (all && all.length > 0 ? hasAll(all) : true) &&
    (any && any.length > 0 ? hasAny(any) : true);

  return <>{allowed ? children : fallback}</>;
}
