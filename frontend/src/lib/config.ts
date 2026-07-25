/** Runtime configuration derived from environment variables. */
export const API_BASE_URL: string =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '') ??
  'http://localhost:8080/api';

/** System-wide locale / timezone / currency constants (SRS: zh-TW / Asia/Taipei / TWD). */
export const LOCALE = 'zh-TW';
export const TIME_ZONE = 'Asia/Taipei';
export const CURRENCY = 'TWD';
