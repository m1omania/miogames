/** Local auth token helpers. */

const TOKEN_KEY = "pricewatch.authToken";
const USER_KEY = "pricewatch.authUser";

export interface AuthUser {
  id: number;
  email: string;
  display_name: string;
  is_admin?: boolean;
  email_notify_enabled?: boolean;
  public_profile_enabled?: boolean;
  telegram_photo_url?: string | null;
  has_password?: boolean;
  has_real_email?: boolean;
  telegram_linked?: boolean;
  telegram_username?: string | null;
  created_at: string;
}

function readStorage(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(storage: Storage, key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {
    /* private mode */
  }
}

function removeStorage(storage: Storage, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    /* private mode */
  }
}

export function getStoredToken(): string | null {
  return readStorage(localStorage, TOKEN_KEY) ?? readStorage(sessionStorage, TOKEN_KEY);
}

export function getStoredUser(): AuthUser | null {
  const raw =
    readStorage(localStorage, USER_KEY) ?? readStorage(sessionStorage, USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function storeAuth(token: string, user: AuthUser, remember = true): void {
  const primary = remember ? localStorage : sessionStorage;
  const secondary = remember ? sessionStorage : localStorage;
  writeStorage(primary, TOKEN_KEY, token);
  writeStorage(primary, USER_KEY, JSON.stringify(user));
  removeStorage(secondary, TOKEN_KEY);
  removeStorage(secondary, USER_KEY);
}

export function clearAuth(): void {
  removeStorage(localStorage, TOKEN_KEY);
  removeStorage(localStorage, USER_KEY);
  removeStorage(sessionStorage, TOKEN_KEY);
  removeStorage(sessionStorage, USER_KEY);
}

export function authHeaders(): Record<string, string> {
  const token = getStoredToken();
  if (!token) return {};
  return { Authorization: `Bearer ${token}` };
}
