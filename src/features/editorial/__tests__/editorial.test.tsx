import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EditorialContextProvider } from '@/app/context/EditorialContext';
import { EditorialAdminPage } from '@/features/editorial/pages/EditorialAdminPage';
import { configureApiClient } from '@/shared/api/client';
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

function renderEditorialApp(ui: ReactNode) {
  const testQueryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <MantineProvider theme={theme} cssVariablesResolver={resolver} defaultColorScheme="light">
      <Notifications />
      <QueryClientProvider client={testQueryClient}>
        <EditorialContextProvider>{ui}</EditorialContextProvider>
      </QueryClientProvider>
    </MantineProvider>,
  );
}

const sampleBrand = {
  id: 1,
  name: 'El País',
  code: 'ELPAIS',
  description: 'Edición nacional',
  email_notifications: true,
  reading_order_reversed: false,
  auto_purge_trash_days: 30,
  deadline_soft_enabled: false,
  deadline_soft_lead_minutes: 120,
  artwork_alert_lead_minutes: 60,
  grid_config: {
    columns: 6,
    modules_per_col: 12,
    page_width_mm: 280,
    page_height_mm: 410,
  },
  config: {},
  sort_order: 1,
  created_at: '2026-11-14T10:00:00Z',
};

const sampleChannel = {
  id: 10,
  brand_id: 1,
  name: 'Edición Impresa',
  channel_type: 'print',
  publish_system: 'internal',
  description: null,
  relative_deadline_mins: 120,
  sort_order: 1,
  config: {},
  created_at: '2026-11-14T10:00:00Z',
};

const currentIssue = {
  id: 101,
  brand_id: 1,
  channel_id: 10,
  name: 'Edición #10',
  code: 'ED-10',
  publication_date: '2026-11-15',
  deadline: '2026-11-14T22:00:00Z',
  expected_pages: 32,
  is_active: true,
  is_current: true,
  overrule_brand_config: false,
  reading_order_reversed: false,
  description: null,
  metadata: {},
  sort_order: 1,
  created_at: '2026-11-14T10:00:00Z',
};

const nextIssue = {
  id: 102,
  brand_id: 1,
  channel_id: 10,
  name: 'Edición #11',
  code: 'ED-11',
  publication_date: '2026-11-16',
  deadline: null,
  expected_pages: 32,
  is_active: true,
  is_current: false,
  overrule_brand_config: false,
  reading_order_reversed: false,
  description: null,
  metadata: {},
  sort_order: 2,
  created_at: '2026-11-14T10:00:00Z',
};

const prevIssue = {
  ...nextIssue,
  id: 100,
  name: 'Edición #09',
  code: 'ED-09',
  publication_date: '2026-11-14',
  sort_order: 0,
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
      HttpResponse.json({ items: [sampleBrand], total: 1, limit: 20, offset: 0 }),
    ),
    http.get(`${API_BASE}/brands/1/channels`, () => HttpResponse.json([sampleChannel])),
    http.get(`${API_BASE}/channels/10/issues`, () =>
      HttpResponse.json({
        items: [prevIssue, currentIssue, nextIssue],
        total: 3,
        limit: 20,
        offset: 0,
      }),
    ),
    http.get(`${API_BASE}/channels/10/issues/current`, () =>
      HttpResponse.json({
        previous: prevIssue,
        current: currentIssue,
        next: nextIssue,
      }),
    ),
    http.get(`${API_BASE}/brands/1/sections`, () =>
      HttpResponse.json([
        {
          id: 501,
          brand_id: 1,
          issue_id: null,
          name: 'Política',
          code: 'POL',
          color: DEFAULT_SECTION_COLOR,
          description: null,
          expected_pages: 8,
          relative_deadline_mins: 60,
          sort_order: 1,
          created_at: '2026-11-14T10:00:00Z',
        },
      ]),
    ),
    http.get(`${API_BASE}/issues/101/sections`, () =>
      HttpResponse.json([
        {
          id: 502,
          brand_id: 1,
          issue_id: 101,
          name: 'Suplemento Dominical',
          code: 'SUP',
          color: '#FFFFFF',
          description: null,
          expected_pages: 16,
          relative_deadline_mins: 180,
          sort_order: 1,
          created_at: '2026-11-14T10:00:00Z',
        },
      ]),
    ),
  );
});

describe('F02 Editorial Structure (Brands, Channels, Issues, Sections)', () => {
  it('lists brands, maps 422 on grid_config.columns, displays 409 conflict, and clones a brand', async () => {
    let createAttempt = 0;
    const cloned: { body: Record<string, unknown> | null } = { body: null };

    server.use(
      http.post(`${API_BASE}/brands`, () => {
        createAttempt += 1;
        if (createAttempt === 1) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Unprocessable Content',
              status: 422,
              instance: '/brands',
              detail: 'Validation failed',
              errors: [
                {
                  loc: ['body', 'grid_config', 'columns'],
                  msg: 'Columns must be between 1 and 24',
                  type: 'value_error',
                },
              ],
            },
            { status: 422 },
          );
        }
        return HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Conflict',
            status: 409,
            instance: '/brands',
            detail: 'Brand code already exists.',
          },
          { status: 409 },
        );
      }),
      http.post(`${API_BASE}/brands/1/clone`, async ({ request }) => {
        cloned.body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          ...sampleBrand,
          id: 2,
          name: String(cloned.body.name),
          code: String(cloned.body.code),
        });
      }),
      http.get(`${API_BASE}/brands/2/channels`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/2/sections`, () => HttpResponse.json([])),
    );

    renderEditorialApp(<EditorialAdminPage />);

    await waitFor(() => {
      expect(screen.getAllByText('El País').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('button', { name: /Nueva marca/i }));
    fireEvent.change(await screen.findByLabelText(/^Nombre/i), {
      target: { value: 'La Nación' },
    });
    fireEvent.change(screen.getByLabelText(/^Código/i), {
      target: { value: 'ELPAIS' },
    });
    fireEvent.change(screen.getByLabelText(/^Columnas de grilla/i), {
      target: { value: '12' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(screen.getByText('Columns must be between 1 and 24')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => {
      expect(
        screen.getByText('No se pudo completar la operación por un conflicto con el estado actual.'),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clonar El País' }));

    fireEvent.change(await screen.findByLabelText(/^Nombre/i), {
      target: { value: 'El País Tarde' },
    });
    fireEvent.change(screen.getByLabelText(/^Código/i), {
      target: { value: 'ELPAIS_TARDE' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Clonar' }));

    await waitFor(() => {
      expect(cloned.body).toEqual({
        name: 'El País Tarde',
        code: 'ELPAIS_TARDE',
      });
    });
  });

  it('creates a channel under the selected brand', async () => {
    const createdChannel: { body: Record<string, unknown> | null } = { body: null };

    server.use(
      http.post(`${API_BASE}/brands/1/channels`, async ({ request }) => {
        createdChannel.body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          ...sampleChannel,
          id: 11,
          name: String(createdChannel.body.name),
          channel_type: String(createdChannel.body.channel_type),
          publish_system: String(createdChannel.body.publish_system),
        });
      }),
    );

    renderEditorialApp(<EditorialAdminPage />);

    await waitFor(() => {
      expect(screen.getAllByText('El País').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Canales' }));

    await waitFor(() => {
      expect(screen.getAllByText('Edición Impresa').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('button', { name: /Nuevo canal/i }));
    fireEvent.change(await screen.findByLabelText(/^Nombre/i), {
      target: { value: 'Portal Digital' },
    });
    fireEvent.change(screen.getByLabelText(/^Sistema de publicación/i), {
      target: { value: 'wordpress' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(createdChannel.body).not.toBeNull();
    });
    expect(createdChannel.body?.name).toBe('Portal Digital');
    expect(createdChannel.body?.channel_type).toBe('print');
    expect(createdChannel.body?.publish_system).toBe('wordpress');
  });

  it('displays CurrentIssueWindow, marks an issue current, and clones keeping YYYY-MM-DD', async () => {
    let markedCurrentId = 0;
    const clonedIssue: { body: Record<string, unknown> | null } = { body: null };

    server.use(
      http.post(`${API_BASE}/issues/:issueId/current`, ({ params }) => {
        markedCurrentId = Number(params.issueId);
        return HttpResponse.json({ ...nextIssue, is_current: true });
      }),
      http.post(`${API_BASE}/issues/101/clone`, async ({ request }) => {
        clonedIssue.body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          ...currentIssue,
          id: 103,
          name: String(clonedIssue.body.name),
          publication_date: String(clonedIssue.body.publication_date),
          is_current: false,
        });
      }),
    );

    renderEditorialApp(<EditorialAdminPage />);

    await waitFor(() => {
      expect(screen.getAllByText('El País').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Ejemplares' }));

    await waitFor(() => {
      expect(screen.getByText('Ventana editorial')).toBeInTheDocument();
      expect(screen.getAllByText('Edición #09').length).toBeGreaterThan(0);
      expect(screen.getAllByText('2026-11-15').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Marcar actual Edición #11' }));
    await waitFor(() => {
      expect(markedCurrentId).toBe(102);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Clonar Edición #10' }));
    fireEvent.change(await screen.findByLabelText(/^Nombre/i), {
      target: { value: 'Edición #12' },
    });
    fireEvent.change(screen.getByLabelText(/^Fecha de publicación/i), {
      target: { value: '2026-11-22' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Clonar' }));

    await waitFor(() => {
      expect(clonedIssue.body).toEqual({
        name: 'Edición #12',
        publication_date: '2026-11-22',
        code: null,
        deadline: null,
      });
    });
  });

  it('lists brand and issue sections with ensureVisible color dots and creates a section', async () => {
    const createdSection: { body: Record<string, unknown> | null } = { body: null };

    server.use(
      http.post(`${API_BASE}/brands/1/sections`, async ({ request }) => {
        createdSection.body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          id: 503,
          brand_id: 1,
          issue_id: null,
          name: String(createdSection.body.name),
          code: String(createdSection.body.code),
          color: String(createdSection.body.color),
          description: null,
          expected_pages: 6,
          relative_deadline_mins: 0,
          sort_order: 2,
          created_at: '2026-11-14T10:00:00Z',
        });
      }),
    );

    renderEditorialApp(<EditorialAdminPage />);

    await waitFor(() => {
      expect(screen.getAllByText('El País').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Secciones' }));

    await waitFor(() => {
      expect(screen.getByText('Política')).toBeInTheDocument();
    });

    const dot = screen.getByTestId('section-color-dot-501');
    expect(dot).toHaveStyle({ width: '8px', height: '8px', backgroundColor: DEFAULT_SECTION_COLOR });

    fireEvent.click(screen.getByRole('button', { name: /Nueva sección/i }));
    fireEvent.change(await screen.findByLabelText(/^Nombre/i), {
      target: { value: 'Cultura' },
    });
    fireEvent.change(screen.getByLabelText(/^Código/i), {
      target: { value: 'CUL' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(createdSection.body).not.toBeNull();
    });
    expect(createdSection.body?.name).toBe('Cultura');
    expect(createdSection.body?.code).toBe('CUL');
    expect(createdSection.body?.color).toBe(DEFAULT_SECTION_COLOR);

    fireEvent.click(screen.getByText('Secciones del ejemplar seleccionado'));
    await waitFor(() => {
      expect(screen.getByText('Suplemento Dominical')).toBeInTheDocument();
    });
    const whiteDot = screen.getByTestId('section-color-dot-502');
    expect(whiteDot.style.border).toContain('var(--mp-border-strong)');
  });

  it('submits all 12 GridConfig fields in BrandsPanel and inherits brand reading_order_reversed in IssuesPanel', async () => {
    const createdBrandBodies: Array<Record<string, unknown>> = [];
    const createdIssueBodies: Array<Record<string, unknown>> = [];
    let brandsList = [{ ...sampleBrand, reading_order_reversed: true }];

    server.use(
      http.get(`${API_BASE}/brands`, () =>
        HttpResponse.json({
          items: brandsList,
          total: brandsList.length,
          limit: 100,
          offset: 0,
        }),
      ),
      http.get(`${API_BASE}/brands/2/channels`, () => HttpResponse.json([sampleChannel])),
      http.post(`${API_BASE}/brands`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        createdBrandBodies.push(body);
        const created = {
          ...sampleBrand,
          id: 2,
          name: String(body.name),
          code: String(body.code),
          reading_order_reversed: Boolean(body.reading_order_reversed),
          grid_config: body.grid_config as typeof sampleBrand.grid_config,
        };
        brandsList = [...brandsList, created];
        return HttpResponse.json(created, { status: 201 });
      }),
      http.post(`${API_BASE}/channels/10/issues`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        createdIssueBodies.push(body);
        return HttpResponse.json(
          {
            ...currentIssue,
            id: 103,
            name: String(body.name),
            reading_order_reversed: Boolean(body.reading_order_reversed),
          },
          { status: 201 },
        );
      }),
    );

    renderEditorialApp(<EditorialAdminPage />);
    expect((await screen.findAllByText('El País')).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /Nueva marca/i }));
    fireEvent.change(await screen.findByLabelText(/^Nombre/i), {
      target: { value: 'Revista Sur' },
    });
    fireEvent.change(screen.getByLabelText(/^Código/i), {
      target: { value: 'RSUR' },
    });
    fireEvent.change(screen.getByLabelText(/Margen sup\. \(mm\)/i), {
      target: { value: '20' },
    });
    fireEvent.change(screen.getByLabelText(/Medianil \(mm\)/i), {
      target: { value: '5' },
    });
    fireEvent.change(screen.getByLabelText(/Base tipográfica \(pt\)/i), {
      target: { value: '11' },
    });
    fireEvent.click(screen.getByLabelText(/Orden de lectura invertido/i));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(createdBrandBodies).toHaveLength(1);
    });
    expect(createdBrandBodies[0].grid_config).toEqual({
      columns: 6,
      modules_per_col: 12,
      page_width_mm: 280,
      page_height_mm: 410,
      margin_top_mm: 20,
      margin_bottom_mm: 15,
      margin_inside_mm: 15,
      margin_outside_mm: 15,
      gutter_mm: 5,
      baseline_pt: 11,
      module_lines: 6,
      module_gap_lines: 1,
    });

    // Switch to Issues tab and create an issue: should inherit reading_order_reversed = true from brand
    fireEvent.click(screen.getByRole('tab', { name: 'Ejemplares' }));
    fireEvent.click(await screen.findByRole('button', { name: /Nuevo ejemplar/i }));
    fireEvent.change(await screen.findByLabelText(/^Nombre/i), {
      target: { value: 'Edición Heredada' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(createdIssueBodies).toHaveLength(1);
    });
    expect(createdIssueBodies[0].reading_order_reversed).toBe(true);
  });
});
