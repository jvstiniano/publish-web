import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MaquetacionPage } from '@/features/maquetacion/pages/MaquetacionPage';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import type { CanvasRead, PageDocumentRead, PrintOutputRead } from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import '@/shared/i18n';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

const REV_1 = 'a'.repeat(64);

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
  placements: [],
  z_order: [],
  problems: [
    {
      code: 'off_grid',
      ref: 'placement:701',
      message: 'La caja está fuera de la retícula de marca',
    },
  ],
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
    http.get(`${API_BASE}/issues/10`, () =>
      HttpResponse.json({ id: 10, brand_id: 1, name: 'Edición 10', status: 'open' }),
    ),
    http.get(`${API_BASE}/issues/10/workflow-states`, () =>
      HttpResponse.json([
        { id: 1, name: 'En diseño', asset_type: 'layout', is_output_trigger: false },
        { id: 2, name: 'A imprenta', asset_type: 'layout', is_output_trigger: true },
      ]),
    ),
    http.get(`${API_BASE}/workflow-states/1/transitions`, () =>
      HttpResponse.json([
        {
          id: 10,
          from_state_id: 1,
          to_state_id: 2,
          direction: 'forward',
          created_at: '2026-12-01T10:00:00Z',
        },
      ]),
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
    http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
      HttpResponse.json({
        permissions: ['read', 'edit_geometry', 'change_state_forward', 'change_state_backward'],
      }),
    ),
  );
});

describe('MQ4 Salida — Comprobación, Enviar a…, polling Salida, separaciones y reintento', () => {
  it('displays non-blocking document problems in Comprobación panel', async () => {
    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} />,
    );

    await screen.findByTestId('maquetacion-page');
    fireEvent.click(screen.getByRole('tab', { name: 'Comprobación' }));

    expect(await screen.findByTestId('mq-problem-off_grid')).toHaveTextContent(
      'La caja está fuera de la retícula de marca',
    );
  });

  it('sends page to output state, polls pending output until ready, loads C separation, and retries', async () => {
    let statePayload: unknown = null;
    let outputCalls = 0;
    let retryCalled = false;

    server.use(
      http.post(`${API_BASE}/issue-pages/42/layout/state`, async ({ request }) => {
        statePayload = await request.json();
        return HttpResponse.json({ page_id: 42, state_id: 2 });
      }),
      http.get(`${API_BASE}/issue-pages/42/layout/print-outputs`, () => {
        outputCalls += 1;
        if (outputCalls === 1) {
          return HttpResponse.json<PrintOutputRead[]>([
            {
              id: 9001,
              output_number: 1,
              page_number: '12',
              state_id: 2,
              status: 'pending',
              available: false,
              stale: false,
              report: null,
              separations: [],
              failure_code: null,
              failure_detail: null,
              created_at: '2026-12-03T15:00:00Z',
              completed_at: null,
            },
          ]);
        }
        return HttpResponse.json<PrintOutputRead[]>([
          {
            id: 9001,
            output_number: 1,
            page_number: '12',
            state_id: 2,
            status: 'ready',
            available: true,
            stale: false,
            report: { pages: 1, inks: ['c', 'm', 'y', 'k'] },
            separations: ['c', 'm', 'y', 'k'],
            failure_code: null,
            failure_detail: null,
            created_at: '2026-12-03T15:00:00Z',
            completed_at: '2026-12-03T15:00:05Z',
          },
        ]);
      }),
      http.get(`${API_BASE}/issue-pages/42/layout/print-outputs/9001/separations/c`, () =>
        new HttpResponse(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }), {
          status: 200,
          headers: { 'Content-Type': 'image/png' },
        }),
      ),
      http.post(`${API_BASE}/issue-pages/42/layout/print-outputs/retry`, () => {
        retryCalled = true;
        return HttpResponse.json({ id: 9002 }, { status: 202 });
      }),
    );

    renderWithProviders(
      <MaquetacionPage
        pageId={42}
        issueId={10}
        brandId={1}
        enableLiveEvents={false}
        printPollIntervalMs={30}
      />,
    );

    const sendBtn = await screen.findByTestId('mq-send-to-btn');
    fireEvent.click(sendBtn);
    const toPrintItem = await screen.findByTestId('mq-send-state-2');
    fireEvent.click(toPrintItem);

    await waitFor(() => {
      expect(statePayload).toEqual({ state_id: 2 });
    });

    // Polling transitions output #9001 from pending -> ready with download enabled
    await waitFor(() => {
      expect(screen.getByTestId('mq-download-pdf-9001')).not.toBeDisabled();
    });
    expect(screen.getByTestId('mq-output-report-9001')).toBeInTheDocument();

    // Load C separation preview
    fireEvent.click(screen.getByTestId('mq-sep-9001-c'));
    expect(await screen.findByTestId('mq-sep-preview-9001')).toBeInTheDocument();

    // Retry output
    fireEvent.click(screen.getByTestId('mq-retry-output-btn'));
    await waitFor(() => {
      expect(retryCalled).toBe(true);
    });
  });
});
