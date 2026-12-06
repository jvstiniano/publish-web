import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PX_PER_MM } from '@/features/maquetacion/constants';
import { MaquetacionPage } from '@/features/maquetacion/pages/MaquetacionPage';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import type {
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

function makeJwt(adm = true): string {
  const now = Math.floor(Date.now() / 1000);
  const h = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const p = btoa(
    JSON.stringify({
      sub: '7',
      username: 'diagramador',
      adm,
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

function makeStyle(id: number, role: string): StyleRead {
  return {
    id,
    brand_id: 1,
    role,
    variant: 'default',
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

const sampleCanvas: CanvasRead = {
  page_id: 42,
  width: 280,
  height: 380,
  template_id: null,
  revision: REV_1,
  web_canvas_state: {
    schema_version: 1,
    frames: [],
    exclusions: [],
    chains: [],
    slots: [],
    editor: {},
  },
};

const baseDoc: PageDocumentRead = {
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
  placements: [
    {
      id: 701,
      issue_page_id: 42,
      layout_asset_id: null,
      placed_asset_id: 901,
      ad_booking_id: null,
      placement_type: 'article_frame',
      element_guid: 'g-701',
      element_name: 'Nota central',
      frame_id: null,
      frame_order: 1,
      layer_name: null,
      pos_left: 12,
      pos_top: 50,
      width: 100,
      height: 120,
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
      updated_at: '2026-12-01T10:00:00Z',
      content_version: null,
    },
    {
      id: 702,
      issue_page_id: 42,
      layout_asset_id: null,
      placed_asset_id: 902,
      ad_booking_id: null,
      placement_type: 'image_frame',
      element_guid: 'g-702',
      element_name: 'indira-image.jpg',
      frame_id: null,
      frame_order: 2,
      layer_name: null,
      pos_left: 125,
      pos_top: 50,
      width: 100,
      height: 80,
      columns_count: 1,
      content_dx: 6,
      content_dy: -4,
      scale_x: 1.4,
      scale_y: 1.4,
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
      updated_at: '2026-12-01T10:00:00Z',
      content_version: null,
    },
  ],
  z_order: [
    { kind: 'placement', id: '701', z: 1 },
    { kind: 'placement', id: '702', z: 2 },
  ],
  problems: [],
};

const activeReservation: ReservationRead = {
  page_id: 42,
  reservation_id: RES_ID,
  expires_at: '2026-12-03T18:30:00Z',
};

function registerBaseHandlers(doc: PageDocumentRead = baseDoc) {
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
    http.put(`${API_BASE}/issue-pages/42/layout/canvas`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json({
        ...sampleCanvas,
        web_canvas_state: body.web_canvas_state ?? sampleCanvas.web_canvas_state,
      });
    }),
    http.get(`${API_BASE}/issue-pages/42/layout/document`, () => HttpResponse.json(doc)),
    http.get(`${API_BASE}/issue-pages/42/layout/canvas/ads`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/issue-pages/42/layout/canvas/linked-assets`, () => HttpResponse.json([])),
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
            name: 'Artículo de prueba con título extenso para validar truncado',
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
    http.get(`${API_BASE}/assets/:assetId/renditions`, () => HttpResponse.json([])),
    http.post(`${API_BASE}/compose/preview`, () => new HttpResponse(null, { status: 204 })),
    http.post(`${API_BASE}/compose/fit`, () =>
      HttpResponse.json({
        asset_id: 901,
        source: 'saved',
        elapsed_ms: 8,
        fields: [],
      }),
    ),
  );
}

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  sessionStore.clearSession();
  resetApiClientForTests();
});
afterAll(() => server.close());

beforeEach(() => {
  configureApiClient(API_BASE);
  sessionStore.setTokens({
    access_token: makeJwt(true),
    refresh_token: 'refresh-token',
    expires_in: 900,
  });
});

describe('Fase 2 Maquetación — 2.1, 2.2 (Inspector) y 2.6 (Quick wins)', () => {
  it('2.1 + 2.6: places article by specific M1 field with default style_role, shows non-truncated #8 badge, dynamic title, and Devolver button', async () => {
    const user = userEvent.setup();
    registerBaseHandlers();

    const placedBodies: Array<Record<string, unknown>> = [];
    server.use(
      http.post(`${API_BASE}/issue-pages/42/layout/canvas/placements`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        placedBodies.push(body);
        return HttpResponse.json(
          {
            ...baseDoc.placements[0],
            id: 750 + placedBodies.length,
            placed_asset_id: body.asset_id,
            article_field: body.article_field ?? null,
            style_role: body.style_role ?? null,
          },
          { status: 201 },
        );
      }),
    );

    renderWithProviders(<MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />);

    // 2.6 Dynamic document.title
    await waitFor(() => {
      expect(document.title).toBe('Maquetación · Pág. 6 | MyPublish');
    });

    // Open Contenido tab and trigger implicit reservation via placement
    await user.click(screen.getByRole('tab', { name: 'Contenido' }));
    const idBadge = await screen.findByTestId('mq-content-asset-id-8');
    expect(idBadge).toHaveTextContent('#8');
    expect(idBadge).toHaveStyle({ flexShrink: '0' });

    // 2.1 Place Bajada (standfirst -> subhead) and Epígrafes (captions -> caption)
    await user.click(screen.getByTestId('mq-place-field-menu-8'));
    await user.click(await screen.findByTestId('mq-place-field-8-standfirst'));

    await waitFor(() => {
      expect(placedBodies.length).toBe(1);
    });
    expect(placedBodies[0]?.article_field).toBe('standfirst');
    expect(placedBodies[0]?.style_role).toBe('subhead');

    // Unified "Devolver" lock button after reservation is active
    expect(await screen.findByTestId('mq-release-btn')).toHaveTextContent('Devolver');

    await user.click(screen.getByTestId('mq-place-field-menu-8'));
    await user.click(await screen.findByTestId('mq-place-field-8-captions'));

    await waitFor(() => {
      expect(placedBodies.length).toBe(2);
    });
    expect(placedBodies[1]?.article_field).toBe('captions');
    expect(placedBodies[1]?.style_role).toBe('caption');
  });

  it('2.2 + 2.6: Inspector commits geometry on Enter and triggers quick image Restablecer / Encajar / Llenar marco', async () => {
    const user = userEvent.setup();
    registerBaseHandlers();

    const patchBodies: Array<{ id: number; body: Record<string, unknown> }> = [];
    server.use(
      http.patch(
        `${API_BASE}/issue-pages/42/layout/canvas/placements/:placementId`,
        async ({ params, request }) => {
          const body = (await request.json()) as Record<string, unknown>;
          const id = Number(params.placementId);
          patchBodies.push({ id, body });
          const orig = baseDoc.placements.find((p) => p.id === id) ?? baseDoc.placements[0];
          return HttpResponse.json({
            ...orig,
            ...body,
          });
        },
      ),
    );

    renderWithProviders(<MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />);

    // Select article placement #701 and commit Ancho with Enter
    const placementEl = await screen.findByTestId('mq-placement-701');
    await user.click(placementEl);

    const widthInput = await screen.findByLabelText('Ancho (mm)');
    fireEvent.change(widthInput, { target: { value: '140' } });
    fireEvent.keyDown(widthInput, { key: 'Enter', code: 'Enter' });

    await waitFor(() => {
      expect(patchBodies.some((p) => p.id === 701 && p.body.width === 140)).toBe(true);
    });

    // Select image placement #702 and test quick fit buttons
    await user.click(screen.getByTestId('mq-placement-702'));
    const resetBtn = await screen.findByTestId('mq-image-reset-btn');
    expect(screen.getByTestId('mq-image-fill-btn')).toBeInTheDocument();
    expect(screen.getByTestId('mq-image-fit-btn')).toBeInTheDocument();

    await user.click(resetBtn);
    await waitFor(() => {
      expect(
        patchBodies.some(
          (p) =>
            p.id === 702 &&
            p.body.content_dx === 0 &&
            p.body.content_dy === 0 &&
            p.body.scale_x === 1 &&
            p.body.scale_y === 1,
        ),
      ).toBe(true);
    });
  });

  it('2.6: disables Contenido placement buttons in read-only mode with explanatory tooltip', async () => {
    const user = userEvent.setup();
    registerBaseHandlers();
    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['read'] }),
      ),
    );
    sessionStore.setTokens({
      access_token: makeJwt(false),
      refresh_token: 'refresh-token',
      expires_in: 900,
    });

    renderWithProviders(<MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />);
    await user.click(await screen.findByRole('tab', { name: 'Contenido' }));

    const placeBtn = await screen.findByTestId('mq-place-asset-8');
    expect(placeBtn).toBeDisabled();
    expect(screen.getByTestId('mq-place-field-menu-8')).toBeDisabled();
    expect(screen.getByTestId('mq-place-highlight-8')).toBeDisabled();

    await user.hover(placeBtn.closest('span')!);
    expect(await screen.findByText('Reserva la página para colocar contenido')).toBeInTheDocument();
  });

  it('2.2: applies live pan transform during Mode A drag and commits direct scale handle', async () => {
    const user = userEvent.setup();
    registerBaseHandlers();

    const TINY_PNG = new Uint8Array([
      137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6,
      0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0, 5, 0, 1,
      13, 10, 45, 180, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
    ]);
    const patchBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.get(`${API_BASE}/assets/902/renditions`, () =>
        HttpResponse.json([
          {
            id: 1,
            asset_id: 902,
            purpose: 'web_preview',
            storage_key: 'renditions/902.png',
            file_format: 'png',
            width_px: 200,
            height_px: 160,
            created_at: '2026-12-01T10:00:00Z',
          },
        ]),
      ),
      http.get(`${API_BASE}/assets/902/renditions/1/content`, () =>
        new HttpResponse(new Blob([TINY_PNG], { type: 'image/png' }), {
          status: 200,
          headers: { 'Content-Type': 'image/png' },
        }),
      ),
      http.patch(
        `${API_BASE}/issue-pages/42/layout/canvas/placements/702`,
        async ({ request }) => {
          const body = (await request.json()) as Record<string, unknown>;
          patchBodies.push(body);
          return HttpResponse.json({
            ...baseDoc.placements[1],
            ...body,
          });
        },
      ),
    );

    renderWithProviders(<MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />);

    // Activate Selección directa (A)
    await user.click(await screen.findByTestId('mq-tool-direct_select'));
    const imgBox = await screen.findByTestId('mq-placement-702');
    const stage = screen.getByTestId('maquetacion-page-stage');

    // Wait for image preview to render inside #702
    const imgEl = await waitFor(() => {
      const el = imgBox.querySelector('img');
      expect(el).not.toBeNull();
      return el!;
    });

    // Live pan drag (+10 mm X, +5 mm Y)
    fireEvent.pointerDown(imgBox, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(stage, {
      clientX: 100 + 10 * PX_PER_MM,
      clientY: 100 + 5 * PX_PER_MM,
    });

    // Live transform reflects initial content_dx (6) + 10 = 16 mm
    expect(imgEl.style.transform).toMatch(/translate\(60\.47\d*px,\s*3\.77\d*px\)/);

    fireEvent.pointerUp(stage);
    await waitFor(() => {
      expect(patchBodies.some((b) => Math.abs(Number(b.content_dx) - 16) < 0.2)).toBe(true);
    });

    // Direct scale handle appears on selected image in Mode A
    const scaleHandle = await screen.findByTestId('mq-direct-scale-handle-702');
    fireEvent.pointerDown(scaleHandle, { button: 0, clientX: 200, clientY: 200 });
    fireEvent.pointerMove(stage, {
      clientX: 200 + 50 * PX_PER_MM,
      clientY: 200 + 40 * PX_PER_MM,
      shiftKey: true,
    });
    fireEvent.pointerUp(stage);

    await waitFor(() => {
      expect(patchBodies.some((b) => Number(b.scale_x) > 1.4 && b.scale_x === b.scale_y)).toBe(true);
    });
  });

  it('2.4: creates frame with dragged 84x50 mm dimensions and avoids stacking placements at (16, 24)', async () => {
    const user = userEvent.setup();
    registerBaseHandlers();

    const savedBodies: Array<Record<string, unknown>> = [];
    const placedBodies: Array<Record<string, unknown>> = [];
    server.use(
      http.put(`${API_BASE}/issue-pages/42/layout/canvas`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        savedBodies.push(body);
        return HttpResponse.json({
          ...sampleCanvas,
          web_canvas_state: body.web_canvas_state,
        });
      }),
      http.post(`${API_BASE}/issue-pages/42/layout/canvas/placements`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        placedBodies.push(body);
        return HttpResponse.json(
          {
            ...baseDoc.placements[0],
            id: 760 + placedBodies.length,
            pos_left: body.pos_left,
            pos_top: body.pos_top,
            width: body.width,
            height: body.height,
          },
          { status: 201 },
        );
      }),
    );

    renderWithProviders(
      <MaquetacionPage
        pageId={42}
        issueId={10}
        brandId={1}
        enableLiveEvents={false}
        draftDebounceMs={20}
      />,
    );

    // Select Recuadro tool and drag 84 x 50 mm on stage
    await user.click(await screen.findByTestId('mq-tool-box'));
    const stage = screen.getByTestId('maquetacion-page-stage');
    Object.defineProperty(stage, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, width: 280 * PX_PER_MM, height: 380 * PX_PER_MM }),
    });

    fireEvent.pointerDown(stage, { button: 0, clientX: 20 * PX_PER_MM, clientY: 30 * PX_PER_MM });
    fireEvent.pointerMove(stage, {
      clientX: 104 * PX_PER_MM,
      clientY: 80 * PX_PER_MM,
    });
    expect(screen.getByTestId('mq-draw-preview')).toBeInTheDocument();
    fireEvent.pointerUp(stage);

    await waitFor(() => {
      expect(savedBodies.length).toBeGreaterThan(0);
    });
    const lastState = savedBodies.at(-1)?.web_canvas_state as {
      frames?: Array<{ type: string; width: number; height: number }>;
    };
    const drawnBox = lastState.frames?.find((f) => f.type === 'box');
    expect(drawnBox).toBeDefined();
    expect(Math.round(drawnBox!.width)).toBe(84);
    expect(Math.round(drawnBox!.height)).toBe(50);

    // Smart placement via + Colocar avoids overlapping placement #701 / #702 or hardcoded (16, 24)
    await user.click(screen.getByRole('tab', { name: 'Contenido' }));
    await user.click(await screen.findByTestId('mq-place-asset-8'));

    await waitFor(() => {
      expect(placedBodies.length).toBe(1);
    });
    // First free slot is marginLeft (14), marginTop (18) or non-overlapping grid cell (not hardcoded 16, 24)
    expect(placedBodies[0]?.pos_left).not.toBe(16);
    expect(placedBodies[0]?.pos_top).not.toBe(24);
  });

  it('2.5: renders visible SVG chain arrow for linked placements and shows toast on Enlazar caja', async () => {
    const user = userEvent.setup();
    const docWithSecondArticle: PageDocumentRead = {
      ...baseDoc,
      chains: [[701, 703]],
      placements: [
        ...baseDoc.placements,
        {
          ...baseDoc.placements[0],
          id: 703,
          element_guid: 'g-703',
          element_name: 'Continuación nota',
          pos_left: 140,
          pos_top: 180,
          width: 90,
          height: 110,
        },
      ],
    };
    registerBaseHandlers(docWithSecondArticle);

    renderWithProviders(
      <MaquetacionPage
        pageId={42}
        issueId={10}
        brandId={1}
        enableLiveEvents={false}
        draftDebounceMs={20}
      />,
    );

    // Selecting #701 displays the SVG chain connector to #703
    await user.click(await screen.findByTestId('mq-placement-701'));
    expect(await screen.findByTestId('mq-chain-link-701-703')).toBeInTheDocument();

    // Unlink / test linking flow on a fresh non-chained doc or linking #703 -> #701 shows toast
    await user.click(screen.getByTestId('mq-start-chain-btn'));
    await user.click(screen.getByTestId('mq-placement-703'));

    expect(await screen.findByText('Cajas enlazadas')).toBeInTheDocument();
  });

  it('2.3a: Shift+clicks two Recuadro frames, creates article from boxes, chains placements, and removes temporary boxes', async () => {
    const user = userEvent.setup();
    const docWithTwoBoxes: PageDocumentRead = {
      ...baseDoc,
      placements: [],
      z_order: [
        { kind: 'frame', id: 'box-1', z: 1 },
        { kind: 'frame', id: 'box-2', z: 2 },
      ],
      frames: [
        { id: 'box-1', type: 'box', left: 14, top: 30, width: 80, height: 100, z: 1, properties: {} },
        { id: 'box-2', type: 'box', left: 100, top: 30, width: 80, height: 120, z: 2, properties: {} },
      ],
    };
    registerBaseHandlers(docWithTwoBoxes);

    let createAssetBody: Record<string, unknown> | null = null;
    const placedBodies: Array<Record<string, unknown>> = [];
    const savedStates: Array<Record<string, unknown>> = [];

    server.use(
      http.get(`${API_BASE}/issue-pages/42/layout/canvas`, () =>
        HttpResponse.json({
          ...sampleCanvas,
          web_canvas_state: {
            schema_version: 1,
            frames: docWithTwoBoxes.frames,
            exclusions: [],
            chains: [],
            slots: [],
            editor: {},
          },
        }),
      ),
      http.post(`${API_BASE}/assets`, async ({ request }) => {
        createAssetBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            id: 950,
            public_uid: 'art-950',
            brand_id: 1,
            issue_id: 10,
            section_id: 3,
            state_id: 10,
            asset_type: 'article',
            name: createAssetBody.name,
            slugline: createAssetBody.slugline ?? null,
            routed_to_user_id: null,
            routed_to_group_id: null,
            major_version: 1,
            minor_version: 0,
            deadline: null,
            deadline_soft: null,
            deadline_manually_changed: false,
            word_count: 0,
            char_count: 0,
            line_count: 0,
            paragraph_count: 0,
            planned_page_range: null,
            placed_page_range: null,
            storage_key: null,
            file_format: null,
            file_size_bytes: 0,
            content_source: null,
            external_document_id: null,
            rating: 0,
            is_closed: false,
            created_by: 7,
            updated_by: 7,
            created_at: '2026-12-01T10:00:00Z',
            updated_at: '2026-12-01T10:00:00Z',
          },
          { status: 201 },
        );
      }),
      http.post(`${API_BASE}/issue-pages/42/layout/canvas/placements`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        placedBodies.push(body);
        return HttpResponse.json(
          {
            ...baseDoc.placements[0],
            id: 800 + placedBodies.length,
            placed_asset_id: body.asset_id,
            pos_left: body.pos_left,
            pos_top: body.pos_top,
            width: body.width,
            height: body.height,
          },
          { status: 201 },
        );
      }),
      http.put(`${API_BASE}/issue-pages/42/layout/canvas`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        savedStates.push(body.web_canvas_state as Record<string, unknown>);
        return HttpResponse.json({
          ...sampleCanvas,
          web_canvas_state: body.web_canvas_state,
        });
      }),
    );

    renderWithProviders(<MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />);

    // Select first box, then Shift+click second box
    const box1 = await screen.findByTestId('mq-frame-box-1');
    const box2 = screen.getByTestId('mq-frame-box-2');
    await user.click(box1);
    fireEvent.click(box2, { shiftKey: true });

    expect(await screen.findByTestId('mq-box-order-box-1')).toHaveTextContent('1');
    expect(screen.getByTestId('mq-box-order-box-2')).toHaveTextContent('2');

    // Open modal, enter title, submit
    const createBtn = await screen.findByTestId('mq-create-article-from-boxes-btn');
    expect(createBtn).toHaveTextContent('(2)');
    await user.click(createBtn);

    await user.type(await screen.findByTestId('mq-create-article-title'), 'Crónica desde cajas');
    await user.click(screen.getByTestId('mq-create-article-submit'));

    await waitFor(() => {
      expect(savedStates.length).toBeGreaterThan(0);
    });

    expect(createAssetBody).toMatchObject({
      brand_id: 1,
      issue_id: 10,
      asset_type: 'article',
      name: 'Crónica desde cajas',
    });
    expect(placedBodies).toHaveLength(2);
    expect(placedBodies[0]).toMatchObject({
      asset_id: 950,
      pos_left: 14,
      pos_top: 30,
      width: 80,
      height: 100,
      article_field: 'body',
      style_role: 'body',
    });
    expect(placedBodies[1]).toMatchObject({
      asset_id: 950,
      pos_left: 100,
      pos_top: 30,
      width: 80,
      height: 120,
    });

    const lastSaved = savedStates.at(-1)!;
    expect(lastSaved.frames).toEqual([]);
    expect(lastSaved.chains).toEqual([[801, 802]]);
  });

  it('2.3b: dropping an image onto a Recuadro or clicking Colocar en recuadro converts box to image placement', async () => {
    const user = userEvent.setup();
    const docWithBoxes: PageDocumentRead = {
      ...baseDoc,
      placements: [],
      z_order: [
        { kind: 'frame', id: 'box-img-1', z: 1 },
        { kind: 'frame', id: 'box-img-2', z: 2 },
      ],
      frames: [
        { id: 'box-img-1', type: 'box', left: 20, top: 40, width: 95, height: 65, z: 1, properties: {} },
        { id: 'box-img-2', type: 'box', left: 130, top: 40, width: 70, height: 55, z: 2, properties: {} },
      ],
    };
    registerBaseHandlers(docWithBoxes);

    const placedBodies: Array<Record<string, unknown>> = [];
    const savedStates: Array<Record<string, unknown>> = [];

    server.use(
      http.get(`${API_BASE}/issue-pages/42/layout/canvas`, () =>
        HttpResponse.json({
          ...sampleCanvas,
          web_canvas_state: {
            schema_version: 1,
            frames: docWithBoxes.frames,
            exclusions: [],
            chains: [],
            slots: [],
            editor: {},
          },
        }),
      ),
      http.post(`${API_BASE}/issue-pages/42/layout/canvas/placements`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        placedBodies.push(body);
        return HttpResponse.json(
          {
            ...baseDoc.placements[1],
            id: 820 + placedBodies.length,
            placed_asset_id: body.asset_id,
            pos_left: body.pos_left,
            pos_top: body.pos_top,
            width: body.width,
            height: body.height,
          },
          { status: 201 },
        );
      }),
      http.put(`${API_BASE}/issue-pages/42/layout/canvas`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        savedStates.push(body.web_canvas_state as Record<string, unknown>);
        return HttpResponse.json({
          ...sampleCanvas,
          web_canvas_state: body.web_canvas_state,
        });
      }),
    );

    renderWithProviders(<MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />);

    // 1) Drop image #15 onto box-img-1
    const box1 = await screen.findByTestId('mq-frame-box-img-1');
    fireEvent.drop(box1, {
      dataTransfer: {
        getData: (key: string) =>
          key === 'application/x-mypublish-asset-id'
            ? '15'
            : key === 'application/x-mypublish-asset-type'
              ? 'image'
              : '',
      },
    });

    await waitFor(() => {
      expect(placedBodies.length).toBe(1);
    });
    expect(placedBodies[0]).toMatchObject({
      asset_id: 15,
      pos_left: 20,
      pos_top: 40,
      width: 95,
      height: 65,
    });
    expect(placedBodies[0]?.style_role).toBeUndefined();
    expect(
      ((savedStates.at(-1)?.frames as Array<{ id: string }>) ?? []).some(
        (f) => f.id === 'box-img-1',
      ),
    ).toBe(false);

    // 2) Select box-img-2 and click "Colocar en recuadro" in Contenido
    await user.click(await screen.findByTestId('mq-frame-box-img-2'));
    await user.click(screen.getByRole('tab', { name: 'Contenido' }));
    const placeInBoxBtn = await screen.findByTestId('mq-place-asset-15');
    expect(placeInBoxBtn).toHaveTextContent('Colocar en recuadro');
    await user.click(placeInBoxBtn);

    await waitFor(() => {
      expect(placedBodies.length).toBe(2);
    });
    expect(placedBodies[1]).toMatchObject({
      asset_id: 15,
      pos_left: 130,
      pos_top: 40,
      width: 70,
      height: 55,
    });
  });
});
