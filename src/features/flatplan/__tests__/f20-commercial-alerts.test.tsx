import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorialContextProvider } from '@/app/context/EditorialContext';
import { FlatplanCanvas } from '@/features/flatplan/components/FlatplanCanvas';
import { configureApiClient } from '@/shared/api/client';
import type { FlatplanAlertRead, FlatplanRead, IssueRead, PageRead } from '@/shared/api/generated';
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

function renderWithQueryClient(ui: ReactNode) {
  const testQueryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  const rendered = render(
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

  return { ...rendered, queryClient: testQueryClient };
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
  created_at: '2026-11-18T08:00:00Z',
};

const sampleIssue: IssueRead = {
  id: 101,
  brand_id: 1,
  channel_id: 10,
  name: 'Edición #20',
  code: 'ED-20',
  publication_date: '2026-11-19',
  deadline: '2026-11-18T23:00:00Z',
  expected_pages: 2,
  is_active: true,
  is_current: true,
  overrule_brand_config: false,
  reading_order_reversed: false,
  description: null,
  metadata: {},
  sort_order: 1,
  created_at: '2026-11-18T08:00:00Z',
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
  created_at: '2026-11-18T08:00:00Z',
};

function makePage(order: number): PageRead {
  return {
    id: 1000 + order,
    issue_id: 101,
    section_id: 501,
    template_id: null,
    layout_asset_id: null,
    state_id: null,
    page_number: String(order),
    page_order: order,
    is_spread_with_next: false,
    layout_engine: 'web_canvas',
    width: 280,
    height: 390,
    is_color: true,
    web_canvas_state: {},
    preview_storage_key: null,
    output_pdf_storage_key: null,
    metadata: {},
    updated_at: '2026-11-18T08:00:00Z',
  };
}

const sampleFlatplan: FlatplanRead = {
  issue_id: 101,
  expected_pages: 2,
  page_count: 2,
  pages: [makePage(1), makePage(2)],
};

beforeAll(() => {
  configureApiClient(API_BASE);
  server.listen();
});

afterEach(() => {
  server.resetHandlers();
  sessionStore.clearSession();
  vi.restoreAllMocks();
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
    http.get(`${API_BASE}/brands/1/channels`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/sections`, () => HttpResponse.json([sampleSection])),
    http.get(`${API_BASE}/issues/101/sections`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/layout-templates`, () =>
      HttpResponse.json({ items: [], total: 0, limit: 100, offset: 0 }),
    ),
    http.get(`${API_BASE}/issues/101/flatplan`, () => HttpResponse.json(sampleFlatplan)),
    http.get(`${API_BASE}/annotations`, () =>
      HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
    ),
  );
});

describe('F20 Commercial Flatplan Alerts', () => {
  it('renders unplaced and placed commercial alerts with booking_id:kind keys and inside PageDetailDrawer', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const alerts: Array<FlatplanAlertRead> = [
      { kind: 'pending_placement', booking_id: 10, page_id: null },
      { kind: 'missing_artwork', booking_id: 10, page_id: null },
      { kind: 'missing_artwork', booking_id: 11, page_id: 1001 },
    ];

    server.use(
      http.get(`${API_BASE}/issues/101/flatplan/alerts`, () =>
        HttpResponse.json({ items: alerts }),
      ),
    );

    renderWithQueryClient(<FlatplanCanvas brandId={1} issue={sampleIssue} />);

    const summaryBanner = await screen.findByTestId('flatplan-commercial-alerts');
    expect(within(summaryBanner).getByText(/Alertas comerciales del planillo/i)).toBeInTheDocument();
    expect(within(summaryBanner).getAllByText(/Reserva #10/i)).toHaveLength(2);
    expect(within(summaryBanner).getByText(/Ubicación pendiente/i)).toBeInTheDocument();
    expect(within(summaryBanner).getByText(/Arte faltante/i)).toBeInTheDocument();

    const page1Card = screen.getByTestId('flatplan-page-1001');
    expect(within(page1Card).getByText(/Arte faltante/i)).toBeInTheDocument();
    expect(within(page1Card).getByText(/Reserva #11/i)).toBeInTheDocument();

    const page2Card = screen.getByTestId('flatplan-page-1002');
    expect(within(page2Card).queryByText(/Arte faltante/i)).not.toBeInTheDocument();

    // Open PageDetailDrawer for page 1 -> displays placed commercial alert
    fireEvent.click(within(page1Card).getByRole('button', { name: /Editar página 1/i }));
    const drawerAlerts = await screen.findByTestId('page-commercial-alerts');
    expect(within(drawerAlerts).getByText(/Arte faltante/i)).toBeInTheDocument();
    expect(within(drawerAlerts).getByText(/Reserva #11/i)).toBeInTheDocument();

    // No React duplicate-key warnings
    const duplicateKeyLogged = consoleErrorSpy.mock.calls.some((args) =>
      args.some((arg) => String(arg).includes('same key')),
    );
    expect(duplicateKeyLogged).toBe(false);
  });

  it('polls periodic commercial alerts without SSE and invalidates readFlatplanAlerts on flatplan mutations', async () => {
    let alertCalls = 0;
    let timeElapsed = false;

    server.use(
      http.get(`${API_BASE}/issues/101/flatplan/alerts`, () => {
        alertCalls += 1;
        return HttpResponse.json({
          items: timeElapsed
            ? [{ kind: 'missing_artwork', booking_id: 22, page_id: 1002 }]
            : [],
        });
      }),
      http.post(`${API_BASE}/issues/101/flatplan/assignments`, () =>
        HttpResponse.json(sampleFlatplan),
      ),
    );

    const { queryClient } = renderWithQueryClient(
      <FlatplanCanvas brandId={1} issue={sampleIssue} alertsPollIntervalMs={60} />,
    );
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    await waitFor(() => {
      expect(screen.getByTestId('flatplan-page-1002')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('flatplan-commercial-alerts')).not.toBeInTheDocument();

    // Time advances on the server -> periodic refetch shows missing_artwork automatically
    timeElapsed = true;
    await waitFor(
      () => {
        expect(alertCalls).toBeGreaterThanOrEqual(2);
        expect(
          within(screen.getByTestId('flatplan-page-1002')).getByText(/Arte faltante/i),
        ).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    // Assign section mutation invalidates readFlatplanAlerts
    fireEvent.click(screen.getByRole('button', { name: /Asignar sección y folios/i }));
    const dialog = await screen.findByRole('dialog');
    const secSelect = within(dialog).getByLabelText(/Sección/i, { selector: 'input' });
    fireEvent.click(secSelect);
    fireEvent.click(await screen.findByRole('option', { name: 'Portada' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      const invalidatedIds = invalidateSpy.mock.calls
        .map((call) => {
          const arg = call[0] as { predicate?: (q: { queryKey: Array<{ _id?: string }> }) => boolean };
          return arg?.predicate?.({ queryKey: [{ _id: 'readFlatplanAlerts' }] })
            ? 'readFlatplanAlerts'
            : null;
        })
        .filter(Boolean);
      expect(invalidatedIds).toContain('readFlatplanAlerts');
    });
  });
});
