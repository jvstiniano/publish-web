import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EditorialContextProvider } from '@/app/context/EditorialContext';
import { FlatplanPage } from '@/features/flatplan/pages/FlatplanPage';
import { configureApiClient } from '@/shared/api/client';
import type { FlatplanRead, PageRead } from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import { DEFAULT_SECTION_COLOR } from '@/shared/ui/theme/color';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import '@/shared/i18n';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

function createAdminJwt(): string {
  const now = Math.floor(Date.now() / 1000);
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({
      sub: '1',
      username: 'admin',
      adm: true,
      grp: [1],
      iat: now,
      exp: now + 900,
    }),
  );
  return `${header}.${payload}.sig`;
}

function renderFlatplanApp(ui: ReactNode) {
  const testQueryClient = new QueryClient({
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
      <QueryClientProvider client={testQueryClient}>
        <EditorialContextProvider>{ui}</EditorialContextProvider>
      </QueryClientProvider>
    </MantineProvider>,
  );
}

const sampleBrand = {
  id: 1,
  name: 'Diario Central',
  code: 'DC',
  description: null,
  email_notifications: true,
  reading_order_reversed: false,
  auto_purge_trash_days: 30,
  deadline_soft_enabled: false,
  deadline_soft_lead_minutes: 120,
  artwork_alert_lead_minutes: 60,
  grid_config: {
    columns: 5,
    modules_per_col: 6,
    page_width_mm: 280,
    page_height_mm: 390,
  },
  config: {},
  sort_order: 1,
  created_at: '2026-11-14T10:00:00Z',
};

const sampleChannel = {
  id: 10,
  brand_id: 1,
  name: 'Impreso',
  channel_type: 'print',
  publish_system: 'internal',
  description: null,
  relative_deadline_mins: -120,
  sort_order: 1,
  config: {},
  created_at: '2026-11-14T10:00:00Z',
};

const sampleIssue = {
  id: 101,
  brand_id: 1,
  channel_id: 10,
  name: 'Edición 14/11',
  code: 'ED-1114',
  publication_date: '2026-11-15',
  deadline: '2026-11-14T22:30:00Z',
  expected_pages: 4,
  is_active: true,
  is_current: true,
  overrule_brand_config: false,
  reading_order_reversed: false,
  description: null,
  metadata: {},
  sort_order: 1,
  created_at: '2026-11-14T10:00:00Z',
};

const sampleSection = {
  id: 501,
  brand_id: 1,
  issue_id: null,
  name: 'Portada',
  code: 'POR',
  color: DEFAULT_SECTION_COLOR,
  description: null,
  expected_pages: 2,
  relative_deadline_mins: -60,
  sort_order: 1,
  created_at: '2026-11-14T10:00:00Z',
};

const sampleTemplate = {
  id: 801,
  brand_id: 1,
  section_id: 501,
  name: 'Apertura 5 col',
  template_type: 'full_page',
  engine_type: 'web_canvas',
  columns_span: 5,
  modules_span: 6,
  web_schema: {},
  native_storage_key: null,
  preview_storage_key: null,
  is_active: true,
  created_at: '2026-11-14T10:00:00Z',
};

function makePage(order: number, overrides: Partial<PageRead> = {}): PageRead {
  return {
    id: 1000 + order,
    issue_id: 101,
    section_id: order === 1 ? 501 : null,
    template_id: null,
    layout_asset_id: null,
    state_id: null,
    page_number: String(order),
    page_order: order,
    is_spread_with_next: false,
    layout_engine: 'web_canvas',
    width: 280,
    height: 390,
    is_color: order !== 2,
    web_canvas_state: {},
    preview_storage_key: null,
    output_pdf_storage_key: null,
    metadata: {},
    updated_at: '2026-11-14T10:00:00Z',
    ...overrides,
  };
}

const initialFlatplan: FlatplanRead = {
  issue_id: 101,
  expected_pages: 4,
  page_count: 4,
  pages: [makePage(1), makePage(2), makePage(3), makePage(4)],
};

beforeAll(() => {
  configureApiClient(API_BASE);
  server.listen({ onUnhandledFrame: 'error' });
});

afterEach(() => {
  server.resetHandlers();
  sessionStore.clearSession();
});

afterAll(() => {
  server.close();
});

beforeEach(() => {
  sessionStore.setTokens({
    access_token: createAdminJwt(),
    refresh_token: 'refresh-admin',
    token_type: 'bearer',
    expires_in: 900,
  });

  server.use(
    http.get(`${API_BASE}/brands`, () =>
      HttpResponse.json({ items: [sampleBrand], total: 1, limit: 100, offset: 0 }),
    ),
    http.get(`${API_BASE}/brands/1/channels`, () => HttpResponse.json([sampleChannel])),
    http.get(`${API_BASE}/channels/10/issues`, () =>
      HttpResponse.json({ items: [sampleIssue], total: 1, limit: 50, offset: 0 }),
    ),
    http.get(`${API_BASE}/brands/1/sections`, () => HttpResponse.json([sampleSection])),
    http.get(`${API_BASE}/issues/101/sections`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/workflow-states`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/issues/101/workflow-states`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/layout-templates`, () =>
      HttpResponse.json({ items: [sampleTemplate], total: 1, limit: 50, offset: 0 }),
    ),
    http.get(`${API_BASE}/annotations`, () =>
      HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
    ),
    http.get(`${API_BASE}/issues/:issueId/flatplan/alerts`, () =>
      HttpResponse.json({ items: [] }),
    ),
  );
});

describe('F06 Visual Flatplan & Layout Templates', () => {
  it('shows empty state, generates flatplan updating cache without extra GET, and switches zoom levels', async () => {
    let flatplanGetCalls = 0;

    server.use(
      http.get(`${API_BASE}/issues/101/flatplan`, () => {
        flatplanGetCalls += 1;
        return HttpResponse.json({
          issue_id: 101,
          expected_pages: 4,
          page_count: 0,
          pages: [],
        });
      }),
      http.post(`${API_BASE}/issues/101/flatplan/generate`, () =>
        HttpResponse.json(initialFlatplan, { status: 201 }),
      ),
    );

    renderFlatplanApp(<FlatplanPage />);
    expect(document.title).toBe('Planillo | MyPublish');

    await waitFor(
      () => {
        expect(screen.getByText('Este ejemplar todavía no tiene planillo.')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    fireEvent.click(screen.getByRole('button', { name: /Generar planillo/i }));

    await waitFor(() => {
      expect(screen.getByTestId('flatplan-page-1001')).toBeInTheDocument();
      expect(screen.getByText('B/N')).toBeInTheDocument();
    });

    // Must update cache from generate response without triggering another GET
    expect(flatplanGetCalls).toBe(1);

    // Zoom selector changes thumbnail mode
    fireEvent.click(screen.getByText('Resumen'));
    expect(screen.getByTestId('flatplan-canvas')).toHaveAttribute('data-zoom', 'summary');
    fireEvent.click(screen.getByText('Detalle'));
    expect(screen.getByTestId('flatplan-canvas')).toHaveAttribute('data-zoom', 'detail');
  });

  it('supports reversed reading order badge, keyboard reordering sending all page_ids, and reverts on 409', async () => {
    let reorderAttempt = 0;
    const reorderBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.get(`${API_BASE}/channels/10/issues`, () =>
        HttpResponse.json({
          items: [{ ...sampleIssue, reading_order_reversed: true }],
          total: 1,
          limit: 50,
          offset: 0,
        }),
      ),
      http.get(`${API_BASE}/issues/101/flatplan`, () => HttpResponse.json(initialFlatplan)),
      http.post(`${API_BASE}/issues/101/flatplan/reorder`, async ({ request }) => {
        reorderAttempt += 1;
        const body = (await request.json()) as Record<string, unknown>;
        reorderBodies.push(body);

        if (reorderAttempt === 1) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Conflict',
              status: 409,
              instance: '/issues/101/flatplan/reorder',
              detail: 'Cannot break spread with placed ad.',
            },
            { status: 409 },
          );
        }

        return HttpResponse.json({
          issue_id: 101,
          expected_pages: 4,
          page_count: 4,
          pages: [
            makePage(1, { id: 1002, page_number: '1' }),
            makePage(2, { id: 1001, page_number: '2' }),
            makePage(3),
            makePage(4),
          ],
        });
      }),
    );

    renderFlatplanApp(<FlatplanPage />);
    expect(document.title).toBe('Planillo | MyPublish');

    await waitFor(
      () => {
        expect(screen.getByText('Lectura invertida')).toBeInTheDocument();
        expect(screen.getByTestId('flatplan-page-1001')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    // Keyboard reorder: Space to grab page 1001, ArrowRight to swap with 1002, Space to drop
    const page1 = screen.getByTestId('flatplan-page-1001');
    fireEvent.keyDown(page1, { key: ' ' });
    fireEvent.keyDown(page1, { key: 'ArrowRight' });
    fireEvent.keyDown(page1, { key: ' ' });

    await waitFor(() => {
      expect(reorderBodies.length).toBe(1);
    });
    expect(reorderBodies[0]).toEqual({ page_ids: [1002, 1001, 1003, 1004] });

    // On 409 conflict, ProblemAlert is shown and previous order is restored
    await waitFor(() => {
      expect(
        screen.getByText('No se pudo completar la operación por un conflicto con el estado actual.'),
      ).toBeInTheDocument();
    });
    const pagesAfterConflict = screen.getAllByTestId(/^flatplan-page-\d+$/);
    expect(pagesAfterConflict.map((el) => el.getAttribute('data-page-id'))).toEqual([
      '1001',
      '1002',
      '1003',
      '1004',
    ]);

    // Second reorder succeeds and updates cache
    fireEvent.keyDown(screen.getByTestId('flatplan-page-1001'), { key: ' ' });
    fireEvent.keyDown(screen.getByTestId('flatplan-page-1001'), { key: 'ArrowRight' });
    fireEvent.keyDown(screen.getByTestId('flatplan-page-1001'), { key: ' ' });

    await waitFor(() => {
      const pagesAfterSuccess = screen.getAllByTestId(/^flatplan-page-\d+$/);
      expect(pagesAfterSuccess.map((el) => el.getAttribute('data-page-id'))).toEqual([
        '1002',
        '1001',
        '1003',
        '1004',
      ]);
    });
  });

  it('handles spread insert/delete 409, range assignment, page update drawer, and layout templates ABM', async () => {
    const assignBody: { body: Record<string, unknown> | null } = { body: null };
    const pagePatchBody: { body: Record<string, unknown> | null } = { body: null };
    const templateCreateBody: { body: Record<string, unknown> | null } = { body: null };

    server.use(
      http.get(`${API_BASE}/issues/101/flatplan`, () => HttpResponse.json(initialFlatplan)),
      http.post(`${API_BASE}/issues/101/flatplan/assignments`, async ({ request }) => {
        assignBody.body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          ...initialFlatplan,
          pages: initialFlatplan.pages.map((p) => ({ ...p, section_id: 501 })),
        });
      }),
      http.delete(`${API_BASE}/issues/101/flatplan/spreads`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Conflict',
            status: 409,
            instance: '/issues/101/flatplan/spreads',
            detail: 'Active ad booking placed on page 2.',
          },
          { status: 409 },
        ),
      ),
      http.patch(`${API_BASE}/issues/101/flatplan/pages/1001`, async ({ request }) => {
        pagePatchBody.body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          makePage(1, {
            is_spread_with_next: Boolean(pagePatchBody.body.is_spread_with_next),
            template_id: (pagePatchBody.body.template_id as number | null) ?? null,
          }),
        );
      }),
      http.post(`${API_BASE}/brands/1/layout-templates`, async ({ request }) => {
        templateCreateBody.body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            ...sampleTemplate,
            id: 802,
            name: String(templateCreateBody.body.name),
          },
          { status: 201 },
        );
      }),
    );

    renderFlatplanApp(<FlatplanPage />);
    expect(document.title).toBe('Planillo | MyPublish');

    await waitFor(
      () => {
        expect(screen.getByTestId('flatplan-page-1001')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    // Assign section & folios by range
    fireEvent.click(screen.getByRole('button', { name: /Asignar sección y folios/i }));
    const assignDialog = await screen.findByRole('dialog');
    const secSelect = within(assignDialog).getByLabelText(/Sección/i, { selector: 'input' });
    fireEvent.click(secSelect);
    fireEvent.click(await screen.findByRole('option', { name: 'Portada' }));
    fireEvent.click(within(assignDialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(assignBody.body).toEqual({
        from_order: 1,
        to_order: 2,
        section_id: 501,
        folio_start: null,
      });
    });

    // Delete spreads -> 409
    fireEvent.click(screen.getByRole('button', { name: /Eliminar pliegos/i }));
    const deleteDialog = await screen.findByRole('dialog');
    fireEvent.click(within(deleteDialog).getByRole('button', { name: 'Eliminar' }));

    await waitFor(() => {
      expect(
        screen.getByText('No se pudo completar la operación por un conflicto con el estado actual.'),
      ).toBeInTheDocument();
    });

    // Open page detail drawer and save PATCH
    fireEvent.click(screen.getByRole('button', { name: /Editar página 1/i }));
    const pageDialog = await screen.findByRole('dialog');
    fireEvent.click(within(pageDialog).getByLabelText(/Doble página con la siguiente/i));
    fireEvent.click(within(pageDialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(pagePatchBody.body).not.toBeNull();
    });
    expect(pagePatchBody.body?.is_spread_with_next).toBe(true);

    // Switch to Layout Templates tab and create a template
    fireEvent.click(screen.getByRole('tab', { name: 'Plantillas de maquetación' }));
    await waitFor(() => {
      expect(screen.getByText('Apertura 5 col')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Nueva plantilla/i }));
    const tplDialog = await screen.findByRole('dialog');
    fireEvent.change(within(tplDialog).getByLabelText(/^Nombre/i), {
      target: { value: 'Doble central' },
    });
    fireEvent.click(within(tplDialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(templateCreateBody.body?.name).toBe('Doble central');
    });
  });

  it('inherits brand page aspect ratio, reading_order_reversed, and template grid spans', async () => {
    const inheritedBrand = {
      ...sampleBrand,
      reading_order_reversed: true,
      grid_config: {
        columns: 7,
        modules_per_col: 10,
        page_width_mm: 280,
        page_height_mm: 410,
      },
    };
    const templateCreateBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.get(`${API_BASE}/brands`, () =>
        HttpResponse.json({ items: [inheritedBrand], total: 1, limit: 100, offset: 0 }),
      ),
      http.get(`${API_BASE}/issues/101/flatplan`, () =>
        HttpResponse.json({
          issue_id: 101,
          expected_pages: 2,
          page_count: 2,
          pages: [
            makePage(1, { width: 0, height: 0 }),
            makePage(2, { width: 280, height: 410 }),
          ],
        }),
      ),
      http.post(`${API_BASE}/brands/1/layout-templates`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        templateCreateBodies.push(body);
        return HttpResponse.json(
          {
            ...sampleTemplate,
            id: 803,
            name: String(body.name),
            columns_span: Number(body.columns_span),
            modules_span: Number(body.modules_span),
          },
          { status: 201 },
        );
      }),
    );

    renderFlatplanApp(<FlatplanPage />);
    expect(document.title).toBe('Planillo | MyPublish');

    const pageOne = await screen.findByTestId('flatplan-page-1001');
    expect(pageOne.style.aspectRatio).toBe('280 / 410');
    expect(screen.getByText(/Lectura invertida/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Plantillas de maquetación' }));
    fireEvent.click(await screen.findByRole('button', { name: /Nueva plantilla/i }));
    const tplDialog = await screen.findByRole('dialog');
    fireEvent.change(within(tplDialog).getByLabelText(/^Nombre/i), {
      target: { value: 'Retícula Heredada' },
    });
    fireEvent.click(within(tplDialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(templateCreateBodies).toHaveLength(1);
    });
    expect(templateCreateBodies[0].columns_span).toBe(7);
    expect(templateCreateBodies[0].modules_span).toBe(10);
  });

  it('shows layout state badge and preview/PDF indicators in Normal and Detalle views', async () => {
    const layoutState = {
      id: 301,
      brand_id: 1,
      issue_id: null,
      asset_type: 'layout',
      name: 'En diseño',
      code: 'DESIGN',
      color: '#2563EB',
      sort_order: 1,
      next_state_id: null,
      is_output_trigger: false,
      create_permanent_version: false,
      remove_intermediate_versions: false,
      auto_send_to_next: false,
      advance_on_first_placement: false,
      relative_deadline_mins: 0,
      created_at: '2026-11-14T10:00:00Z',
    };

    const articleState = {
      ...layoutState,
      id: 302,
      asset_type: 'article',
      name: 'Borrador artículo',
    };

    server.use(
      http.get(`${API_BASE}/brands/1/workflow-states`, () =>
        HttpResponse.json([layoutState, articleState]),
      ),
      http.get(`${API_BASE}/issues/101/workflow-states`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/issues/101/flatplan`, () =>
        HttpResponse.json({
          issue_id: 101,
          expected_pages: 2,
          page_count: 2,
          pages: [
            makePage(1, {
              state_id: 301,
              preview_storage_key: 'previews/page-1.png',
              output_pdf_storage_key: 'outputs/page-1.pdf',
            }),
            makePage(2, {
              state_id: null,
              preview_storage_key: null,
              output_pdf_storage_key: null,
            }),
          ],
        }),
      ),
    );

    renderFlatplanApp(<FlatplanPage />);
    expect(document.title).toBe('Planillo | MyPublish');

    // Normal view (default)
    const stateBadgeNormal = await screen.findByTestId('flatplan-page-state-1');
    expect(stateBadgeNormal).toHaveTextContent('En diseño');
    expect(screen.getByTestId('flatplan-page-preview-icon-1')).toBeInTheDocument();
    expect(screen.getByTestId('flatplan-page-pdf-icon-1')).toBeInTheDocument();

    expect(screen.queryByTestId('flatplan-page-state-2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('flatplan-page-preview-icon-2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('flatplan-page-pdf-icon-2')).not.toBeInTheDocument();

    // Switch to Detalle view
    fireEvent.click(screen.getByText('Detalle'));
    expect(screen.getByTestId('flatplan-canvas')).toHaveAttribute('data-zoom', 'detail');

    expect(screen.getByTestId('flatplan-page-state-1')).toHaveTextContent('En diseño');
    expect(screen.getByTestId('flatplan-page-preview-icon-1')).toBeInTheDocument();
    expect(screen.getByTestId('flatplan-page-pdf-icon-1')).toBeInTheDocument();

    expect(screen.queryByTestId('flatplan-page-state-2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('flatplan-page-preview-icon-2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('flatplan-page-pdf-icon-2')).not.toBeInTheDocument();
  });

  it('displays placements_count and latest_print_output_status badges on flatplan page cards (API-7)', async () => {
    server.use(
      http.get(`${API_BASE}/brands/1/workflow-states`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/issues/101/workflow-states`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/issues/101/flatplan`, () =>
        HttpResponse.json({
          issue_id: 101,
          expected_pages: 2,
          page_count: 2,
          pages: [
            makePage(1, {
              placements_count: 3,
              latest_print_output_status: 'pending',
            }),
            makePage(2, {
              placements_count: 0,
              latest_print_output_status: 'failed',
            }),
          ],
        }),
      ),
    );

    renderFlatplanApp(<FlatplanPage />);

    expect(await screen.findByTestId('flatplan-page-placements-1')).toHaveTextContent('3 cajas');
    expect(screen.getByTestId('flatplan-page-output-status-1')).toHaveTextContent('Salida en cola');
    expect(screen.queryByTestId('flatplan-page-placements-2')).not.toBeInTheDocument();
    expect(screen.getByTestId('flatplan-page-output-status-2')).toHaveTextContent('Salida fallida');
  });
});
