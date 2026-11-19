import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EditorialContextProvider } from '@/app/context/EditorialContext';
import { AdvertisingPage } from '@/features/advertising/pages/AdvertisingPage';
import {
  doPlacementsOverlap,
  getBookingStatusVisual,
  getNextBookingStatus,
  isPlacementWithinBounds,
} from '@/features/advertising/utils/adGrid';
import { configureApiClient } from '@/shared/api/client';
import type { AdSpaceRead, BookingRead, PageRead } from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import { DEFAULT_WORKFLOW_STATE_COLOR } from '@/shared/ui/theme/color';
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
      username: 'editor',
      adm: false,
      grp: [2],
      iat: now,
      exp: now + 900,
    }),
  );
  return `${header}.${payload}.sig`;
}

function renderAdvertisingApp(ui: ReactNode) {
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
    columns: 6,
    modules_per_col: 12,
    page_width_mm: 280,
    page_height_mm: 410,
  },
  config: {},
  sort_order: 1,
  created_at: '2026-11-15T10:00:00Z',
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
  created_at: '2026-11-15T10:00:00Z',
};

const sampleIssue = {
  id: 101,
  brand_id: 1,
  channel_id: 10,
  name: 'Edición 15/11',
  code: 'ED-1115',
  publication_date: '2026-11-15',
  deadline: '2026-11-15T22:30:00Z',
  expected_pages: 4,
  is_active: true,
  is_current: true,
  overrule_brand_config: false,
  reading_order_reversed: false,
  description: null,
  metadata: {},
  sort_order: 1,
  created_at: '2026-11-15T10:00:00Z',
};

const sampleSection = {
  id: 21,
  brand_id: 1,
  issue_id: null,
  name: 'Economía',
  code: 'ECO',
  color: DEFAULT_WORKFLOW_STATE_COLOR,
  sort_order: 1,
  created_at: '2026-11-15T10:00:00Z',
};

const samplePages: Array<PageRead> = [
  {
    id: 501,
    issue_id: 101,
    section_id: 21,
    template_id: null,
    layout_asset_id: null,
    state_id: null,
    page_number: '1',
    page_order: 1,
    is_spread_with_next: false,
    layout_engine: 'web',
    width: 280,
    height: 410,
    is_color: true,
    web_canvas_state: {},
    preview_storage_key: null,
    output_pdf_storage_key: null,
    metadata: {},
    updated_at: '2026-11-15T10:00:00Z',
  },
  {
    id: 502,
    issue_id: 101,
    section_id: 21,
    template_id: null,
    layout_asset_id: null,
    state_id: null,
    page_number: '2',
    page_order: 2,
    is_spread_with_next: false,
    layout_engine: 'web',
    width: 280,
    height: 410,
    is_color: true,
    web_canvas_state: {},
    preview_storage_key: null,
    output_pdf_storage_key: null,
    metadata: {},
    updated_at: '2026-11-15T10:00:00Z',
  },
];

const placedBookingBase: BookingRead = {
  id: 10,
  public_approval_uid: 'PUB-10',
  brand_id: 1,
  issue_id: 101,
  requested_section_id: 21,
  assigned_page_id: 501,
  ad_asset_id: null,
  booking_source: 'native',
  external_sap_order_id: null,
  advertiser_name: 'Banco Sur',
  agency_name: 'Medios SA',
  sales_rep_name: 'Carlos Ruiz',
  columns_width: 2,
  modules_height: 4,
  width_mm: 90,
  height_mm: 130,
  is_color: true,
  position_preference: 'Superior derecha',
  grid_col_start: 1,
  grid_row_start: 1,
  pos_left: null,
  pos_top: null,
  status: 'placed',
  deadline: null,
  notes: null,
  sap_payload: {},
  created_by: 2,
  created_at: '2026-11-15T10:00:00Z',
  updated_at: '2026-11-15T10:00:00Z',
};

const reservedBookingBase: BookingRead = {
  ...placedBookingBase,
  id: 11,
  public_approval_uid: 'PUB-11',
  assigned_page_id: null,
  advertiser_name: 'Automotores del Plata',
  agency_name: null,
  columns_width: 2,
  modules_height: 3,
  width_mm: 90,
  height_mm: 98,
  grid_col_start: null,
  grid_row_start: null,
  status: 'reserved',
};

function buildAdSpace(pageId: number, bookings: Array<BookingRead>): AdSpaceRead {
  const activeOnPage = bookings.filter(
    (b) => b.assigned_page_id === pageId && b.status !== 'cancelled',
  );
  const occupiedModules = activeOnPage.reduce(
    (sum, b) => sum + b.columns_width * b.modules_height,
    0,
  );
  const occupiedArea = activeOnPage.reduce((sum, b) => sum + b.width_mm * b.height_mm, 0);
  const totalModules = 72;
  const totalArea = 114800;

  return {
    page_id: pageId,
    issue_id: 101,
    columns: 6,
    modules_per_col: 12,
    page_width_mm: 280,
    page_height_mm: 410,
    total_modules: totalModules,
    occupied_modules: occupiedModules,
    remaining_modules: totalModules - occupiedModules,
    total_area_mm2: totalArea,
    occupied_area_mm2: occupiedArea,
    remaining_area_mm2: totalArea - occupiedArea,
    bookings: activeOnPage,
  };
}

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
    access_token: createEditorJwt(),
    refresh_token: 'refresh-editor',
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
    http.get(`${API_BASE}/issues/101/flatplan`, () =>
      HttpResponse.json({
        issue_id: 101,
        expected_pages: 4,
        page_count: 2,
        pages: samplePages,
      }),
    ),
    http.get(`${API_BASE}/issues/:issueId/flatplan/alerts`, () =>
      HttpResponse.json({ items: [] }),
    ),
  );
});

describe('adGrid pure utilities', () => {
  it('checks grid placement bounds accurately on 1-based grid', () => {
    const bounds = { columns: 6, modulesPerCol: 12 };
    expect(
      isPlacementWithinBounds({ colStart: 1, rowStart: 1, colSpan: 6, rowSpan: 12 }, bounds),
    ).toBe(true);
    expect(
      isPlacementWithinBounds({ colStart: 5, rowStart: 1, colSpan: 2, rowSpan: 4 }, bounds),
    ).toBe(true);
    expect(
      isPlacementWithinBounds({ colStart: 6, rowStart: 1, colSpan: 2, rowSpan: 4 }, bounds),
    ).toBe(false);
    expect(
      isPlacementWithinBounds({ colStart: 1, rowStart: 10, colSpan: 2, rowSpan: 4 }, bounds),
    ).toBe(false);
    expect(
      isPlacementWithinBounds({ colStart: 0, rowStart: 1, colSpan: 1, rowSpan: 1 }, bounds),
    ).toBe(false);
  });

  it('detects placement overlaps and non-overlapping adjacent cells', () => {
    const a = { colStart: 1, rowStart: 1, colSpan: 2, rowSpan: 4 };
    expect(doPlacementsOverlap(a, { colStart: 2, rowStart: 3, colSpan: 2, rowSpan: 2 })).toBe(
      true,
    );
    expect(doPlacementsOverlap(a, { colStart: 3, rowStart: 1, colSpan: 2, rowSpan: 4 })).toBe(
      false,
    );
    expect(doPlacementsOverlap(a, { colStart: 1, rowStart: 5, colSpan: 2, rowSpan: 2 })).toBe(
      false,
    );
  });

  it('resolves linear booking status steps and visual tokens', () => {
    expect(getNextBookingStatus('reserved')).toBeNull();
    expect(getNextBookingStatus('placed')).toBe('art_received');
    expect(getNextBookingStatus('art_received')).toBe('in_review');
    expect(getNextBookingStatus('in_review')).toBe('approved');
    expect(getNextBookingStatus('approved')).toBeNull();
    expect(getNextBookingStatus('cancelled')).toBeNull();

    expect(getBookingStatusVisual('reserved').color).toBe('sol');
    expect(getBookingStatusVisual('placed').color).toBe('cielo');
    expect(getBookingStatusVisual('art_received').variant).toBe('filled');
    expect(getBookingStatusVisual('in_review').color).toBe('conecta');
    expect(getBookingStatusVisual('approved').color).toBe('globo');
    expect(getBookingStatusVisual('cancelled')).toMatchObject({ color: 'gray', hatched: true });
  });
});

describe('F10 Ad Bookings & Ad Space Workspace', () => {
  it('displays AdSpaceRead metrics and creates a booking with 422 field mapping', async () => {
    let bookings: Array<BookingRead> = [placedBookingBase];
    let createAttempt = 0;

    server.use(
      http.get(`${API_BASE}/issues/101/ad-bookings`, () =>
        HttpResponse.json({ items: bookings, total: bookings.length, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/issue-pages/501/ad-space`, () =>
        HttpResponse.json(buildAdSpace(501, bookings)),
      ),
      http.post(`${API_BASE}/issues/101/ad-bookings`, async ({ request }) => {
        createAttempt += 1;
        const body = (await request.json()) as Record<string, unknown>;
        if (createAttempt === 1) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Unprocessable Content',
              status: 422,
              instance: '/issues/101/ad-bookings',
              detail: 'Validation failed',
              errors: [
                {
                  loc: ['body', 'advertiser_name'],
                  msg: 'Anunciante duplicado en edición',
                  type: 'value_error',
                },
              ],
            },
            { status: 422 },
          );
        }
        const created: BookingRead = {
          ...reservedBookingBase,
          id: 12,
          advertiser_name: String(body.advertiser_name),
          columns_width: Number(body.columns_width ?? 2),
          modules_height: Number(body.modules_height ?? 3),
          width_mm: Number(body.width_mm ?? 90),
          height_mm: Number(body.height_mm ?? 98),
        };
        bookings = [...bookings, created];
        return HttpResponse.json(created, { status: 201 });
      }),
    );

    renderAdvertisingApp(<AdvertisingPage />);

    const metrics = await screen.findByTestId('ad-space-metrics', {}, { timeout: 4000 });
    expect(within(metrics).getByText('8 / 72')).toBeInTheDocument();
    expect(within(metrics).getByText('64')).toBeInTheDocument();
    expect(within(metrics).getByText('11700 mm²')).toBeInTheDocument();
    expect(within(metrics).getByText('103100 mm²')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Nueva reserva/i }));

    fireEvent.change(await screen.findByLabelText(/Anunciante/i), {
      target: { value: 'Banco Norte' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Guardar/i }));

    await waitFor(() => {
      expect(screen.getByText('Anunciante duplicado en edición')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Guardar/i }));

    await waitFor(() => {
      expect(screen.getByText('Banco Norte')).toBeInTheDocument();
    });
  });

  it('places a reserved booking via grid cell click and highlights 409 overlap with ProblemAlert', async () => {
    let bookings: Array<BookingRead> = [placedBookingBase, reservedBookingBase];
    const placementBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.get(`${API_BASE}/issues/101/ad-bookings`, () =>
        HttpResponse.json({ items: bookings, total: bookings.length, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/issue-pages/501/ad-space`, () =>
        HttpResponse.json(buildAdSpace(501, bookings)),
      ),
      http.put(`${API_BASE}/ad-bookings/11/placement`, async ({ request }) => {
        const body = (await request.json()) as {
          page_id: number;
          grid_col_start: number;
          grid_row_start: number;
        };
        placementBodies.push(body);
        if (body.grid_col_start === 1 && body.grid_row_start === 1) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Conflict',
              status: 409,
              instance: '/ad-bookings/11/placement',
              detail: 'Placement overlaps an existing booking on this page.',
            },
            { status: 409 },
          );
        }
        bookings = bookings.map((b) =>
          b.id === 11
            ? {
                ...b,
                status: 'placed',
                assigned_page_id: body.page_id,
                grid_col_start: body.grid_col_start,
                grid_row_start: body.grid_row_start,
              }
            : b,
        );
        return HttpResponse.json(bookings.find((b) => b.id === 11));
      }),
    );

    renderAdvertisingApp(<AdvertisingPage />);

    const bookingRow = await screen.findByTestId('booking-card-11', {}, { timeout: 4000 });
    fireEvent.click(within(bookingRow).getByRole('button', { name: /Ubicar en página/i }));

    const grid = await screen.findByTestId('page-ad-grid');
    fireEvent.click(within(grid).getByRole('button', { name: 'Col 1 Row 1' }));

    await waitFor(() => {
      expect(
        screen.getByText('No se pudo completar la operación por un conflicto con el estado actual.'),
      ).toBeInTheDocument();
      expect(grid.querySelectorAll('[data-conflict="true"]').length).toBeGreaterThanOrEqual(1);
    });

    fireEvent.click(within(grid).getByRole('button', { name: 'Col 3 Row 1' }));

    await waitFor(() => {
      expect(placementBodies).toHaveLength(2);
      expect(within(grid).getByText('Automotores del Plata')).toBeInTheDocument();
      expect(grid.querySelectorAll('[data-conflict="true"]').length).toBe(0);
    });
  });

  it('advances placed booking step-by-step and cancels booking showing .mp-hatch', async () => {
    let bookings: Array<BookingRead> = [placedBookingBase];
    const statusPayloads: Array<string> = [];

    server.use(
      http.get(`${API_BASE}/issues/101/ad-bookings`, () =>
        HttpResponse.json({ items: bookings, total: bookings.length, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/issue-pages/501/ad-space`, () =>
        HttpResponse.json(buildAdSpace(501, bookings)),
      ),
      http.post(`${API_BASE}/ad-bookings/10/status`, async ({ request }) => {
        const body = (await request.json()) as { status: string };
        statusPayloads.push(body.status);
        bookings = bookings.map((b) => (b.id === 10 ? { ...b, status: body.status } : b));
        return HttpResponse.json(bookings[0]);
      }),
      http.post(`${API_BASE}/ad-bookings/10/cancel`, () => {
        bookings = bookings.map((b) =>
          b.id === 10
            ? {
                ...b,
                status: 'cancelled',
              }
            : b,
        );
        return HttpResponse.json(bookings[0]);
      }),
    );

    renderAdvertisingApp(<AdvertisingPage />);

    const card = await screen.findByTestId('booking-card-10', {}, { timeout: 4000 });
    fireEvent.click(within(card).getByRole('button', { name: /Avanzar a Arte recibido/i }));

    await waitFor(() => {
      expect(statusPayloads).toEqual(['art_received']);
      expect(within(card).getByText('Arte recibido')).toBeInTheDocument();
      expect(within(card).getByRole('button', { name: /Avanzar a En revisión/i })).toBeInTheDocument();
    });

    fireEvent.click(within(card).getByRole('button', { name: /Cancelar reserva/i }));

    await waitFor(() => {
      const cancelledBadge = within(card).getByText('Cancelado').closest('.mantine-Badge-root');
      expect(cancelledBadge).toHaveClass('mp-hatch');
    });
  });
});
