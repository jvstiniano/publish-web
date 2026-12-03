import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MaquetacionPage } from '@/features/maquetacion/pages/MaquetacionPage';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import type { CanvasRead, PageDocumentRead, ReservationRead } from '@/shared/api/generated';
import { emitLiveEvent } from '@/shared/api/liveEvents';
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
  frames: [],
  exclusions: [],
  chains: [],
  editor: {},
  placements: [
    {
      id: 801,
      issue_page_id: 42,
      layout_asset_id: null,
      placed_asset_id: 901,
      ad_booking_id: null,
      placement_type: 'article_frame',
      element_guid: 'g-801',
      element_name: 'Nota',
      frame_id: null,
      frame_order: 1,
      layer_name: null,
      pos_left: 20,
      pos_top: 40,
      width: 100,
      height: 80,
      columns_count: 2,
      content_dx: 0,
      content_dy: 0,
      scale_x: 1,
      scale_y: 1,
      char_capacity: 1000,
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
  z_order: [{ kind: 'placement', id: '801', z: 1 }],
  problems: [],
};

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
    access_token: makeJwt(),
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
      HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
    ),
    http.get(`${API_BASE}/issue-pages/42/layout/canvas/linked-assets`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/issue-pages/42/layout/print-outputs`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/issues/10`, () =>
      HttpResponse.json({ id: 10, brand_id: 1, name: 'Edición 10', status: 'open' }),
    ),
    http.get(`${API_BASE}/issues/10/workflow-states`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1`, () =>
      HttpResponse.json({ id: 1, name: 'La República', code: 'LR', grid_config: {}, config: {} }),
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
      HttpResponse.json({ permissions: ['read', 'edit_geometry'] }),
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
    http.post(`${API_BASE}/compose/fit`, () =>
      HttpResponse.json({ asset_id: 901, source: 'saved', elapsed_ms: 5, fields: [] }),
    ),
    http.post(`${API_BASE}/compose/preview`, () => new HttpResponse(null, { status: 204 })),
  );
});

describe('MQ5 Fluidez — InDesign shortcuts, live SSE events & toolbar accessibility', () => {
  it('supports V/A/T/\\/F tool shortcuts, Ctrl+D Contenido, Arrow/Shift+Arrow nudge, and Delete', async () => {
    let lastPatch: Record<string, unknown> | null = null;
    let deletedId: string | null = null;

    server.use(
      http.patch(`${API_BASE}/issue-pages/42/layout/canvas/placements/801`, async ({ request }) => {
        lastPatch = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ id: 801 });
      }),
      http.delete(`${API_BASE}/issue-pages/42/layout/canvas/placements/:id`, ({ params }) => {
        deletedId = String(params.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />,
    );

    await screen.findByTestId('maquetacion-page');

    // Tool shortcuts
    fireEvent.keyDown(window, { key: 'a' });
    expect(screen.getByTestId('mq-tool-direct_select')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(window, { key: 't' });
    expect(screen.getByTestId('mq-tool-text')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(window, { key: '\\' });
    expect(screen.getByTestId('mq-tool-rule')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(window, { key: 'f' });
    expect(screen.getByTestId('mq-tool-box')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(window, { key: 'v' });
    expect(screen.getByTestId('mq-tool-select')).toHaveAttribute('aria-pressed', 'true');

    // Ctrl+D opens Contenido panel
    fireEvent.keyDown(window, { key: 'd', ctrlKey: true });
    expect(await screen.findByTestId('mq-content-panel')).toBeInTheDocument();

    // Select placement 801 -> Shift+ArrowRight nudges +5 mm
    fireEvent.click(screen.getByTestId('mq-placement-801'));
    fireEvent.keyDown(window, { key: 'ArrowRight', shiftKey: true });
    await waitFor(() => {
      expect(lastPatch).toMatchObject({ pos_left: 25, pos_top: 40 });
    });

    // Delete key removes placement via MB1
    fireEvent.keyDown(window, { key: 'Delete' });
    await waitFor(() => {
      expect(deletedId).toBe('801');
    });
  });

  it('reacts to SSE asset.content_changed, page.changed, and print_output.stale events (§4.8)', async () => {
    let fitCalls = 0;
    let docCalls = 0;
    let outputCalls = 0;

    server.use(
      http.post(`${API_BASE}/compose/fit`, () => {
        fitCalls += 1;
        return HttpResponse.json({ asset_id: 901, source: 'saved', elapsed_ms: 5, fields: [] });
      }),
      http.get(`${API_BASE}/issue-pages/42/layout/document`, () => {
        docCalls += 1;
        return HttpResponse.json(sampleDoc);
      }),
      http.get(`${API_BASE}/issue-pages/42/layout/print-outputs`, () => {
        outputCalls += 1;
        return HttpResponse.json([]);
      }),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />,
    );

    await screen.findByTestId('maquetacion-page');
    fireEvent.click(screen.getByRole('tab', { name: 'Salida' }));
    await screen.findByTestId('mq-output-panel');

    const fitBefore = fitCalls;
    const docBefore = docCalls;
    const outputBefore = outputCalls;

    emitLiveEvent('asset.content_changed', { asset_id: 901 });
    await waitFor(() => {
      expect(fitCalls).toBeGreaterThan(fitBefore);
    });

    emitLiveEvent('page.changed', { page_id: 42 });
    await waitFor(() => {
      expect(docCalls).toBeGreaterThan(docBefore);
    });

    emitLiveEvent('print_output.stale', { page_id: 42 });
    await waitFor(() => {
      expect(outputCalls).toBeGreaterThan(outputBefore);
    });
  });

  it('supports accessible vertical toolbar roving tabindex navigation (ArrowDown/ArrowUp/Home/End)', async () => {
    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />,
    );

    const toolbar = await screen.findByTestId('maquetacion-toolbar');
    expect(toolbar).toHaveAttribute('role', 'toolbar');
    expect(toolbar).toHaveAttribute('aria-orientation', 'vertical');

    const selectBtn = screen.getByTestId('mq-tool-select');
    const directBtn = screen.getByTestId('mq-tool-direct_select');
    const exclusionBtn = screen.getByTestId('mq-tool-exclusion');

    selectBtn.focus();
    expect(selectBtn).toHaveFocus();

    fireEvent.keyDown(toolbar, { key: 'ArrowDown' });
    expect(directBtn).toHaveFocus();
    expect(directBtn).toHaveAttribute('tabindex', '0');
    expect(selectBtn).toHaveAttribute('tabindex', '-1');

    fireEvent.keyDown(toolbar, { key: 'End' });
    expect(exclusionBtn).toHaveFocus();

    fireEvent.keyDown(toolbar, { key: 'Home' });
    expect(selectBtn).toHaveFocus();
  });
});
