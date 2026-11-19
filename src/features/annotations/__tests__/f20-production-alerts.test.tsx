import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EditorialContextProvider } from '@/app/context/EditorialContext';
import { AnnotationsPanel } from '@/features/annotations/components/AnnotationsPanel';
import { AnnotationsInboxPage } from '@/features/annotations/pages/AnnotationsInboxPage';
import { AssetsPage } from '@/features/assets/pages/AssetsPage';
import { PageDetailDrawer } from '@/features/flatplan/components/PageDetailDrawer';
import { configureApiClient } from '@/shared/api/client';
import type { AnnotationRead, AssetRead, AssetSummary, PageRead } from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import { DEFAULT_WORKFLOW_STATE_COLOR } from '@/shared/ui/theme/color';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import { formatDisplayDateTime } from '@/shared/utils/dateTime';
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

function renderApp(ui: ReactNode) {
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
  deadline_soft_enabled: true,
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
  created_at: '2026-11-18T08:00:00Z',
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
  created_at: '2026-11-18T08:00:00Z',
};

const sampleIssue = {
  id: 101,
  brand_id: 1,
  channel_id: 10,
  name: 'Edición #20',
  code: 'ED-20',
  publication_date: '2026-11-19',
  deadline: '2026-11-18T23:00:00Z',
  expected_pages: 16,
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
  id: 21,
  brand_id: 1,
  issue_id: null,
  name: 'Política',
  code: 'POL',
  color: DEFAULT_WORKFLOW_STATE_COLOR,
  description: null,
  expected_pages: 8,
  relative_deadline_mins: -60,
  sort_order: 1,
  created_at: '2026-11-18T08:00:00Z',
};

const sampleState = {
  id: 31,
  brand_id: 1,
  issue_id: null,
  asset_type: 'article',
  name: 'Redacción',
  code: 'DRAFT',
  color: DEFAULT_WORKFLOW_STATE_COLOR,
  sort_order: 1,
  next_state_id: 32,
  is_output_trigger: false,
  create_permanent_version: false,
  remove_intermediate_versions: false,
  auto_send_to_next: false,
  relative_deadline_mins: -240,
  created_at: '2026-11-18T08:00:00Z',
};

const assetSummary: AssetSummary = {
  id: 501,
  public_uid: 'AST-501',
  brand_id: 1,
  issue_id: 101,
  section_id: 21,
  state_id: 31,
  asset_type: 'article',
  name: 'Crónica de cierre',
  slugline: 'cronica-cierre',
  routed_to_user_id: null,
  routed_to_group_id: null,
  major_version: 0,
  minor_version: 2,
  deadline: '2026-11-18T18:00:00Z',
  deadline_soft: '2026-11-18T16:00:00Z',
  deadline_manually_changed: true,
  word_count: 100,
  char_count: 600,
  line_count: 10,
  paragraph_count: 1,
  planned_page_range: null,
  placed_page_range: null,
  storage_key: null,
  file_format: null,
  file_size_bytes: 0,
  content_source: null,
  external_document_id: null,
  rating: 0,
  is_closed: false,
  created_by: 1,
  updated_by: 1,
  created_at: '2026-11-18T08:00:00Z',
  updated_at: '2026-11-18T09:00:00Z',
};

const assetDetail: AssetRead = {
  ...assetSummary,
  content_blocks: {
    kicker: '',
    headline: 'Titular de cierre',
    standfirst: '',
    byline: '',
    body: ['Texto del artículo.'],
    highlights: [],
    captions: [],
  },
  plain_content: 'Titular de cierre Texto del artículo.',
  metadata: {},
  lock: {
    asset_id: 501,
    user_id: 1,
    full_name: 'Admin',
    lock_mode: 'edit',
    app_name: 'publish-web',
    locked_at: '2026-11-18T10:00:00Z',
    expires_at: '2026-11-18T10:30:00Z',
  },
};

function makeDeadlineAlert(overrides: Partial<AnnotationRead> = {}): AnnotationRead {
  return {
    id: 9001,
    asset_id: 501,
    issue_page_id: null,
    ad_booking_id: null,
    author_user_id: null,
    recipient_user_id: null,
    annotation_type: 'deadline_alert',
    severity: 'warning',
    message: 'Plazo preventivo de producción próximo a vencer.',
    color: null,
    page_number: null,
    anchor_x: 0,
    anchor_y: 0,
    box_left: 0,
    box_top: 0,
    box_width: 0,
    box_height: 0,
    is_resolved: false,
    resolved_by_user_id: null,
    resolved_at: null,
    expires_at: null,
    created_at: '2026-11-18T16:05:00Z',
    updated_at: '2026-11-18T16:05:00Z',
    ...overrides,
  };
}

beforeAll(() => {
  configureApiClient(API_BASE);
  server.listen({ onUnhandledRequest: 'error' });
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
    http.get(`${API_BASE}/brands/1/workflow-states`, () => HttpResponse.json([sampleState])),
    http.get(`${API_BASE}/issues/101/workflow-states`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/workflow-states/31/transitions`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/custom-properties`, () =>
      HttpResponse.json({ items: [], total: 0, limit: 100, offset: 0 }),
    ),
    http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
      HttpResponse.json({
        brand_id: 1,
        user_id: 1,
        is_brand_admin: true,
        permissions: [
          'listed',
          'read',
          'edit',
          'edit_geometry',
          'change_state_forward',
          'change_state_backward',
          'delete',
          'download_original',
        ],
      }),
    ),
    http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
  );
});

describe('F20 Asset Deadlines & Production Alerts', () => {
  it('displays API deadlines read-only on asset list/detail, omits deadline fields from PATCH, and renders escalating read-only production alerts above tabs', async () => {
    let alertSeverity: 'warning' | 'error' = 'warning';
    let alertMessage = 'Plazo preventivo de producción próximo a vencer.';
    let patchBody: Record<string, unknown> | null = null;

    server.use(
      http.get(`${API_BASE}/assets`, () =>
        HttpResponse.json({ items: [assetSummary], total: 1, limit: 25, offset: 0 }),
      ),
      http.get(`${API_BASE}/assets/501`, () => HttpResponse.json(assetDetail)),
      http.post(`${API_BASE}/assets/501/checkout`, () => HttpResponse.json(assetDetail.lock)),
      http.get(`${API_BASE}/assets/501/fit`, () =>
        HttpResponse.json({
          asset_id: 501,
          word_count: 100,
          char_count: 600,
          line_count: 10,
          char_capacity: null,
          difference: null,
          status: null,
          frames: [],
        }),
      ),
      http.get(`${API_BASE}/assets/501/versions`, () =>
        HttpResponse.json({ items: [], total: 0, limit: 25, offset: 0 }),
      ),
      http.get(`${API_BASE}/assets/501/issues`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/annotations`, ({ request }) => {
        const url = new URL(request.url);
        if (url.searchParams.get('annotation_type') === 'deadline_alert') {
          return HttpResponse.json({
            items: [
              makeDeadlineAlert({
                id: 9001,
                severity: alertSeverity,
                message: alertMessage,
              }),
            ],
            total: 1,
            limit: 50,
            offset: 0,
          });
        }
        return HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 });
      }),
      http.patch(`${API_BASE}/assets/501`, async ({ request }) => {
        patchBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ ...assetDetail, name: String(patchBody.name ?? assetDetail.name) });
      }),
    );

    const { queryClient } = renderApp(<AssetsPage />);

    // Asset list shows API deadline & Manual badge
    await waitFor(() => {
      expect(screen.getAllByText('Crónica de cierre').length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText('Manual').length).toBeGreaterThan(0);

    // Select asset -> detail renders deadline, deadline_soft, Manual badge, AND production alerts immediately above tabs
    fireEvent.click(screen.getByRole('button', { name: /Crónica de cierre/i }));

    const alertsRegion = await screen.findByTestId('production-deadline-alerts');
    expect(within(alertsRegion).getByText('Preventiva')).toBeInTheDocument();
    expect(within(alertsRegion).getByText('Sistema')).toBeInTheDocument();
    expect(
      within(alertsRegion).getByText('Plazo preventivo de producción próximo a vencer.'),
    ).toBeInTheDocument();

    // Read-only: zero edit, resolve, reopen, or delete actions inside production alerts region
    expect(within(alertsRegion).queryByRole('button', { name: /Resolver/i })).not.toBeInTheDocument();
    expect(within(alertsRegion).queryByRole('button', { name: /Reabrir/i })).not.toBeInTheDocument();
    expect(within(alertsRegion).queryByRole('button', { name: /Editar/i })).not.toBeInTheDocument();
    expect(within(alertsRegion).queryByRole('button', { name: /Eliminar/i })).not.toBeInTheDocument();

    // Asset detail deadlines strip displays formatted deadline & soft deadline
    const deadlinesStrip = screen.getByTestId('asset-deadlines-strip');
    expect(within(deadlinesStrip).getByText(formatDisplayDateTime(assetDetail.deadline, 'es'))).toBeInTheDocument();
    expect(within(deadlinesStrip).getByText(formatDisplayDateTime(assetDetail.deadline_soft, 'es'))).toBeInTheDocument();

    // Saving asset must NOT submit deadline, deadline_soft, or deadline_manually_changed
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => {
      expect(patchBody).not.toBeNull();
    });
    expect(patchBody).not.toHaveProperty('deadline');
    expect(patchBody).not.toHaveProperty('deadline_soft');
    expect(patchBody).not.toHaveProperty('deadline_manually_changed');

    // Server escalates the SAME alert ID (9001) from warning -> error; refetch updates in-place without duplication
    alertSeverity = 'error';
    alertMessage = 'Plazo de producción vencido.';
    await queryClient.invalidateQueries();

    await waitFor(() => {
      expect(within(alertsRegion).getByText('Crítica')).toBeInTheDocument();
      expect(within(alertsRegion).getByText('Plazo de producción vencido.')).toBeInTheDocument();
    });
    expect(within(alertsRegion).queryByText('Preventiva')).not.toBeInTheDocument();
  });

  it('fetches and renders read-only layout deadline_alert notices in PageDetailDrawer and stays empty when API returns none', async () => {
    const page: PageRead = {
      id: 1001,
      issue_id: 101,
      section_id: 21,
      template_id: null,
      layout_asset_id: 777,
      state_id: 31,
      page_number: '1',
      page_order: 1,
      is_spread_with_next: false,
      layout_engine: 'web_canvas',
      width: 280,
      height: 410,
      is_color: true,
      web_canvas_state: {},
      preview_storage_key: null,
      output_pdf_storage_key: null,
      metadata: {},
      updated_at: '2026-11-18T10:00:00Z',
    };

    let returnAlerts = true;
    server.use(
      http.get(`${API_BASE}/annotations`, ({ request }) => {
        const url = new URL(request.url);
        if (
          url.searchParams.get('annotation_type') === 'deadline_alert' &&
          url.searchParams.get('issue_page_id') === '1001'
        ) {
          return HttpResponse.json({
            items: returnAlerts
              ? [
                  makeDeadlineAlert({
                    id: 9002,
                    asset_id: 777,
                    issue_page_id: 1001,
                    severity: 'error',
                    message: 'Layout retrasado respecto al cierre.',
                  }),
                ]
              : [],
            total: returnAlerts ? 1 : 0,
            limit: 50,
            offset: 0,
          });
        }
        return HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 });
      }),
    );

    const { queryClient } = renderApp(
      <PageDetailDrawer
        opened
        onClose={() => {}}
        issueId={101}
        brandId={1}
        page={page}
        allPages={[page]}
        templates={[]}
      />,
    );

    const alertsRegion = await screen.findByTestId('production-deadline-alerts');
    expect(within(alertsRegion).getByText('Crítica')).toBeInTheDocument();
    expect(within(alertsRegion).getByText('Layout retrasado respecto al cierre.')).toBeInTheDocument();
    expect(within(alertsRegion).queryByRole('button')).not.toBeInTheDocument();

    returnAlerts = false;
    await queryClient.invalidateQueries();
    await waitFor(() => {
      expect(screen.queryByTestId('production-deadline-alerts')).not.toBeInTheDocument();
    });
  });

  it('guards AnnotationsPanel against mutating deadline_alert even as admin, shows Sistema author, and excludes from private inbox', async () => {
    const systemAlert = makeDeadlineAlert({
      id: 9010,
      asset_id: 501,
      severity: 'warning',
      message: 'Alerta del sistema en lista mixta.',
    });
    const normalNote: AnnotationRead = {
      id: 9011,
      asset_id: 501,
      issue_page_id: null,
      ad_booking_id: null,
      author_user_id: 2,
      recipient_user_id: 1,
      annotation_type: 'user_message',
      severity: 'info',
      message: 'Mensaje directo del editor.',
      color: null,
      page_number: null,
      anchor_x: 0,
      anchor_y: 0,
      box_left: 0,
      box_top: 0,
      box_width: 0,
      box_height: 0,
      is_resolved: false,
      resolved_by_user_id: null,
      resolved_at: null,
      expires_at: null,
      created_at: '2026-11-18T16:10:00Z',
      updated_at: '2026-11-18T16:10:00Z',
    };

    server.use(
      http.get(`${API_BASE}/annotations`, ({ request }) => {
        const url = new URL(request.url);
        if (url.searchParams.get('recipient') === 'me') {
          return HttpResponse.json({
            // Even if server returned a system alert defensively, client must exclude it from inbox
            items: [normalNote, systemAlert],
            total: 1,
            limit: 50,
            offset: 0,
          });
        }
        return HttpResponse.json({
          items: [systemAlert, normalNote],
          total: 2,
          limit: 50,
          offset: 0,
        });
      }),
    );

    const { unmount } = renderApp(<AnnotationsPanel assetId={501} brandId={1} />);

    const alertCard = await screen.findByTestId('annotation-card-9010');
    expect(within(alertCard).getByText('Alerta del sistema en lista mixta.')).toBeInTheDocument();
    expect(within(alertCard).getByText(/Sistema/)).toBeInTheDocument();
    expect(within(alertCard).queryByText(/#null/)).not.toBeInTheDocument();
    expect(within(alertCard).queryByRole('button', { name: /Resolver/i })).not.toBeInTheDocument();
    expect(within(alertCard).queryByRole('button', { name: /Editar/i })).not.toBeInTheDocument();
    expect(within(alertCard).queryByRole('button', { name: /Eliminar/i })).not.toBeInTheDocument();

    // Normal note keeps resolve + admin edit/delete controls
    const noteCard = screen.getByTestId('annotation-card-9011');
    expect(within(noteCard).getByRole('button', { name: /Resolver/i })).toBeInTheDocument();
    expect(within(noteCard).getByRole('button', { name: /Editar 9011/i })).toBeInTheDocument();

    unmount();

    // Inbox excludes deadline_alert from private messages
    renderApp(<AnnotationsInboxPage />);
    expect(await screen.findByText('Mensaje directo del editor.')).toBeInTheDocument();
    expect(screen.queryByText('Alerta del sistema en lista mixta.')).not.toBeInTheDocument();
  });
});
