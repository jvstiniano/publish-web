import { client } from '@/shared/api/generated/client.gen';
import type { TokenPair } from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';

const DEFAULT_API_BASE_URL =
  (import.meta.env?.VITE_API_BASE_URL as string | undefined) ?? 'http://localhost:8000';

let configuredBaseUrl = DEFAULT_API_BASE_URL.replace(/\/+$/, '');
let inFlightRefresh: Promise<boolean> | null = null;

function isPublicEndpoint(pathname: string): boolean {
  return (
    pathname === '/health' ||
    pathname.startsWith('/auth/') ||
    pathname.startsWith('/public/')
  );
}

async function performRefreshRequest(expectedRefreshToken: string): Promise<boolean> {
  const current = sessionStore.getSnapshot();
  // Another tab may have already rotated tokens while waiting for the Web Lock.
  if (current.refreshToken && current.refreshToken !== expectedRefreshToken && current.accessToken) {
    return true;
  }

  const refreshToken = current.refreshToken;
  if (!refreshToken) {
    sessionStore.clearSession();
    sessionStore.notifyUnauthorized();
    return false;
  }

  try {
    const response = await globalThis.fetch(`${configuredBaseUrl}/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });

    if (!response.ok) {
      sessionStore.clearSession();
      sessionStore.notifyUnauthorized();
      return false;
    }

    const pair = (await response.json()) as TokenPair;
    sessionStore.setTokens(pair);
    return true;
  } catch {
    sessionStore.clearSession();
    sessionStore.notifyUnauthorized();
    return false;
  }
}

/** Performs a single-flight token refresh (coordinated across tabs when Web Locks are available). */
export function refreshSession(): Promise<boolean> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  const snapshotBefore = sessionStore.getSnapshot();
  if (!snapshotBefore.refreshToken) {
    sessionStore.clearSession();
    sessionStore.notifyUnauthorized();
    return Promise.resolve(false);
  }

  const runRefresh = async (): Promise<boolean> => {
    const expectedToken = snapshotBefore.refreshToken!;
    if (typeof navigator !== 'undefined' && navigator.locks?.request) {
      return navigator.locks.request('mypublish-auth-refresh', () =>
        performRefreshRequest(expectedToken),
      );
    }
    return performRefreshRequest(expectedToken);
  };

  inFlightRefresh = runRefresh().finally(() => {
    inFlightRefresh = null;
  });

  return inFlightRefresh;
}

const apiFetch: typeof fetch = async (input, init) => {
  const request = input instanceof Request ? input : new Request(input, init);
  const { pathname } = new URL(request.url, configuredBaseUrl);

  if (isPublicEndpoint(pathname)) {
    return globalThis.fetch(request);
  }

  const snapshot = sessionStore.getSnapshot();
  if (
    snapshot.refreshToken &&
    (!snapshot.accessToken || sessionStore.isAccessTokenExpiringSoon(60))
  ) {
    await refreshSession();
  }

  const isMultipart = (request.headers.get('content-type') ?? '').includes('multipart/form-data');
  const attemptRequest = isMultipart ? request : request.clone();
  const activeAccessToken = sessionStore.getSnapshot().accessToken;
  if (activeAccessToken) {
    attemptRequest.headers.set('Authorization', `Bearer ${activeAccessToken}`);
  }

  const response = await globalThis.fetch(attemptRequest);
  if (response.status !== 401 || isMultipart) {
    return response;
  }

  const refreshed = await refreshSession();
  const freshToken = sessionStore.getSnapshot().accessToken;
  if (!refreshed || !freshToken) {
    return response;
  }

  const retryRequest = request.clone();
  retryRequest.headers.set('Authorization', `Bearer ${freshToken}`);
  return globalThis.fetch(retryRequest);
};

/** Configures the generated OpenAPI client with baseUrl and auth-aware fetch. */
export function configureApiClient(baseUrl: string = DEFAULT_API_BASE_URL): void {
  configuredBaseUrl = baseUrl.replace(/\/+$/, '');
  client.setConfig({
    baseUrl: configuredBaseUrl,
    fetch: apiFetch,
  });
}

/** Resets in-flight refresh state between tests. */
export function resetApiClientForTests(): void {
  inFlightRefresh = null;
}

configureApiClient();
