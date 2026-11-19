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
import { configureApiClient } from '@/shared/api/client';
import type { AssetSummary, BookingRead, FlatplanAlertRead, PageRead } from '@/shared/api/generated';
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
  id: 21,
  brand_id: 1,
  issue_id: null,
  name: 'Economía',
  code: 'ECO',
  color: DEFAULT_SECTION_COLOR,
  description: null,
  expected_pages: 4,
  relative_deadline_mins: -60,
  sort_order: 1,
  created_at: '2026-11-18T08:00:00Z',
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
    layout_engine: 'web_canvas',
    width: 280,
    height: 410,
    is_color: true,
    web_canvas_state: {},
    preview_storage_key: null,
    output_pdf_storage_key: null,
    metadata: {},
    updated_at: '2026-11-18T08:00:00Z',
  },
];

const placedBooking: BookingRead = {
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
  agency_name: null,
  sales_rep_name: null,
  columns_width: 2,
  modules_height: 4,
  width_mm: 90,
  height_mm: 130,
  is_color: true,
  position_preference: null,
  grid_col_start: 1,
  grid_row_start: 1,
  pos_left: null,
  pos_top: null,
  status: 'placed',
  deadline: null,
  notes: null,
  sap_payload: {},
  created_by: 1,
  created_at: '2026-11-18T08:00:00Z',
  updated_at: '2026-11-18T08:00:00Z',
};

const unplacedBooking: BookingRead = {
  ...placedBooking,
  id: 11,
  public_approval_uid: 'PUB-11',
  assigned_page_id: null,
  grid_col_start: null,
  grid_row_start: null,
  advertiser_name: 'Automotores del Plata',
  status: 'reserved',
};

const adAssetSummary: AssetSummary = {
  id: 301,
  public_uid: 'AD-301',
  brand_id: 1,
  issue_id: 101,
  section_id: 21,
  state_id: 40,
  asset_type: 'ad',
  name: 'Arte Banco Sur',
  slugline: 'arte-banco-sur',
  routed_to_user_id: null,
  routed_to_group_id: null,
  major_version: 0,
  minor_version: 1,
  deadline: null,
  deadline_soft: null,
  deadline_manually_changed: false,
  word_count: 0,
  char_count: 0,
  line_count: 0,
  paragraph_count: 0,
  planned_page_range: null,
  placed_page_range: null,
  storage_key: 'assets/301/0.1/native.pdf',
  file_format: 'application/pdf',
  file_size_bytes: 512_000,
  content_source: null,
  external_document_id: null,
  rating: 0,
  is_closed: false,
  created_by: 1,
  updated_by: 1,
  created_at: '2026-11-18T08:00:00Z',
  updated_at: '2026-11-18T08:00:00Z',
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
    http.get(`${API_BASE}/issues/101/sections`, () => HttpResponse.json([sampleSection])),
    http.get(`${API_BASE}/issues/101/flatplan`, () =>
      HttpResponse.json({
        issue_id: 101,
        expected_pages: 4,
        page_count: 1,
        pages: samplePages,
      }),
    ),
    http.get(`${API_BASE}/assets`, () =>
      HttpResponse.json({ items: [adAssetSummary], total: 1, limit: 100, offset: 0 }),
    ),
  );
});

describe('F20 Commercial Alerts in AdvertisingPage', () => {
  it('renders unplaced alerts banner and booking badges (including dual alerts), clearing pending_placement on placement', async () => {
    let bookingsState = [placedBooking, unplacedBooking];
    let alertsState: Array<FlatplanAlertRead> = [
      { kind: 'pending_placement', booking_id: 11, page_id: null },
      { kind: 'missing_artwork', booking_id: 11, page_id: null },
      { kind: 'missing_artwork', booking_id: 10, page_id: 501 },
    ];

    server.use(
      http.get(`${API_BASE}/issues/101/ad-bookings`, () =>
        HttpResponse.json({ items: bookingsState, total: bookingsState.length, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/issues/101/flatplan/alerts`, () =>
        HttpResponse.json({ items: alertsState }),
      ),
      http.get(`${API_BASE}/issue-pages/501/ad-space`, () =>
        HttpResponse.json({
          page_id: 501,
          issue_id: 101,
          columns: 6,
          modules_per_col: 12,
          page_width_mm: 280,
          page_height_mm: 410,
          total_modules: 72,
          occupied_modules: 8,
          remaining_modules: 64,
          total_area_mm2: 114800,
          occupied_area_mm2: 11700,
          remaining_area_mm2: 103100,
          bookings: bookingsState.filter((b) => b.assigned_page_id === 501),
        }),
      ),
      http.put(`${API_BASE}/ad-bookings/11/placement`, async ({ request }) => {
        const body = (await request.json()) as {
          page_id: number;
          grid_col_start: number;
          grid_row_start: number;
        };
        const updated: BookingRead = {
          ...unplacedBooking,
          assigned_page_id: body.page_id,
          grid_col_start: body.grid_col_start,
          grid_row_start: body.grid_row_start,
          status: 'placed',
        };
        bookingsState = [placedBooking, updated];
        alertsState = [
          { kind: 'missing_artwork', booking_id: 11, page_id: body.page_id },
          { kind: 'missing_artwork', booking_id: 10, page_id: 501 },
        ];
        return HttpResponse.json(updated);
      }),
    );

    renderAdvertisingApp(<AdvertisingPage />);

    const unplacedBanner = await screen.findByTestId('advertising-unplaced-alerts');
    expect(within(unplacedBanner).getByText(/Reservas sin ubicar con aviso/i)).toBeInTheDocument();
    expect(within(unplacedBanner).getByText(/Ubicación pendiente/i)).toBeInTheDocument();

    const card11 = screen.getByTestId('booking-card-11');
    expect(within(card11).getByText(/Ubicación pendiente/i)).toBeInTheDocument();
    expect(within(card11).getByText(/Arte faltante/i)).toBeInTheDocument();

    const card10 = screen.getByTestId('booking-card-10');
    expect(within(card10).getByText(/Arte faltante/i)).toBeInTheDocument();

    // Place booking 11 on page 501 -> pending_placement clears, missing_artwork stays
    fireEvent.click(within(card11).getByRole('button', { name: /Ubicar en página/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Col 3 Row 1' }));

    await waitFor(() => {
      expect(within(screen.getByTestId('booking-card-11')).queryByText(/Ubicación pendiente/i)).not.toBeInTheDocument();
    });
    expect(within(screen.getByTestId('booking-card-11')).getByText(/Arte faltante/i)).toBeInTheDocument();
    expect(screen.queryByTestId('advertising-unplaced-alerts')).not.toBeInTheDocument();
  });

  it('keeps missing_artwork after unapproved artwork upload and clears it only after valid artwork approval', async () => {
    let bookingState: BookingRead = { ...placedBooking };
    let artworkPayload: Record<string, unknown> | null = null;
    let alertsState: Array<FlatplanAlertRead> = [
      { kind: 'missing_artwork', booking_id: 10, page_id: 501 },
    ];

    server.use(
      http.get(`${API_BASE}/issues/101/ad-bookings`, () =>
        HttpResponse.json({ items: [bookingState], total: 1, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/issues/101/flatplan/alerts`, () =>
        HttpResponse.json({ items: alertsState }),
      ),
      http.get(`${API_BASE}/issue-pages/501/ad-space`, () =>
        HttpResponse.json({
          page_id: 501,
          issue_id: 101,
          columns: 6,
          modules_per_col: 12,
          page_width_mm: 280,
          page_height_mm: 410,
          total_modules: 72,
          occupied_modules: 8,
          remaining_modules: 64,
          total_area_mm2: 114800,
          occupied_area_mm2: 11700,
          remaining_area_mm2: 103100,
          bookings: [bookingState],
        }),
      ),
      http.get(`${API_BASE}/ad-bookings/10/art`, () => {
        if (!artworkPayload) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Not Found',
              status: 404,
              instance: '/ad-bookings/10/art',
              detail: 'No artwork delivered.',
            },
            { status: 404 },
          );
        }
        return HttpResponse.json(artworkPayload);
      }),
      http.get(`${API_BASE}/ad-bookings/10/approval`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Not Found',
            status: 404,
            instance: '/ad-bookings/10/approval',
            detail: 'No approval requested.',
          },
          { status: 404 },
        ),
      ),
      http.put(`${API_BASE}/ad-bookings/10/art`, () => {
        bookingState = { ...bookingState, ad_asset_id: 301, status: 'art_received' };
        artworkPayload = {
          booking_id: 10,
          ad_asset_id: 301,
          version: 'v0.1',
          status: 'art_received',
          is_valid: true,
          ad_approval_note: null,
        };
        // Unapproved artwork upload keeps missing_artwork alert active
        return HttpResponse.json(artworkPayload);
      }),
      http.post(`${API_BASE}/ad-bookings/10/status`, async ({ request }) => {
        const body = (await request.json()) as { status: BookingRead['status'] };
        bookingState = { ...bookingState, status: body.status };
        if (body.status === 'approved') {
          alertsState = [];
        }
        return HttpResponse.json(bookingState);
      }),
    );

    renderAdvertisingApp(<AdvertisingPage />);

    const card10 = await screen.findByTestId('booking-card-10');
    expect(within(card10).getByText(/Arte faltante/i)).toBeInTheDocument();

    // Attach artwork -> unapproved (art_received): missing_artwork stays
    fireEvent.click(within(card10).getByRole('button', { name: /Arte y aprobación/i }));
    const dialog = await screen.findByRole('dialog');
    const assetSelect = within(dialog).getByRole('combobox', { name: /Activo de aviso/i });
    fireEvent.click(assetSelect);
    fireEvent.click(await screen.findByText(/Arte Banco Sur/i));
    fireEvent.click(within(dialog).getByRole('button', { name: /Vincular arte/i }));

    await waitFor(() => {
      expect(within(dialog).getByText(/Ajuste proporcional válido/i)).toBeInTheDocument();
    });
    // Close modal
    fireEvent.click(dialog.querySelector('button[class*="CloseButton"]') as HTMLElement);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(within(screen.getByTestId('booking-card-10')).getByText(/Arte faltante/i)).toBeInTheDocument();

    // Advance art_received -> in_review -> approved
    fireEvent.click(within(screen.getByTestId('booking-card-10')).getByRole('button', { name: /Avanzar a En revisión/i }));
    await waitFor(() => {
      expect(within(screen.getByTestId('booking-card-10')).getByRole('button', { name: /Avanzar a Aprobado/i })).toBeInTheDocument();
    });
    fireEvent.click(within(screen.getByTestId('booking-card-10')).getByRole('button', { name: /Avanzar a Aprobado/i }));

    await waitFor(() => {
      expect(within(screen.getByTestId('booking-card-10')).queryByText(/Arte faltante/i)).not.toBeInTheDocument();
    });
  });
});
