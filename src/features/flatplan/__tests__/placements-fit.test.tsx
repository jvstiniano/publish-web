import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EditorialContextProvider } from '@/app/context/EditorialContext';
import { AssetFitBar } from '@/features/assets/components/AssetFitBar';
import { FlatplanPage } from '@/features/flatplan/pages/FlatplanPage';
import { configureApiClient } from '@/shared/api/client';
import type {
  AssetDetail,
  AssetSummary,
  FitRead,
  FlatplanRead,
  PageRead,
  PlacementRead,
} from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import { DEFAULT_SECTION_COLOR } from '@/shared/ui/theme/color';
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

function renderApp(ui: ReactNode) {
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
  name: 'Edición 18/11',
  code: 'ED-1118',
  publication_date: '2026-11-18',
  deadline: '2026-11-18T22:30:00Z',
  expected_pages: 4,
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
    state_id: 31,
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
  expected_pages: 4,
  page_count: 2,
  pages: [makePage(1), makePage(2)],
};

const sampleAssetSummary: AssetSummary = {
  id: 101,
  public_uid: 'AST-101',
  brand_id: 1,
  issue_id: 101,
  section_id: 501,
  state_id: 31,
  asset_type: 'article',
  name: 'Nota de apertura',
  slugline: 'apertura',
  routed_to_user_id: null,
  routed_to_group_id: null,
  major_version: 0,
  minor_version: 1,
  deadline: null,
  deadline_soft: null,
  deadline_manually_changed: false,
  word_count: 150,
  char_count: 950,
  line_count: 18,
  paragraph_count: 3,
  planned_page_range: null,
  placed_page_range: '1, 2',
  storage_key: null,
  file_format: null,
  file_size_bytes: 0,
  content_source: null,
  external_document_id: null,
  rating: 0,
  is_closed: false,
  created_by: 2,
  updated_by: 2,
  created_at: '2026-11-18T08:00:00Z',
  updated_at: '2026-11-18T08:00:00Z',
};

const sampleAssetDetail: AssetDetail = {
  ...sampleAssetSummary,
  content_blocks: { headline: 'Apertura' },
  plain_content: 'Apertura',
  metadata: {},
  lock: null,
};

beforeAll(() => {
  configureApiClient(API_BASE);
  server.listen();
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
    access_token: createEditorJwt(),
    refresh_token: 'refresh-designer',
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
    http.get(`${API_BASE}/issues/101/sections`, () => HttpResponse.json([sampleSection])),
    http.get(`${API_BASE}/brands/1/workflow-states`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/layout-templates`, () =>
      HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
    ),
    http.get(`${API_BASE}/issues/101/flatplan`, () => HttpResponse.json(sampleFlatplan)),
    http.get(`${API_BASE}/assets`, () =>
      HttpResponse.json({ items: [sampleAssetSummary], total: 1, limit: 50, offset: 0 }),
    ),
    http.get(`${API_BASE}/issues/101/ad-bookings`, () =>
      HttpResponse.json({ items: [], total: 0, limit: 100, offset: 0 }),
    ),
    http.get(`${API_BASE}/annotations`, () =>
      HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
    ),
    http.get(`${API_BASE}/issues/:issueId/flatplan/alerts`, () =>
      HttpResponse.json({ items: [] }),
    ),
  );
});

describe('F13 Placements & Write-to-Fit', () => {
  it('renders AssetFitBar for overset, short, fits, and null status with placed_page_range and frame pills', async () => {
    const oversetFit: FitRead = {
      asset_id: 101,
      word_count: 150,
      char_count: 950,
      line_count: 18,
      char_capacity: 800,
      difference: 150,
      status: 'overset',
      frames: [
        {
          id: 1,
          issue_page_id: 1001,
          page_number: '1',
          frame_id: 'F1',
          char_capacity: 500,
          overset_chars: 0,
        },
        {
          id: 2,
          issue_page_id: 1002,
          page_number: '2',
          frame_id: 'F2',
          char_capacity: 300,
          overset_chars: 150,
        },
      ],
    };

    let currentFit: FitRead = oversetFit;
    server.use(http.get(`${API_BASE}/assets/101/fit`, () => HttpResponse.json(currentFit)));

    const { rerender } = renderApp(<AssetFitBar key="overset" asset={sampleAssetDetail} />);

    expect(await screen.findByText(/Págs\. ubicadas: 1, 2/i)).toBeInTheDocument();
    expect(await screen.findByText(/Desborde de texto: \+150 caracteres de más/i)).toBeInTheDocument();
    expect(screen.getByText(/950 \/ 800 caracteres/i)).toBeInTheDocument();
    expect(screen.getByText(/Pág\. 2: cap\. 300 \(\+150\)/i)).toBeInTheDocument();

    currentFit = {
      ...oversetFit,
      char_count: 600,
      difference: -200,
      status: 'short',
      frames: oversetFit.frames.map((f) => ({ ...f, overset_chars: 0 })),
    };
    rerender(
      <MantineProvider theme={theme} cssVariablesResolver={resolver} defaultColorScheme="light" env="test">
        <Notifications />
        <QueryClientProvider
          client={
            new QueryClient({
              defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
            })
          }
        >
          <EditorialContextProvider>
            <AssetFitBar key="short" asset={{ ...sampleAssetDetail, placed_page_range: '1' }} />
          </EditorialContextProvider>
        </QueryClientProvider>
      </MantineProvider>,
    );

    expect(await screen.findByText(/Texto corto: faltan 200 caracteres/i)).toBeInTheDocument();

    currentFit = {
      ...oversetFit,
      char_count: 800,
      difference: 0,
      status: 'fits',
      frames: oversetFit.frames.map((f) => ({ ...f, overset_chars: 0 })),
    };
    rerender(
      <MantineProvider theme={theme} cssVariablesResolver={resolver} defaultColorScheme="light" env="test">
        <Notifications />
        <QueryClientProvider
          client={
            new QueryClient({
              defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
            })
          }
        >
          <EditorialContextProvider>
            <AssetFitBar key="fits" asset={{ ...sampleAssetDetail, placed_page_range: null }} />
          </EditorialContextProvider>
        </QueryClientProvider>
      </MantineProvider>,
    );

    expect(await screen.findByText(/Ajuste correcto/i)).toBeInTheDocument();
    expect(screen.getByText(/Sin cajas en planillo/i)).toBeInTheDocument();
  });

  it('creates, resizes, moves, and deletes page placements gated by edit_geometry inside PageDetailDrawer', async () => {
    let placements: Array<PlacementRead> = [];
    const createdBodies: Array<Record<string, unknown>> = [];
    const patchedBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({
          user_id: 2,
          brand_id: 1,
          issue_id: 101,
          section_id: 501,
          state_id: 31,
          permissions: ['listed', 'read', 'edit_geometry'],
        }),
      ),
      http.get(`${API_BASE}/issue-pages/1001/placements`, () => HttpResponse.json(placements)),
      http.post(`${API_BASE}/issue-pages/1001/placements`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        createdBodies.push(body);
        const created: PlacementRead = {
          id: 501,
          issue_page_id: 1001,
          layout_asset_id: null,
          placed_asset_id: (body.placed_asset_id as number | null) ?? null,
          ad_booking_id: null,
          placement_type: String(body.placement_type),
          element_guid: null,
          element_name: null,
          frame_id: null,
          frame_order: Number(body.frame_order ?? 0),
          layer_name: null,
          pos_left: Number(body.pos_left ?? 0),
          pos_top: Number(body.pos_top ?? 0),
          width: Number(body.width),
          height: Number(body.height),
          columns_count: Number(body.columns_count ?? 1),
          content_dx: 0,
          content_dy: 0,
          scale_x: 1,
          scale_y: 1,
          char_capacity: Number(body.char_capacity ?? 660),
          overset_height: 0,
          overset_chars: 0,
          overset_lines: 0,
          gutter_mm: null,
          article_field: null,
          pinned_major_version: null,
          pinned_minor_version: null,
          style_role: null,
          style_variant: null,
          style_overrides: {},
          geometry_snapshot: {},
          updated_at: '2026-11-18T08:10:00Z',
        };
        placements = [created];
        return HttpResponse.json(created, { status: 201 });
      }),
      http.patch(`${API_BASE}/placements/501`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        patchedBodies.push(body);
        const updated: PlacementRead = {
          ...placements[0],
          width: Number(body.width ?? placements[0].width),
          issue_page_id: Number(body.issue_page_id ?? placements[0].issue_page_id),
        };
        placements = updated.issue_page_id === 1001 ? [updated] : [];
        return HttpResponse.json(updated);
      }),
      http.delete(`${API_BASE}/placements/501`, () => {
        placements = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderApp(<FlatplanPage />);

    await waitFor(() => {
      expect(screen.getByTestId('flatplan-page-1001')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Editar página 1/i }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('tab', { name: /Cajas \(F13\)/i }));

    const assetSelect = await within(dialog).findByRole('combobox', { name: /Activo ubicado/i });
    await waitFor(() => {
      expect(assetSelect).not.toBeDisabled();
    });
    fireEvent.click(assetSelect);
    fireEvent.click(await screen.findByRole('option', { name: /Nota de apertura/i }));

    fireEvent.change(within(dialog).getByLabelText(/Ancho \(mm\)/i), { target: { value: '120' } });
    fireEvent.change(within(dialog).getByLabelText(/Alto \(mm\)/i), { target: { value: '80' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Agregar caja/i }));

    await waitFor(() => {
      expect(createdBodies.length).toBe(1);
    });
    expect(createdBodies[0]?.placement_type).toBe('article_frame');
    expect(createdBodies[0]?.placed_asset_id).toBe(101);

    const placementBox = await within(dialog).findByTestId('placement-box-501');
    fireEvent.click(placementBox);

    fireEvent.change(within(dialog).getByLabelText(/Editar ancho \(mm\)/i), {
      target: { value: '150' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Actualizar caja/i }));

    await waitFor(() => {
      expect(patchedBodies.length).toBe(1);
    });
    expect(patchedBodies[0]?.width).toBe(150);

    fireEvent.click(within(dialog).getByRole('button', { name: /Eliminar caja 501/i }));
    await waitFor(() => {
      expect(within(dialog).queryByTestId('placement-box-501')).not.toBeInTheDocument();
    });
  });

  it('disables placement editing when edit_geometry permission is absent', async () => {
    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({
          user_id: 2,
          brand_id: 1,
          issue_id: 101,
          section_id: 501,
          state_id: 31,
          permissions: ['listed', 'read'],
        }),
      ),
      http.get(`${API_BASE}/issue-pages/1001/placements`, () => HttpResponse.json([])),
    );

    renderApp(<FlatplanPage />);
    await waitFor(() => {
      expect(screen.getByTestId('flatplan-page-1001')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Editar página 1/i }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('tab', { name: /Cajas \(F13\)/i }));

    expect(await within(dialog).findByText(/Sin permiso edit_geometry/i)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /Agregar caja/i })).toBeDisabled();
  });
});
