import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MaquetacionPage } from '@/features/maquetacion/pages/MaquetacionPage';
import {
  formatFolioPreview,
  linkPlacementsInChains,
  removePlacementFromChains,
} from '@/features/maquetacion/utils/documentState';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import type { CanvasRead, PageDocumentRead, ReservationRead } from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import '@/shared/i18n';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

const REV_1 = 'a'.repeat(64);
const REV_2 = 'b'.repeat(64);
const RES_ID = '33333333-3333-4333-8333-333333333333';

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

const emptyCanvas: CanvasRead = {
  page_id: 42,
  width: 280,
  height: 380,
  template_id: null,
  revision: REV_1,
  web_canvas_state: {},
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
      id: 601,
      issue_page_id: 42,
      layout_asset_id: null,
      placed_asset_id: 901,
      ad_booking_id: null,
      placement_type: 'article_frame',
      element_guid: 'g-601',
      element_name: 'Caja 1',
      frame_id: null,
      frame_order: 1,
      layer_name: null,
      pos_left: 12,
      pos_top: 50,
      width: 80,
      height: 100,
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
    {
      id: 602,
      issue_page_id: 42,
      layout_asset_id: null,
      placed_asset_id: 901,
      ad_booking_id: null,
      placement_type: 'article_frame',
      element_guid: 'g-602',
      element_name: 'Caja 2',
      frame_id: null,
      frame_order: 2,
      layer_name: null,
      pos_left: 100,
      pos_top: 50,
      width: 80,
      height: 100,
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
  z_order: [
    { kind: 'placement', id: '601', z: 1 },
    { kind: 'placement', id: '602', z: 2 },
  ],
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
    http.get(`${API_BASE}/issue-pages/42/layout/canvas`, () => HttpResponse.json(emptyCanvas)),
    http.get(`${API_BASE}/issue-pages/42/layout/document`, () => HttpResponse.json(sampleDoc)),
    http.get(`${API_BASE}/issue-pages/42/layout/canvas/ads`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/issues/10`, () =>
      HttpResponse.json({
        id: 10,
        brand_id: 1,
        name: 'Edición 10',
        publication_date: '2026-12-03',
        status: 'open',
      }),
    ),
    http.get(`${API_BASE}/brands/1`, () =>
      HttpResponse.json({
        id: 1,
        name: 'La República',
        code: 'LR',
        grid_config: { columns: 6, gutter_mm: 4 },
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

describe('MQ2 Documento — folio MQ-D3 & chains pure helpers', () => {
  it('formats mirrored folio by page parity in Spanish (MQ-D3)', () => {
    const even = formatFolioPreview('12', 12, '2026-12-03', 'La República');
    expect(even.parity).toBe('even');
    expect(even.text).toBe('12 | Jueves, 3 de diciembre de 2026 | La República');

    const odd = formatFolioPreview('13', 13, '2026-12-03', 'La República');
    expect(odd.parity).toBe('odd');
    expect(odd.text).toBe('La República | Jueves, 3 de diciembre de 2026 | 13');
  });

  it('links and removes placements in chains without cycles', () => {
    const c1 = linkPlacementsInChains([], 601, 602);
    expect(c1).toEqual([[601, 602]]);
    const c2 = linkPlacementsInChains(c1, 602, 601); // cycle ignored
    expect(c2).toEqual([[601, 602]]);
    const c3 = removePlacementFromChains(c2, 602);
    expect(c3).toEqual([]);
  });
});

describe('MQ2 Documento — frames, chains, 409 conflict, templates, MB1 delete & undo', () => {
  it('draws a folio frame with implicit reservation, saves v1 debounced, and handles 409 without blind retry', async () => {
    let putCalls = 0;
    let lastBody: Record<string, unknown> | null = null;
    server.use(
      http.put(`${API_BASE}/issue-pages/42/layout/canvas`, async ({ request }) => {
        putCalls += 1;
        lastBody = (await request.json()) as Record<string, unknown>;
        if (putCalls === 1) {
          return HttpResponse.json<CanvasRead>({
            ...emptyCanvas,
            revision: REV_2,
            web_canvas_state: (lastBody.web_canvas_state as CanvasRead['web_canvas_state']) ?? {},
          });
        }
        return HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Conflict',
            status: 409,
            instance: '/issue-pages/42/layout/canvas',
            detail: 'Revision mismatch',
          },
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
        draftDebounceMs={20}
      />,
    );

    const folioTool = await screen.findByTestId('mq-tool-folio');
    fireEvent.click(folioTool);

    const stage = screen.getByTestId('maquetacion-page-stage');
    fireEvent.click(stage, { clientX: 50, clientY: 20 });

    await waitFor(() => {
      expect(putCalls).toBe(1);
    });
    expect(lastBody).toMatchObject({
      revision: REV_1,
      reservation_id: RES_ID,
      web_canvas_state: { schema_version: 1 },
    });

    // Undo (Ctrl+Z) triggers PUT #2 which returns 409 -> shows conflict notice and clears undo stack
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(await screen.findByTestId('mq-conflict-alert')).toHaveTextContent(
      'La página cambió en otra sesión',
    );
    expect(putCalls).toBe(2); // never retried blindly
  });

  it('links two frames of the same article via chain ports and deletes a placement via MB1 DELETE', async () => {
    let savedChains: unknown = null;
    let deletedBody: unknown = null;

    server.use(
      http.put(`${API_BASE}/issue-pages/42/layout/canvas`, async ({ request }) => {
        const body = (await request.json()) as { web_canvas_state: { chains: unknown } };
        savedChains = body.web_canvas_state.chains;
        return HttpResponse.json<CanvasRead>({ ...emptyCanvas, revision: REV_2 });
      }),
      http.delete(
        `${API_BASE}/issue-pages/42/layout/canvas/placements/601`,
        async ({ request }) => {
          deletedBody = await request.json();
          return new HttpResponse(null, { status: 204 });
        },
      ),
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

    const port1 = await screen.findByTestId('mq-chain-port-601');
    const port2 = screen.getByTestId('mq-chain-port-602');
    fireEvent.click(port1);
    fireEvent.click(port2);

    await waitFor(() => {
      expect(savedChains).toEqual([[601, 602]]);
    });

    // Select placement 601 and delete via MB1
    fireEvent.click(screen.getByTestId('mq-placement-601'));
    const deleteBtn = await screen.findByTestId('mq-delete-placement-btn');
    fireEvent.click(deleteBtn);

    await waitFor(() => {
      expect(deletedBody).toEqual({ revision: REV_2, reservation_id: RES_ID });
    });
  });

  it('applies a brand template when draft is empty', async () => {
    let appliedPayload: unknown = null;
    server.use(
      http.get(`${API_BASE}/brands/1/layout-templates`, () =>
        HttpResponse.json({
          items: [
            {
              id: 77,
              brand_id: 1,
              name: 'Portada 6 col',
              width: 280,
              height: 380,
              columns_count: 6,
            },
          ],
          total: 1,
          limit: 50,
          offset: 0,
        }),
      ),
      http.put(`${API_BASE}/issue-pages/42/layout/canvas/template`, async ({ request }) => {
        appliedPayload = await request.json();
        return HttpResponse.json<CanvasRead>({
          ...emptyCanvas,
          template_id: 77,
          revision: REV_2,
        });
      }),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />,
    );

    await screen.findByTestId('maquetacion-page');
    fireEvent.click(screen.getByRole('tab', { name: 'Plantillas' }));

    const applyBtn = await screen.findByTestId('mq-apply-template-77');
    fireEvent.click(applyBtn);

    await waitFor(() => {
      expect(appliedPayload).toEqual({
        revision: REV_1,
        reservation_id: RES_ID,
        template_id: 77,
      });
    });
  });
});
