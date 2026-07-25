/**
 * In-memory token store (SRS: access token kept in memory, never in
 * localStorage). Tokens live for the lifetime of the JS runtime only.
 */

import type { TokenPayload } from '@/types/models';

interface TokenState {
  accessToken: string | null;
  refreshToken: string | null;
  expiresAt: string | null;
}

const state: TokenState = {
  accessToken: null,
  refreshToken: null,
  expiresAt: null,
};

/** Called when a refresh attempt fails, so the app can force a logout. */
type SessionEndedHandler = () => void;
let sessionEndedHandler: SessionEndedHandler | null = null;

export function setTokens(payload: Pick<TokenPayload, 'accessToken' | 'refreshToken' | 'expiresAt'>): void {
  state.accessToken = payload.accessToken;
  state.refreshToken = payload.refreshToken;
  state.expiresAt = payload.expiresAt;
}

export function clearTokens(): void {
  state.accessToken = null;
  state.refreshToken = null;
  state.expiresAt = null;
}

export function getAccessToken(): string | null {
  return state.accessToken;
}

export function getRefreshToken(): string | null {
  return state.refreshToken;
}

export function hasSession(): boolean {
  return Boolean(state.accessToken && state.refreshToken);
}

export function onSessionEnded(handler: SessionEndedHandler | null): void {
  sessionEndedHandler = handler;
}

export function notifySessionEnded(): void {
  sessionEndedHandler?.();
}
