import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetWebFontCacheForTests } from '@/features/redaccion/hooks/useBrandTypography';
import { RedaccionEditorPage } from '@/features/redaccion/pages/RedaccionEditorPage';
import { configureApiClient } from '@/shared/api/client';
import type {
  AssetDetail,
  CanvasRead,
  CatalogRead,
  ComposeFitRead,
  FitRead,
  PlacementRead,
} from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import '@/shared/i18n';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

// Minimal valid 1x1 PNG bytes for binary preview responses
const TINY_PNG = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0,
  0, 31, 21, 196, 137, 0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0, 5, 0, 1, 13, 10, 45,
  180, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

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

function makeArticleDetail(overrides: Partial<AssetDetail> = {}): AssetDetail {
  return {
    id: 201,
    public_uid: 'art-201',
    brand_id: 1,
    issue_id: 10,
    section_id: 3,
    state_id: 20,
    asset_type: 'article',
    name: 'Nota de economía',
    slugline: 'nota-economia',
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
    content_blocks: {
      kicker: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Economía' }] }] },
      headline: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Inflación mensual cede' }] }] },
      standfirst: { type: 'doc', content: [{ type: 'paragraph' }] },
      byline: { type: 'doc', content: [{ type: 'paragraph' }] },
      body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Primer párrafo de prueba.' }] }] },
      highlights: { type: 'doc', content: [{ type: 'paragraph' }] },
      captions: { type: 'doc', content: [{ type: 'paragraph' }] },
    },
    plain_content: 'Primer párrafo de prueba.',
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
    pos_top: 60,
    width: 120,
    height: 180,
    columns_count: 2,
    content_dx: 0,
    content_dy: 0,
    scale_x: 1,
    scale_y: 1,
    char_capacity: 1200,
    overset_height: 0,
    overset_chars: 0,
    overset_lines: 0,
    gutter_mm: 4,
    article_field: 'body',
    pinned_major_version: null,
    pinned_minor_version: null,
    style_role: 'body',
    style_variant: 'compact',
    style_overrides: {},
    geometry_snapshot: {},
    updated_at: '2026-12-02T12:00:00Z',
    ...overrides,
  };
}

function makeAssetFit(overrides: Partial<FitRead> = {}): FitRead {
  return {
    asset_id: 201,
    word_count: 10,
    char_count: 60,
    line_count: 2,
    char_capacity: 1200,
    difference: -1140,
    status: 'short',
    method: 'engine',
    overflow_chars: 0,
    delta_lines: -2,
    frames: [
      {
        id: 501,
        issue_page_id: 40,
        page_number: '4',
        frame_id: 'frame-body',
        char_capacity: 1200,
        overset_chars: 0,
      },
    ],
    ...overrides,
  };
}

function makeCatalog(overrides: Partial<CatalogRead> = {}): CatalogRead {
  return {
    brand_id: 1,
    fonts: [
      {
        id: 11,
        brand_id: 1,
        family: 'Editorial Serif',
        face: 'Regular',
        version: '1.0',
        file_format: 'otf',
        license_print: 'allowed',
        license_pdf_embedding: 'allowed',
        license_web: 'allowed',
        license_notes: null,
        file_size_bytes: 48000,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
      {
        id: 12,
        brand_id: 1,
        family: 'Display Sans',
        face: 'Bold',
        version: '1.0',
        file_format: 'otf',
        license_print: 'allowed',
        license_pdf_embedding: 'allowed',
        license_web: 'denied',
        license_notes: 'Print only',
        file_size_bytes: 52000,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
    ],
    colors: [
      {
        id: 31,
        brand_id: 1,
        name: 'Negro editorial',
        c: 0,
        m: 0,
        y: 0,
        k: 90,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
    ],
    paragraph_styles: [
      {
        id: 71,
        brand_id: 1,
        role: 'body',
        variant: 'compact',
        source_name: 'Cuerpo Compacto 9.5',
        font_id: 11,
        size_pt: 9.5,
        leading_pt: 12,
        tracking: 0,
        horizontal_scale: 100,
        alignment: 'justify',
        capitalization: 'normal',
        first_line_indent_pt: 0,
        left_indent_pt: 0,
        right_indent_pt: 0,
        space_before_pt: 0,
        space_after_pt: 4,
        hyphenation: true,
        orphans: 2,
        widows: 2,
        color_id: 31,
        next_style_id: null,
        bounds: {},
        rules: [],
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
      {
        id: 72,
        brand_id: 1,
        role: 'headline',
        variant: 'default',
        source_name: 'Titular Principal',
        font_id: 12,
        size_pt: 24,
        leading_pt: 28,
        tracking: -10,
        horizontal_scale: 100,
        alignment: 'left',
        capitalization: 'normal',
        first_line_indent_pt: 0,
        left_indent_pt: 0,
        right_indent_pt: 0,
        space_before_pt: 0,
        space_after_pt: 8,
        hyphenation: false,
        orphans: 2,
        widows: 2,
        color_id: 31,
        next_style_id: null,
        bounds: {},
        rules: [],
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
    ],
    ...overrides,
  };
}

function makeCanvas(): CanvasRead {
  return {
    page_id: 40,
    width: 280,
    height: 360,
    template_id: null,
    revision: 'rev-1',
    web_canvas_state: {},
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

describe('R3 Redacción — Barra de ajuste, tipografía del catálogo y vistas Artículo / Maqueta', () => {
  beforeAll(() => {
    configureApiClient(API_BASE);
    server.listen();
  });

  afterAll(() => {
    server.close();
  });

  beforeEach(() => {
    resetWebFontCacheForTests();
    sessionStore.clearSession();
    sessionStore.setTokens({
      access_token: makeJwt(7, 'redactor'),
      refresh_token: 'rt-r3',
      token_type: 'bearer',
      expires_in: 3600,
    });

    if (!URL.createObjectURL) {
      vi.stubGlobal('URL', {
        ...URL,
        createObjectURL: vi.fn(() => 'blob:preview-mock'),
        revokeObjectURL: vi.fn(),
      });
    } else {
      vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:preview-${Math.random()}`);
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    }
  });

  afterEach(() => {
    server.resetHandlers();
    vi.restoreAllMocks();
  });

  it('displays live draft ΔL, lines, overflow, and status colors from POST /compose/fit (and estimated/unplaced modes)', async () => {
    const composePayloads: Array<Record<string, unknown>> = [];

    server.use(
      http.get(`${API_BASE}/assets/201`, () => HttpResponse.json(makeArticleDetail())),
      http.get(`${API_BASE}/brands/1/workflow-states`, () =>
        HttpResponse.json([{ id: 20, name: 'En redacción' }]),
      ),
      http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['read', 'edit'] }),
      ),
      http.get(`${API_BASE}/assets/201/fit`, () => HttpResponse.json(makeAssetFit())),
      http.get(`${API_BASE}/issue-pages/40/placements`, () =>
        HttpResponse.json([makePlacement()]),
      ),
      http.get(`${API_BASE}/brands/1/typography`, () => HttpResponse.json(makeCatalog())),
      http.get(`${API_BASE}/fonts/11/web-url`, () =>
        HttpResponse.json({
          url: 'https://cdn.example.com/editorial-serif.otf?sig=1',
          expires_at: '2026-12-03T18:00:00Z',
        }),
      ),
      http.post(`${API_BASE}/compose/fit`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        composePayloads.push(body);
        const response: ComposeFitRead = {
          asset_id: 201,
          source: 'draft',
          elapsed_ms: 42,
          fields: [
            {
              field: 'headline',
              placement_ids: [500],
              method: 'engine',
              reason: null,
              char_count: 22,
              char_capacity: 22,
              overflow_chars: 0,
              status: 'fits',
              lines_used: 2,
              lines_available: 2,
              delta_lines: 0,
              warnings: [],
            },
            {
              field: 'body',
              placement_ids: [501],
              method: 'engine',
              reason: null,
              char_count: 1450,
              char_capacity: 1200,
              overflow_chars: 250,
              status: 'overset',
              lines_used: 28,
              lines_available: 25,
              delta_lines: 3,
              warnings: [],
            },
            {
              field: 'standfirst',
              placement_ids: [502],
              method: 'estimated',
              reason: 'Estilo sin fuente cargada',
              char_count: 80,
              char_capacity: 180,
              overflow_chars: 0,
              status: 'short',
              lines_used: null,
              lines_available: null,
              delta_lines: null,
              warnings: [],
            },
          ],
        };
        return HttpResponse.json(response);
      }),
    );

    renderWithProviders(<RedaccionEditorPage assetId={201} fitDebounceMs={20} />);

    // Verify engine fit metrics match API response
    const bodyBadge = await screen.findByTestId('redaccion-fit-field-body');
    expect(bodyBadge).toHaveAttribute('data-fit-status', 'overset');
    expect(bodyBadge).toHaveAttribute('data-fit-method', 'engine');
    expect(bodyBadge.textContent).toContain('28/25');
    expect(bodyBadge.textContent).toContain('ΔL +3');
    expect(bodyBadge.textContent).toContain('250');

    const headlineBadge = screen.getByTestId('redaccion-fit-field-headline');
    expect(headlineBadge).toHaveAttribute('data-fit-status', 'fits');
    expect(headlineBadge.textContent).toContain('2/2');
    expect(headlineBadge.textContent).toContain('ΔL 0');

    const standfirstBadge = screen.getByTestId('redaccion-fit-field-standfirst');
    expect(standfirstBadge).toHaveAttribute('data-fit-status', 'short');
    expect(standfirstBadge).toHaveAttribute('data-fit-method', 'estimated');
    expect(standfirstBadge.textContent).toContain('capacidad estimada 80/180');

    // Verify POST /compose/fit sent draft content_blocks
    expect(composePayloads.length).toBeGreaterThanOrEqual(1);
    expect(composePayloads[0]).toMatchObject({
      asset_id: 201,
      content_blocks: expect.objectContaining({
        body: expect.objectContaining({ type: 'doc' }),
      }),
    });
  });

  it('shows "Sin ubicar" with local word/char counts when POST /compose/fit returns empty fields', async () => {
    server.use(
      http.get(`${API_BASE}/assets/201`, () => HttpResponse.json(makeArticleDetail())),
      http.get(`${API_BASE}/brands/1/workflow-states`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['read'] }),
      ),
      http.get(`${API_BASE}/assets/201/fit`, () =>
        HttpResponse.json(makeAssetFit({ frames: [], char_capacity: null, status: null })),
      ),
      http.get(`${API_BASE}/brands/1/typography`, () =>
        HttpResponse.json(makeCatalog({ fonts: [], paragraph_styles: [], colors: [] })),
      ),
      http.post(`${API_BASE}/compose/fit`, () =>
        HttpResponse.json({
          asset_id: 201,
          source: 'draft',
          elapsed_ms: 5,
          fields: [],
        }),
      ),
    );

    renderWithProviders(<RedaccionEditorPage assetId={201} fitDebounceMs={20} />);

    const unplaced = await screen.findByTestId('redaccion-fit-unplaced');
    expect(unplaced.textContent).toContain('Sin ubicar');
    expect(unplaced.textContent).toContain('palabras');
    expect(unplaced.textContent).toContain('caracteres');
  });

  it('resolves placement catalog styles and shows "Tipografía aproximada" when a font lacks web license or returns 403', async () => {
    let font11Requested = false;

    server.use(
      http.get(`${API_BASE}/assets/201`, () => HttpResponse.json(makeArticleDetail())),
      http.get(`${API_BASE}/brands/1/workflow-states`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['read'] }),
      ),
      http.get(`${API_BASE}/assets/201/fit`, () => HttpResponse.json(makeAssetFit())),
      http.get(`${API_BASE}/issue-pages/40/placements`, () =>
        HttpResponse.json([makePlacement()]),
      ),
      http.get(`${API_BASE}/brands/1/typography`, () => HttpResponse.json(makeCatalog())),
      http.get(`${API_BASE}/fonts/11/web-url`, () => {
        font11Requested = true;
        return HttpResponse.json(
          { type: 'about:blank', title: 'Forbidden', status: 403, detail: 'Web license denied' },
          { status: 403 },
        );
      }),
      http.post(`${API_BASE}/compose/fit`, () =>
        HttpResponse.json({ asset_id: 201, source: 'draft', elapsed_ms: 10, fields: [] }),
      ),
    );

    renderWithProviders(<RedaccionEditorPage assetId={201} fitDebounceMs={20} />);

    // Placement-specific style label for body (`Cuerpo Compacto 9.5`) and default role style for headline (`Titular Principal`)
    expect(await screen.findByTestId('redaccion-field-style-body')).toHaveTextContent(
      'Cuerpo Compacto 9.5',
    );
    expect(screen.getByTestId('redaccion-field-style-headline')).toHaveTextContent(
      'Titular Principal',
    );

    // Web font URL was attempted for license_web="allowed" font and 403 triggered fallback indicator
    await waitFor(() => {
      expect(font11Requested).toBe(true);
    });
    expect(await screen.findByTestId('redaccion-approximate-typography')).toHaveTextContent(
      'Tipografía aproximada',
    );
  });

  it('switches between Artículo and Maqueta (no Galera), renders page + draft frame overlay, and uses ETag / If-None-Match', async () => {
    const user = userEvent.setup();
    const pagePreviewHeaders: Array<string | null> = [];
    const framePreviewPayloads: Array<Record<string, unknown>> = [];

    server.use(
      http.get(`${API_BASE}/assets/201`, () => HttpResponse.json(makeArticleDetail())),
      http.get(`${API_BASE}/brands/1/workflow-states`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['read', 'edit'] }),
      ),
      http.get(`${API_BASE}/assets/201/fit`, () => HttpResponse.json(makeAssetFit())),
      http.get(`${API_BASE}/issue-pages/40/placements`, () =>
        HttpResponse.json([makePlacement()]),
      ),
      http.get(`${API_BASE}/issue-pages/40/layout/canvas`, () => HttpResponse.json(makeCanvas())),
      http.get(`${API_BASE}/brands/1/typography`, () =>
        HttpResponse.json(makeCatalog({ fonts: [], paragraph_styles: [], colors: [] })),
      ),
      http.post(`${API_BASE}/compose/fit`, () =>
        HttpResponse.json({ asset_id: 201, source: 'draft', elapsed_ms: 10, fields: [] }),
      ),
      http.get(`${API_BASE}/issue-pages/40/preview`, ({ request }) => {
        const ifNoneMatch = request.headers.get('if-none-match');
        pagePreviewHeaders.push(ifNoneMatch);
        if (ifNoneMatch === '"page-etag-v1"') {
          return new HttpResponse(null, { status: 304 });
        }
        return new HttpResponse(TINY_PNG, {
          status: 200,
          headers: {
            'Content-Type': 'image/png',
            ETag: '"page-etag-v1"',
          },
        });
      }),
      http.post(`${API_BASE}/compose/preview`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        framePreviewPayloads.push(body);
        return new HttpResponse(TINY_PNG, {
          status: 200,
          headers: { 'Content-Type': 'image/png' },
        });
      }),
    );

    renderWithProviders(
      <RedaccionEditorPage assetId={201} fitDebounceMs={20} previewDebounceMs={30} />,
    );

    // Only Artículo and Maqueta tabs exist (no Galera per R-D5 / §4.6)
    expect(await screen.findByRole('tab', { name: 'Artículo' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Maqueta' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Galera/i })).not.toBeInTheDocument();

    // Previews are not fetched before switching to Maqueta
    expect(framePreviewPayloads).toHaveLength(0);

    // Switch to Maqueta
    await user.click(screen.getByRole('tab', { name: 'Maqueta' }));

    // Page context image + overlaid draft frame PNG appear
    const pageImg = await screen.findByTestId('redaccion-maqueta-page-img');
    expect(pageImg).toHaveAttribute('src', expect.stringMatching(/^blob:/));

    const frameImg = await screen.findByTestId('redaccion-maqueta-frame-501');
    expect(frameImg).toHaveAttribute('src', expect.stringMatching(/^blob:/));

    expect(framePreviewPayloads[0]).toMatchObject({
      asset_id: 201,
      placement_id: 501,
      ppi: 150,
    });

    // Clicking Actualizar sends If-None-Match with the cached ETag and handles 304 gracefully
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
    await waitFor(() => {
      expect(pagePreviewHeaders).toContain('"page-etag-v1"');
    });
    expect(screen.getByTestId('redaccion-maqueta-page-img')).toHaveAttribute(
      'src',
      expect.stringMatching(/^blob:/),
    );
  });

  it('shows "Vista previa no disponible" on 503 and reloads placements on 404 from /compose/preview', async () => {
    const user = userEvent.setup();
    let fitCalls = 0;

    server.use(
      http.get(`${API_BASE}/assets/201`, () => HttpResponse.json(makeArticleDetail())),
      http.get(`${API_BASE}/brands/1/workflow-states`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['read', 'edit'] }),
      ),
      http.get(`${API_BASE}/assets/201/fit`, () => {
        fitCalls += 1;
        return HttpResponse.json(makeAssetFit());
      }),
      http.get(`${API_BASE}/issue-pages/40/placements`, () =>
        HttpResponse.json([makePlacement()]),
      ),
      http.get(`${API_BASE}/issue-pages/40/layout/canvas`, () => HttpResponse.json(makeCanvas())),
      http.get(`${API_BASE}/brands/1/typography`, () =>
        HttpResponse.json(makeCatalog({ fonts: [], paragraph_styles: [], colors: [] })),
      ),
      http.post(`${API_BASE}/compose/fit`, () => new HttpResponse(null, { status: 503 })),
      http.get(`${API_BASE}/issue-pages/40/preview`, () => new HttpResponse(null, { status: 503 })),
      http.post(`${API_BASE}/compose/preview`, () => new HttpResponse(null, { status: 503 })),
    );

    renderWithProviders(
      <RedaccionEditorPage assetId={201} fitDebounceMs={20} previewDebounceMs={20} />,
    );

    // 503 on fit bar shows engine unavailable badge without breaking Artículo view
    expect(await screen.findByTestId('redaccion-fit-engine-unavailable')).toBeInTheDocument();
    expect(screen.getByTestId('redaccion-field-body')).toBeInTheDocument();

    // Switch to Maqueta → 503 shows "Vista previa no disponible"
    await user.click(screen.getByRole('tab', { name: 'Maqueta' }));
    expect(await screen.findByTestId('redaccion-maqueta-unavailable')).toHaveTextContent(
      'Vista previa no disponible',
    );

    // Switch back to Artículo, change /compose/preview to return 404, then return to Maqueta → reloads placements
    await user.click(screen.getByRole('tab', { name: 'Artículo' }));
    const fitCallsBefore404 = fitCalls;
    server.use(
      http.get(`${API_BASE}/issue-pages/40/preview`, () =>
        new HttpResponse(TINY_PNG, { status: 200, headers: { 'Content-Type': 'image/png' } }),
      ),
      http.post(`${API_BASE}/compose/preview`, () =>
        HttpResponse.json(
          { type: 'about:blank', title: 'Not Found', status: 404, detail: 'Placement not found' },
          { status: 404 },
        ),
      ),
    );

    await user.click(screen.getByRole('tab', { name: 'Maqueta' }));
    await waitFor(() => {
      expect(fitCalls).toBeGreaterThan(fitCallsBefore404);
    });
  });
});
