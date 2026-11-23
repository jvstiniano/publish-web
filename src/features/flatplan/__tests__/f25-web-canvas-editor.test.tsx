import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PageDetailDrawer } from '@/features/flatplan/components/PageDetailDrawer';
import { WebCanvasEditor } from '@/features/flatplan/components/WebCanvasEditor';
import { WebCanvasPage } from '@/features/flatplan/pages/WebCanvasPage';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import type {
  CanvasRead,
  LayoutTemplateRead,
  PageRead,
  ReservationRead,
} from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import '@/shared/i18n';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

const REV_1 = 'a'.repeat(64);
const REV_2 = 'b'.repeat(64);
const REV_3 = 'c'.repeat(64);
const RES_ID = '11111111-1111-4111-8111-111111111111';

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

function renderWithProviders(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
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
}

const webCanvasPage: PageRead = {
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

const sampleTemplates: Array<LayoutTemplateRead> = [
  {
    id: 7,
    brand_id: 1,
    section_id: null,
    name: 'Portada Web 5 col',
    template_type: 'full_page',
    engine_type: 'web_canvas',
    columns_span: 5,
    modules_span: 6,
    web_schema: { columns: 5, gutter_mm: 4 },
    native_storage_key: null,
    preview_storage_key: null,
    is_active: true,
    created_at: '2026-11-20T00:00:00Z',
  },
  {
    id: 8,
    brand_id: 1,
    section_id: 21,
    name: 'InDesign Only',
    template_type: 'full_page',
    engine_type: 'indesign',
    columns_span: 5,
    modules_span: 6,
    web_schema: {},
    native_storage_key: 'tpl/8.indt',
    preview_storage_key: null,
    is_active: true,
    created_at: '2026-11-20T00:00:00Z',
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
    http.get(`${API_BASE}/issues/101`, () =>
      HttpResponse.json({
        id: 101,
        brand_id: 1,
        channel_id: 10,
        name: 'Edición 23/11',
        issue_date: '2026-11-23',
        deadline: '2026-11-23T22:00:00Z',
        expected_pages: 16,
        is_current: true,
        overrule_brand_sections: false,
        config: {},
        created_at: '2026-11-20T00:00:00Z',
      }),
    ),
    http.get(`${API_BASE}/issues/101/flatplan/pages/10`, () => HttpResponse.json(webCanvasPage)),
    http.get(`${API_BASE}/brands/1/layout-templates`, () =>
      HttpResponse.json({
        items: sampleTemplates,
        total: sampleTemplates.length,
        limit: 100,
        offset: 0,
      }),
    ),
    http.get(`${API_BASE}/issue-pages/10/placements`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/issue-pages/10/layout/canvas/linked-assets`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/issue-pages/10/layout/canvas/ads`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/workflow-states`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/issues/101/workflow-states`, () => HttpResponse.json([])),
    http.delete(
      `${API_BASE}/issue-pages/10/layout/canvas/reservation/:reservationId`,
      () => new HttpResponse(null, { status: 204 }),
    ),
  );
});

describe('F25 WebCanvasEditor, WebCanvasPage & PageDetailDrawer integration', () => {
  it('acquires reservation, saves draft with revision, and releases reservation explicitly and on unmount', async () => {
    let savedBody: Record<string, unknown> | null = null;
    const releasedIds: Array<string> = [];

    server.use(
      http.get(`${API_BASE}/issue-pages/10/layout/canvas`, () =>
        HttpResponse.json<CanvasRead>({
          page_id: 10,
          width: 280,
          height: 390,
          template_id: null,
          revision: REV_1,
          web_canvas_state: { guides: true },
        }),
      ),
      http.put(`${API_BASE}/issue-pages/10/layout/canvas/reservation`, () =>
        HttpResponse.json<ReservationRead>({
          page_id: 10,
          reservation_id: RES_ID,
          expires_at: '2026-11-23T18:00:00Z',
        }),
      ),
      http.put(`${API_BASE}/issue-pages/10/layout/canvas`, async ({ request }) => {
        savedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json<CanvasRead>({
          page_id: 10,
          width: 280,
          height: 390,
          template_id: null,
          revision: REV_2,
          web_canvas_state: savedBody.web_canvas_state as Record<string, never>,
        });
      }),
      http.delete(
        `${API_BASE}/issue-pages/10/layout/canvas/reservation/:reservationId`,
        ({ params }) => {
          releasedIds.push(String(params.reservationId));
          return new HttpResponse(null, { status: 204 });
        },
      ),
    );

    const { unmount } = renderWithProviders(
      <WebCanvasPage pageId={10} issueId={101} brandId={1} />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('web-canvas-reservation-active')).toBeInTheDocument();
    });
    expect(screen.getByText(new RegExp(REV_1.slice(0, 12)))).toBeInTheDocument();

    const jsonInput = screen.getByLabelText('Estado del lienzo (web_canvas_state)');
    fireEvent.change(jsonInput, {
      target: { value: '{"guides":false,"columns":5}' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));

    await waitFor(() => {
      expect(savedBody).toEqual({
        revision: REV_1,
        reservation_id: RES_ID,
        web_canvas_state: { guides: false, columns: 5 },
      });
    });
    await waitFor(() => {
      expect(screen.getByText(new RegExp(REV_2.slice(0, 12)))).toBeInTheDocument();
    });

    // Release explicitly
    fireEvent.click(screen.getByRole('button', { name: 'Liberar reserva' }));
    await waitFor(() => {
      expect(releasedIds).toEqual([RES_ID]);
    });

    // Re-acquire and verify unmount also releases
    fireEvent.click(screen.getByRole('button', { name: 'Tomar reserva' }));
    await waitFor(() => {
      expect(screen.getByTestId('web-canvas-reservation-active')).toBeInTheDocument();
    });

    unmount();
    await waitFor(() => {
      expect(releasedIds).toHaveLength(2);
    });
  });

  it('switches to read-only mode when reservation returns 409 from another session', async () => {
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
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Conflict',
            status: 409,
            instance: '/issue-pages/10/layout/canvas/reservation',
            detail: 'Page is currently reserved by another user.',
          },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );

    renderWithProviders(<WebCanvasEditor pageId={10} issueId={101} brandId={1} page={webCanvasPage} />);

    await waitFor(() => {
      expect(screen.getByTestId('web-canvas-readonly-banner')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Guardar borrador' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Aplicar plantilla' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tomar reserva' })).toBeEnabled();
  });

  it('preserves local edits on 409 revision conflict, reloads server revision, and saves over new revision', async () => {
    let currentServerRevision = REV_1;
    const savedBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.get(`${API_BASE}/issue-pages/10/layout/canvas`, () =>
        HttpResponse.json<CanvasRead>({
          page_id: 10,
          width: 280,
          height: 390,
          template_id: null,
          revision: currentServerRevision,
          web_canvas_state:
            currentServerRevision === REV_1
              ? { titleZone: 'v1' }
              : { titleZone: 'from-other-session' },
        }),
      ),
      http.put(`${API_BASE}/issue-pages/10/layout/canvas/reservation`, () =>
        HttpResponse.json<ReservationRead>({
          page_id: 10,
          reservation_id: RES_ID,
          expires_at: '2026-11-23T18:00:00Z',
        }),
      ),
      http.put(`${API_BASE}/issue-pages/10/layout/canvas`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        savedBodies.push(body);
        if (body.revision === REV_1) {
          currentServerRevision = REV_2;
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Conflict',
              status: 409,
              instance: '/issue-pages/10/layout/canvas',
              detail: 'Revision mismatch.',
            },
            { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
          );
        }
        return HttpResponse.json<CanvasRead>({
          page_id: 10,
          width: 280,
          height: 390,
          template_id: null,
          revision: REV_3,
          web_canvas_state: body.web_canvas_state as Record<string, never>,
        });
      }),
    );

    renderWithProviders(<WebCanvasEditor pageId={10} issueId={101} brandId={1} page={webCanvasPage} />);

    await waitFor(() => {
      expect(screen.getByTestId('web-canvas-reservation-active')).toBeInTheDocument();
    });

    const jsonInput = screen.getByLabelText(
      'Estado del lienzo (web_canvas_state)',
    ) as HTMLTextAreaElement;
    fireEvent.change(jsonInput, { target: { value: '{"localEdit":true}' } });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));

    await waitFor(() => {
      expect(screen.getByTestId('web-canvas-revision-conflict')).toBeInTheDocument();
    });
    // Local edit must NOT be lost!
    expect(jsonInput.value).toBe('{"localEdit":true}');

    fireEvent.click(screen.getByRole('button', { name: 'Recargar del servidor' }));
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Conservar mis cambios sobre la nueva revisión' }),
      ).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'Conservar mis cambios sobre la nueva revisión' }),
    );
    expect(jsonInput.value).toBe('{"localEdit":true}');

    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => {
      expect(savedBodies).toHaveLength(2);
    });
    expect(savedBodies[1]).toEqual({
      revision: REV_2,
      reservation_id: RES_ID,
      web_canvas_state: { localEdit: true },
    });
  });

  it('applies compatible full_page web template on empty draft and disables template apply when non-empty', async () => {
    let appliedBody: Record<string, unknown> | null = null;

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
      http.put(`${API_BASE}/issue-pages/10/layout/canvas/template`, async ({ request }) => {
        appliedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json<CanvasRead>({
          page_id: 10,
          width: 280,
          height: 390,
          template_id: 7,
          revision: REV_2,
          web_canvas_state: { columns: 5, gutter_mm: 4 },
        });
      }),
    );

    renderWithProviders(<WebCanvasEditor pageId={10} issueId={101} brandId={1} page={webCanvasPage} />);

    await waitFor(() => {
      expect(screen.getByTestId('web-canvas-reservation-active')).toBeInTheDocument();
    });

    const templateSelect = screen.getByRole('combobox', {
      name: 'Plantilla de página completa (web / híbrida)',
    });
    fireEvent.click(templateSelect);
    // Compatible web_canvas template should appear; indesign template should be filtered out
    expect(screen.queryByText('InDesign Only')).not.toBeInTheDocument();
    const webOption = await screen.findByText('Portada Web 5 col');
    fireEvent.click(webOption);

    fireEvent.click(screen.getByRole('button', { name: 'Aplicar plantilla' }));

    await waitFor(() => {
      expect(appliedBody).toEqual({
        revision: REV_1,
        reservation_id: RES_ID,
        template_id: 7,
      });
    });

    // Now draft is non-empty, so applying another template is disabled
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Aplicar plantilla' })).toBeDisabled();
    });
    expect(
      screen.getByText('Solo se puede aplicar una plantilla cuando el borrador está vacío ({}).'),
    ).toBeInTheDocument();
  });

  it('shows wrong-engine warning for non-web_canvas pages and triggers drawer launcher for web_canvas pages', async () => {
    const onOpenWebCanvas = vi.fn();
    server.use(
      http.get(`${API_BASE}/issues/101/annotations`, () =>
        HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/annotations`, () =>
        HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
      ),
    );

    renderWithProviders(
      <WebCanvasEditor
        pageId={10}
        issueId={101}
        brandId={1}
        page={{ ...webCanvasPage, layout_engine: 'indesign' }}
      />,
    );

    expect(screen.getByTestId('web-canvas-wrong-engine')).toBeInTheDocument();

    renderWithProviders(
      <PageDetailDrawer
        opened
        onClose={() => {}}
        issueId={101}
        brandId={1}
        page={webCanvasPage}
        templates={[]}
        onOpenWebCanvas={onOpenWebCanvas}
      />,
    );

    const openBtn = await screen.findByTestId('open-web-canvas-btn');
    fireEvent.click(openBtn);
    expect(onOpenWebCanvas).toHaveBeenCalledWith(webCanvasPage);
  });
});
