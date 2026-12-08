import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RedaccionEditorPage } from '@/features/redaccion/pages/RedaccionEditorPage';
import { configureApiClient } from '@/shared/api/client';
import type { AssetDetail, PlacementRead } from '@/shared/api/generated';
import { emitLiveEvent } from '@/shared/api/liveEvents';
import { sessionStore } from '@/shared/auth/sessionStore';
import '@/shared/i18n';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

const TINY_PNG = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0,
  0, 31, 21, 196, 137, 0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0, 5, 0, 1, 13, 10, 45,
  180, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

function makeJwt(sub = 7, username = 'redactor') {
  const now = Math.floor(Date.now() / 1000);
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({
      sub: String(sub),
      username,
      adm: false,
      grp: [],
      iat: now,
      exp: now + 3600,
    }),
  );
  return `${header}.${payload}.sig`;
}

function makeArticleDetail(overrides: Partial<AssetDetail> = {}): AssetDetail {
  return {
    id: 201,
    public_uid: 'art-201',
    brand_id: 1,
    issue_id: 10,
    section_id: 3,
    state_id: 20,
    asset_type: 'article',
    name: 'Nota de portada',
    slugline: 'nota-portada',
    routed_to_user_id: 7,
    routed_to_group_id: null,
    major_version: 1,
    minor_version: 0,
    deadline: '2026-12-03T18:00:00Z',
    deadline_soft: null,
    deadline_manually_changed: false,
    word_count: 10,
    char_count: 60,
    line_count: 2,
    paragraph_count: 1,
    planned_page_range: '6, 12',
    placed_page_range: '6, 12',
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
    content_blocks: {
      kicker: { type: 'doc', content: [{ type: 'paragraph' }] },
      headline: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Titular en portada' }] }],
      },
      standfirst: { type: 'doc', content: [{ type: 'paragraph' }] },
      byline: { type: 'doc', content: [{ type: 'paragraph' }] },
      body: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Cuerpo principal.' }] }],
      },
      highlights: { type: 'doc', content: [{ type: 'paragraph' }] },
      captions: { type: 'doc', content: [{ type: 'paragraph' }] },
    },
    plain_content: 'Cuerpo principal.',
    metadata: {},
    lock: null,
    ...overrides,
  };
}

function makePlacement(overrides: Partial<PlacementRead> = {}): PlacementRead {
  return {
    id: 501,
    issue_page_id: 40,
    layout_asset_id: null,
    placed_asset_id: 201,
    ad_booking_id: null,
    placement_type: 'article',
    element_guid: null,
    element_name: 'Cuerpo principal',
    frame_id: 'frame-body',
    frame_order: 1,
    layer_name: null,
    pos_left: 20,
    pos_top: 30,
    width: 80,
    height: 120,
    columns_count: 2,
    content_dx: 0,
    content_dy: 0,
    scale_x: 1,
    scale_y: 1,
    char_capacity: 400,
    overset_height: 0,
    overset_chars: 0,
    overset_lines: 0,
    gutter_mm: 4,
    article_field: 'body',
    pinned_major_version: null,
    pinned_minor_version: null,
    style_role: 'body',
    style_variant: null,
    style_overrides: {},
    geometry_snapshot: {},
    updated_at: '2026-12-02T12:00:00Z',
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
    refresh_token: 'rt-f4',
    token_type: 'bearer',
    expires_in: 3600,
  });
});

afterEach(() => {
  server.resetHandlers();
});

describe('Fase 4 — T4: Redacción geometría cambiada (4.7) y Dónde está colocada (4.8)', () => {
  it('4.7: shows geometry-changed banner on placement.changed SSE and recomposes ΔL + preview on Actualizar', async () => {
    let boxWidth = 80;
    let deltaLines = 4;
    let composePreviewCalls = 0;

    server.use(
      http.get(`${API_BASE}/assets/201`, () => HttpResponse.json(makeArticleDetail())),
      http.get(`${API_BASE}/brands/1/workflow-states`, () =>
        HttpResponse.json([{ id: 20, name: 'En redacción' }]),
      ),
      http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['read', 'edit'] }),
      ),
      http.get(`${API_BASE}/workflow-states/20/transitions`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/typography`, () =>
        HttpResponse.json({ brand_id: 1, fonts: [], colors: [], paragraph_styles: [] }),
      ),
      http.get(`${API_BASE}/assets/201/fit`, () =>
        HttpResponse.json({
          asset_id: 201,
          word_count: 10,
          char_count: 60,
          line_count: 2,
          char_capacity: 400,
          difference: null,
          status: null,
          frames: [
            {
              id: 501,
              issue_page_id: 40,
              page_number: '6',
              frame_id: 'frame-body',
              char_capacity: 400,
              overset_chars: 0,
            },
          ],
        }),
      ),
      http.get(`${API_BASE}/issue-pages/40/placements`, () =>
        HttpResponse.json([makePlacement({ id: 501, issue_page_id: 40, width: boxWidth })]),
      ),
      http.get(`${API_BASE}/issue-pages/40/layout/canvas`, () =>
        HttpResponse.json({
          page_id: 40,
          width: 280,
          height: 380,
          template_id: null,
          revision: 'a'.repeat(64),
          web_canvas_state: {},
        }),
      ),
      http.get(`${API_BASE}/issue-pages/40/preview`, () =>
        HttpResponse.arrayBuffer(TINY_PNG.buffer, { headers: { 'Content-Type': 'image/png' } }),
      ),
      http.post(`${API_BASE}/compose/fit`, () =>
        HttpResponse.json({
          asset_id: 201,
          source: 'draft',
          elapsed_ms: 5,
          fields: [
            {
              field: 'body',
              lines_used: 14,
              lines_available: 14 - deltaLines,
              delta_lines: deltaLines,
              overflow_chars: 0,
              status: deltaLines > 0 ? 'overset' : 'fits',
              placement_ids: [501],
            },
          ],
        }),
      ),
      http.post(`${API_BASE}/compose/preview`, () => {
        composePreviewCalls += 1;
        return HttpResponse.arrayBuffer(TINY_PNG.buffer, {
          headers: { 'Content-Type': 'image/png' },
        });
      }),
    );

    renderWithProviders(
      <RedaccionEditorPage assetId={201} fitDebounceMs={20} previewDebounceMs={20} />,
    );

    expect(await screen.findByText('Titular en portada')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('redaccion-fit-bar')).toHaveTextContent('+4'));

    // Open Maqueta view
    fireEvent.click(screen.getByRole('tab', { name: /Maqueta/i }));
    await waitFor(() => expect(composePreviewCalls).toBeGreaterThanOrEqual(1));

    // Maquetación widens the box and emits placement.changed
    boxWidth = 140;
    deltaLines = 0;
    const previewBefore = composePreviewCalls;

    act(() => {
      emitLiveEvent('placement.changed', { page_id: 40 });
    });

    const banner = await screen.findByTestId('redaccion-geometry-changed-banner');
    expect(banner).toHaveAttribute('role', 'status');
    expect(banner).toHaveTextContent('Maquetación cambió la geometría de esta caja');

    // Clicking Actualizar reloads geometry, recomposes preview, updates ΔL, and hides banner
    fireEvent.click(screen.getByTestId('redaccion-geometry-changed-refresh'));

    await waitFor(() => expect(composePreviewCalls).toBeGreaterThan(previewBefore));
    await waitFor(() =>
      expect(screen.queryByTestId('redaccion-geometry-changed-banner')).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(screen.getByTestId('redaccion-fit-bar')).toHaveTextContent('0'));
  });

  it('4.8: lists placed pages with assigned fields and links to /maquetacion/paginas/{id}', async () => {
    server.use(
      http.get(`${API_BASE}/assets/201`, () => HttpResponse.json(makeArticleDetail())),
      http.get(`${API_BASE}/brands/1/workflow-states`, () =>
        HttpResponse.json([{ id: 20, name: 'En redacción' }]),
      ),
      http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['read', 'edit'] }),
      ),
      http.get(`${API_BASE}/workflow-states/20/transitions`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/typography`, () =>
        HttpResponse.json({ brand_id: 1, fonts: [], colors: [], paragraph_styles: [] }),
      ),
      http.get(`${API_BASE}/assets/201/fit`, () =>
        HttpResponse.json({
          asset_id: 201,
          word_count: 10,
          char_count: 60,
          line_count: 2,
          char_capacity: 400,
          difference: null,
          status: null,
          frames: [
            {
              id: 501,
              issue_page_id: 40,
              page_number: '6',
              frame_id: 'f-1',
              char_capacity: 200,
              overset_chars: 0,
            },
            {
              id: 502,
              issue_page_id: 45,
              page_number: '12',
              frame_id: 'f-2',
              char_capacity: 200,
              overset_chars: 0,
            },
          ],
        }),
      ),
      http.get(`${API_BASE}/issue-pages/40/placements`, () =>
        HttpResponse.json([
          makePlacement({ id: 501, issue_page_id: 40, article_field: 'headline' }),
          makePlacement({ id: 503, issue_page_id: 40, article_field: 'body' }),
        ]),
      ),
      http.get(`${API_BASE}/issue-pages/45/placements`, () =>
        HttpResponse.json([
          makePlacement({ id: 502, issue_page_id: 45, article_field: 'body' }),
        ]),
      ),
      http.post(`${API_BASE}/compose/fit`, () =>
        HttpResponse.json({ asset_id: 201, source: 'draft', elapsed_ms: 5, fields: [] }),
      ),
    );

    renderWithProviders(
      <RedaccionEditorPage assetId={201} fitDebounceMs={20} previewDebounceMs={20} />,
    );

    const placedSection = await screen.findByTestId('redaccion-placed-pages');
    await waitFor(() => {
      expect(placedSection).toHaveTextContent('Pág. 6');
      expect(placedSection).toHaveTextContent('Título');
      expect(placedSection).toHaveTextContent('Cuerpo');
      expect(placedSection).toHaveTextContent('Pág. 12');
    });

    const link40 = screen.getByTestId('redaccion-placed-page-link-40');
    const link45 = screen.getByTestId('redaccion-placed-page-link-45');
    expect(link40).toHaveAttribute('href', '/maquetacion/paginas/40?issueId=10&brandId=1');
    expect(link45).toHaveAttribute('href', '/maquetacion/paginas/45?issueId=10&brandId=1');
    expect(link40.getAttribute('aria-label')).not.toBe(link45.getAttribute('aria-label'));
  });
});
