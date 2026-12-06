import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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

beforeAll(() => server.listen({ onUnhandledRequest: 'warn' }));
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
});
