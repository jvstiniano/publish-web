import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AssetsPage } from '@/features/assets/pages/AssetsPage';
import { PagePlacementsPanel } from '@/features/flatplan/components/PagePlacementsPanel';
import { RedaccionEditorPage } from '@/features/redaccion/pages/RedaccionEditorPage';
import { RedaccionInboxPage } from '@/features/redaccion/pages/RedaccionInboxPage';
import { SearchPage } from '@/features/search/pages/SearchPage';
import { configureApiClient } from '@/shared/api/client';
import type { AssetDetail, AssetSummary, PageRead, PlacementRead } from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import '@/shared/i18n';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

function makeJwt(sub: number, username: string) {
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

const baseArticleSummary: AssetSummary = {
  id: 101,
  public_uid: 'art-101',
  brand_id: 1,
  issue_id: 10,
  section_id: 3,
  state_id: 20,
  asset_type: 'article',
  name: 'Crónica de cierre',
  slugline: 'cronica-cierre',
  routed_to_user_id: 7,
  routed_to_group_id: null,
  major_version: 1,
  minor_version: 2,
  deadline: '2026-12-03T18:00:00Z',
  deadline_soft: null,
  deadline_manually_changed: false,
  word_count: 420,
  char_count: 2500,
  line_count: 60,
  paragraph_count: 8,
  planned_page_range: '4-5',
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

const baseImageSummary: AssetSummary = {
  ...baseArticleSummary,
  id: 102,
  public_uid: 'img-102',
  asset_type: 'image',
  name: 'Foto portada',
  slugline: 'foto-portada',
  placed_page_range: null,
};

function makeArticleDetail(overrides: Partial<AssetDetail> = {}): AssetDetail {
  return {
    ...baseArticleSummary,
    content_blocks: {
      kicker: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Política' }] }] },
      headline: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Acuerdo final en la mesa' }] }] },
      standfirst: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Resumen ejecutivo de la jornada.' }] }] },
      byline: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Por Ana Pérez' }] }] },
      body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Primer párrafo de la nota.' }] }] },
      highlights: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Dato clave.' }] }] },
      captions: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Vista general del recinto.' }] }] },
    },
    plain_content: 'Texto plano respaldo',
    metadata: {},
    lock: null,
    ...overrides,
  };
}

function renderWithProviders(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MantineProvider theme={theme} cssVariablesResolver={resolver} defaultColorScheme="light">
        {ui}
      </MantineProvider>
    </QueryClientProvider>,
  );
}

describe('R1 Redacción — Fundaciones', () => {
  beforeAll(() => {
    server.listen({ onUnhandledFrame: 'error' });
  });

  afterAll(() => {
    server.close();
  });

  beforeEach(() => {
    configureApiClient(API_BASE);
    sessionStore.setTokens({
      access_token: makeJwt(7, 'redactor'),
      refresh_token: 'refresh-token',
      expires_in: 3600,
    });
  });

  afterEach(() => {
    server.resetHandlers();
    sessionStore.clearSession();
  });

  function setupScopeHandlers() {
    server.use(
      http.get(`${API_BASE}/brands`, () =>
        HttpResponse.json({
          items: [{ id: 1, name: 'Diario Norte', code: 'DN', is_active: true }],
          total: 1,
          limit: 100,
          offset: 0,
        }),
      ),
      http.get(`${API_BASE}/brands/1/channels`, () =>
        HttpResponse.json([{ id: 2, brand_id: 1, name: 'Impreso', channel_type: 'print' }]),
      ),
      http.get(`${API_BASE}/channels/2/issues`, () =>
        HttpResponse.json({
          items: [
            {
              id: 10,
              channel_id: 2,
              name: 'Edición 2026-12-03',
              publication_date: '2026-12-03',
              is_current: true,
            },
          ],
          total: 1,
          limit: 50,
          offset: 0,
        }),
      ),
      http.get(`${API_BASE}/brands/1/sections`, () =>
        HttpResponse.json([{ id: 3, brand_id: 1, name: 'Política', code: 'POL' }]),
      ),
      http.get(`${API_BASE}/brands/1/workflow-states`, () =>
        HttpResponse.json([
          { id: 20, brand_id: 1, asset_type: 'article', name: 'Redacción', code: 'AR_Redaccion', sort_order: 1 },
        ]),
      ),
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({
          permissions: ['listed', 'read', 'edit', 'edit_geometry', 'download_original', 'delete'],
        }),
      ),
    );
  }

  it('loads /redaccion inbox tabs (mine, my_group, section) and opens an article on double-click or Enter', async () => {
    setupScopeHandlers();
    const seenUrls: string[] = [];

    server.use(
      http.get(`${API_BASE}/search/assets`, ({ request }) => {
        seenUrls.push(request.url);
        return HttpResponse.json({
          items: [baseArticleSummary],
          total: 1,
          limit: 20,
          offset: 0,
        });
      }),
      http.get(`${API_BASE}/assets`, ({ request }) => {
        seenUrls.push(request.url);
        return HttpResponse.json({
          items: [baseArticleSummary],
          total: 1,
          limit: 20,
          offset: 0,
        });
      }),
    );

    const onOpenArticle = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<RedaccionInboxPage onOpenArticle={onOpenArticle} />);

    await waitFor(() => {
      expect(screen.getByText('Crónica de cierre')).toBeInTheDocument();
    });

    expect(seenUrls.some((u) => u.includes('/search/assets') && u.includes('inbox=mine') && u.includes('asset_type=article'))).toBe(true);

    // Double-click row opens article
    const row = screen.getByText('Crónica de cierre').closest('tr');
    expect(row).not.toBeNull();
    fireEvent.doubleClick(row!);
    expect(onOpenArticle).toHaveBeenCalledWith(101);

    // Pressing Enter on focused row opens article
    fireEvent.keyDown(row!, { key: 'Enter' });
    expect(onOpenArticle).toHaveBeenCalledTimes(2);

    // Switch to Mi grupo tab
    await user.click(screen.getByRole('tab', { name: 'Mi grupo' }));
    await waitFor(() => {
      expect(seenUrls.some((u) => u.includes('/search/assets') && u.includes('inbox=my_group') && u.includes('asset_type=article'))).toBe(true);
    });

    // Switch to Sección tab -> uses GET /assets?asset_type=article
    await user.click(screen.getByRole('tab', { name: 'Sección' }));
    await waitFor(() => {
      expect(seenUrls.some((u) => u.includes('/assets?') && u.includes('asset_type=article'))).toBe(true);
    });
  });

  it('renders RedaccionEditorPage in read-only mode with stacked fields and lock states (free, mine, other)', async () => {
    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['listed', 'read', 'edit'] }),
      ),
      http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/workflow-states`, () =>
        HttpResponse.json([
          { id: 20, brand_id: 1, asset_type: 'article', name: 'Redacción', code: 'AR_Redaccion', sort_order: 1 },
        ]),
      ),
      http.get(`${API_BASE}/assets/101`, () => HttpResponse.json(makeArticleDetail({ lock: null }))),
    );

    const { unmount } = renderWithProviders(<RedaccionEditorPage assetId={101} onBackToInbox={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Crónica de cierre' })).toBeInTheDocument();
    });

    expect(screen.getByText('Solo lectura')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reservar' })).toBeInTheDocument();
    expect(screen.getByTestId('redaccion-field-kicker')).toHaveTextContent('Política');
    expect(screen.getByTestId('redaccion-field-headline')).toHaveTextContent('Acuerdo final en la mesa');
    expect(screen.getByTestId('redaccion-field-body')).toHaveTextContent('Primer párrafo de la nota.');
    expect(screen.getByTestId('redaccion-field-captions')).toHaveTextContent('Vista general del recinto.');

    unmount();

    // Locked by current user in another session -> "Continuar aquí"
    server.use(
      http.get(`${API_BASE}/assets/101`, () =>
        HttpResponse.json(
          makeArticleDetail({
            lock: {
              asset_id: 101,
              user_id: 7,
              full_name: 'Redactor Uno',
              lock_mode: 'exclusive',
              app_name: 'publish-web/redaccion',
              locked_at: '2026-12-03T10:00:00Z',
              expires_at: '2026-12-03T10:30:00Z',
            },
          }),
        ),
      ),
    );

    const viewMine = renderWithProviders(<RedaccionEditorPage assetId={101} />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Continuar aquí' })).toBeInTheDocument();
    });
    viewMine.unmount();

    // Locked by another user -> shows holder name, no Reservar button
    server.use(
      http.get(`${API_BASE}/assets/101`, () =>
        HttpResponse.json(
          makeArticleDetail({
            lock: {
              asset_id: 101,
              user_id: 99,
              full_name: 'María Editora',
              lock_mode: 'exclusive',
              app_name: 'publish-web/redaccion',
              locked_at: '2026-12-03T10:00:00Z',
              expires_at: '2026-12-03T10:30:00Z',
            },
          }),
        ),
      ),
    );

    renderWithProviders(<RedaccionEditorPage assetId={101} />);
    await waitFor(() => {
      expect(screen.getByText('Reservado por María Editora')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'Reservar' })).not.toBeInTheDocument();
  });

  it('offers "Abrir en Redacción" from /assets, /search, and /flatplan placements for articles only', async () => {
    setupScopeHandlers();

    server.use(
      http.get(`${API_BASE}/assets`, () =>
        HttpResponse.json({
          items: [baseArticleSummary, baseImageSummary],
          total: 2,
          limit: 20,
          offset: 0,
        }),
      ),
      http.get(`${API_BASE}/assets/101`, () => HttpResponse.json(makeArticleDetail())),
      http.get(`${API_BASE}/assets/101/fit`, () =>
        HttpResponse.json({
          asset_id: 101,
          char_count: 2500,
          char_capacity: 2600,
          overset_chars: 0,
          status: 'fits',
          placed_page_range: '4',
          frames: [],
        }),
      ),
      http.get(`${API_BASE}/workflow-states/20/transitions`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/assets/101/versions`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/annotations`, () =>
        HttpResponse.json({ items: [], total: 0, limit: 20, offset: 0 }),
      ),
      http.get(`${API_BASE}/search/assets`, () =>
        HttpResponse.json({
          items: [baseArticleSummary, baseImageSummary],
          total: 2,
          limit: 20,
          offset: 0,
        }),
      ),
      http.get(`${API_BASE}/saved-queries`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/issues/10/ad-bookings`, () =>
        HttpResponse.json({ items: [], total: 0, limit: 100, offset: 0 }),
      ),
      http.get(`${API_BASE}/issues/10/bookings`, () =>
        HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/issue-pages/50/placements`, () => {
        const placements: PlacementRead[] = [
          {
            id: 501,
            issue_page_id: 50,
            layout_asset_id: null,
            placed_asset_id: 101,
            ad_booking_id: null,
            placement_type: 'article_frame',
            element_guid: 'g-101',
            element_name: 'Crónica de cierre',
            frame_id: null,
            frame_order: 0,
            layer_name: null,
            pos_left: 10,
            pos_top: 20,
            width: 120,
            height: 90,
            columns_count: 2,
            content_dx: 0,
            content_dy: 0,
            scale_x: 1,
            scale_y: 1,
            char_capacity: 500,
            overset_height: 0,
            overset_chars: 0,
            overset_lines: 0,
            gutter_mm: null,
            article_field: 'body',
            pinned_major_version: null,
            pinned_minor_version: null,
            style_role: null,
            style_variant: null,
            style_overrides: {},
            geometry_snapshot: {},
            updated_at: '2026-12-03T08:00:00Z',
          },
        ];
        return HttpResponse.json(placements);
      }),
    );

    const user = userEvent.setup();

    // 1. /assets
    const openFromAssets = vi.fn();
    const assetsView = renderWithProviders(<AssetsPage onOpenInRedaccion={openFromAssets} />);
    await waitFor(() => {
      expect(screen.getByText('Crónica de cierre')).toBeInTheDocument();
    });
    fireEvent.doubleClick(screen.getByText('Crónica de cierre').closest('button')!);
    expect(openFromAssets).toHaveBeenCalledWith(101);
    assetsView.unmount();

    // 2. /search
    const openFromSearch = vi.fn();
    const searchView = renderWithProviders(<SearchPage onOpenInRedaccion={openFromSearch} />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Abrir en Redacción: Crónica de cierre' })).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'Abrir en Redacción: Foto portada' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abrir en Redacción: Crónica de cierre' }));
    expect(openFromSearch).toHaveBeenCalledWith(101);
    searchView.unmount();

    // 3. /flatplan placements
    const openFromFlatplan = vi.fn();
    const page: PageRead = {
      id: 50,
      issue_id: 10,
      section_id: 3,
      page_number: '4',
      page_order: 4,
      is_color: true,
      is_spread_with_next: false,
      template_id: null,
      layout_engine: 'web_canvas',
      width: 280,
      height: 390,
      layout_asset_id: null,
      state_id: 20,
      web_canvas_state: {},
      preview_storage_key: null,
      output_pdf_storage_key: null,
      metadata: {},
      updated_at: '2026-12-03T08:00:00Z',
    };
    renderWithProviders(
      <PagePlacementsPanel
        issueId={10}
        brandId={1}
        page={page}
        allPages={[page]}
        onOpenInRedaccion={openFromFlatplan}
      />,
    );
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Abrir en Redacción: Crónica de cierre' })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Abrir en Redacción: Crónica de cierre' }));
    expect(openFromFlatplan).toHaveBeenCalledWith(101);
  });
});
