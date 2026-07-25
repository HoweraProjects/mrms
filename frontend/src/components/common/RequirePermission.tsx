'use client';

import type { ReactNode } from 'react';

import { useAuth } from '@/lib/auth/AuthContext';
import { Forbidden } from './Forbidden';

/**
 * Page-level guard: renders a 403 screen when the user lacks the required
 * permission. Use inside a page whose whole content is permission-gated.
 */
export function RequirePermission({
  code,
  anyOf,
  children,
}: {
  code?: string;
  anyOf?: string[];
  children: ReactNode;
}) {
  const { has, hasAny } = useAuth();
  const allowed = (code ? has(code) : true) && (anyOf && anyOf.length ? hasAny(anyOf) : true);
  if (!allowed) return <Forbidden />;
  return <>{children}</>;
}
