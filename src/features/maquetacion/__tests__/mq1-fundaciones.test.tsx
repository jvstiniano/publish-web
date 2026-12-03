import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MaquetacionPage } from '@/features/maquetacion/pages/MaquetacionPage';
import {
  buildZOrderedItems,
  computeColumnRects,
  parseBrandGrid,
  snapRectToGridAndGuides,
} from '@/features/maquetacion/utils/canvasGeometry';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import type { CanvasRead, PageDocumentRead, ReservationRead } from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import '@/shared/i18n';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

const REV_1 = 'a'.repeat(64);
const RES_ID = '22222222-2222-4222-8222-222222222222';

function makeJwt(): string {
  const now = Math.floor(Date.now() / 1000);
  const h = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const p = btoa(
    JSON.stringify({ sub: '7', username: 'diagramador', adm: true, grp: [], iat: now, exp: now + 900 }),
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

const sampleCanvas: CanvasRead = {
  page_id: 42,
  width: 280,
  height: 380,
  template_id: null,
  revision: REV_1,
  web_canvas_state: { schema_version: 1, frames: [], exclusions: [], chains: [], editor: {} },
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
  frames: [
    {
      id: 'rule-1',
      type: 'rule',
      left: 12,
      top: 40,
      width: 256,
      height: 1,
      z: 2,
    },
  ],
  exclusions: [],
  chains: [],
  editor: {},
  placements: [
    {
      id: 501,
      issue_page_id: 42,
      layout_asset_id: null,
      placed_asset_id: 901,
      ad_booking_id: null,
      placement_type: 'article_frame',
      element_guid: 'guid-501',
      element_name: 'Nota principal',
      frame_id: null,
      frame_order: 1,
      layer_name: null,
      pos_left: 12,
      pos_top: 50,
      width: 120,
      height: 100,
      columns_count: 3,
      content_dx: 0,
      content_dy: 0,
      scale_x: 1,
      scale_y: 1,
      char_capacity: 1500,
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
      updated_at: '2026-12-03T12:00:00Z',
      content_version: null,
    },
  ],
  z_order: [
    { kind: 'placement', id: '501', z: 1 },
    { kind: 'frame', id: 'rule-1', z: 2 },
  ],
  problems: [],
};

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  sessionStore.clearSession();
  resetApiClientForTests();
  vi.useRealTimers();
});
afterAll(() => server.close());

beforeEach(() => {
  configureApiClient(API_BASE);
  sessionStore.setTokens({
    access_token: makeJwt(),
    refresh_token: 'refresh-token',
    expires_in: 900,
  });

  server.use(
    http.get(`${API_BASE}/issue-pages/42/layout/canvas`, () => HttpResponse.json(sampleCanvas)),
    http.get(`${API_BASE}/issue-pages/42/layout/document`, () => HttpResponse.json(sampleDoc)),
    http.get(`${API_BASE}/issue-pages/42/layout/canvas/ads`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/issues/10`, () =>
      HttpResponse.json({ id: 10, brand_id: 1, name: 'Edición 10', status: 'open' }),
    ),
    http.get(`${API_BASE}/brands/1`, () =>
      HttpResponse.json({
        id: 1,
        name: 'La República',
        code: 'LR',
        grid_config: { columns: 6, gutter_mm: 4, margin_left_mm: 12, margin_right_mm: 12, margin_top_mm: 15, margin_bottom_mm: 15, baseline_mm: 4 },
        config: {},
      }),
    ),
    http.get(`${API_BASE}/issues/10/flatplan/pages/42`, () =>
      HttpResponse.json({
        id: 42,
        issue_id: 10,
        section_id: null,
        template_id: null,
        layout_asset_id: null,
        state_id: null,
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
    http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
      HttpResponse.json({ permissions: ['read', 'edit_geometry', 'change_state_forward'] }),
    ),
    http.delete(`${API_BASE}/issue-pages/42/layout/canvas/reservation/:resId`, () =>
      new HttpResponse(null, { status: 204 }),
    ),
    http.post(`${API_BASE}/compose/fit`, () =>
      HttpResponse.json({ asset_id: 901, source: 'saved', elapsed_ms: 5, fields: [] }),
    ),
    http.post(`${API_BASE}/compose/preview`, () => new HttpResponse(null, { status: 204 })),
  );
});

describe('MQ1 Fundaciones — geometry, grid, snap & z-order', () => {
  it('parses brand grid, computes column rects, snaps to grid/box guides, and orders z_order', () => {
    const grid = parseBrandGrid(
      { columns: 5, gutter_mm: 5, margin_left_mm: 10, margin_right_mm: 10, margin_top_mm: 15, margin_bottom_mm: 15 },
      280,
      380,
    );
    const cols = computeColumnRects(grid, 280);
    expect(cols).toHaveLength(5);
    expect(cols[0].left).toBe(10);
    expect(cols[4].right).toBe(270);

    // Snap near column 1 left edge (10 mm) and another box's top edge (60 mm)
    const snapped = snapRectToGridAndGuides(
      { left: 11.2, top: 61, width: 50, height: 40 },
      grid,
      280,
      380,
      [{ left: 100, top: 60, width: 50, height: 40 }],
      { snapToGrid: true, smartGuides: true, thresholdMm: 2 },
    );
    expect(snapped.rect.left).toBe(10);
    expect(snapped.rect.top).toBe(60);
    expect(snapped.guides.some((g) => g.orientation === 'vertical' && g.source === 'grid')).toBe(true);
    expect(snapped.guides.some((g) => g.orientation === 'horizontal' && g.source === 'box')).toBe(true);

    const zOrdered = buildZOrderedItems(sampleDoc);
    expect(zOrdered.map((i) => `${i.kind}:${i.id}`)).toEqual(['placement:501', 'frame:rule-1']);
  });
});

describe('MQ1 Fundaciones — MaquetacionPage workspace & reservation lifecycle', () => {
  it('opens in read-only with Reservar button, mm canvas, grid overlay, and z-ordered items', async () => {
    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />,
    );

    expect(await screen.findByTestId('maquetacion-page')).toBeInTheDocument();
    expect(screen.getByTestId('mq-readonly-badge')).toBeInTheDocument();
    expect(screen.getByTestId('mq-reserve-btn')).toBeInTheDocument();

    const stage = screen.getByTestId('maquetacion-page-stage');
    expect(stage).toHaveAttribute('data-width-mm', '280');
    expect(stage).toHaveAttribute('data-height-mm', '380');
    expect(screen.getByTestId('maquetacion-grid-overlay')).toBeInTheDocument();
    expect(screen.getByTestId('mq-placement-501')).toHaveAttribute('data-render-order', '0');
    expect(screen.getByTestId('mq-frame-rule-1')).toHaveAttribute('data-render-order', '1');
  });

  it('supports explicit reservation, 409 reserved_by_other, and zoom shortcuts', async () => {
    let reserveCalls = 0;
    server.use(
      http.put(`${API_BASE}/issue-pages/42/layout/canvas/reservation`, () => {
        reserveCalls += 1;
        if (reserveCalls === 1) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Conflict',
              status: 409,
              instance: '/issue-pages/42/layout/canvas/reservation',
              detail: 'Página reservada por Ana',
              full_name: 'Ana',
              expires_at: '2026-12-03T18:30:00Z',
            },
            { status: 409 },
          );
        }
        return HttpResponse.json<ReservationRead>({
          page_id: 42,
          reservation_id: RES_ID,
          expires_at: '2026-12-03T18:30:00Z',
        });
      }),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />,
    );

    const reserveBtn = await screen.findByTestId('mq-reserve-btn');
    fireEvent.click(reserveBtn);

    expect(await screen.findByTestId('mq-reserved-by-other')).toHaveTextContent('Ana');

    // Zoom shortcuts Ctrl+ / Ctrl- / Ctrl+1
    fireEvent.keyDown(window, { key: '+', ctrlKey: true });
    expect(screen.getByTestId('mq-zoom-reset')).toHaveTextContent('115%');
    fireEvent.keyDown(window, { key: '1', ctrlKey: true });
    expect(screen.getByTestId('mq-zoom-reset')).toHaveTextContent('100%');
  });

  it('shows wrong-engine warning when canvas endpoint responds 409', async () => {
    server.use(
      http.get(`${API_BASE}/issue-pages/42/layout/canvas`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Conflict',
            status: 409,
            instance: '/issue-pages/42/layout/canvas',
            detail: 'Page uses indesign layout engine',
          },
          { status: 409 },
        ),
      ),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />,
    );

    expect(await screen.findByTestId('maquetacion-wrong-engine')).toBeInTheDocument();
  });

  it('switches to read-only preserving unsaved edits when renewal returns 409', async () => {
    let calls = 0;
    server.use(
      http.put(`${API_BASE}/issue-pages/42/layout/canvas/reservation`, () => {
        calls += 1;
        if (calls === 1) {
          return HttpResponse.json<ReservationRead>({
            page_id: 42,
            reservation_id: RES_ID,
            expires_at: '2026-12-03T18:30:00Z',
          });
        }
        return HttpResponse.json(
          { title: 'Conflict', status: 409, detail: 'La reserva expiró o fue tomada por otro usuario' },
          { status: 409 },
        );
      }),
    );

    renderWithProviders(
      <MaquetacionPage
        pageId={42}
        issueId={10}
        brandId={1}
        enableLiveEvents={false}
        renewIntervalMs={40}
      />,
    );

    const reserveBtn = await screen.findByTestId('mq-reserve-btn');
    fireEvent.click(reserveBtn);
    expect(await screen.findByTestId('mq-reservation-owned')).toBeInTheDocument();

    // Renewal fires after 40ms and returns 409
    expect(await screen.findByTestId('mq-renewal-lost-alert')).toBeInTheDocument();
    expect(screen.getByTestId('mq-reservation-lost')).toBeInTheDocument();
  });
});
