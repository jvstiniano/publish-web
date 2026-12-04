import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, render, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import {
  getInvalidatedOperationsForEvent,
  useLiveEvents,
} from '@/shared/api/liveEvents';
import {
  approvalStatusOptions,
  executeSavedQueryOptions,
  listAnnotationsOptions,
  listAssetsOptions,
  listBookingsOptions,
  listPlacementsOptions,
  listVersionsOptions,
  readAdSpaceOptions,
  readArtifactQueryKey,
  readArtworkOptions,
  readAssetFitOptions,
  readAssetOptions,
  readBookingOptions,
  readCanvasAdsOptions,
  readCanvasLinkedAssetsOptions,
  readCanvasOptions,
  readContentOptions,
  readFlatplanAlertsOptions,
  readFlatplanOptions,
  readLockOptions,
  readPageOptions,
  searchAssetsOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { sessionStore } from '@/shared/auth/sessionStore';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

function createJwt(sub = '2', expOffsetSec = 900): string {
  const now = Math.floor(Date.now() / 1000);
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({
      sub,
      username: 'editor',
      adm: false,
      grp: [2],
      iat: now,
      exp: now + expOffsetSec,
    }),
  );
  return `${header}.${payload}.sig`;
}

function createSseStream(
  onReady: (enqueue: (chunk: string) => void, close: () => void) => void,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      const enqueue = (chunk: string) => controller.enqueue(encoder.encode(chunk));
      const close = () => {
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
      onReady(enqueue, close);
    },
  });
}

function LiveTestHarness({
  brandId,
  issueId,
  initialBackoffMs = 20,
  onCounts,
}: {
  brandId: number | null;
  issueId: number | null;
  initialBackoffMs?: number;
  onCounts?: () => void;
}) {
  useLiveEvents({ brandId, issueId, initialBackoffMs });

  useQuery({ ...readLockOptions({ path: { asset_id: 1 } }), queryFn: () => ({}) as never });
  useQuery({ ...readAssetOptions({ path: { asset_id: 1 } }), queryFn: () => ({}) as never });
  useQuery({ ...listAssetsOptions({ query: { brand_id: 1 } }), queryFn: () => ({}) as never });
  useQuery({ ...listVersionsOptions({ path: { asset_id: 1 } }), queryFn: () => ({}) as never });
  useQuery({ ...searchAssetsOptions({ query: { q: 'test' } }), queryFn: () => ({}) as never });
  useQuery({ ...executeSavedQueryOptions({ path: { query_id: 1 } }), queryFn: () => ({}) as never });
  useQuery({ ...listPlacementsOptions({ path: { page_id: 10 } }), queryFn: () => ({}) as never });
  useQuery({ ...readAssetFitOptions({ path: { asset_id: 1 } }), queryFn: () => ({}) as never });
  useQuery({ ...listBookingsOptions({ path: { issue_id: 101 } }), queryFn: () => ({}) as never });
  useQuery({ ...readBookingOptions({ path: { booking_id: 5 } }), queryFn: () => ({}) as never });
  useQuery({ ...readAdSpaceOptions({ path: { page_id: 10 } }), queryFn: () => ({}) as never });
  useQuery({ ...readArtworkOptions({ path: { booking_id: 5 } }), queryFn: () => ({}) as never });
  useQuery({ ...approvalStatusOptions({ path: { booking_id: 5 } }), queryFn: () => ({}) as never });
  useQuery({ ...readFlatplanOptions({ path: { issue_id: 101 } }), queryFn: () => ({}) as never });
  useQuery({ ...readFlatplanAlertsOptions({ path: { issue_id: 101 } }), queryFn: () => ({}) as never });
  useQuery({
    ...listAnnotationsOptions({ query: { annotation_type: 'deadline_alert', asset_id: 1 } }),
    queryFn: () => ({}) as never,
  });
  useQuery({
    ...readPageOptions({ path: { issue_id: 101, page_id: 10 } }),
    queryFn: () => ({}) as never,
  });
  useQuery({
    ...readContentOptions({ path: { page_id: 10 } }),
    queryFn: () => ({}) as never,
  });
  useQuery({
    queryKey: readArtifactQueryKey({ path: { page_id: 10, kind: 'preview' } }),
    queryFn: () => ({}) as never,
  });
  useQuery({
    ...readCanvasOptions({ path: { page_id: 10 } }),
    queryFn: () => ({}) as never,
  });
  useQuery({
    ...readCanvasLinkedAssetsOptions({ path: { page_id: 10 } }),
    queryFn: () => ({}) as never,
  });
  useQuery({
    ...readCanvasAdsOptions({ path: { page_id: 10 } }),
    queryFn: () => ({}) as never,
  });

  if (onCounts) onCounts();
  return <div data-testid="live-harness">connected</div>;
}

beforeAll(() => {
  configureApiClient(API_BASE);
  server.listen();
});

afterEach(() => {
  server.resetHandlers();
  sessionStore.clearSession();
  resetApiClientForTests();
});

afterAll(() => {
  server.close();
});

beforeEach(() => {
  sessionStore.setTokens({
    access_token: createJwt('2'),
    refresh_token: 'refresh-1',
    token_type: 'bearer',
    expires_in: 900,
  });
});

describe('F19 Live Events SSE (/events)', () => {
  it('maps domain events to the exact operation ids specified in docs/contrato_cliente_web.md', () => {
    expect(getInvalidatedOperationsForEvent('asset.lock_changed')).toEqual([
      'readLock',
      'readAsset',
    ]);
    expect(getInvalidatedOperationsForEvent('asset.state_changed')).toEqual([
      'readAsset',
      'listAssets',
      'listVersions',
      'searchAssets',
      'executeSavedQuery',
      'readFlatplan',
      'readPage',
    ]);
    expect(getInvalidatedOperationsForEvent('placement.changed')).toEqual([
      'listPlacements',
      'readAssetFit',
      'readAsset',
      'listAssets',
      'readCanvasLinkedAssets',
      'readPageDocument',
    ]);
    expect(getInvalidatedOperationsForEvent('booking.changed')).toEqual([
      'listBookings',
      'readBooking',
      'readAdSpace',
      'readArtwork',
      'approvalStatus',
      'readFlatplanAlerts',
      'readContent',
      'readCanvasAds',
    ]);
    expect(getInvalidatedOperationsForEvent('page.changed')).toEqual([
      'readFlatplan',
      'readPage',
      'readAdSpace',
      'listPlacements',
      'readFlatplanAlerts',
      'listAnnotations',
      'readContent',
      'readArtifact',
      'readCanvas',
      'readPageDocument',
      'readCanvasLinkedAssets',
      'readCanvasAds',
    ]);
    expect(getInvalidatedOperationsForEvent('deadline.alert_changed')).toEqual([
      'listAnnotations',
    ]);
  });

  it('connects with Authorization Bearer header, waits for ready before resyncing, and invalidates queries on domain events', async () => {
    let seenUrl = '';
    let seenAuth = '';
    let pushChunk!: (chunk: string) => void;
    let closeStream!: () => void;

    server.use(
      http.get(`${API_BASE}/events`, ({ request }) => {
        seenUrl = request.url;
        seenAuth = request.headers.get('authorization') ?? '';
        const stream = createSseStream((enqueue, close) => {
          pushChunk = enqueue;
          closeStream = close;
        });
        return new HttpResponse(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }),
    );

    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const invalidatedOps: Array<string> = [];
    const originalInvalidate = qc.invalidateQueries.bind(qc);
    qc.invalidateQueries = ((filters?: Parameters<typeof qc.invalidateQueries>[0]) => {
      const queries = qc.getQueryCache().findAll(filters);
      for (const q of queries) {
        const head = q.queryKey[0] as { _id?: string } | undefined;
        if (head?._id) invalidatedOps.push(head._id);
      }
      return originalInvalidate(filters);
    }) as typeof qc.invalidateQueries;

    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <LiveTestHarness brandId={1} issueId={101} />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(seenUrl).toBe(`${API_BASE}/events?brand_id=1&issue_id=101`);
    });
    expect(seenAuth).toMatch(/^Bearer /);
    expect(seenUrl).not.toContain('token=');

    // Before `ready`, no resync invalidation should have occurred
    expect(invalidatedOps).toHaveLength(0);

    // Emit ready
    act(() => {
      pushChunk('event: ready\ndata: {"resync":true}\n\n');
    });
    await waitFor(() => {
      expect(invalidatedOps).toContain('readAsset');
      expect(invalidatedOps).toContain('readFlatplan');
      expect(invalidatedOps).toContain('readFlatplanAlerts');
      expect(invalidatedOps).toContain('listAnnotations');
    });

    invalidatedOps.length = 0;

    // Emit booking.changed
    act(() => {
      pushChunk('event: booking.changed\ndata: {"brand_id":1,"issue_id":101}\n\n');
    });
    await waitFor(() => {
      expect(invalidatedOps).toEqual(
        expect.arrayContaining([
          'listBookings',
          'readBooking',
          'readAdSpace',
          'readArtwork',
          'approvalStatus',
          'readFlatplanAlerts',
          'readContent',
          'readCanvasAds',
        ]),
      );
    });
    expect(invalidatedOps).not.toContain('readFlatplan');

    invalidatedOps.length = 0;

    // Emit page.changed
    act(() => {
      pushChunk('event: page.changed\ndata: {"brand_id":1,"issue_id":101}\n\n');
    });
    await waitFor(() => {
      expect(invalidatedOps).toEqual(
        expect.arrayContaining([
          'readFlatplan',
          'readPage',
          'readAdSpace',
          'listPlacements',
          'readFlatplanAlerts',
          'listAnnotations',
          'readContent',
          'readArtifact',
          'readCanvas',
          'readCanvasLinkedAssets',
          'readCanvasAds',
        ]),
      );
    });

    invalidatedOps.length = 0;

    // Emit asset.state_changed (includes F25 Gap B7 readFlatplan & readPage)
    act(() => {
      pushChunk('event: asset.state_changed\ndata: {"brand_id":1,"issue_id":101}\n\n');
    });
    await waitFor(() => {
      expect(invalidatedOps).toEqual(
        expect.arrayContaining([
          'readAsset',
          'listAssets',
          'listVersions',
          'searchAssets',
          'executeSavedQuery',
          'readFlatplan',
          'readPage',
        ]),
      );
    });

    invalidatedOps.length = 0;

    // Emit placement.changed (includes readCanvasLinkedAssets)
    act(() => {
      pushChunk('event: placement.changed\ndata: {"brand_id":1,"issue_id":101}\n\n');
    });
    await waitFor(() => {
      expect(invalidatedOps).toEqual(
        expect.arrayContaining([
          'listPlacements',
          'readAssetFit',
          'readAsset',
          'listAssets',
          'readCanvasLinkedAssets',
        ]),
      );
    });

    invalidatedOps.length = 0;

    // Emit deadline.alert_changed
    act(() => {
      pushChunk('event: deadline.alert_changed\ndata: {"brand_id":1,"issue_id":101}\n\n');
    });
    await waitFor(() => {
      expect(invalidatedOps).toContain('listAnnotations');
    });

    closeStream();
    unmount();
  });

  it('refreshes session on auth_expired/401, reconnects with backoff on 503/resync, and aborts on scope change or logout', async () => {
    const connections: Array<{ url: string; auth: string }> = [];
    const refreshedToken = createJwt('2', 1200);
    let closeCurrent: (() => void) | null = null;
    let attempt = 0;

    server.use(
      http.post(`${API_BASE}/auth/refresh`, () =>
        HttpResponse.json({
          access_token: refreshedToken,
          refresh_token: 'refresh-2',
          token_type: 'bearer',
          expires_in: 1200,
        }),
      ),
      http.get(`${API_BASE}/events`, ({ request }) => {
        attempt += 1;
        connections.push({
          url: request.url,
          auth: request.headers.get('authorization') ?? '',
        });

        // Attempt 1: 503 triggers backoff reconnect
        if (attempt === 1) {
          return new HttpResponse(null, { status: 503 });
        }

        // Attempt 2: stream ready then auth_expired
        if (attempt === 2) {
          const stream = createSseStream((enqueue, close) => {
            closeCurrent = close;
            enqueue('event: ready\ndata: {"resync":true}\n\n');
            setTimeout(() => {
              enqueue('event: auth_expired\ndata: {}\n\n');
            }, 15);
          });
          return new HttpResponse(stream, {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream' },
          });
        }

        // Attempt 3+: normal stream with refreshed token
        const stream = createSseStream((enqueue, close) => {
          closeCurrent = close;
          enqueue('event: ready\ndata: {"resync":true}\n\n');
        });
        return new HttpResponse(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }),
    );

    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { rerender, unmount } = render(
      <QueryClientProvider client={qc}>
        <LiveTestHarness brandId={1} issueId={101} initialBackoffMs={15} />
      </QueryClientProvider>,
    );

    await waitFor(
      () => {
        expect(connections.length).toBeGreaterThanOrEqual(3);
      },
      { timeout: 4000 },
    );
    expect(connections[2]?.auth).toBe(`Bearer ${refreshedToken}`);

    // Scope change reconnects with new issue_id
    rerender(
      <QueryClientProvider client={qc}>
        <LiveTestHarness brandId={1} issueId={202} initialBackoffMs={15} />
      </QueryClientProvider>,
    );
    await waitFor(() => {
      expect(connections.some((c) => c.url.includes('issue_id=202'))).toBe(true);
    });

    // Logout clears session and stops future reconnects
    const countBeforeLogout = connections.length;
    act(() => {
      sessionStore.clearSession();
    });
    if (closeCurrent) (closeCurrent as () => void)();
    await new Promise((r) => setTimeout(r, 80));
    expect(connections.length).toBe(countBeforeLogout);

    unmount();
  });
});
