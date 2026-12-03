import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PageDetailDrawer } from '@/features/flatplan/components/PageDetailDrawer';
import { PagePlacementSyncSection } from '@/features/flatplan/components/PagePlacementSyncSection';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import type {
  FitRead,
  PageContent,
  PageRead,
  PlacementRead,
  PlacementSync,
} from '@/shared/api/generated';
import {
  listPlacementsOptions,
  readAssetFitOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { sessionStore } from '@/shared/auth/sessionStore';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import '@/shared/i18n';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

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

function renderWithQueryClient(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  const view = render(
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

  return { ...view, queryClient };
}

const samplePage: PageRead = {
  id: 10,
  issue_id: 101,
  section_id: 21,
  template_id: null,
  layout_asset_id: null,
  state_id: 31,
  page_number: '3',
  page_order: 3,
  is_spread_with_next: false,
  layout_engine: 'indesign',
  width: 280,
  height: 390,
  is_color: true,
  web_canvas_state: {},
  preview_storage_key: null,
  output_pdf_storage_key: null,
  metadata: {},
  updated_at: '2026-11-23T10:00:00Z',
};

const existingPlacement: PlacementRead = {
  id: 501,
  issue_page_id: 10,
  placement_type: 'article_frame',
  placed_asset_id: 42,
  ad_booking_id: null,
  layout_asset_id: null,
  element_guid: 'u1a2b',
  element_name: 'Nota principal',
  frame_id: null,
  frame_order: 0,
  layer_name: null,
  pos_left: 12,
  pos_top: 30,
  width: 120,
  height: 80,
  columns_count: 2,
  content_dx: 0,
  content_dy: 0,
  scale_x: 1,
  scale_y: 1,
  char_capacity: 520,
  overset_height: 0,
  overset_chars: 15,
  overset_lines: 0,
  gutter_mm: null,
  article_field: null,
  pinned_major_version: null,
  pinned_minor_version: null,
  style_role: null,
  style_variant: null,
  style_overrides: {},
  geometry_snapshot: {},
  updated_at: '2026-11-23T10:00:00Z',
};

function FitObserver({ assetId }: { assetId: number }) {
  const fit = useQuery(readAssetFitOptions({ path: { asset_id: assetId } }));
  return <div data-testid="fit-observer">{fit.data ? `cap:${fit.data.char_capacity}` : 'loading'}</div>;
}

function PlacementsObserver({ pageId }: { pageId: number }) {
  const placements = useQuery(listPlacementsOptions({ path: { page_id: pageId } }));
  return (
    <div data-testid="placements-observer">
      {placements.data ? placements.data.map((p) => `${p.element_guid}:${p.width}`).join(',') : 'loading'}
    </div>
  );
}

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
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:mock-object-url');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  sessionStore.setTokens({
    access_token: createEditorJwt(),
    refresh_token: 'refresh-1',
    token_type: 'bearer',
    expires_in: 900,
  });
});

describe('F24 PagePlacementSyncSection & PageDetailDrawer integration', () => {
  it('performs atomic batch sync by element_guid, invalidates placements & fit, and supports idempotent retry', async () => {
    let placements: Array<PlacementRead> = [existingPlacement];
    let currentFitCap = 520;
    let attempt = 0;
    const receivedBodies: Array<PlacementSync> = [];

    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['listed', 'read', 'edit_geometry'] }),
      ),
      http.get(`${API_BASE}/issue-pages/10/placements`, () => HttpResponse.json(placements)),
      http.get(`${API_BASE}/assets/42/fit`, () => {
        const body: FitRead = {
          asset_id: 42,
          word_count: 100,
          char_count: 535,
          line_count: 20,
          char_capacity: currentFitCap,
          difference: 535 - currentFitCap,
          status: currentFitCap >= 535 ? 'fits' : 'overset',
          frames: [],
        };
        return HttpResponse.json(body);
      }),
      http.put(`${API_BASE}/issue-pages/10/layout/placements`, async ({ request }) => {
        const body = (await request.json()) as PlacementSync;
        receivedBodies.push(body);
        attempt += 1;

        // First attempt simulates a network drop
        if (attempt === 1) {
          return HttpResponse.error();
        }

        const updated: PlacementRead = {
          ...existingPlacement,
          width: body.frames[0].width,
          char_capacity: 680,
          overset_chars: 0,
        };
        placements = [updated];
        currentFitCap = 680;
        return HttpResponse.json(placements);
      }),
    );

    renderWithQueryClient(
      <>
        <FitObserver assetId={42} />
        <PlacementsObserver pageId={10} />
        <PagePlacementSyncSection issueId={101} brandId={1} page={samplePage} />
      </>,
    );

    expect(await screen.findByText('cap:520')).toBeInTheDocument();
    expect(screen.getByText('u1a2b:120')).toBeInTheDocument();

    // Load current frames from page
    fireEvent.click(screen.getByRole('button', { name: 'Cargar cajas actuales' }));
    expect(await screen.findByTestId('sync-frame-row-0')).toBeInTheDocument();

    // Update width of frame 1
    fireEvent.change(screen.getByLabelText('Ancho (mm) #1'), { target: { value: '160' } });

    // Submit batch -> Attempt 1 network error
    fireEvent.click(screen.getByRole('button', { name: 'Sincronizar lote (1)' }));

    const retryBtn = await screen.findByRole('button', { name: 'Reintentar sincronización' });
    expect(retryBtn).toBeInTheDocument();
    // Cached placements remain intact on failure
    expect(screen.getByText('u1a2b:120')).toBeInTheDocument();

    // Retry exact same payload -> Attempt 2 succeeds idempotently
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByText('cap:680')).toBeInTheDocument();
      expect(screen.getByText('u1a2b:160')).toBeInTheDocument();
    });

    expect(receivedBodies).toHaveLength(2);
    expect(receivedBodies[0]).toEqual(receivedBodies[1]);
    expect(receivedBodies[0].frames[0].element_guid).toBe('u1a2b');
    expect(receivedBodies[0].frames[0].width).toBe(160);
  });

  it('shows 409 and 422 errors without mutating cached placements and validates duplicate/whitespace element_guid', async () => {
    let errorMode: '409' | '422' = '409';

    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['listed', 'read', 'edit_geometry'] }),
      ),
      http.get(`${API_BASE}/issue-pages/10/placements`, () => HttpResponse.json([existingPlacement])),
      http.put(`${API_BASE}/issue-pages/10/layout/placements`, () => {
        if (errorMode === '409') {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Conflict',
              status: 409,
              instance: '/issue-pages/10/layout/placements',
              detail: 'Cannot change placement_type for existing element_guid u1a2b.',
            },
            { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
          );
        }
        return HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Unprocessable Content',
            status: 422,
            instance: '/issue-pages/10/layout/placements',
            detail: 'Frame exceeds page bounds.',
          },
          { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
        );
      }),
    );

    renderWithQueryClient(
      <>
        <PlacementsObserver pageId={10} />
        <PagePlacementSyncSection issueId={101} brandId={1} page={samplePage} />
      </>,
    );

    expect(await screen.findByText('u1a2b:120')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cargar cajas actuales' }));
    expect(await screen.findByTestId('sync-frame-row-0')).toBeInTheDocument();

    // 409 Conflict
    fireEvent.click(screen.getByRole('button', { name: 'Sincronizar lote (1)' }));
    expect(
      await screen.findByText(/una caja existente no puede cambiar tipo o destino/i),
    ).toBeInTheDocument();
    expect(screen.getByText('u1a2b:120')).toBeInTheDocument();

    // 422 Validation Error
    errorMode = '422';
    fireEvent.click(screen.getByRole('button', { name: 'Sincronizar lote (1)' }));
    expect(
      await screen.findByText('Revisa los campos marcados antes de continuar.'),
    ).toBeInTheDocument();
    expect(screen.getByText('u1a2b:120')).toBeInTheDocument();

    // Client-side whitespace check
    fireEvent.change(screen.getByLabelText('element_guid #1 *'), { target: { value: ' u1a2b ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sincronizar lote (1)' }));
    expect(
      await screen.findByText('element_guid no puede tener espacios al inicio ni al final.'),
    ).toBeInTheDocument();

    // Client-side duplicate GUID check
    fireEvent.change(screen.getByLabelText('element_guid #1 *'), { target: { value: 'dup-guid' } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar caja' }));
    expect(await screen.findByTestId('sync-frame-row-1')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('element_guid #2 *'), { target: { value: 'dup-guid' } });
    fireEvent.change(screen.getByLabelText('ID de activo #2 *'), { target: { value: '43' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sincronizar lote (2)' }));
    expect(
      await screen.findByText('Cada caja del lote debe tener un element_guid único.'),
    ).toBeInTheDocument();
  });

  it('disables sync controls when edit_geometry is missing', async () => {
    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['listed', 'read'] }),
      ),
      http.get(`${API_BASE}/issue-pages/10/placements`, () => HttpResponse.json([existingPlacement])),
    );

    renderWithQueryClient(<PagePlacementSyncSection issueId={101} brandId={1} page={samplePage} />);

    expect(
      await screen.findByText('Sin permiso edit_geometry para sincronizar cajas.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Agregar caja' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Sincronizar lote (0)' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cargar cajas actuales' })).not.toBeDisabled();
  });

  it('integrates PageLayoutConnectorPanel inside PageDetailDrawer "Maquetación" tab and wires catalog quick-add', async () => {
    const contentPayload: PageContent = {
      page_id: 10,
      dossiers: {
        items: [{ id: 88, name: 'Dossier Economía', slugline: 'eco-apertura' }],
        total: 1,
        limit: 20,
        offset: 0,
      },
      approved_ads: [
        {
          booking_id: 77,
          artwork_asset_id: 900,
          major_version: 1,
          minor_version: 0,
          file_format: 'application/pdf',
          grid_col_start: 1,
          grid_row_start: 5,
          columns_width: 2,
          modules_height: 2,
          pos_left: 15,
          pos_top: 160,
          width_mm: 80,
          height_mm: 60,
        },
      ],
    };

    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['listed', 'read', 'edit_geometry'] }),
      ),
      http.get(`${API_BASE}/annotations`, () =>
        HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/issue-pages/10/placements`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/issue-pages/10/layout/artifacts/:kind`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Not Found',
            status: 404,
            instance: '/issue-pages/10/layout/artifacts/preview',
            detail: 'Not found',
          },
          { status: 404, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
      http.get(`${API_BASE}/issue-pages/10/layout/content`, () => HttpResponse.json(contentPayload)),
      http.get(`${API_BASE}/assets/900/renditions`, () => HttpResponse.json([])),
    );

    renderWithQueryClient(
      <PageDetailDrawer
        opened
        onClose={() => {}}
        issueId={101}
        brandId={1}
        page={samplePage}
        allPages={[samplePage]}
        templates={[]}
      />,
    );

    const dialog = await screen.findByRole('dialog');
    const layoutTab = within(dialog).getByRole('tab', { name: 'Maquetación' });
    fireEvent.click(layoutTab);

    expect(await within(dialog).findByTestId('f24-layout-connector-panel')).toBeInTheDocument();
    expect(await within(dialog).findByTestId('artifact-preview-empty')).toBeInTheDocument();
    expect(await within(dialog).findByText('Dossier Economía')).toBeInTheDocument();
    expect(within(dialog).getByTestId('catalog-ad-77')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Añadir a sincronización' }));
    expect(await within(dialog).findByTestId('sync-frame-row-0')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('element_guid #1 *')).toHaveValue('ad-booking-77');
    expect(within(dialog).getByLabelText('ID de reserva #1 *')).toHaveValue('77');
  });
});
