import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MaquetacionPage } from '@/features/maquetacion/pages/MaquetacionPage';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import type {
  CanvasRead,
  ComposeFitRead,
  LinkedAssetRead,
  PageDocumentRead,
  ReservationRead,
} from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import '@/shared/i18n';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

const REV_1 = 'a'.repeat(64);
const RES_ID = '44444444-4444-4444-8444-444444444444';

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
  web_canvas_state: {
    schema_version: 1,
    frames: [],
    exclusions: [],
    chains: [],
    slots: [{ id: 'slot-lead', left: 12, top: 20, width: 120, height: 80, role: 'lead' }],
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
        dossiers: { items: [{ id: 1, name: 'Política', slugline: 'pol' }], total: 1, limit: 50, offset: 0 },
        approved_ads: [],
      }),
    ),
    http.get(`${API_BASE}/assets`, () =>
      HttpResponse.json({
        items: [
          { id: 901, name: 'Crónica central', asset_type: 'article' },
          { id: 902, name: 'Foto principal', asset_type: 'image' },
        ],
        total: 2,
        limit: 50,
        offset: 0,
      }),
    ),
    http.get(`${API_BASE}/issue-pages/42/layout/canvas/linked-assets`, () =>
      HttpResponse.json<LinkedAssetRead[]>([
        {
          placement_id: 701,
          asset_id: 901,
          asset_type: 'article',
          major_version: 2,
          minor_version: 0,
          fit: null,
        },
      ]),
    ),
    http.post(`${API_BASE}/compose/fit`, () =>
      HttpResponse.json<ComposeFitRead>({
        asset_id: 901,
        source: 'saved',
        elapsed_ms: 12,
        fields: [
          {
            field: 'body',
            placement_ids: [701],
            method: 'engine',
            reason: null,
            char_count: 1400,
            char_capacity: 1200,
            overflow_chars: 200,
            status: 'overset',
            lines_used: 44,
            lines_available: 40,
            delta_lines: 4,
            warnings: [],
          },
        ],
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
  );
});

describe('MQ3 Contenido — previews, fit overset, Contenido panel, Vínculos & Redacción', () => {
  it('shows red + overset badge from POST /compose/fit and opens Redacción on Text tool double-click', async () => {
    const onOpenInRedaccion = vi.fn();

    renderWithProviders(
      <MaquetacionPage
        pageId={42}
        issueId={10}
        brandId={1}
        enableLiveEvents={false}
        onOpenInRedaccion={onOpenInRedaccion}
      />,
    );

    expect(await screen.findByTestId('mq-overset-701')).toHaveTextContent('+');

    // Switch to Text tool (T) and double-click article box -> opens Redacción
    fireEvent.click(screen.getByTestId('mq-tool-text'));
    fireEvent.doubleClick(screen.getByTestId('mq-placement-701'));
    expect(onOpenInRedaccion).toHaveBeenCalledWith(901);
  });

  it('places a Destacado (highlights / pull_quote) and surfaces 403/409 verbatim on image placement', async () => {
    let lastPlacedBody: Record<string, unknown> | null = null;
    server.use(
      http.post(`${API_BASE}/issue-pages/42/layout/canvas/placements`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        lastPlacedBody = body;
        if (body.asset_id === 902) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Forbidden',
              status: 403,
              instance: '/issue-pages/42/layout/canvas/placements',
              detail: 'Sin permiso para avanzar la imagen en el workflow',
            },
            { status: 403 },
          );
        }
        return HttpResponse.json({ id: 702 }, { status: 201 });
      }),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />,
    );

    await screen.findByTestId('maquetacion-page');
    fireEvent.click(screen.getByRole('tab', { name: 'Contenido' }));

    const highlightBtn = await screen.findByTestId('mq-place-highlight-901');
    fireEvent.click(highlightBtn);

    await waitFor(() => {
      expect(lastPlacedBody).toMatchObject({
        asset_id: 901,
        article_field: 'highlights',
        style_role: 'pull_quote',
      });
    });

    // Wait for first placement to finish before placing image 902
    await waitFor(() => {
      expect(screen.getByTestId('mq-place-asset-902')).not.toBeDisabled();
    });

    // Placing image 902 returns 403 -> shown verbatim
    fireEvent.click(screen.getByTestId('mq-place-asset-902'));
    expect(await screen.findByTestId('mq-error-alert')).toHaveTextContent(
      'Sin permiso para avanzar la imagen en el workflow',
    );
  });

  it('shows outdated pinned link with ΔL in Vínculos and unpins on Actualizar vínculo', async () => {
    let patchBody: Record<string, unknown> | null = null;
    server.use(
      http.patch(`${API_BASE}/issue-pages/42/layout/canvas/placements/701`, async ({ request }) => {
        patchBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ id: 701 });
      }),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />,
    );

    await screen.findByTestId('maquetacion-page');
    fireEvent.click(screen.getByRole('tab', { name: 'Vínculos' }));

    expect(await screen.findByTestId('mq-link-outdated-701')).toBeInTheDocument();
    expect(screen.getByTestId('mq-link-delta-701')).toHaveTextContent('ΔL +4');

    fireEvent.click(screen.getByTestId('mq-update-link-701'));

    await waitFor(() => {
      expect(patchBody).toMatchObject({
        revision: REV_1,
        reservation_id: RES_ID,
        pinned_major_version: null,
        pinned_minor_version: null,
      });
    });
  });
});
