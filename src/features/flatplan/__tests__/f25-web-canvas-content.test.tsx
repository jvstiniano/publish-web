import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebCanvasEditor } from '@/features/flatplan/components/WebCanvasEditor';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import type {
  AssetDetail,
  CanvasAdRead,
  CanvasRead,
  LinkedAssetRead,
  PageRead,
  PlacementRead,
  ReservationRead,
  StateRead,
} from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import '@/shared/i18n';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

const REV_1 = 'd'.repeat(64);
const RES_ID = '22222222-2222-4222-8222-222222222222';

function createEditorJwt(): string {
  const now = Math.floor(Date.now() / 1000);
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({
      sub: '2',
      username: 'designer',
      adm: false,
      grp: [2],
      iat: now,
      exp: now + 900,
    }),
  );
  return `${header}.${payload}.sig`;
}

function renderWithQueryClient(ui: ReactNode, existingClient?: QueryClient) {
  const queryClient =
    existingClient ??
    new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

  const view = render(
    <MantineProvider
      theme={theme}
      cssVariablesResolver={resolver}
      defaultColorScheme="light"
      env="test"
    >
      <Notifications />
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </MantineProvider>,
  );

  return { ...view, queryClient };
}

const samplePage: PageRead = {
  id: 10,
  issue_id: 101,
  section_id: 21,
  template_id: null,
  layout_asset_id: null,
  state_id: 31,
  page_number: '5',
  page_order: 5,
  is_spread_with_next: false,
  layout_engine: 'web_canvas',
  width: 280,
  height: 390,
  is_color: true,
  web_canvas_state: {},
  preview_storage_key: null,
  output_pdf_storage_key: null,
  metadata: {},
  updated_at: '2026-11-23T10:00:00Z',
};

function makeAsset(id: number, assetType: 'article' | 'image', stateId: number): AssetDetail {
  return {
    id,
    public_uid: `01JASSET0000000000000000${id}`,
    brand_id: 1,
    issue_id: 101,
    section_id: 21,
    asset_type: assetType,
    name: `${assetType}-${id}`,
    slugline: `${assetType}-${id}`,
    state_id: stateId,
    routed_to_user_id: null,
    routed_to_group_id: null,
    major_version: 1,
    minor_version: 2,
    deadline: null,
    deadline_soft: null,
    deadline_manually_changed: false,
    word_count: 100,
    char_count: 600,
    line_count: 20,
    paragraph_count: 4,
    planned_page_range: null,
    placed_page_range: '5',
    storage_key: null,
    file_format: assetType === 'image' ? 'image/jpeg' : null,
    file_size_bytes: assetType === 'image' ? 12000 : 0,
    content_source: null,
    external_document_id: null,
    rating: 0,
    is_closed: false,
    created_by: 2,
    updated_by: 2,
    created_at: '2026-11-23T08:00:00Z',
    updated_at: '2026-11-23T10:00:00Z',
    content_blocks: {},
    plain_content: '',
    metadata: {},
    lock: null,
  };
}

const sampleStates: Array<StateRead> = [
  {
    id: 41,
    brand_id: 1,
    issue_id: null,
    asset_type: 'article',
    name: 'Redacción',
    code: 'ED_Redaccion',
    color: '#2563eb',
    sort_order: 1,
    next_state_id: null,
    is_output_trigger: false,
    create_permanent_version: false,
    remove_intermediate_versions: false,
    auto_send_to_next: false,
    advance_on_first_placement: false,
    relative_deadline_mins: 0,
    created_at: '2026-11-20T00:00:00Z',
  },
  {
    id: 42,
    brand_id: 1,
    issue_id: null,
    asset_type: 'image',
    name: 'En cambio imagen',
    code: 'IM_Cambio',
    color: '#f59e0b',
    sort_order: 2,
    next_state_id: null,
    is_output_trigger: false,
    create_permanent_version: false,
    remove_intermediate_versions: false,
    auto_send_to_next: false,
    advance_on_first_placement: false,
    relative_deadline_mins: 0,
    created_at: '2026-11-20T00:00:00Z',
  },
];

const initialPlacements: Array<PlacementRead> = [
  {
    id: 501,
    issue_page_id: 10,
    placement_type: 'article_frame',
    placed_asset_id: 42,
    ad_booking_id: null,
    layout_asset_id: null,
    element_guid: 'guid-art-42',
    element_name: 'Nota 42',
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
    overset_chars: 45,
    overset_lines: 2,
    gutter_mm: null,
    article_field: null,
    pinned_major_version: null,
    pinned_minor_version: null,
    style_role: null,
    style_variant: null,
    style_overrides: {},
    geometry_snapshot: {},
    updated_at: '2026-11-23T10:00:00Z',
  },
  {
    id: 502,
    issue_page_id: 10,
    placement_type: 'image_frame',
    placed_asset_id: 77,
    ad_booking_id: null,
    layout_asset_id: null,
    element_guid: 'guid-img-77',
    element_name: 'Foto 77',
    frame_id: null,
    frame_order: 1,
    layer_name: null,
    pos_left: 140,
    pos_top: 20,
    width: 120,
    height: 80,
    columns_count: 1,
    content_dx: 0,
    content_dy: 0,
    scale_x: 1,
    scale_y: 1,
    char_capacity: 0,
    overset_height: 0,
    overset_chars: 0,
    overset_lines: 0,
    gutter_mm: null,
    article_field: null,
    pinned_major_version: null,
    pinned_minor_version: null,
    style_role: null,
    style_variant: null,
    style_overrides: {},
    geometry_snapshot: {},
    updated_at: '2026-11-23T10:00:00Z',
  },
  {
    id: 503,
    issue_page_id: 10,
    placement_type: 'ad_slot',
    placed_asset_id: null,
    ad_booking_id: 88,
    layout_asset_id: null,
    element_guid: 'guid-ad-88',
    element_name: 'Aviso 88',
    frame_id: null,
    frame_order: 2,
    layer_name: null,
    pos_left: 10,
    pos_top: 300,
    width: 260,
    height: 70,
    columns_count: 5,
    content_dx: 0,
    content_dy: 0,
    scale_x: 1,
    scale_y: 1,
    char_capacity: 0,
    overset_height: 0,
    overset_chars: 0,
    overset_lines: 0,
    gutter_mm: null,
    article_field: null,
    pinned_major_version: null,
    pinned_minor_version: null,
    style_role: null,
    style_variant: null,
    style_overrides: {},
    geometry_snapshot: {},
    updated_at: '2026-11-23T10:00:00Z',
  },
];

const initialLinkedAssets: Array<LinkedAssetRead> = [
  {
    placement_id: 501,
    asset_id: 42,
    asset_type: 'article',
    major_version: 1,
    minor_version: 2,
    fit: {
      char_capacity: 500,
      overset_chars: 45,
    },
  },
  {
    placement_id: 502,
    asset_id: 77,
    asset_type: 'image',
    major_version: 1,
    minor_version: 0,
    fit: null,
  },
];

const sampleAds: Array<CanvasAdRead> = [
  {
    booking_id: 88,
    artwork_asset_id: 901,
    major_version: 2,
    minor_version: 0,
    file_format: 'application/pdf',
    pos_left: 10,
    pos_top: 300,
    width: 260,
    height: 70,
  },
];

beforeAll(() => {
  configureApiClient(API_BASE);
  server.listen();
});

afterEach(() => {
  server.resetHandlers();
  sessionStore.clearSession();
  resetApiClientForTests();
  vi.restoreAllMocks();
});

afterAll(() => {
  server.close();
});

beforeEach(() => {
  sessionStore.setTokens({
    access_token: createEditorJwt(),
    refresh_token: 'refresh-1',
    token_type: 'bearer',
    expires_in: 900,
  });

  server.use(
    http.get(`${API_BASE}/issue-pages/10/layout/canvas`, () =>
      HttpResponse.json<CanvasRead>({
        page_id: 10,
        width: 280,
        height: 390,
        template_id: null,
        revision: REV_1,
        web_canvas_state: {},
      }),
    ),
    http.put(`${API_BASE}/issue-pages/10/layout/canvas/reservation`, () =>
      HttpResponse.json<ReservationRead>({
        page_id: 10,
        reservation_id: RES_ID,
        expires_at: '2026-11-23T18:00:00Z',
      }),
    ),
    http.delete(
      `${API_BASE}/issue-pages/10/layout/canvas/reservation/:reservationId`,
      () => new HttpResponse(null, { status: 204 }),
    ),
    http.get(`${API_BASE}/brands/1/layout-templates`, () =>
      HttpResponse.json({ items: [], total: 0, limit: 100, offset: 0 }),
    ),
    http.get(`${API_BASE}/brands/1/workflow-states`, () => HttpResponse.json(sampleStates)),
    http.get(`${API_BASE}/issues/101/workflow-states`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/assets/42`, () => HttpResponse.json(makeAsset(42, 'article', 41))),
    http.get(`${API_BASE}/assets/77`, () => HttpResponse.json(makeAsset(77, 'image', 42))),
  );
});

describe('F25 WebCanvas linked assets, placements, adjustment & approved ads', () => {
  it('renders linked assets with overset, IM_Cambio read-only visibility, and read-only approved ads', async () => {
    server.use(
      http.get(`${API_BASE}/issue-pages/10/placements`, () => HttpResponse.json(initialPlacements)),
      http.get(`${API_BASE}/issue-pages/10/layout/canvas/linked-assets`, () =>
        HttpResponse.json(initialLinkedAssets),
      ),
      http.get(`${API_BASE}/issue-pages/10/layout/canvas/ads`, () => HttpResponse.json(sampleAds)),
    );

    renderWithQueryClient(
      <WebCanvasEditor pageId={10} issueId={101} brandId={1} page={samplePage} />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('linked-asset-row-501')).toBeInTheDocument();
      expect(screen.getByTestId('linked-asset-readonly-77')).toBeInTheDocument();
    });
    expect(screen.getAllByText(/Desborde:\s*\+?45/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId('canvas-ad-row-88')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-ad-box-88')).toBeInTheDocument();

    // Selecting IM_Cambio frame opens inspector in read-only mode
    fireEvent.click(screen.getByTestId('canvas-frame-502'));
    await waitFor(() => {
      expect(screen.getByTestId('inspector-change-readonly')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Actualizar caja' })).toBeDisabled();

    // Selecting ad_slot frame keeps inspector strictly read-only
    fireEvent.click(screen.getByTestId('canvas-frame-503'));
    await waitFor(() => {
      expect(screen.getByTestId('inspector-ad-readonly')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Actualizar caja' })).toBeDisabled();
  });

  it('places an image asset (invalidating asset & list queries) and surfaces 409 asset_locked errors', async () => {
    let placements = [...initialPlacements];
    let linked = [...initialLinkedAssets];
    const placedBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.get(`${API_BASE}/issue-pages/10/placements`, () => HttpResponse.json(placements)),
      http.get(`${API_BASE}/issue-pages/10/layout/canvas/linked-assets`, () =>
        HttpResponse.json(linked),
      ),
      http.get(`${API_BASE}/issue-pages/10/layout/canvas/ads`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/assets/99`, () => HttpResponse.json(makeAsset(99, 'image', 41))),
      http.post(`${API_BASE}/issue-pages/10/layout/canvas/placements`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        placedBodies.push(body);
        if (body.asset_id === 88) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Conflict',
              status: 409,
              instance: '/issue-pages/10/layout/canvas/placements',
              code: 'asset_locked',
              detail: 'Image is locked by another user.',
            },
            { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
          );
        }
        const created: PlacementRead = {
          id: 601,
          issue_page_id: 10,
          placement_type: 'image_frame',
          placed_asset_id: Number(body.asset_id),
          ad_booking_id: null,
          layout_asset_id: null,
          element_guid: String(body.element_guid),
          element_name: null,
          frame_id: null,
          frame_order: Number(body.frame_order ?? 0),
          layer_name: null,
          pos_left: Number(body.pos_left ?? 0),
          pos_top: Number(body.pos_top ?? 0),
          width: Number(body.width ?? 80),
          height: Number(body.height ?? 60),
          columns_count: Number(body.columns_count ?? 1),
          content_dx: 0,
          content_dy: 0,
          scale_x: 1,
          scale_y: 1,
          char_capacity: 0,
          overset_height: 0,
          overset_chars: 0,
          overset_lines: 0,
          gutter_mm: null,
          article_field: null,
          pinned_major_version: null,
          pinned_minor_version: null,
          style_role: null,
          style_variant: null,
          style_overrides: {},
          geometry_snapshot: {},
          updated_at: '2026-11-23T10:15:00Z',
        };
        placements = [...placements, created];
        linked = [
          ...linked,
          {
            placement_id: 601,
            asset_id: Number(body.asset_id),
            asset_type: 'image',
            major_version: 1,
            minor_version: 0,
            fit: null,
          },
        ];
        return HttpResponse.json(created, { status: 201 });
      }),
    );

    const { queryClient } = renderWithQueryClient(
      <WebCanvasEditor pageId={10} issueId={101} brandId={1} page={samplePage} />,
    );
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    await waitFor(() => {
      expect(screen.getByTestId('web-canvas-reservation-active')).toBeInTheDocument();
    });

    const assetIdInput = screen.getByLabelText('ID de activo (artículo o imagen)');
    fireEvent.change(assetIdInput, { target: { value: '88' } });
    fireEvent.click(screen.getByRole('button', { name: 'Colocar en lienzo' }));

    await waitFor(() => {
      expect(screen.getByText(/Image is locked by another user\./)).toBeInTheDocument();
    });

    fireEvent.change(assetIdInput, { target: { value: '99' } });
    fireEvent.click(screen.getByRole('button', { name: 'Colocar en lienzo' }));

    await waitFor(() => {
      expect(screen.getByTestId('linked-asset-row-601')).toBeInTheDocument();
    });
    expect(placedBodies[1]).toMatchObject({
      revision: REV_1,
      reservation_id: RES_ID,
      asset_id: 99,
    });
    expect(invalidateSpy).toHaveBeenCalled();
  });

  it('adjusts an editorial frame via PATCH /canvas/placements/{id} sending revision, reservation_id, and updated_at', async () => {
    let patchedBody: Record<string, unknown> | null = null;
    let currentPlacements = [...initialPlacements];

    server.use(
      http.get(`${API_BASE}/issue-pages/10/placements`, () => HttpResponse.json(currentPlacements)),
      http.get(`${API_BASE}/issue-pages/10/layout/canvas/linked-assets`, () =>
        HttpResponse.json(initialLinkedAssets),
      ),
      http.get(`${API_BASE}/issue-pages/10/layout/canvas/ads`, () => HttpResponse.json([])),
      http.patch(
        `${API_BASE}/issue-pages/10/layout/canvas/placements/501`,
        async ({ request }) => {
          patchedBody = (await request.json()) as Record<string, unknown>;
          const updated: PlacementRead = {
            ...initialPlacements[0],
            width: Number(patchedBody.width ?? 140),
            content_dx: Number(patchedBody.content_dx ?? 5),
            updated_at: '2026-11-23T10:20:00Z',
          };
          currentPlacements = [updated, ...initialPlacements.slice(1)];
          return HttpResponse.json(updated);
        },
      ),
    );

    renderWithQueryClient(
      <WebCanvasEditor pageId={10} issueId={101} brandId={1} page={samplePage} />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('web-canvas-reservation-active')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('canvas-frame-501'));
    await waitFor(() => {
      expect(screen.getByTestId('web-canvas-frame-inspector')).toBeInTheDocument();
    });

    const widthInput = screen.getByLabelText('Editar ancho (mm)');
    fireEvent.change(widthInput, { target: { value: '140' } });

    const dxInput = screen.getByLabelText('Desplaz. contenido X');
    fireEvent.change(dxInput, { target: { value: '5' } });

    fireEvent.click(screen.getByRole('button', { name: 'Actualizar caja' }));

    await waitFor(() => {
      expect(patchedBody).toMatchObject({
        revision: REV_1,
        reservation_id: RES_ID,
        updated_at: '2026-11-23T10:00:00Z',
        width: 140,
        content_dx: 5,
      });
    });
  });
});
