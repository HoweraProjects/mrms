import { apiGet, apiPost } from './client';
import type { AuthUser, TokenPayload } from '@/types/models';

export interface LoginRequest {
  username: string;
  password: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export const authApi = {
  login: (body: LoginRequest) => apiPost<TokenPayload>('/auth/login', body),
  refresh: (refreshToken: string) => apiPost<TokenPayload>('/auth/refresh', { refreshToken }),
  logout: (refreshToken: string) => apiPost<void>('/auth/logout', { refreshToken }),
  me: () => apiGet<AuthUser>('/auth/me'),
  changePassword: (body: ChangePasswordRequest) => apiPost<void>('/auth/change-password', body),
};
