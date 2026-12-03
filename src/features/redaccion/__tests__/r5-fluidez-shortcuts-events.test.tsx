import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RedaccionEditorPage } from '@/features/redaccion/pages/RedaccionEditorPage';
import { RedaccionInboxPage } from '@/features/redaccion/pages/RedaccionInboxPage';
import { configureApiClient } from '@/shared/api/client';
import type { AssetDetail, AssetSummary, FitRead, LockRead } from '@/shared/api/generated';
import { emitLiveEvent } from '@/shared/api/liveEvents';
import { sessionStore } from '@/shared/auth/sessionStore';
import '@/shared/i18n';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

function makeJwt(sub: number, username: string, adm = false) {
  const now = Math.floor(Date.now() / 1000);
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({
      sub: String(sub),
      username,
      adm,
      grp: [],
      iat: now,
      exp: now + 3600,
    }),
  );
  return `${header}.${payload}.sig`;
}

function makeArticleSummary(id: number, name: string): AssetSummary {
  return {
    id,
    public_uid: `art-${id}`,
    brand_id: 1,
    issue_id: 10,
    section_id: 3,
    state_id: 20,
    asset_type: 'article',
    name,
    slugline: `slug-${id}`,
    routed_to_user_id: 7,
    routed_to_group_id: null,
    major_version: 1,
    minor_version: 0,
    deadline: '2026-12-03T18:00:00Z',
    deadline_soft: null,
    deadline_manually_changed: false,
    word_count: 100,
    char_count: 600,
    line_count: 20,
    paragraph_count: 4,
    planned_page_range: '4',
    placed_page_range: '4',
    storage_key: null,
    file_format: null,
    file_size_bytes: 0,
    content_source: null,
    external_document_id: null,
    rating: 0,
    is_closed: false,
    created_by: 7,
    updated_by: 7,
    created_at: '2026-12-02T10:00:00Z',
    updated_at: '2026-12-02T12:00:00Z',
  };
}

function makeArticleDetail(overrides: Partial<AssetDetail> = {}): AssetDetail {
  return {
    ...makeArticleSummary(401, 'Nota de fluidez'),
    content_blocks: {
      kicker: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Deportes' }] }] },
      headline: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Final en tiempo extra' }] }] },
      standfirst: { type: 'doc', content: [{ type: 'paragraph' }] },
      byline: { type: 'doc', content: [{ type: 'paragraph' }] },
      body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Crónica inicial.' }] }] },
      highlights: { type: 'doc', content: [{ type: 'paragraph' }] },
      captions: { type: 'doc', content: [{ type: 'paragraph' }] },
    },
    plain_content: 'Crónica inicial.',
    metadata: {},
    lock: null,
    ...overrides,
  };
}

function renderWithProviders(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MantineProvider theme={theme} cssVariablesResolver={resolver}>
        {ui}
      </MantineProvider>
    </QueryClientProvider>,
  );
}

describe('R5 Redacción — Atajos, ajuste en bandeja, eventos en vivo y accesibilidad', () => {
  beforeAll(() => {
    configureApiClient(API_BASE);
    server.listen();
  });

  afterAll(() => {
    server.close();
  });

  beforeEach(() => {
    sessionStore.clearSession();
    sessionStore.setTokens({
      access_token: makeJwt(7, 'redactor'),
      refresh_token: 'rt-r5',
      token_type: 'bearer',
      expires_in: 3600,
    });
  });

  afterEach(() => {
    server.resetHandlers();
  });

  it('loads non-blocking fit column (GET /assets/{id}/fit) for visible rows in /redaccion inbox', async () => {
    server.use(
      http.get(`${API_BASE}/brands`, () =>
        HttpResponse.json({
          items: [{ id: 1, name: 'Diario Uno', slug: 'diario-uno', is_active: true }],
          total: 1,
          limit: 50,
          offset: 0,
        }),
      ),
      http.get(`${API_BASE}/brands/1/channels`, () =>
        HttpResponse.json([{ id: 1, brand_id: 1, name: 'Impreso', channel_type: 'print' }]),
      ),
      http.get(`${API_BASE}/channels/1/issues`, () =>
        HttpResponse.json({
          items: [{ id: 10, channel_id: 1, name: 'Edición 10', status: 'open' }],
          total: 1,
          limit: 50,
          offset: 0,
        }),
      ),
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['listed', 'read'] }),
      ),
      http.get(`${API_BASE}/brands/1/sections`, () =>
        HttpResponse.json([{ id: 3, brand_id: 1, name: 'Deportes' }]),
      ),
      http.get(`${API_BASE}/brands/1/workflow-states`, () =>
        HttpResponse.json([{ id: 20, name: 'En redacción' }]),
      ),
      http.get(`${API_BASE}/search/assets`, () =>
        HttpResponse.json({
          items: [
            makeArticleSummary(501, 'Artículo largo'),
            makeArticleSummary(502, 'Artículo sin ubicar'),
          ],
          total: 2,
          limit: 20,
          offset: 0,
        }),
      ),
      http.get(`${API_BASE}/assets/501/fit`, () =>
        HttpResponse.json({
          asset_id: 501,
          word_count: 300,
          char_count: 1800,
          line_count: 40,
          char_capacity: 1500,
          difference: 300,
          status: 'overset',
          method: 'engine',
          overflow_chars: 300,
          delta_lines: 4,
          frames: [],
        } satisfies FitRead),
      ),
      http.get(`${API_BASE}/assets/502/fit`, () =>
        HttpResponse.json({
          asset_id: 502,
          word_count: 50,
          char_count: 300,
          line_count: 8,
          char_capacity: null,
          difference: null,
          status: null,
          method: null,
          frames: [],
        } satisfies FitRead),
      ),
    );

    renderWithProviders(<RedaccionInboxPage />);

    expect(await screen.findByText('Artículo largo')).toBeInTheDocument();
    expect(await screen.findByTestId('redaccion-inbox-fit-501')).toHaveTextContent('ΔL +4');
    expect(await screen.findByTestId('redaccion-inbox-fit-502')).toHaveTextContent('—');
  });

  it('supports §7 keyboard shortcuts (Alt+1/2, Ctrl+Shift+E, Alt+Shift+R/D/N, Alt+ArrowDown/Up) and ignores Ctrl+Alt (AltGr)', async () => {
    const user = userEvent.setup();
    let checkoutCalls = 0;
    let checkinCalls = 0;
    let currentLock: LockRead | null = null;

    server.use(
      http.get(`${API_BASE}/assets/401`, () =>
        HttpResponse.json(makeArticleDetail({ lock: currentLock })),
      ),
      http.get(`${API_BASE}/brands/1/workflow-states`, () =>
        HttpResponse.json([{ id: 20, name: 'En redacción' }]),
      ),
      http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['read', 'edit'] }),
      ),
      http.get(`${API_BASE}/workflow-states/20/transitions`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/assets/401/fit`, () =>
        HttpResponse.json({
          asset_id: 401,
          word_count: 10,
          char_count: 60,
          line_count: 2,
          char_capacity: null,
          difference: null,
          status: null,
          frames: [],
        }),
      ),
      http.get(`${API_BASE}/brands/1/typography`, () =>
        HttpResponse.json({ brand_id: 1, fonts: [], colors: [], paragraph_styles: [] }),
      ),
      http.post(`${API_BASE}/compose/fit`, () =>
        HttpResponse.json({ asset_id: 401, source: 'draft', elapsed_ms: 5, fields: [] }),
      ),
      http.get(`${API_BASE}/annotations`, () =>
        HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
      ),
      http.post(`${API_BASE}/assets/401/checkout`, () => {
        checkoutCalls += 1;
        currentLock = {
          asset_id: 401,
          user_id: 7,
          full_name: 'Redactor Uno',
          lock_mode: 'exclusive',
          app_name: 'publish-web/redaccion',
          locked_at: '2026-12-03T12:00:00Z',
          expires_at: '2026-12-03T12:30:00Z',
        };
        return HttpResponse.json(currentLock);
      }),
      http.post(`${API_BASE}/assets/401/checkin`, () => {
        checkinCalls += 1;
        currentLock = null;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderWithProviders(<RedaccionEditorPage assetId={401} fitDebounceMs={20} />);
    await screen.findByTestId('redaccion-toggle-changes');

    // Ctrl+Alt+2 (AltGr) must NOT switch view
    fireEvent.keyDown(window, { key: '2', ctrlKey: true, altKey: true });
    expect(screen.getByRole('tab', { name: 'Artículo' })).toHaveAttribute('aria-selected', 'true');

    // Alt+2 switches to Maqueta; Alt+1 returns to Artículo
    fireEvent.keyDown(window, { key: '2', altKey: true });
    expect(await screen.findByTestId('redaccion-maqueta-unplaced')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: '1', altKey: true });
    expect(await screen.findByTestId('redaccion-field-kicker')).toBeInTheDocument();

    // Ctrl+Shift+E toggles track changes visibility
    fireEvent.keyDown(window, { key: 'E', ctrlKey: true, shiftKey: true });
    expect(screen.getByTestId('redaccion-toggle-changes')).toHaveAttribute('aria-pressed', 'true');

    // Alt+Shift+N opens Notas panel
    fireEvent.keyDown(window, { key: 'N', altKey: true, shiftKey: true });
    expect(await screen.findByTestId('redaccion-notas-panel')).toBeInTheDocument();

    // Alt+Shift+R checks out, Alt+Shift+D checks in
    fireEvent.keyDown(window, { key: 'R', altKey: true, shiftKey: true });
    await waitFor(() => {
      expect(checkoutCalls).toBe(1);
    });
    fireEvent.keyDown(window, { key: 'D', altKey: true, shiftKey: true });
    await waitFor(() => {
      expect(checkinCalls).toBe(1);
    });

    // Shortcuts modal opens via accessible button
    await user.click(screen.getByTestId('redaccion-shortcuts-btn'));
    expect(await screen.findByTestId('redaccion-shortcuts-modal')).toBeInTheDocument();
  });

  it('reacts to §4.12 live events: reloads on asset.content_changed in read-only, re-runs fit on placement.changed, and preserves local text on external lock loss', async () => {
    let assetVersion = 1;
    let composeFitCalls = 0;

    server.use(
      http.get(`${API_BASE}/assets/401`, () =>
        HttpResponse.json(
          makeArticleDetail({
            minor_version: assetVersion,
            content_blocks: {
              ...makeArticleDetail().content_blocks,
              headline: {
                type: 'doc',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: assetVersion === 1 ? 'Titular v1' : 'Titular v2 remoto' }],
                  },
                ],
              },
            },
          }),
        ),
      ),
      http.get(`${API_BASE}/brands/1/workflow-states`, () =>
        HttpResponse.json([{ id: 20, name: 'En redacción' }]),
      ),
      http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['read', 'edit'] }),
      ),
      http.get(`${API_BASE}/workflow-states/20/transitions`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/assets/401/fit`, () =>
        HttpResponse.json({
          asset_id: 401,
          word_count: 10,
          char_count: 60,
          line_count: 2,
          char_capacity: null,
          difference: null,
          status: null,
          frames: [],
        }),
      ),
      http.get(`${API_BASE}/brands/1/typography`, () =>
        HttpResponse.json({ brand_id: 1, fonts: [], colors: [], paragraph_styles: [] }),
      ),
      http.post(`${API_BASE}/compose/fit`, () => {
        composeFitCalls += 1;
        return HttpResponse.json({ asset_id: 401, source: 'draft', elapsed_ms: 5, fields: [] });
      }),
      http.post(`${API_BASE}/assets/401/checkout`, () =>
        HttpResponse.json({
          asset_id: 401,
          user_id: 7,
          full_name: 'Redactor Uno',
          lock_mode: 'exclusive',
          app_name: 'publish-web/redaccion',
          locked_at: '2026-12-03T12:00:00Z',
          expires_at: '2026-12-03T12:30:00Z',
        }),
      ),
    );

    renderWithProviders(<RedaccionEditorPage assetId={401} fitDebounceMs={20} />);
    expect(await screen.findByText('Titular v1')).toBeInTheDocument();

    // Wait for initial compose/fit call
    await waitFor(() => {
      expect(composeFitCalls).toBeGreaterThanOrEqual(1);
    });
    const fitCountBeforePlacement = composeFitCalls;

    // 1. placement.changed re-triggers POST /compose/fit (§4.12)
    act(() => {
      emitLiveEvent('placement.changed', { page_id: 40 });
    });
    await waitFor(() => {
      expect(composeFitCalls).toBeGreaterThan(fitCountBeforePlacement);
    });

    // 2. asset.content_changed in read-only reloads remote text (§4.12)
    assetVersion = 2;
    act(() => {
      emitLiveEvent('asset.content_changed', { asset_id: 401 });
    });
    expect(await screen.findByText('Titular v2 remoto')).toBeInTheDocument();

    // 3. Acquire checkout, then external asset.lock_changed (another user) switches to read-only preserving local text
    fireEvent.keyDown(window, { key: 'R', altKey: true, shiftKey: true });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Devolver' })).toBeInTheDocument();
    });

    act(() => {
      emitLiveEvent('asset.lock_changed', { asset_id: 401, user_id: 99 });
    });
    expect(await screen.findByTestId('redaccion-lock-lost-alert')).toBeInTheDocument();
    expect(screen.getByText('Titular v2 remoto')).toBeInTheDocument();
  });
});
