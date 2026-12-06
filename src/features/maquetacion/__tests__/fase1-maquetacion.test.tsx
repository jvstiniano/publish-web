import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MaquetacionOutputPanel } from '@/features/maquetacion/components/MaquetacionOutputPanel';
import { MaquetacionPage } from '@/features/maquetacion/pages/MaquetacionPage';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import type {
  CanvasRead,
  PageDocumentRead,
  PrintOutputRead,
  ReservationRead,
  StateRead,
  StyleRead,
  TransitionRead,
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

const sampleDoc: PageDocumentRead = {
  page_id: 42,
  page_number: '12',
  page_order: 12,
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
      element_name: 'Crónica central',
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
      pinned_major_version: 1,
      pinned_minor_version: 0,
      style_role: 'body',
      style_variant: null,
      style_overrides: {},
      geometry_snapshot: {},
      updated_at: '2026-12-03T12:00:00Z',
      content_version: { major: 1, minor: 0, pinned: true },
    },
  ],
  z_order: [{ kind: 'placement', id: '701', z: 1 }],
  problems: [],
};

const ALL_CORE_STYLES: StyleRead[] = [
  makeStyle(1, 'headline'),
  makeStyle(2, 'subhead'),
  makeStyle(3, 'body'),
  makeStyle(4, 'caption'),
  makeStyle(5, 'byline'),
  makeStyle(6, 'pull_quote'),
];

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

  server.use(
    http.get(`${API_BASE}/issue-pages/42/layout/canvas`, () => HttpResponse.json(sampleCanvas)),
    http.get(`${API_BASE}/issue-pages/42/layout/document`, () => HttpResponse.json(sampleDoc)),
    http.get(`${API_BASE}/issue-pages/42/layout/canvas/ads`, () => HttpResponse.json([])),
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
          { id: 901, name: 'Crónica central', asset_type: 'article', state_id: 10 },
          { id: 902, name: 'Foto sin avance', asset_type: 'image', state_id: 20 },
          { id: 903, name: 'Foto lista', asset_type: 'image', state_id: 21 },
        ],
        total: 3,
        limit: 50,
        offset: 0,
      }),
    ),
    http.get(`${API_BASE}/issue-pages/42/layout/canvas/linked-assets`, () => HttpResponse.json([])),
    http.post(`${API_BASE}/compose/fit`, () =>
      HttpResponse.json({
        asset_id: 901,
        source: 'saved',
        elapsed_ms: 8,
        fields: [],
      }),
    ),
    http.post(`${API_BASE}/compose/preview`, () =>
      new HttpResponse(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }), {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      }),
    ),
    http.get(`${API_BASE}/issues/10`, () =>
      HttpResponse.json({ id: 10, brand_id: 1, name: 'Edición 10', status: 'open' }),
    ),
    http.get(`${API_BASE}/brands/1`, () =>
      HttpResponse.json({ id: 1, name: 'La República', code: 'LR', grid_config: {}, config: {} }),
    ),
    http.get(`${API_BASE}/brands/1/paragraph-styles`, () => HttpResponse.json(ALL_CORE_STYLES)),
    http.get(`${API_BASE}/issues/10/workflow-states`, () =>
      HttpResponse.json<StateRead[]>([
        makeState({ id: 1, name: 'En diseño', asset_type: 'layout' }),
        makeState({ id: 2, name: 'Revisión', asset_type: 'layout' }),
        makeState({ id: 3, name: 'A imprenta', asset_type: 'layout', is_output_trigger: true }),
        makeState({ id: 10, name: 'Redacción lista', asset_type: 'article' }),
        makeState({
          id: 20,
          name: 'Imagen pendiente',
          asset_type: 'image',
          advance_on_first_placement: false,
        }),
        makeState({
          id: 21,
          name: 'Imagen aprobada',
          asset_type: 'image',
          advance_on_first_placement: true,
        }),
      ]),
    ),
    http.get(`${API_BASE}/workflow-states/1/transitions`, () =>
      HttpResponse.json<TransitionRead[]>([
        {
          id: 100,
          from_state_id: 1,
          to_state_id: 2,
          direction: 'forward',
          created_at: '2026-12-01T10:00:00Z',
        },
      ]),
    ),
    http.get(`${API_BASE}/issues/10/flatplan/pages/42`, () =>
      HttpResponse.json({
        id: 42,
        issue_id: 10,
        section_id: null,
        template_id: null,
        layout_asset_id: null,
        state_id: 1,
        page_number: '12',
        page_order: 12,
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
    http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
      HttpResponse.json({
        permissions: ['read', 'edit_geometry', 'change_state_forward', 'change_state_backward'],
      }),
    ),
    http.put(`${API_BASE}/issue-pages/42/layout/canvas/reservation`, () =>
      HttpResponse.json<ReservationRead>({
        page_id: 42,
        reservation_id: RES_ID,
        expires_at: '2026-12-03T18:30:00Z',
      }),
    ),
    http.delete(`${API_BASE}/issue-pages/42/layout/canvas/reservation/:resId`, () =>
      new HttpResponse(null, { status: 204 }),
    ),
  );
});

describe('Fase 1 Maquetación — S3, S4, S5, S7, S8', () => {
  it('S3: assigns default style_role when placing an article and surfaces 422/503 preview errors in canvas wireframe', async () => {
    let placedBody: Record<string, unknown> | null = null;
    server.use(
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
      http.post(`${API_BASE}/issue-pages/42/layout/canvas/placements`, async ({ request }) => {
        placedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ id: 702 }, { status: 201 });
      }),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />,
    );

    // Wireframe error indicator shows why preview failed
    expect(await screen.findByTestId('mq-placement-preview-error-701')).toHaveTextContent(
      'No existe estilo configurado para el rol body',
    );

    // Placing article 901 without explicit styleRole sends default style_role: 'body'
    fireEvent.click(screen.getByRole('tab', { name: 'Contenido' }));
    fireEvent.click(await screen.findByTestId('mq-place-asset-901'));

    await waitFor(() => {
      expect(placedBody).toMatchObject({
        asset_id: 901,
        style_role: 'body',
      });
    });
  });

  it('S3: surfaces 503 composition engine unavailable message on canvas wireframe', async () => {
    server.use(
      http.post(`${API_BASE}/compose/preview`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Service Unavailable',
            status: 503,
            detail: 'typst unavailable',
          },
          { status: 503 },
        ),
      ),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />,
    );

    expect(await screen.findByTestId('mq-placement-preview-error-701')).toHaveTextContent(
      'Motor de composición no disponible',
    );
  });

  it('S4: renders missing typographic styles banner when core brand styles are absent and hides it when all exist', async () => {
    server.use(
      http.get(`${API_BASE}/brands/1/paragraph-styles`, () =>
        HttpResponse.json<StyleRead[]>([makeStyle(1, 'headline'), makeStyle(2, 'body')]),
      ),
    );

    const { unmount } = renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />,
    );

    const alert = await screen.findByTestId('mq-missing-styles-alert');
    expect(alert).toHaveTextContent('Estructura editorial');
    expect(alert).toHaveTextContent('subhead');
    expect(alert).toHaveTextContent('pull_quote');
    unmount();

    // Now return all core styles -> alert must not appear
    server.use(
      http.get(`${API_BASE}/brands/1/paragraph-styles`, () =>
        HttpResponse.json<StyleRead[]>(ALL_CORE_STYLES),
      ),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />,
    );
    await screen.findByTestId('maquetacion-page');
    await waitFor(() => {
      expect(screen.queryByTestId('mq-missing-styles-alert')).not.toBeInTheDocument();
    });
  });

  it('S5: displays workflow state badge on assets and disables + Colocar for images with advance_on_first_placement=false', async () => {
    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />,
    );

    await screen.findByTestId('maquetacion-page');
    fireEvent.click(screen.getByRole('tab', { name: 'Contenido' }));

    expect(await screen.findByTestId('mq-content-asset-state-901')).toHaveTextContent(
      'Redacción lista',
    );
    expect(screen.getByTestId('mq-content-asset-state-902')).toHaveTextContent('Imagen pendiente');
    expect(screen.getByTestId('mq-content-asset-state-903')).toHaveTextContent('Imagen aprobada');

    // Image 902 has advance_on_first_placement === false -> disabled
    expect(screen.getByTestId('mq-place-asset-902')).toBeDisabled();
    // Image 903 has advance_on_first_placement === true -> enabled
    expect(screen.getByTestId('mq-place-asset-903')).not.toBeDisabled();
    // Article 901 is always enabled when canEdit
    expect(screen.getByTestId('mq-place-asset-901')).not.toBeDisabled();
  });

  it('S7: filters Enviar a… menu to only enable allowed direct transitions and respects forward/backward permissions', async () => {
    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />,
    );

    const sendBtn = await screen.findByTestId('mq-send-to-btn');
    fireEvent.click(sendBtn);

    // State 1 -> 2 is allowed (forward), state 3 is NOT a direct transition from 1
    const state1Item = await screen.findByTestId('mq-send-state-1');
    const state2Item = screen.getByTestId('mq-send-state-2');
    const state3Item = screen.getByTestId('mq-send-state-3');
    const nextItem = screen.getByTestId('mq-send-next-state');

    expect(state1Item).toBeDisabled();
    expect(state2Item).not.toBeDisabled();
    expect(state3Item).toBeDisabled();
    expect(nextItem).not.toBeDisabled();
  });

  it('S7: disables Siguiente estado and forward transitions when user only has change_state_backward', async () => {
    sessionStore.setTokens({
      access_token: makeJwt(false),
      refresh_token: 'refresh-token',
      expires_in: 900,
    });
    server.use(
      http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({
          permissions: ['read', 'edit_geometry', 'change_state_backward'],
        }),
      ),
      http.get(`${API_BASE}/workflow-states/1/transitions`, () =>
        HttpResponse.json<TransitionRead[]>([
          {
            id: 100,
            from_state_id: 1,
            to_state_id: 2,
            direction: 'forward',
            created_at: '2026-12-01T10:00:00Z',
          },
        ]),
      ),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />,
    );

    const sendBtn = await screen.findByTestId('mq-send-to-btn');
    fireEvent.click(sendBtn);

    const state2Item = await screen.findByTestId('mq-send-state-2');
    const nextItem = screen.getByTestId('mq-send-next-state');

    expect(state2Item).toBeDisabled();
    expect(nextItem).toBeDisabled();
  });

  it('S8: shows queued HH:MM time for pending print outputs and displays stalled alert after 60s', async () => {
    const stalledIso = new Date(Date.now() - 95_000).toISOString();
    const freshIso = new Date(Date.now() - 10_000).toISOString();

    server.use(
      http.get(`${API_BASE}/issue-pages/42/layout/print-outputs`, () =>
        HttpResponse.json<PrintOutputRead[]>([
          {
            id: 9101,
            output_number: 2,
            page_number: '12',
            state_id: 3,
            status: 'pending',
            available: false,
            stale: false,
            report: null,
            separations: [],
            failure_code: null,
            failure_detail: null,
            created_at: freshIso,
            completed_at: null,
          },
          {
            id: 9100,
            output_number: 1,
            page_number: '12',
            state_id: 3,
            status: 'pending',
            available: false,
            stale: false,
            report: null,
            separations: [],
            failure_code: null,
            failure_detail: null,
            created_at: stalledIso,
            completed_at: null,
          },
        ]),
      ),
    );

    renderWithProviders(
      <MaquetacionOutputPanel pageId={42} pageNumber="12" canRetry pollIntervalMs={60_000} />,
    );

    // Both pending outputs display "En cola desde HH:MM"
    expect(await screen.findByTestId('mq-output-queued-at-9101')).toHaveTextContent(
      /En cola desde \d{2}:\d{2}/,
    );
    expect(screen.getByTestId('mq-output-queued-at-9100')).toHaveTextContent(
      /En cola desde \d{2}:\d{2}/,
    );

    // Stalled output (>60s) shows warning alert; fresh output (<60s) does not
    expect(screen.getByTestId('mq-output-pending-stalled-9100')).toHaveTextContent(
      /worker de impresión/i,
    );
    expect(screen.queryByTestId('mq-output-pending-stalled-9101')).not.toBeInTheDocument();
  });
});
