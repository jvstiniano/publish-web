import { useSyncExternalStore } from 'react';
import type { TokenPair } from '@/shared/api/generated';

export const REFRESH_TOKEN_STORAGE_KEY = 'mypublish-refresh-token';
const AUTH_BROADCAST_CHANNEL = 'mypublish-auth';

export interface AccessTokenClaims {
  sub: string;
  username: string;
  adm: boolean;
  grp: number[];
  exp: number;
  iat: number;
}

export interface SessionSnapshot {
  accessToken: string | null;
  refreshToken: string | null;
  claims: AccessTokenClaims | null;
  isAuthenticated: boolean;
}

type AuthBroadcastMessage =
  | { type: 'session-updated'; accessToken: string | null; refreshToken: string | null }
  | { type: 'session-cleared' };

type Listener = () => void;
type UnauthorizedListener = () => void;

function readStoredRefreshToken(): string | null {
  if (typeof sessionStorage === 'undefined') {
    return null;
  }
  try {
    return sessionStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredRefreshToken(token: string | null): void {
  if (typeof sessionStorage === 'undefined') {
    return;
  }
  try {
    if (token) {
      sessionStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

function decodeBase64Url(segment: string): string {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** Decodes JWT payload claims for UI behavior only; never treated as security proof. */
export function decodeAccessTokenClaims(token: string | null): AccessTokenClaims | null {
  if (!token) {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) {
    return null;
  }

  try {
    const raw = JSON.parse(decodeBase64Url(parts[1])) as Record<string, unknown>;
    if (
      typeof raw.sub !== 'string' ||
      typeof raw.username !== 'string' ||
      typeof raw.exp !== 'number' ||
      typeof raw.iat !== 'number'
    ) {
      return null;
    }

    return {
      sub: raw.sub,
      username: raw.username,
      adm: Boolean(raw.adm),
      grp: Array.isArray(raw.grp) ? raw.grp.filter((item): item is number => typeof item === 'number') : [],
      exp: raw.exp,
      iat: raw.iat,
    };
  } catch {
    return null;
  }
}

class SessionStore {
  private accessToken: string | null = null;
  private refreshToken: string | null = readStoredRefreshToken();
  private claims: AccessTokenClaims | null = null;
  private snapshot: SessionSnapshot;
  private listeners = new Set<Listener>();
  private unauthorizedListeners = new Set<UnauthorizedListener>();
  private channel: BroadcastChannel | null = null;

  constructor() {
    this.snapshot = this.buildSnapshot();
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(AUTH_BROADCAST_CHANNEL);
      this.channel.addEventListener('message', (event: MessageEvent<AuthBroadcastMessage>) => {
        const message = event.data;
        if (!message || typeof message !== 'object') {
          return;
        }
        if (message.type === 'session-updated') {
          this.applyTokens(message.accessToken, message.refreshToken, false);
        } else if (message.type === 'session-cleared') {
          this.clearSession({ broadcast: false });
        }
      });
    }
  }

  private buildSnapshot(): SessionSnapshot {
    return {
      accessToken: this.accessToken,
      refreshToken: this.refreshToken,
      claims: this.claims,
      isAuthenticated: Boolean(this.accessToken || this.refreshToken),
    };
  }

  private emit(): void {
    this.snapshot = this.buildSnapshot();
    for (const listener of this.listeners) {
      listener();
    }
  }

  private applyTokens(
    accessToken: string | null,
    refreshToken: string | null,
    broadcast: boolean,
  ): void {
    this.accessToken = accessToken;
    this.refreshToken = refreshToken;
    this.claims = decodeAccessTokenClaims(accessToken);
    writeStoredRefreshToken(refreshToken);
    this.emit();

    if (broadcast && this.channel) {
      const msg: AuthBroadcastMessage = {
        type: 'session-updated',
        accessToken,
        refreshToken,
      };
      this.channel.postMessage(msg);
    }
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): SessionSnapshot => this.snapshot;

  setTokens(pair: TokenPair, options: { broadcast?: boolean } = {}): void {
    this.applyTokens(pair.access_token, pair.refresh_token, options.broadcast ?? true);
  }

  clearSession(options: { broadcast?: boolean } = {}): void {
    this.accessToken = null;
    this.refreshToken = null;
    this.claims = null;
    writeStoredRefreshToken(null);
    this.emit();

    if ((options.broadcast ?? true) && this.channel) {
      const msg: AuthBroadcastMessage = { type: 'session-cleared' };
      this.channel.postMessage(msg);
    }
  }

  isAccessTokenExpiringSoon(windowSeconds = 60): boolean {
    if (!this.accessToken || !this.claims) {
      return false;
    }
    const nowSeconds = Math.floor(Date.now() / 1000);
    return this.claims.exp - nowSeconds <= windowSeconds;
  }

  onUnauthorized(listener: UnauthorizedListener): () => void {
    this.unauthorizedListeners.add(listener);
    return () => {
      this.unauthorizedListeners.delete(listener);
    };
  }

  notifyUnauthorized(): void {
    for (const listener of this.unauthorizedListeners) {
      listener();
    }
  }
}

export const sessionStore = new SessionStore();

/** React hook returning the current reactive session state. */
export function useSession(): SessionSnapshot {
  return useSyncExternalStore(sessionStore.subscribe, sessionStore.getSnapshot);
}

/** Returns true when the current access token carries the system admin claim (`adm`). */
export function useIsAdmin(): boolean {
  const { claims } = useSession();
  return Boolean(claims?.adm);
}
