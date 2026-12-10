import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RedaccionEditorPage } from '@/features/redaccion/pages/RedaccionEditorPage';
import { configureApiClient } from '@/shared/api/client';
import type { AssetDetail, PlacementRead } from '@/shared/api/generated';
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
    refresh_token: 'rt-f5',
    token_type: 'bearer',
    expires_in: 3600,
  });
});

afterEach(() => {
  server.resetHandlers();
});

describe('Fase 5 — Redacción (API-9 Smart Jump y API-10 Usage)', () => {
  it('5.2 (API-9): displays jump chains in Maqueta and triggers POST /assets/{id}/jumps/reflow', async () => {
    let reflowCalled = 0;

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
          jumps: [
            {
              article_field: 'body',
              jump_ids: [77],
              placement_ids: [501, 901],
              issue_page_ids: [40, 46],
              page_numbers: ['6', '12'],
              overset_lines: 4,
            },
          ],
        }),
      ),
      http.get(`${API_BASE}/assets/201/usage`, () =>
        HttpResponse.json({ asset_id: 201, pages: [], dossiers: [] }),
      ),
      http.post(`${API_BASE}/assets/201/jumps/reflow`, () => {
        reflowCalled += 1;
        return HttpResponse.json({
          asset_id: 201,
          word_count: 10,
          char_count: 60,
          line_count: 2,
          char_capacity: 400,
          difference: 0,
          status: 'fits',
          frames: [],
          jumps: [],
        });
      }),
      http.get(`${API_BASE}/issue-pages/40/placements`, () =>
        HttpResponse.json([makePlacement({ id: 501, issue_page_id: 40 })]),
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
          fields: [],
        }),
      ),
      http.post(`${API_BASE}/compose/preview`, () =>
        HttpResponse.arrayBuffer(TINY_PNG.buffer, { headers: { 'Content-Type': 'image/png' } }),
      ),
      http.get(`${API_BASE}/assets/201/versions`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/annotations`, () => HttpResponse.json({ items: [], total: 0 })),
      http.get(`${API_BASE}/deadlines/assets/201`, () => HttpResponse.json([])),
    );

    renderWithProviders(<RedaccionEditorPage assetId={201} />);

    const maquetaTab = await screen.findByRole('tab', { name: 'Maqueta' });
    fireEvent.click(maquetaTab);

    const jumpsBar = await screen.findByTestId('redaccion-jumps-bar');
    expect(jumpsBar).toHaveTextContent('Pág. 6 → Pág. 12');
    expect(jumpsBar).toHaveTextContent('+4');

    fireEvent.click(screen.getByTestId('redaccion-jump-reflow-btn'));
    await waitFor(() => expect(reflowCalled).toBe(1));
  });

  it('5.3 (API-10): displays GET /assets/{id}/usage pages (tolerating null page_state_id) and dossiers in RedaccionEditorPage', async () => {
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
          char_capacity: null,
          difference: null,
          status: null,
          frames: [],
          jumps: [],
        }),
      ),
      http.get(`${API_BASE}/assets/201/usage`, () =>
        HttpResponse.json({
          asset_id: 201,
          pages: [
            {
              issue_id: 10,
              issue_page_id: 67,
              page_number: '11',
              page_state_id: null,
              placements: [{ id: 15, article_field: 'body' }],
            },
          ],
          dossiers: [{ id: 31, name: 'Cobertura Reforma' }],
        }),
      ),
      http.post(`${API_BASE}/compose/fit`, () =>
        HttpResponse.json({ asset_id: 201, source: 'draft', elapsed_ms: 5, fields: [] }),
      ),
      http.get(`${API_BASE}/assets/201/versions`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/annotations`, () => HttpResponse.json({ items: [], total: 0 })),
      http.get(`${API_BASE}/deadlines/assets/201`, () => HttpResponse.json([])),
    );

    renderWithProviders(<RedaccionEditorPage assetId={201} />);

    const strip = await screen.findByTestId('redaccion-placed-pages');
    expect(strip).toHaveTextContent('Pág. 11');
    expect(screen.getByTestId('redaccion-placed-page-link-67')).toHaveAttribute(
      'href',
      '/maquetacion/paginas/67?issueId=10&brandId=1',
    );
    expect(screen.getByTestId('redaccion-usage-dossiers')).toHaveTextContent('Cobertura Reforma');
  });
});
