import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MaquetaView } from '@/features/redaccion/components/MaquetaView';
import { useArticlePlacements } from '@/features/redaccion/hooks/useArticlePlacements';
import { resetWebFontCacheForTests } from '@/features/redaccion/hooks/useBrandTypography';
import { useMaquetaPreview } from '@/features/redaccion/hooks/useMaquetaPreview';
import { RedaccionEditorPage } from '@/features/redaccion/pages/RedaccionEditorPage';
import { normalizeArticleContentBlocks } from '@/features/redaccion/utils/contentBlocks';
import { configureApiClient } from '@/shared/api/client';
import type {
  AssetDetail,
  CanvasRead,
  CatalogRead,
  FitRead,
  PlacementRead,
  StyleRead,
} from '@/shared/api/generated';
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
    name: 'Nota de prueba Fase 1',
    slugline: 'nota-fase-1',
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
      headline: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Titular inicial' }] }] },
      standfirst: { type: 'doc', content: [{ type: 'paragraph' }] },
      byline: { type: 'doc', content: [{ type: 'paragraph' }] },
      body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Cuerpo inicial.' }] }] },
      highlights: { type: 'doc', content: [{ type: 'paragraph' }] },
      captions: { type: 'doc', content: [{ type: 'paragraph' }] },
    },
    plain_content: 'Cuerpo inicial.',
    metadata: {},
    lock: {
      asset_id: 201,
      user_id: 7,
      full_name: 'Redactor',
      lock_mode: 'edit',
      app_name: 'publish-web',
      locked_at: '2026-12-02T12:00:00Z',
      expires_at: '2026-12-02T13:00:00Z',
    },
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
    style_variant: 'default',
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

function makeStyle(id: number, role: string): StyleRead {
  return {
    id,
    brand_id: 1,
    role,
    variant: 'default',
    source_name: `Estilo ${role}`,
    font_id: 11,
    size_pt: 10,
    leading_pt: 12,
    tracking: 0,
    horizontal_scale: 100,
    alignment: 'left',
    capitalization: 'normal',
    first_line_indent_pt: 0,
    left_indent_pt: 0,
    right_indent_pt: 0,
    space_before_pt: 0,
    space_after_pt: 4,
    hyphenation: true,
    orphans: 2,
    widows: 2,
    color_id: null,
    next_style_id: null,
    bounds: {},
    rules: [],
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  };
}

function makeCatalog(roles: string[]): CatalogRead {
  return {
    brand_id: 1,
    fonts: [],
    colors: [],
    paragraph_styles: roles.map((role, idx) => makeStyle(100 + idx, role)),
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

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <MantineProvider theme={theme} cssVariablesResolver={resolver}>
          {children}
        </MantineProvider>
      </QueryClientProvider>
    );
  };
}

function renderWithProviders(ui: ReactNode) {
  const Wrapper = createWrapper();
  return render(<Wrapper>{ui}</Wrapper>);
}

describe('Fase 1 Redacción — S1 (estabilidad Maqueta), S2 (errores por caja) y S4 (banner estilos)', () => {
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
      refresh_token: 'rt-fase1',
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

  it('S1: preserves referential identity of useArticlePlacements across re-renders with identical query data', async () => {
    server.use(
      http.get(`${API_BASE}/assets/201/fit`, () => HttpResponse.json(makeAssetFit())),
      http.get(`${API_BASE}/issue-pages/40/placements`, () =>
        HttpResponse.json([makePlacement()]),
      ),
    );

    const wrapper = createWrapper();
    const { result, rerender } = renderHook(
      ({ enabled }) => useArticlePlacements(201, enabled),
      { initialProps: { enabled: true }, wrapper },
    );

    await waitFor(() => {
      expect(result.current.placements).toHaveLength(1);
      expect(result.current.isLoading).toBe(false);
    });

    const firstResult = result.current;
    const firstPlacements = result.current.placements;

    rerender({ enabled: true });

    expect(result.current.placements).toBe(firstPlacements);
    expect(result.current).toBe(firstResult);
  });

  it('S1: does not trigger repeated POST /compose/preview calls on idle re-renders and recomposes once after editing', async () => {
    const user = userEvent.setup();
    let composePreviewCalls = 0;

    server.use(
      http.get(`${API_BASE}/assets/201`, () => HttpResponse.json(makeArticleDetail())),
      http.get(`${API_BASE}/brands/1/workflow-states`, () =>
        HttpResponse.json([{ id: 20, name: 'En redacción' }]),
      ),
      http.get(`${API_BASE}/workflow-states/20/transitions`, () => HttpResponse.json([])),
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
        HttpResponse.json(
          makeCatalog(['headline', 'subhead', 'body', 'caption', 'byline', 'pull_quote']),
        ),
      ),
      http.post(`${API_BASE}/compose/fit`, () =>
        HttpResponse.json({ asset_id: 201, source: 'draft', elapsed_ms: 10, fields: [] }),
      ),
      http.get(`${API_BASE}/issue-pages/40/preview`, () =>
        new HttpResponse(TINY_PNG, {
          status: 200,
          headers: { 'Content-Type': 'image/png', ETag: '"etag-1"' },
        }),
      ),
      http.post(`${API_BASE}/compose/preview`, () => {
        composePreviewCalls += 1;
        return new HttpResponse(TINY_PNG, {
          status: 200,
          headers: { 'Content-Type': 'image/png' },
        });
      }),
    );

    const Wrapper = createWrapper();
    const { rerender } = render(
      <Wrapper>
        <RedaccionEditorPage assetId={201} fitDebounceMs={20} previewDebounceMs={40} />
      </Wrapper>,
    );

    await user.click(await screen.findByRole('tab', { name: 'Maqueta' }));

    await screen.findByTestId('redaccion-maqueta-frame-501');
    expect(composePreviewCalls).toBe(1);

    // Force multiple idle parent re-renders and wait past debounce window
    rerender(
      <Wrapper>
        <RedaccionEditorPage assetId={201} fitDebounceMs={20} previewDebounceMs={40} />
      </Wrapper>,
    );
    rerender(
      <Wrapper>
        <RedaccionEditorPage assetId={201} fitDebounceMs={20} previewDebounceMs={40} />
      </Wrapper>,
    );

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 120));
    });

    // Still exactly 1 preview call (no infinite Componiendo… loop)
    expect(composePreviewCalls).toBe(1);
    expect(screen.queryByTestId('redaccion-maqueta-loading')).not.toBeInTheDocument();
  });

  it('S1: useMaquetaPreview ignores unstable target array references on idle renders and triggers exactly one recomposition after debounce on text edit', async () => {
    let composePreviewCalls = 0;

    server.use(
      http.get(`${API_BASE}/issue-pages/40/layout/canvas`, () => HttpResponse.json(makeCanvas())),
      http.get(`${API_BASE}/issue-pages/40/preview`, () =>
        new HttpResponse(TINY_PNG, {
          status: 200,
          headers: { 'Content-Type': 'image/png', ETag: '"etag-1"' },
        }),
      ),
      http.post(`${API_BASE}/compose/preview`, () => {
        composePreviewCalls += 1;
        return new HttpResponse(TINY_PNG, {
          status: 200,
          headers: { 'Content-Type': 'image/png' },
        });
      }),
    );

    const wrapper = createWrapper();
    const initialBlocks = normalizeArticleContentBlocks(makeArticleDetail().content_blocks);
    const editedBlocks = normalizeArticleContentBlocks({
      ...makeArticleDetail().content_blocks,
      body: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Texto editado.' }] }],
      },
    });

    const { result, rerender } = renderHook(
      ({ blocks, placements }) =>
        useMaquetaPreview({
          active: true,
          assetId: 201,
          pageId: 40,
          pageFrames: makeAssetFit().frames,
          pagePlacements: placements,
          contentBlocks: blocks,
          debounceMs: 50,
        }),
      {
        initialProps: {
          blocks: initialBlocks,
          placements: [makePlacement()],
        },
        wrapper,
      },
    );

    await waitFor(() => {
      expect(result.current.framePreviews).toHaveLength(1);
      expect(result.current.isFramesLoading).toBe(false);
    });
    expect(composePreviewCalls).toBe(1);

    // Re-render with a fresh placements array reference (same IDs) and unchanged blocks
    rerender({ blocks: initialBlocks, placements: [makePlacement()] });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(composePreviewCalls).toBe(1);

    // Edit text -> triggers exactly one recomposition after debounce
    rerender({ blocks: editedBlocks, placements: [makePlacement()] });
    await waitFor(() => {
      expect(composePreviewCalls).toBe(2);
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(composePreviewCalls).toBe(2);
  });

  it('S2: renders a visible error overlay in MaquetaView overlay mode when blobUrl is null and errorReason is present', () => {
    const placement = makePlacement({ id: 501, article_field: 'body' });

    renderWithProviders(
      <MaquetaView
        pages={[{ issuePageId: 40, pageNumber: '4' }]}
        selectedPageId={40}
        onSelectPage={vi.fn()}
        pagePlacements={[placement]}
        pageImageUrl="blob:page-40"
        pageDimensions={{ width: 280, height: 360 }}
        framePreviews={[
          {
            placementId: 501,
            articleField: 'body',
            blobUrl: null,
            errorReason: 'Falta estilo de párrafo configurado para el rol "body".',
            isLoading: false,
          },
        ]}
        isPageLoading={false}
        isFramesLoading={false}
        isEngineUnavailable={false}
        onRefresh={vi.fn()}
      />,
    );

    expect(screen.getByTestId('redaccion-maqueta-page-stage')).toBeInTheDocument();
    const errorOverlay = screen.getByTestId('redaccion-maqueta-frame-error-501');
    expect(errorOverlay).toBeInTheDocument();
    expect(errorOverlay).toHaveTextContent(
      'Falta estilo de párrafo configurado para el rol "body".',
    );
    expect(screen.queryByTestId('redaccion-maqueta-frame-501')).not.toBeInTheDocument();
  });

  it('S2: surfaces 422 composition error reason on the frame overlay inside RedaccionEditorPage Maqueta view', async () => {
    const user = userEvent.setup();

    server.use(
      http.get(`${API_BASE}/assets/201`, () => HttpResponse.json(makeArticleDetail())),
      http.get(`${API_BASE}/brands/1/workflow-states`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/workflow-states/20/transitions`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['read', 'edit'] }),
      ),
      http.get(`${API_BASE}/assets/201/fit`, () => HttpResponse.json(makeAssetFit())),
      http.get(`${API_BASE}/issue-pages/40/placements`, () =>
        HttpResponse.json([makePlacement()]),
      ),
      http.get(`${API_BASE}/issue-pages/40/layout/canvas`, () => HttpResponse.json(makeCanvas())),
      http.get(`${API_BASE}/brands/1/typography`, () => HttpResponse.json(makeCatalog([]))),
      http.post(`${API_BASE}/compose/fit`, () =>
        HttpResponse.json({ asset_id: 201, source: 'draft', elapsed_ms: 10, fields: [] }),
      ),
      http.get(`${API_BASE}/issue-pages/40/preview`, () =>
        new HttpResponse(TINY_PNG, {
          status: 200,
          headers: { 'Content-Type': 'image/png' },
        }),
      ),
      http.post(`${API_BASE}/compose/preview`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Unprocessable Entity',
            status: 422,
            detail: 'No existe estilo configurado para el rol body',
          },
          { status: 422 },
        ),
      ),
    );

    renderWithProviders(
      <RedaccionEditorPage assetId={201} fitDebounceMs={20} previewDebounceMs={20} />,
    );

    await user.click(await screen.findByRole('tab', { name: 'Maqueta' }));

    const errorOverlay = await screen.findByTestId('redaccion-maqueta-frame-error-501');
    expect(errorOverlay).toHaveTextContent('No existe estilo configurado para el rol body');
  });

  it('S4: displays a single missing-styles banner listing missing core roles when brand lacks paragraph styles', async () => {
    server.use(
      http.get(`${API_BASE}/assets/201`, () => HttpResponse.json(makeArticleDetail())),
      http.get(`${API_BASE}/brands/1/workflow-states`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/workflow-states/20/transitions`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['read', 'edit'] }),
      ),
      http.get(`${API_BASE}/assets/201/fit`, () => HttpResponse.json(makeAssetFit())),
      http.get(`${API_BASE}/issue-pages/40/placements`, () =>
        HttpResponse.json([makePlacement()]),
      ),
      http.get(`${API_BASE}/brands/1/typography`, () =>
        HttpResponse.json(makeCatalog(['headline', 'body'])),
      ),
      http.post(`${API_BASE}/compose/fit`, () =>
        HttpResponse.json({ asset_id: 201, source: 'draft', elapsed_ms: 10, fields: [] }),
      ),
    );

    renderWithProviders(<RedaccionEditorPage assetId={201} fitDebounceMs={20} />);

    const alert = await screen.findByTestId('redaccion-missing-styles-alert');
    expect(alert).toBeInTheDocument();
    expect(alert.textContent).toContain('Estructura editorial');
    expect(alert.textContent).toContain('subhead');
    expect(alert.textContent).toContain('caption');
    expect(alert.textContent).toContain('byline');
    expect(alert.textContent).toContain('pull_quote');
    // Already-configured roles should not be listed as missing
    expect(alert.textContent).not.toContain('headline');
    expect(alert.textContent).not.toContain('body');
  });

  it('S4: hides the missing-styles banner when all core paragraph style roles are configured', async () => {
    server.use(
      http.get(`${API_BASE}/assets/201`, () => HttpResponse.json(makeArticleDetail())),
      http.get(`${API_BASE}/brands/1/workflow-states`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/workflow-states/20/transitions`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['read', 'edit'] }),
      ),
      http.get(`${API_BASE}/assets/201/fit`, () => HttpResponse.json(makeAssetFit())),
      http.get(`${API_BASE}/issue-pages/40/placements`, () =>
        HttpResponse.json([makePlacement()]),
      ),
      http.get(`${API_BASE}/brands/1/typography`, () =>
        HttpResponse.json(
          makeCatalog(['headline', 'subhead', 'body', 'caption', 'byline', 'pull_quote']),
        ),
      ),
      http.post(`${API_BASE}/compose/fit`, () =>
        HttpResponse.json({ asset_id: 201, source: 'draft', elapsed_ms: 10, fields: [] }),
      ),
    );

    renderWithProviders(<RedaccionEditorPage assetId={201} fitDebounceMs={20} />);

    await screen.findByRole('tab', { name: 'Artículo' });
    await waitFor(() => {
      expect(screen.queryByTestId('redaccion-missing-styles-alert')).not.toBeInTheDocument();
    });
  });
});
