import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import { health, readMe, updateMe } from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';

const API_BASE = 'http://localhost:8000';

function createJwt(payload: Record<string, unknown>): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const body = btoa(JSON.stringify(payload))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `${header}.${body}.signature`;
}

const server = setupServer();

describe('sessionStore and single-flight API client', () => {
  beforeAll(() => {
    server.listen({ onUnhandledFrame: 'error' });
  });

  afterAll(() => {
    server.close();
  });

  beforeEach(() => {
    sessionStorage.clear();
    sessionStore.clearSession({ broadcast: false });
    resetApiClientForTests();
    configureApiClient(API_BASE);
  });

  afterEach(() => {
    server.resetHandlers();
  });

  it('decodes JWT claims and persists only refresh_token in sessionStorage', () => {
    const now = Math.floor(Date.now() / 1000);
    const accessToken = createJwt({
      sub: '42',
      username: 'elena',
      adm: true,
      grp: [1, 3],
      iat: now,
      exp: now + 900,
    });

    sessionStore.setTokens({
      access_token: accessToken,
      refresh_token: 'refresh-initial-123',
      token_type: 'bearer',
      expires_in: 900,
    });

    const snapshot = sessionStore.getSnapshot();
    expect(snapshot.isAuthenticated).toBe(true);
    expect(snapshot.accessToken).toBe(accessToken);
    expect(snapshot.claims).toEqual({
      sub: '42',
      username: 'elena',
      adm: true,
      grp: [1, 3],
      iat: now,
      exp: now + 900,
    });

    expect(sessionStorage.getItem('mypublish-refresh-token')).toBe('refresh-initial-123');
    expect(sessionStorage.getItem('mypublish-access-token')).toBeNull();
  });

  it('injects Authorization Bearer on authenticated paths and omits it on /health and /auth/*', async () => {
    const now = Math.floor(Date.now() / 1000);
    const accessToken = createJwt({
      sub: '7',
      username: 'carlos',
      adm: false,
      grp: [2],
      iat: now,
      exp: now + 900,
    });

    sessionStore.setTokens({
      access_token: accessToken,
      refresh_token: 'refresh-abc',
      token_type: 'bearer',
      expires_in: 900,
    });

    let healthAuthHeader: string | null = 'unexpected';
    let meAuthHeader: string | null = null;

    server.use(
      http.get(`${API_BASE}/health`, ({ request }) => {
        healthAuthHeader = request.headers.get('authorization');
        return HttpResponse.json({ status: 'ok' });
      }),
      http.get(`${API_BASE}/users/me`, ({ request }) => {
        meAuthHeader = request.headers.get('authorization');
        return HttpResponse.json({
          id: 7,
          username: 'carlos',
          full_name: 'Carlos Ruiz',
          email: 'carlos@mypublish.test',
          is_active: true,
          track_changes_color: '#2563EB',
          language: 'es',
          organization: null,
          location: null,
          notify_direct_route: true,
          notify_group_route: true,
          external_auth_id: null,
          valid_from: null,
          valid_until: null,
          last_login_at: null,
          created_at: '2026-11-14T10:00:00Z',
          updated_at: '2026-11-14T10:00:00Z',
        });
      }),
    );

    await health({ throwOnError: true });
    await readMe({ throwOnError: true });

    expect(healthAuthHeader).toBeNull();
    expect(meAuthHeader).toBe(`Bearer ${accessToken}`);
  });

  it('performs single-flight refresh on concurrent 401s and retries each request once including body', async () => {
    const now = Math.floor(Date.now() / 1000);
    const expiredAccess = createJwt({
      sub: '1',
      username: 'admin',
      adm: true,
      grp: [1],
      iat: now - 1000,
      exp: now + 300, // not expired locally, server rejects with 401
    });
    const freshAccess = createJwt({
      sub: '1',
      username: 'admin',
      adm: true,
      grp: [1],
      iat: now,
      exp: now + 900,
    });

    sessionStore.setTokens({
      access_token: expiredAccess,
      refresh_token: 'refresh-old',
      token_type: 'bearer',
      expires_in: 900,
    });

    let refreshCount = 0;
    let patchedLanguage: string | undefined;

    server.use(
      http.post(`${API_BASE}/auth/refresh`, async ({ request }) => {
        refreshCount += 1;
        const body = (await request.json()) as { refresh_token: string };
        expect(body.refresh_token).toBe('refresh-old');
        return HttpResponse.json({
          access_token: freshAccess,
          refresh_token: 'refresh-rotated',
          token_type: 'bearer',
          expires_in: 900,
        });
      }),
      http.get(`${API_BASE}/users/me`, ({ request }) => {
        if (request.headers.get('authorization') !== `Bearer ${freshAccess}`) {
          return HttpResponse.json(
            { type: 'about:blank', title: 'Unauthorized', status: 401, instance: '/users/me' },
            { status: 401 },
          );
        }
        return HttpResponse.json({
          id: 1,
          username: 'admin',
          full_name: 'Admin',
          email: 'admin@mypublish.test',
          is_active: true,
          track_changes_color: '#2563EB',
          language: 'es',
          organization: null,
          location: null,
          notify_direct_route: true,
          notify_group_route: true,
          external_auth_id: null,
          valid_from: null,
          valid_until: null,
          last_login_at: null,
          created_at: '2026-11-14T10:00:00Z',
          updated_at: '2026-11-14T10:00:00Z',
        });
      }),
      http.patch(`${API_BASE}/users/me`, async ({ request }) => {
        if (request.headers.get('authorization') !== `Bearer ${freshAccess}`) {
          return HttpResponse.json(
            { type: 'about:blank', title: 'Unauthorized', status: 401, instance: '/users/me' },
            { status: 401 },
          );
        }
        const body = (await request.json()) as { language?: string };
        patchedLanguage = body.language;
        return HttpResponse.json({
          id: 1,
          username: 'admin',
          full_name: 'Admin',
          email: 'admin@mypublish.test',
          is_active: true,
          track_changes_color: '#2563EB',
          language: body.language ?? 'es',
          organization: null,
          location: null,
          notify_direct_route: true,
          notify_group_route: true,
          external_auth_id: null,
          valid_from: null,
          valid_until: null,
          last_login_at: null,
          created_at: '2026-11-14T10:00:00Z',
          updated_at: '2026-11-14T10:00:00Z',
        });
      }),
    );

    const [meResult, patchResult] = await Promise.all([
      readMe({ throwOnError: true }),
      updateMe({ body: { language: 'en' }, throwOnError: true }),
    ]);

    expect(refreshCount).toBe(1);
    expect(meResult.data.username).toBe('admin');
    expect(patchResult.data.language).toBe('en');
    expect(patchedLanguage).toBe('en');
    expect(sessionStore.getSnapshot().refreshToken).toBe('refresh-rotated');
  });

  it('clears session and invokes unauthorized callback when refresh fails with 401', async () => {
    const now = Math.floor(Date.now() / 1000);
    const accessToken = createJwt({
      sub: '1',
      username: 'admin',
      adm: true,
      grp: [1],
      iat: now,
      exp: now + 900,
    });

    sessionStore.setTokens({
      access_token: accessToken,
      refresh_token: 'revoked-refresh',
      token_type: 'bearer',
      expires_in: 900,
    });

    const onUnauthorized = vi.fn();
    const unsubscribe = sessionStore.onUnauthorized(onUnauthorized);

    let meCalls = 0;
    server.use(
      http.get(`${API_BASE}/users/me`, () => {
        meCalls += 1;
        return HttpResponse.json(
          { type: 'about:blank', title: 'Unauthorized', status: 401, instance: '/users/me' },
          { status: 401 },
        );
      }),
      http.post(`${API_BASE}/auth/refresh`, () => {
        return HttpResponse.json(
          { type: 'about:blank', title: 'Unauthorized', status: 401, instance: '/auth/refresh' },
          { status: 401 },
        );
      }),
    );

    const result = await readMe({ throwOnError: false });
    unsubscribe();

    expect(result.response?.status).toBe(401);
    expect(meCalls).toBe(1);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(sessionStore.getSnapshot().isAuthenticated).toBe(false);
    expect(sessionStorage.getItem('mypublish-refresh-token')).toBeNull();
  });

  it('proactively refreshes access token when within 60 seconds of exp', async () => {
    const now = Math.floor(Date.now() / 1000);
    const soonExpiring = createJwt({
      sub: '9',
      username: 'editor',
      adm: false,
      grp: [4],
      iat: now - 850,
      exp: now + 30, // < 60s remaining
    });
    const renewed = createJwt({
      sub: '9',
      username: 'editor',
      adm: false,
      grp: [4],
      iat: now,
      exp: now + 900,
    });

    sessionStore.setTokens({
      access_token: soonExpiring,
      refresh_token: 'refresh-soon',
      token_type: 'bearer',
      expires_in: 900,
    });

    let seenAuthHeader: string | null = null;
    server.use(
      http.post(`${API_BASE}/auth/refresh`, () =>
        HttpResponse.json({
          access_token: renewed,
          refresh_token: 'refresh-renewed',
          token_type: 'bearer',
          expires_in: 900,
        }),
      ),
      http.get(`${API_BASE}/users/me`, ({ request }) => {
        seenAuthHeader = request.headers.get('authorization');
        return HttpResponse.json({
          id: 9,
          username: 'editor',
          full_name: 'Editor',
          email: 'editor@mypublish.test',
          is_active: true,
          track_changes_color: '#2563EB',
          language: 'es',
          organization: null,
          location: null,
          notify_direct_route: true,
          notify_group_route: true,
          external_auth_id: null,
          valid_from: null,
          valid_until: null,
          last_login_at: null,
          created_at: '2026-11-14T10:00:00Z',
          updated_at: '2026-11-14T10:00:00Z',
        });
      }),
    );

    await readMe({ throwOnError: true });
    expect(seenAuthHeader).toBe(`Bearer ${renewed}`);
  });
});
