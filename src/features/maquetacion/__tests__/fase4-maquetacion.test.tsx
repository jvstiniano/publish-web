import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MaquetacionPage } from '@/features/maquetacion/pages/MaquetacionPage';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import { emitLiveEvent } from '@/shared/api/liveEvents';
import type {
  CanvasFrame,
  CanvasRead,
  PageDocumentRead,
  ReservationRead,
  StateRead,
  StyleRead,
} from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import '@/shared/i18n';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

const REV_1 = 'a'.repeat(64);
const RES_ID = '55555555-5555-4555-8555-555555555555';

function makeJwt(): string {
  const now = Math.floor(Date.now() / 1000);
  const h = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const p = btoa(
    JSON.stringify({
      sub: '7',
      username: 'diagramador',
      adm: true,
      grp: [],
      iat: now,
      exp: now + 900,
    }),
  );
  return `${h}.${p}.sig`;
}

function renderWithProviders(ui: ReactNode) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MantineProvider theme={theme} cssVariablesResolver={resolver}>
      <Notifications />
      <QueryClientProvider client={qc}>{ui}</QueryClientProvider>
    </MantineProvider>,
  );
}

function makeStyle(id: number, role: string, variant = 'default'): StyleRead {
  return {
    id,
    brand_id: 1,
    role,
    variant,
    source_name: null,
    font_id: 1,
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
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
  };
}

function makeState(overrides: Partial<StateRead> & Pick<StateRead, 'id' | 'name' | 'asset_type'>): StateRead {
  return {
    brand_id: 1,
    issue_id: 10,
    code: null,
    color: '#228be6',
    sort_order: overrides.id,
    next_state_id: null,
    is_output_trigger: false,
    create_permanent_version: false,
    remove_intermediate_versions: false,
    auto_send_to_next: false,
    advance_on_first_placement: false,
    relative_deadline_mins: 0,
    created_at: '2026-12-01T10:00:00Z',
    ...overrides,
  };
}

const activeReservation: ReservationRead = {
  page_id: 42,
  reservation_id: RES_ID,
  expires_at: '2026-12-03T18:30:00Z',
};

function makeBox(id: string, left = 20, top = 30, width = 80, height = 50, elementLabel?: string): CanvasFrame {
  return {
    id,
    type: 'box',
    left,
    top,
    width,
    height,
    z: 1,
    excludes_text: false,
    properties: elementLabel ? { element_label: elementLabel } : {},
  };
}

function makeDoc(overrides: Partial<PageDocumentRead> = {}): PageDocumentRead {
  return {
    page_id: 42,
    page_number: '6',
    page_order: 6,
    width: 280,
    height: 380,
    template_id: null,
    revision: REV_1,
    schema_version: 1,
    frames: [],
    exclusions: [],
    chains: [],
    editor: {},
    placements: [],
    z_order: [],
    problems: [],
    ...overrides,
  };
}

function registerBaseHandlers(doc: PageDocumentRead) {
  const sampleCanvas: CanvasRead = {
    page_id: 42,
    width: 280,
    height: 380,
    template_id: null,
    revision: doc.revision,
    web_canvas_state: {
      schema_version: 1,
      frames: doc.frames,
      exclusions: doc.exclusions,
      chains: doc.chains,
      slots: [],
      editor: {},
    },
  };

  server.use(
    http.get(`${API_BASE}/brands/1`, () =>
      HttpResponse.json({
        id: 1,
        name: 'La República',
        code: 'LR',
        grid_config: {
          columns: 6,
          gutter_mm: 4,
          margin_top_mm: 18,
          margin_bottom_mm: 18,
          margin_left_mm: 14,
          margin_right_mm: 14,
        },
        created_at: '2026-12-01T10:00:00Z',
      }),
    ),
    http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/colors`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
      HttpResponse.json({
        permissions: ['read', 'edit_geometry', 'change_state_forward', 'change_state_backward'],
      }),
    ),
    http.get(`${API_BASE}/issues/10`, () =>
      HttpResponse.json({
        id: 10,
        channel_id: 1,
        brand_id: 1,
        name: 'Edición Lima',
        issue_date: '2026-11-22',
        publication_date: '2026-11-22',
        is_current: true,
        reading_order_reversed: false,
        created_at: '2026-12-01T10:00:00Z',
      }),
    ),
    http.get(`${API_BASE}/issues/10/flatplan/pages/42`, () =>
      HttpResponse.json({
        id: 42,
        issue_id: 10,
        section_id: 3,
        template_id: null,
        layout_asset_id: null,
        state_id: 1,
        page_number: doc.page_number,
        page_order: doc.page_order,
        is_spread_with_next: false,
        layout_engine: 'web_canvas',
        width: 280,
        height: 380,
        is_color: true,
        web_canvas_state: {},
        preview_storage_key: null,
        output_pdf_storage_key: null,
        metadata: {},
      }),
    ),
    http.get(`${API_BASE}/issues/10/workflow-states`, () =>
      HttpResponse.json([
        makeState({ id: 1, name: 'En diseño', asset_type: 'layout', sort_order: 1 }),
        makeState({ id: 10, name: 'En caja', asset_type: 'article', sort_order: 1 }),
        makeState({ id: 11, name: 'Lista', asset_type: 'image', advance_on_first_placement: true }),
      ]),
    ),
    http.get(`${API_BASE}/issues/10/sections`, () =>
      HttpResponse.json([
        {
          id: 3,
          brand_id: 1,
          issue_id: 10,
          name: 'Política',
          code: 'POL',
          color: '#d92d20',
          created_at: '2026-12-01T10:00:00Z',
        },
      ]),
    ),
    http.get(`${API_BASE}/workflow-states/1/transitions`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/paragraph-styles`, () =>
      HttpResponse.json([
        makeStyle(1, 'headline'),
        makeStyle(2, 'subhead'),
        makeStyle(3, 'body'),
        makeStyle(4, 'caption'),
        makeStyle(5, 'byline'),
        makeStyle(6, 'pull_quote'),
      ]),
    ),
    http.get(`${API_BASE}/issue-pages/42/layout/canvas`, () => HttpResponse.json(sampleCanvas)),
    http.get(`${API_BASE}/issue-pages/42/layout/document`, () => HttpResponse.json(doc)),
    http.get(`${API_BASE}/issue-pages/42/layout/canvas/ads`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/issue-pages/42/layout/canvas/linked-assets`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/issue-pages/42/print-outputs`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/annotations`, () => HttpResponse.json({ items: [], total: 0 })),
    http.put(`${API_BASE}/issue-pages/42/layout/canvas/reservation`, () =>
      HttpResponse.json(activeReservation),
    ),
    http.delete(`${API_BASE}/issue-pages/42/layout/canvas/reservation/:resId`, () =>
      new HttpResponse(null, { status: 204 }),
    ),
    http.get(`${API_BASE}/issue-pages/42/layout/content`, () =>
      HttpResponse.json({
        page_id: 42,
        dossiers: { items: [], total: 0, limit: 50, offset: 0 },
        approved_ads: [],
      }),
    ),
    http.get(`${API_BASE}/assets`, () =>
      HttpResponse.json({
        items: [
          {
            id: 8,
            name: 'Nota de política',
            asset_type: 'article',
            state_id: 10,
          },
          {
            id: 15,
            name: 'indira-image.jpg',
            asset_type: 'image',
            state_id: 11,
          },
        ],
        total: 2,
        limit: 50,
        offset: 0,
      }),
    ),
    http.get(`${API_BASE}/assets/:assetId`, ({ params }) =>
      HttpResponse.json({
        id: Number(params.assetId),
        name: Number(params.assetId) === 15 ? 'indira-image.jpg' : 'Nota de política',
        asset_type: Number(params.assetId) === 15 ? 'image' : 'article',
        state_id: 10,
      }),
    ),
    http.get(`${API_BASE}/assets/:assetId/renditions`, () => HttpResponse.json([])),
    http.post(`${API_BASE}/compose/preview`, () => new HttpResponse(null, { status: 204 })),
    http.post(`${API_BASE}/compose/fit`, () =>
      HttpResponse.json({
        asset_id: 8,
        source: 'saved',
        elapsed_ms: 8,
        fields: [],
      }),
    ),
  );
}

beforeAll(() => {
  server.listen();
  configureApiClient(API_BASE);
});

afterEach(() => {
  server.resetHandlers();
  sessionStore.clearSession();
  resetApiClientForTests();
});

afterAll(() => server.close());

beforeEach(() => {
  sessionStore.setTokens({
    access_token: makeJwt(),
    refresh_token: 'refresh-tok',
    token_type: 'bearer',
    expires_in: 900,
  });
});

describe('Fase 4 — T1: Rotulado de marcos (4.1), Fotos pendientes (4.4) y Campo editable (4.9)', () => {
  it('4.1: assigns element_label in Inspector, persists to canvas, and renders chip on canvas', async () => {
    const box = makeBox('box-1');
    let currentDoc = makeDoc({ frames: [box] });
    let savedElementLabel: unknown = null;

    registerBaseHandlers(currentDoc);
    server.use(
      http.get(`${API_BASE}/issue-pages/42/layout/document`, () => HttpResponse.json(currentDoc)),
      http.get(`${API_BASE}/issue-pages/42/layout/canvas`, () =>
        HttpResponse.json({
          page_id: 42,
          width: 280,
          height: 380,
          template_id: null,
          revision: currentDoc.revision,
          web_canvas_state: {
            schema_version: 1,
            frames: currentDoc.frames,
            exclusions: [],
            chains: [],
            slots: [],
            editor: {},
          },
        }),
      ),
      http.put(`${API_BASE}/issue-pages/42/layout/canvas`, async ({ request }) => {
        const body = (await request.json()) as {
          web_canvas_state: { frames: CanvasFrame[] };
        };
        const updatedFrame = body.web_canvas_state.frames[0];
        savedElementLabel = (updatedFrame?.properties as Record<string, unknown> | undefined)?.element_label;
        currentDoc = makeDoc({
          revision: 'b'.repeat(64),
          frames: body.web_canvas_state.frames,
        });
        return HttpResponse.json({
          page_id: 42,
          width: 280,
          height: 380,
          template_id: null,
          revision: currentDoc.revision,
          web_canvas_state: body.web_canvas_state,
        });
      }),
    );

    const first = renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} draftDebounceMs={10} />,
    );

    await waitFor(() => expect(screen.getByTestId('mq-frame-box-1')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('mq-reserve-btn'));
    await waitFor(() => expect(screen.getByTestId('mq-release-btn')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('mq-frame-box-1'));
    const labelSelect = await screen.findByTestId('mq-frame-element-label');
    fireEvent.click(labelSelect);
    const titleOptions = await screen.findAllByText('Título');
    fireEvent.click(titleOptions[titleOptions.length - 1]);

    await waitFor(() => expect(savedElementLabel).toBe('headline'));
    expect(screen.getByTestId('mq-frame-label-box-1')).toHaveTextContent('Título');

    first.unmount();

    // Reload page and confirm role persists in canvas & Inspector
    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} draftDebounceMs={10} />,
    );
    await waitFor(() => expect(screen.getByTestId('mq-frame-label-box-1')).toHaveTextContent('Título'));
    fireEvent.click(screen.getByTestId('mq-frame-box-1'));
    const persistedSelect = (await screen.findByTestId('mq-frame-element-label')) as HTMLInputElement;
    expect(persistedSelect.value).toBe('Título');
  });

  it('4.4: shows X SVG + "Foto pendiente" and Preflight warning, clearing on image drop', async () => {
    const imgBox = makeBox('box-img', 30, 40, 90, 70, 'image');
    let currentDoc = makeDoc({ frames: [imgBox] });

    registerBaseHandlers(currentDoc);
    server.use(
      http.get(`${API_BASE}/issue-pages/42/layout/document`, () => HttpResponse.json(currentDoc)),
      http.get(`${API_BASE}/issue-pages/42/layout/canvas`, () =>
        HttpResponse.json({
          page_id: 42,
          width: 280,
          height: 380,
          template_id: null,
          revision: currentDoc.revision,
          web_canvas_state: {
            schema_version: 1,
            frames: currentDoc.frames,
            exclusions: [],
            chains: [],
            slots: [],
            editor: {},
          },
        }),
      ),
      http.post(`${API_BASE}/issue-pages/42/layout/canvas/placements`, async () => {
        currentDoc = makeDoc({
          revision: 'b'.repeat(64),
          frames: currentDoc.frames,
          placements: [
            {
              id: 801,
              issue_page_id: 42,
              layout_asset_id: null,
              placed_asset_id: 15,
              ad_booking_id: null,
              placement_type: 'image_frame',
              element_guid: 'g-801',
              element_name: 'indira-image.jpg',
              frame_id: null,
              frame_order: 1,
              layer_name: null,
              pos_left: 30,
              pos_top: 40,
              width: 90,
              height: 70,
              columns_count: 1,
              content_dx: 0,
              content_dy: 0,
              scale_x: 1,
              scale_y: 1,
              char_capacity: 0,
              overset_height: 0,
              overset_chars: 0,
              overset_lines: 0,
              gutter_mm: 0,
              article_field: null,
              pinned_major_version: null,
              pinned_minor_version: null,
              style_role: null,
              style_variant: null,
              style_overrides: {},
              geometry_snapshot: {},
              updated_at: '2026-12-07T10:00:00Z',
              content_version: null,
            },
          ],
        });
        return HttpResponse.json({ id: 801, placement_id: 801 }, { status: 201 });
      }),
      http.put(`${API_BASE}/issue-pages/42/layout/canvas`, async ({ request }) => {
        const body = (await request.json()) as {
          web_canvas_state: { frames: CanvasFrame[] };
        };
        currentDoc = makeDoc({
          ...currentDoc,
          revision: 'c'.repeat(64),
          frames: body.web_canvas_state.frames,
        });
        return HttpResponse.json({
          page_id: 42,
          width: 280,
          height: 380,
          template_id: null,
          revision: currentDoc.revision,
          web_canvas_state: body.web_canvas_state,
        });
      }),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} draftDebounceMs={10} />,
    );

    const frameEl = await screen.findByTestId('mq-frame-box-img');
    expect(screen.getByTestId('mq-frame-planned-image-box-img')).toHaveTextContent('Foto pendiente');
    const svgEl = frameEl.querySelector('svg');
    expect(svgEl).toHaveAttribute('aria-hidden', 'true');
    expect(svgEl?.querySelectorAll('line').length).toBe(2);

    // Open Preflight and verify warning selects frame
    fireEvent.click(screen.getByRole('tab', { name: /Comprobación/i }));
    const warningBtn = await screen.findByTestId('mq-preflight-planned-image-box-img');
    expect(warningBtn.tagName).toBe('BUTTON');
    expect(warningBtn).toHaveTextContent('Foto pendiente sin asignar');
    fireEvent.click(warningBtn);
    await waitFor(() => expect(frameEl.className).toContain('mq-item--selected'));

    // Reserve page and drop image onto the planned box
    fireEvent.click(screen.getByTestId('mq-reserve-btn'));
    await waitFor(() => expect(screen.getByTestId('mq-release-btn')).toBeInTheDocument());

    fireEvent.drop(frameEl, {
      dataTransfer: {
        getData: (key: string) => {
          if (key === 'application/x-mypublish-asset-id') return '15';
          if (key === 'application/x-mypublish-asset-type') return 'image';
          return '';
        },
      },
    });

    await waitFor(() =>
      expect(screen.queryByTestId('mq-preflight-planned-image-box-img')).not.toBeInTheDocument(),
    );
    expect(screen.getByTestId('mq-placement-801')).toBeInTheDocument();
  });

  it('4.9: changes article_field in Inspector, sends PATCH with article_field, and recomposes preview', async () => {
    let placementField = 'body';
    let placementStyleRole: string | null = 'body';
    const patchBodies: Array<Record<string, unknown>> = [];
    let composeCountAfterPatch = 0;
    let patched = false;

    const docWithArticle = makeDoc({
      placements: [
        {
          id: 701,
          issue_page_id: 42,
          layout_asset_id: null,
          placed_asset_id: 8,
          ad_booking_id: null,
          placement_type: 'article_frame',
          element_guid: 'g-701',
          element_name: 'Nota de política',
          frame_id: null,
          frame_order: 1,
          layer_name: null,
          pos_left: 20,
          pos_top: 40,
          width: 100,
          height: 60,
          columns_count: 2,
          content_dx: 0,
          content_dy: 0,
          scale_x: 1,
          scale_y: 1,
          char_capacity: 500,
          overset_height: 0,
          overset_chars: 0,
          overset_lines: 0,
          gutter_mm: 4,
          article_field: placementField,
          pinned_major_version: null,
          pinned_minor_version: null,
          style_role: placementStyleRole,
          style_variant: null,
          style_overrides: {},
          geometry_snapshot: {},
          updated_at: '2026-12-01T10:00:00Z',
          content_version: null,
        },
      ],
    });

    registerBaseHandlers(docWithArticle);
    server.use(
      http.get(`${API_BASE}/issue-pages/42/layout/document`, () =>
        HttpResponse.json({
          ...docWithArticle,
          placements: [
            {
              ...docWithArticle.placements[0],
              article_field: placementField,
              style_role: placementStyleRole,
            },
          ],
        }),
      ),
      http.patch(`${API_BASE}/issue-pages/42/layout/canvas/placements/701`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        patchBodies.push(body);
        if (typeof body.article_field === 'string') placementField = body.article_field;
        if ('style_role' in body) placementStyleRole = (body.style_role as string | null) ?? null;
        patched = true;
        return HttpResponse.json({
          ...docWithArticle.placements[0],
          article_field: placementField,
          style_role: placementStyleRole,
        });
      }),
      http.post(`${API_BASE}/compose/preview`, async () => {
        if (patched) composeCountAfterPatch += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} draftDebounceMs={10} />,
    );

    const placementEl = await screen.findByTestId('mq-placement-701');
    fireEvent.click(screen.getByTestId('mq-reserve-btn'));
    await waitFor(() => expect(screen.getByTestId('mq-release-btn')).toBeInTheDocument());

    fireEvent.click(placementEl);
    const fieldSelect = await screen.findByTestId('mq-placement-field-select');
    fireEvent.click(fieldSelect);
    const bajadaOptions = await screen.findAllByText('Bajada');
    fireEvent.click(bajadaOptions[bajadaOptions.length - 1]);

    await waitFor(() =>
      expect(patchBodies).toContainEqual(
        expect.objectContaining({
          article_field: 'standfirst',
          style_role: 'subhead',
        }),
      ),
    );
    await waitFor(() => expect(composeCountAfterPatch).toBeGreaterThanOrEqual(1));
    expect(screen.getByTestId('mq-placement-article-field')).toHaveTextContent('Bajada');
  });
});

describe('Fase 4 — T2: Crear artículo desde cajas (4.2) y Colocar artículo existente en cajas (4.3)', () => {
  it('4.2: creates 1 article with per-box fields, excludes image boxes, and chains only matching fields', async () => {
    const boxH = makeBox('box-h', 14, 20, 120, 25, 'headline');
    const boxS = makeBox('box-s', 14, 50, 120, 20, 'standfirst');
    const boxB1 = makeBox('box-b1', 14, 75, 58, 120, 'body');
    const boxB2 = makeBox('box-b2', 76, 75, 58, 120, 'body');
    const boxImg = makeBox('box-img', 140, 20, 100, 80, 'image');

    let currentDoc = makeDoc({ frames: [boxH, boxS, boxB1, boxB2, boxImg] });
    const placedBodies: Array<Record<string, unknown>> = [];
    const savedStates: Array<{ frames: CanvasFrame[]; chains: number[][] }> = [];
    let createAssetCalls = 0;
    let nextPlacementId = 900;

    registerBaseHandlers(currentDoc);
    server.use(
      http.get(`${API_BASE}/issue-pages/42/layout/document`, () => HttpResponse.json(currentDoc)),
      http.get(`${API_BASE}/issue-pages/42/layout/canvas`, () =>
        HttpResponse.json({
          page_id: 42,
          width: 280,
          height: 380,
          template_id: null,
          revision: currentDoc.revision,
          web_canvas_state: {
            schema_version: 1,
            frames: currentDoc.frames,
            exclusions: [],
            chains: currentDoc.chains,
            slots: [],
            editor: {},
          },
        }),
      ),
      http.post(`${API_BASE}/assets`, async ({ request }) => {
        createAssetCalls += 1;
        const body = (await request.json()) as { name: string };
        return HttpResponse.json({ id: 501, name: body.name, asset_type: 'article' }, { status: 201 });
      }),
      http.post(`${API_BASE}/issue-pages/42/layout/canvas/placements`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        placedBodies.push(body);
        nextPlacementId += 1;
        const id = nextPlacementId;
        currentDoc = makeDoc({
          ...currentDoc,
          revision: `r-${id}`.padEnd(64, '0'),
          placements: [
            ...currentDoc.placements,
            {
              id,
              issue_page_id: 42,
              layout_asset_id: null,
              placed_asset_id: Number(body.asset_id),
              ad_booking_id: null,
              placement_type: 'article_frame',
              element_guid: String(body.element_guid ?? `g-${id}`),
              element_name: 'Nota desde cajas',
              frame_id: null,
              frame_order: currentDoc.placements.length + 1,
              layer_name: null,
              pos_left: Number(body.pos_left),
              pos_top: Number(body.pos_top),
              width: Number(body.width),
              height: Number(body.height),
              columns_count: 1,
              content_dx: 0,
              content_dy: 0,
              scale_x: 1,
              scale_y: 1,
              char_capacity: 400,
              overset_height: 0,
              overset_chars: 0,
              overset_lines: 0,
              gutter_mm: 4,
              article_field: (body.article_field as string | null) ?? 'body',
              pinned_major_version: null,
              pinned_minor_version: null,
              style_role: (body.style_role as string | null) ?? null,
              style_variant: null,
              style_overrides: {},
              geometry_snapshot: {},
              updated_at: '2026-12-07T10:00:00Z',
              content_version: null,
            },
          ],
        });
        return HttpResponse.json({ id, placement_id: id }, { status: 201 });
      }),
      http.put(`${API_BASE}/issue-pages/42/layout/canvas`, async ({ request }) => {
        const body = (await request.json()) as {
          web_canvas_state: { frames: CanvasFrame[]; chains: number[][] };
        };
        savedStates.push(body.web_canvas_state);
        currentDoc = makeDoc({
          ...currentDoc,
          revision: 'f'.repeat(64),
          frames: body.web_canvas_state.frames,
          chains: body.web_canvas_state.chains,
        });
        return HttpResponse.json({
          page_id: 42,
          width: 280,
          height: 380,
          template_id: null,
          revision: currentDoc.revision,
          web_canvas_state: body.web_canvas_state,
        });
      }),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} draftDebounceMs={10} />,
    );

    await waitFor(() => expect(screen.getByTestId('mq-frame-box-h')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('mq-reserve-btn'));
    await waitFor(() => expect(screen.getByTestId('mq-release-btn')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('mq-frame-box-h'));
    fireEvent.click(screen.getByTestId('mq-frame-box-s'), { shiftKey: true });
    fireEvent.click(screen.getByTestId('mq-frame-box-b1'), { shiftKey: true });
    fireEvent.click(screen.getByTestId('mq-frame-box-b2'), { shiftKey: true });
    fireEvent.click(screen.getByTestId('mq-frame-box-img'), { shiftKey: true });

    const createBtn = await screen.findByTestId('mq-create-article-from-boxes-btn');
    fireEvent.click(createBtn);

    const exclusionAlert = await screen.findByTestId('mq-create-article-image-excluded');
    expect(exclusionAlert).toHaveTextContent(
      'Las cajas marcadas como Foto se excluyen de la creación de artículo',
    );
    expect((screen.getByTestId('mq-box-field-select-box-h') as HTMLInputElement).value).toBe('Título');
    expect((screen.getByTestId('mq-box-field-select-box-s') as HTMLInputElement).value).toBe('Bajada');
    expect((screen.getByTestId('mq-box-field-select-box-b1') as HTMLInputElement).value).toBe('Cuerpo');

    fireEvent.change(screen.getByTestId('mq-create-article-title'), {
      target: { value: 'Nota multi-caja' },
    });
    fireEvent.click(screen.getByTestId('mq-create-article-submit'));

    await waitFor(() => expect(savedStates.length).toBeGreaterThan(0));
    expect(createAssetCalls).toBe(1);
    expect(placedBodies).toHaveLength(4);
    expect(placedBodies.map((b) => b.article_field)).toEqual([
      'headline',
      'standfirst',
      'body',
      'body',
    ]);
    expect(placedBodies.map((b) => b.style_role)).toEqual([
      'headline',
      'subhead',
      'body',
      'body',
    ]);

    const finalState = savedStates[savedStates.length - 1];
    expect(finalState.chains).toEqual([[903, 904]]);
    expect(finalState.frames.map((f) => f.id)).toEqual(['box-img']);
  });

  it('4.3: places an existing article via modal and via drop/content panel respecting box role', async () => {
    const boxH = makeBox('box-h', 14, 20, 120, 25, 'headline');
    const boxB1 = makeBox('box-b1', 14, 55, 58, 120, 'body');
    const boxB2 = makeBox('box-b2', 76, 55, 58, 120, 'body');
    const boxKicker = makeBox('box-k', 14, 5, 60, 12, 'kicker');
    const boxByline = makeBox('box-by', 80, 5, 50, 12, 'byline');
    const boxImg = makeBox('box-img', 150, 20, 80, 60, 'image');

    let currentDoc = makeDoc({ frames: [boxH, boxB1, boxB2, boxKicker, boxByline, boxImg] });
    const placedBodies: Array<Record<string, unknown>> = [];
    const savedStates: Array<{ frames: CanvasFrame[]; chains: number[][] }> = [];
    let createAssetCalls = 0;
    let nextPlacementId = 950;

    registerBaseHandlers(currentDoc);
    server.use(
      http.get(`${API_BASE}/issue-pages/42/layout/document`, () => HttpResponse.json(currentDoc)),
      http.get(`${API_BASE}/issue-pages/42/layout/canvas`, () =>
        HttpResponse.json({
          page_id: 42,
          width: 280,
          height: 380,
          template_id: null,
          revision: currentDoc.revision,
          web_canvas_state: {
            schema_version: 1,
            frames: currentDoc.frames,
            exclusions: [],
            chains: currentDoc.chains,
            slots: [],
            editor: {},
          },
        }),
      ),
      http.post(`${API_BASE}/assets`, () => {
        createAssetCalls += 1;
        return HttpResponse.json({ id: 999 }, { status: 201 });
      }),
      http.post(`${API_BASE}/issue-pages/42/layout/canvas/placements`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        placedBodies.push(body);
        nextPlacementId += 1;
        const id = nextPlacementId;
        return HttpResponse.json({ id, placement_id: id }, { status: 201 });
      }),
      http.put(`${API_BASE}/issue-pages/42/layout/canvas`, async ({ request }) => {
        const body = (await request.json()) as {
          web_canvas_state: { frames: CanvasFrame[]; chains: number[][] };
        };
        savedStates.push(body.web_canvas_state);
        currentDoc = makeDoc({
          ...currentDoc,
          revision: `e-${savedStates.length}`.padEnd(64, '0'),
          frames: body.web_canvas_state.frames,
          chains: body.web_canvas_state.chains,
        });
        return HttpResponse.json({
          page_id: 42,
          width: 280,
          height: 380,
          template_id: null,
          revision: currentDoc.revision,
          web_canvas_state: body.web_canvas_state,
        });
      }),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} draftDebounceMs={10} />,
    );

    await waitFor(() => expect(screen.getByTestId('mq-frame-box-h')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('mq-reserve-btn'));
    await waitFor(() => expect(screen.getByTestId('mq-release-btn')).toBeInTheDocument());

    // 1. Place existing article into 3 selected boxes via modal
    fireEvent.click(screen.getByTestId('mq-frame-box-h'));
    fireEvent.click(screen.getByTestId('mq-frame-box-b1'), { shiftKey: true });
    fireEvent.click(screen.getByTestId('mq-frame-box-b2'), { shiftKey: true });
    fireEvent.click(await screen.findByTestId('mq-create-article-from-boxes-btn'));

    fireEvent.click(await screen.findByText('Artículo existente'));
    const existingSelect = await screen.findByTestId('mq-existing-article-select');
    fireEvent.click(existingSelect);
    const articleOptions = await screen.findAllByText('Nota de política');
    fireEvent.click(articleOptions[articleOptions.length - 1]);

    fireEvent.click(screen.getByTestId('mq-create-article-submit'));

    await waitFor(() => expect(savedStates.length).toBeGreaterThanOrEqual(1));
    expect(createAssetCalls).toBe(0);
    expect(placedBodies.slice(0, 3).map((b) => b.asset_id)).toEqual([8, 8, 8]);
    expect(placedBodies.slice(0, 3).map((b) => b.article_field)).toEqual(['headline', 'body', 'body']);
    expect(savedStates[0].chains).toEqual([[952, 953]]);

    // 2. Drop an article onto box-k (kicker)
    const kickerEl = screen.getByTestId('mq-frame-box-k');
    fireEvent.drop(kickerEl, {
      dataTransfer: {
        getData: (key: string) => {
          if (key === 'application/x-mypublish-asset-id') return '8';
          if (key === 'application/x-mypublish-asset-type') return 'article';
          return '';
        },
      },
    });
    await waitFor(() => expect(placedBodies.length).toBe(4));
    expect(placedBodies[3].article_field).toBe('kicker');

    // 3. Content panel: selecting box-by (byline) offers "Colocar en recuadro", while box-img (image) does not
    fireEvent.click(screen.getByTestId('mq-frame-box-by'));
    fireEvent.click(screen.getByRole('tab', { name: 'Contenido' }));
    const bylinePlaceBtn = await screen.findByTestId('mq-place-asset-8');
    expect(bylinePlaceBtn).toHaveTextContent('Colocar en recuadro');
    fireEvent.click(bylinePlaceBtn);
    await waitFor(() => expect(placedBodies.length).toBe(5));
    expect(placedBodies[4].article_field).toBe('byline');

    fireEvent.click(screen.getByTestId('mq-frame-box-img'));
    const articlePlaceBtn = await screen.findByTestId('mq-place-asset-8');
    expect(articlePlaceBtn).not.toHaveTextContent('Colocar en recuadro');
  });
});

describe('Fase 4 — T3: Panel Elementos enriquecido (4.5) y Notas adhesivas (4.6)', () => {
  it('4.5: shows resolved asset name, article_field, live lock, and SSE content_changed refresh action', async () => {
    const doc = makeDoc({
      placements: [
        {
          id: 701,
          issue_page_id: 42,
          layout_asset_id: null,
          placed_asset_id: 8,
          ad_booking_id: null,
          placement_type: 'article_frame',
          element_guid: 'g-701',
          element_name: null,
          frame_id: null,
          frame_order: 1,
          layer_name: null,
          pos_left: 20,
          pos_top: 40,
          width: 100,
          height: 60,
          columns_count: 2,
          content_dx: 0,
          content_dy: 0,
          scale_x: 1,
          scale_y: 1,
          char_capacity: 500,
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
          updated_at: '2026-12-01T10:00:00Z',
          content_version: null,
          placed_asset_name: 'Nota de política',
          placed_asset_type: 'article',
          placed_asset_state_id: 10,
          placed_asset_locked_by_user_id: 2,
          placed_asset_locked_by_name: 'Ana Redactora',
        },
      ],
    });

    let composeCalls = 0;

    registerBaseHandlers(doc);
    server.use(
      http.get(`${API_BASE}/issue-pages/42/layout/canvas/linked-assets`, () =>
        HttpResponse.json([
          {
            placement_id: 701,
            asset_id: 8,
            asset_type: 'article',
            major_version: 2,
            minor_version: 1,
            fit: null,
            placed_asset_name: 'Nota de política',
            placed_asset_type: 'article',
            placed_asset_state_id: 10,
            placed_asset_locked_by_user_id: 2,
            placed_asset_locked_by_name: 'Ana Redactora',
          },
        ]),
      ),
      http.post(`${API_BASE}/compose/preview`, () => {
        composeCalls += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} draftDebounceMs={10} />,
    );

    await waitFor(() => expect(screen.getByTestId('mq-placement-701')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('tab', { name: 'Vínculos' }));

    const item = await screen.findByTestId('mq-link-item-701');
    await waitFor(() => expect(item).toHaveTextContent('Nota de política'));
    expect(screen.getByTestId('mq-link-field-701')).toHaveTextContent('Cuerpo');
    await waitFor(() =>
      expect(screen.getByTestId('mq-link-lock-701')).toHaveTextContent('Ana Redactora'),
    );

    act(() => {
      emitLiveEvent('asset.content_changed', { asset_id: 8 });
    });

    expect(await screen.findByTestId('mq-link-updated-701')).toHaveTextContent(
      'Contenido actualizado',
    );
    const refreshBtn = screen.getByTestId('mq-link-refresh-preview-701');
    const composeBeforeClick = composeCalls;
    fireEvent.click(refreshBtn);

    await waitFor(() => expect(composeCalls).toBeGreaterThan(composeBeforeClick));
    await waitFor(() =>
      expect(screen.queryByTestId('mq-link-updated-701')).not.toBeInTheDocument(),
    );
  });

  it('4.6: creates sticky_note at mm coords on canvas click, renders pin, and hides pin when resolved', async () => {
    const doc = makeDoc();
    let notes: Array<Record<string, unknown>> = [];
    let createdPayload: Record<string, unknown> | null = null;

    registerBaseHandlers(doc);
    server.use(
      http.get(`${API_BASE}/annotations`, () =>
        HttpResponse.json({
          items: notes,
          total: notes.length,
        }),
      ),
      http.post(`${API_BASE}/annotations`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        createdPayload = body;
        const created = {
          id: 301,
          issue_page_id: body.issue_page_id,
          asset_id: null,
          ad_booking_id: null,
          author_user_id: 7,
          recipient_user_id: null,
          annotation_type: body.annotation_type ?? 'sticky_note',
          severity: body.severity ?? 'info',
          message: body.message,
          color: null,
          page_number: 6,
          anchor_x: body.anchor_x ?? 0,
          anchor_y: body.anchor_y ?? 0,
          box_left: null,
          box_top: null,
          box_width: null,
          box_height: null,
          is_resolved: false,
          resolved_by_user_id: null,
          resolved_at: null,
          expires_at: null,
          created_at: '2026-12-07T10:00:00Z',
          updated_at: '2026-12-07T10:00:00Z',
        };
        notes = [created];
        return HttpResponse.json(created, { status: 201 });
      }),
      http.post(`${API_BASE}/annotations/301/resolve`, () => {
        notes = notes.map((n) => ({ ...n, is_resolved: true }));
        return HttpResponse.json(notes[0]);
      }),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} draftDebounceMs={10} />,
    );

    const stage = await screen.findByTestId('maquetacion-page-stage');
    stage.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        right: 1000,
        bottom: 1400,
        width: 1000,
        height: 1400,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;

    const noteTool = await screen.findByTestId('mq-tool-note');
    fireEvent.click(noteTool);
    fireEvent.click(stage, { clientX: 113, clientY: 75 });

    const messageInput = await screen.findByTestId('mq-sticky-note-message');
    fireEvent.change(messageInput, {
      target: { value: 'Recortar foto a 2 col.' },
    });
    fireEvent.click(screen.getByTestId('mq-sticky-note-submit'));

    await waitFor(() =>
      expect(createdPayload).toEqual(
        expect.objectContaining({
          issue_page_id: 42,
          annotation_type: 'sticky_note',
        }),
      ),
    );
    const savedPayload = createdPayload as Record<string, unknown> | null;
    expect(Number(savedPayload?.anchor_x)).toBeGreaterThan(0);
    expect(Number(savedPayload?.anchor_y)).toBeGreaterThan(0);

    const pinBtn = await screen.findByTestId('mq-sticky-note-pin-301');
    expect(pinBtn.tagName).toBe('BUTTON');
    fireEvent.click(pinBtn);

    // Clicking the pin opens the Notas tab where it can be resolved
    await waitFor(() => expect(screen.getByTestId('mq-notes-panel')).toBeInTheDocument());
    const resolveBtn = await screen.findByRole('button', { name: /Resolver/i });
    fireEvent.click(resolveBtn);

    await waitFor(() =>
      expect(screen.queryByTestId('mq-sticky-note-pin-301')).not.toBeInTheDocument(),
    );
  });
});
