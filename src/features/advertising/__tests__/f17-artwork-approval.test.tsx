import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorialContextProvider } from '@/app/context/EditorialContext';
import { AdvertisingPage } from '@/features/advertising/pages/AdvertisingPage';
import { PublicAdApprovalPage } from '@/features/advertising/pages/PublicAdApprovalPage';
import { configureApiClient } from '@/shared/api/client';
import type { AssetSummary, BookingRead, PageRead } from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import { DEFAULT_WORKFLOW_STATE_COLOR } from '@/shared/ui/theme/color';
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

function renderWithProviders(ui: ReactNode, withEditorialContext = true) {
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
        {withEditorialContext ? <EditorialContextProvider>{ui}</EditorialContextProvider> : ui}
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
  id: 21,
  brand_id: 1,
  issue_id: null,
  name: 'Economía',
  code: 'ECO',
  color: DEFAULT_WORKFLOW_STATE_COLOR,
  sort_order: 1,
  created_at: '2026-11-18T08:00:00Z',
};

const samplePage: PageRead = {
  id: 1001,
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
  updated_at: '2026-11-18T08:00:00Z',
};

const sampleBooking: BookingRead = {
  id: 50,
  public_approval_uid: '8a111111-2222-4333-8444-555555555555',
  brand_id: 1,
  issue_id: 101,
  requested_section_id: 21,
  assigned_page_id: 1001,
  ad_asset_id: null,
  booking_source: 'manual',
  external_sap_order_id: null,
  advertiser_name: 'Banco Pacífico',
  agency_name: 'Agencia Norte',
  sales_rep_name: 'Laura Ventas',
  columns_width: 3,
  modules_height: 6,
  width_mm: 135,
  height_mm: 195,
  is_color: true,
  position_preference: 'Impar superior',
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

const adAssetSummary: AssetSummary = {
  id: 301,
  public_uid: 'AD-301',
  brand_id: 1,
  issue_id: 101,
  section_id: 21,
  state_id: 40,
  asset_type: 'ad',
  name: 'Arte Banco Pacífico',
  slugline: 'arte-banco-pacifico',
  routed_to_user_id: null,
  routed_to_group_id: null,
  major_version: 0,
  minor_version: 2,
  deadline: null,
  deadline_soft: null,
  deadline_manually_changed: false,
  word_count: 0,
  char_count: 0,
  line_count: 0,
  paragraph_count: 0,
  planned_page_range: null,
  placed_page_range: null,
  storage_key: 'assets/301/0.2/native.pdf',
  file_format: 'application/pdf',
  file_size_bytes: 1_240_000,
  content_source: null,
  external_document_id: null,
  rating: 0,
  is_closed: false,
  created_by: 1,
  updated_by: 1,
  created_at: '2026-11-18T08:00:00Z',
  updated_at: '2026-11-18T08:15:00Z',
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
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:http://localhost/ad-preview-1');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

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
        issue: sampleIssue,
        grid_config: sampleBrand.grid_config,
        pages: [samplePage],
      }),
    ),
    http.get(`${API_BASE}/issue-pages/1001/ad-space`, () =>
      HttpResponse.json({
        page_id: 1001,
        issue_id: 101,
        columns: 6,
        modules_per_col: 12,
        page_width_mm: 280,
        page_height_mm: 410,
        total_modules: 72,
        occupied_modules: 18,
        remaining_modules: 54,
        total_area_mm2: 114800,
        occupied_area_mm2: 26325,
        remaining_area_mm2: 88475,
        bookings: [sampleBooking],
      }),
    ),
    http.get(`${API_BASE}/assets`, () =>
      HttpResponse.json({ items: [adAssetSummary], total: 1, limit: 100, offset: 0 }),
    ),
    http.get(`${API_BASE}/issues/:issueId/flatplan/alerts`, () =>
      HttpResponse.json({ items: [] }),
    ),
  );
});

describe('F17 Ad Artwork & Optional External Approval', () => {
  it('attaches ad asset artwork and shows proportional validation error note when incompatible', async () => {
    let attachedPayload: { asset_id?: number } | null = null;
    let currentBooking = { ...sampleBooking };
    let artworkPayload: Record<string, unknown> | null = null;

    server.use(
      http.get(`${API_BASE}/issues/101/ad-bookings`, () =>
        HttpResponse.json({ items: [currentBooking], total: 1, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/ad-bookings/50/art`, () => {
        if (!artworkPayload) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Not Found',
              status: 404,
              instance: '/ad-bookings/50/art',
              detail: 'No artwork delivered.',
            },
            { status: 404 },
          );
        }
        return HttpResponse.json(artworkPayload);
      }),
      http.get(`${API_BASE}/ad-bookings/50/approval`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Not Found',
            status: 404,
            instance: '/ad-bookings/50/approval',
            detail: 'No approval requested.',
          },
          { status: 404 },
        ),
      ),
      http.put(`${API_BASE}/ad-bookings/50/art`, async ({ request }) => {
        attachedPayload = (await request.json()) as { asset_id: number };
        currentBooking = { ...currentBooking, ad_asset_id: 301, status: 'in_review' };
        artworkPayload = {
          booking_id: 50,
          ad_asset_id: 301,
          version: 'v0.2',
          status: 'in_review',
          is_valid: false,
          ad_approval_note: {
            severity: 'error',
            message: 'Proporción incompatible con los 3×6 módulos contratados.',
          },
        };
        return HttpResponse.json(artworkPayload);
      }),
    );

    renderWithProviders(<AdvertisingPage />);
    expect(await screen.findByText('Banco Pacífico')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Arte y aprobación/i }));
    const assetSelect = await screen.findByRole('combobox', { name: /Activo de aviso/i });
    fireEvent.click(assetSelect);
    fireEvent.click(await screen.findByText(/Arte Banco Pacífico/i));

    fireEvent.click(screen.getByRole('button', { name: /Vincular arte/i }));

    await waitFor(() => {
      expect(attachedPayload).toEqual({ asset_id: 301 });
    });
    expect(
      await screen.findByText(/Proporción incompatible con los 3×6 módulos contratados/i),
    ).toBeInTheDocument();
  });

  it('requests external approval, renders approval evidence and public link, and surfaces 503/409 errors', async () => {
    let requestBody: { contact_name?: string; contact_email?: string } | null = null;
    let approvalMode: '503' | '201' | '409' = '503';
    let recordedApproval: Record<string, unknown> | null = null;

    server.use(
      http.get(`${API_BASE}/issues/101/ad-bookings`, () =>
        HttpResponse.json({
          items: [{ ...sampleBooking, ad_asset_id: 301, status: 'art_received' }],
          total: 1,
          limit: 50,
          offset: 0,
        }),
      ),
      http.get(`${API_BASE}/ad-bookings/50/art`, () =>
        HttpResponse.json({
          booking_id: 50,
          ad_asset_id: 301,
          major_version: 0,
          minor_version: 2,
          status: 'art_received',
          is_valid: true,
        }),
      ),
      http.get(`${API_BASE}/ad-bookings/50/approval`, () => {
        if (!recordedApproval) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Not Found',
              status: 404,
              instance: '/ad-bookings/50/approval',
              detail: 'No approval requested.',
            },
            { status: 404 },
          );
        }
        return HttpResponse.json(recordedApproval);
      }),
      http.post(`${API_BASE}/ad-bookings/50/approval`, async ({ request }) => {
        requestBody = (await request.json()) as { contact_name: string; contact_email: string };
        if (approvalMode === '503') {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Service Unavailable',
              status: 503,
              instance: '/ad-bookings/50/approval',
              detail: 'SMTP relay unavailable.',
            },
            { status: 503 },
          );
        }
        if (approvalMode === '409') {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Conflict',
              status: 409,
              instance: '/ad-bookings/50/approval',
              detail: 'Resend cooldown active.',
            },
            { status: 409 },
          );
        }
        recordedApproval = {
          booking_id: 50,
          public_approval_uid: sampleBooking.public_approval_uid,
          contact_name: requestBody.contact_name,
          contact_email: requestBody.contact_email,
          status: 'pending',
          version: 'v0.2',
        };
        return HttpResponse.json(recordedApproval, { status: 201 });
      }),
    );

    renderWithProviders(<AdvertisingPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Arte y aprobación/i }));

    fireEvent.change(await screen.findByLabelText(/Nombre del contacto/i), {
      target: { value: 'Carlos Cliente' },
    });
    fireEvent.change(screen.getByLabelText(/Correo del contacto/i), {
      target: { value: 'carlos@cliente.com' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Solicitar aprobación externa/i }));
    expect(await screen.findByText(/SMTP relay unavailable/i)).toBeInTheDocument();

    approvalMode = '201';
    fireEvent.click(screen.getByRole('button', { name: /Solicitar aprobación externa/i }));

    await waitFor(() => {
      expect(requestBody).toEqual({
        contact_name: 'Carlos Cliente',
        contact_email: 'carlos@cliente.com',
      });
    });
    expect(await screen.findByText(/carlos@cliente\.com/i)).toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(`/ad-approvals/${sampleBooking.public_approval_uid}`)),
    ).toBeInTheDocument();

    approvalMode = '409';
    fireEvent.click(screen.getByRole('button', { name: /Solicitar aprobación externa/i }));
    expect(await screen.findByText(/Resend cooldown active/i)).toBeInTheDocument();
  });

  it('requires 6-digit verification on public /ad-approvals/$uid and preserves bearer token even with active internal session', async () => {
    const uid = sampleBooking.public_approval_uid;
    const seenAuthHeaders: Array<string | null> = [];
    let decisionBody: { decision?: string; comment?: string | null } | null = null;
    let decided = false;

    server.use(
      http.post(`${API_BASE}/public/ad-approvals/${uid}/verify`, async ({ request }) => {
        const body = (await request.json()) as { code: string };
        if (body.code !== '654321') {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Unauthorized',
              status: 401,
              instance: `/public/ad-approvals/${uid}/verify`,
              detail: 'Invalid code.',
            },
            { status: 401 },
          );
        }
        return HttpResponse.json({ access_token: 'public-verify-token-123', token_type: 'bearer' });
      }),
      http.get(`${API_BASE}/public/ad-approvals/${uid}`, ({ request }) => {
        seenAuthHeaders.push(request.headers.get('authorization'));
        return HttpResponse.json({
          public_approval_uid: uid,
          advertiser_name: 'Banco Pacífico',
          contact_name: 'Carlos Cliente',
          contact_email: 'carlos@cliente.com',
          version: 'v0.2',
          is_valid: true,
          decision: decided ? 'approved' : null,
          comment: decided ? 'Aprobado para prensa' : null,
        });
      }),
      http.get(`${API_BASE}/public/ad-approvals/${uid}/content`, ({ request }) => {
        seenAuthHeaders.push(request.headers.get('authorization'));
        return new HttpResponse(new Blob(['image-bytes'], { type: 'image/png' }), {
          status: 200,
          headers: { 'Content-Type': 'image/png' },
        });
      }),
      http.post(`${API_BASE}/public/ad-approvals/${uid}/decision`, async ({ request }) => {
        seenAuthHeaders.push(request.headers.get('authorization'));
        decisionBody = (await request.json()) as { decision: string; comment?: string | null };
        decided = true;
        return HttpResponse.json({
          decision: decisionBody.decision,
          comment: decisionBody.comment,
          contact_email: 'carlos@cliente.com',
          version: 'v0.2',
        });
      }),
    );

    renderWithProviders(<PublicAdApprovalPage uid={uid} />, false);

    // UUID alone never calls /public/ad-approvals/{uid} before code verification
    expect(seenAuthHeaders).toHaveLength(0);

    fireEvent.change(screen.getByLabelText(/Código de verificación/i), {
      target: { value: '654321' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Verificar código/i }));

    expect(await screen.findByText('Banco Pacífico')).toBeInTheDocument();
    await waitFor(() => {
      expect(seenAuthHeaders.length).toBeGreaterThanOrEqual(2);
    });
    for (const header of seenAuthHeaders) {
      expect(header).toBe('Bearer public-verify-token-123');
    }

    fireEvent.change(screen.getByLabelText(/Comentario/i), {
      target: { value: 'Aprobado para prensa' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Aprobar arte/i }));

    await waitFor(() => {
      expect(decisionBody).toEqual({
        decision: 'approved',
        comment: 'Aprobado para prensa',
      });
    });
    expect(await screen.findByText(/Decisión registrada/i)).toBeInTheDocument();
  });

  it('surfaces M5 print rendition status (missing warning vs ready badge) on approved ad bookings', async () => {
    const approvedBooking: BookingRead = {
      ...sampleBooking,
      ad_asset_id: 301,
      status: 'approved',
    };

    let hasPrintRendition = false;

    server.use(
      http.get(`${API_BASE}/issues/101/ad-bookings`, () =>
        HttpResponse.json({ items: [approvedBooking], total: 1, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/ad-bookings/50/art`, () =>
        HttpResponse.json({
          booking_id: 50,
          ad_asset_id: 301,
          version: 'v0.2',
          status: 'approved',
          is_valid: true,
        }),
      ),
      http.get(`${API_BASE}/ad-bookings/50/approval`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Not Found',
            status: 404,
            instance: '/ad-bookings/50/approval',
            detail: 'No approval requested.',
          },
          { status: 404 },
        ),
      ),
      http.get(`${API_BASE}/assets/301/renditions`, () =>
        HttpResponse.json(
          hasPrintRendition
            ? [
                {
                  id: 1,
                  asset_id: 301,
                  major_version: 0,
                  minor_version: 2,
                  rendition_type: 'native',
                  file_format: 'application/pdf',
                  file_size_bytes: 120000,
                  width: null,
                  height: null,
                  dpi: null,
                  created_at: '2026-12-01T10:00:00Z',
                },
                {
                  id: 2,
                  asset_id: 301,
                  major_version: 0,
                  minor_version: 2,
                  rendition_type: 'print',
                  file_format: 'application/pdf',
                  file_size_bytes: 140000,
                  width: null,
                  height: null,
                  dpi: null,
                  created_at: '2026-12-01T10:01:00Z',
                },
              ]
            : [
                {
                  id: 1,
                  asset_id: 301,
                  major_version: 0,
                  minor_version: 2,
                  rendition_type: 'native',
                  file_format: 'application/pdf',
                  file_size_bytes: 120000,
                  width: null,
                  height: null,
                  dpi: null,
                  created_at: '2026-12-01T10:00:00Z',
                },
              ],
        ),
      ),
    );

    const view = renderWithProviders(<AdvertisingPage />);
    expect(await screen.findByText('Banco Pacífico')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Arte y aprobación/i }));
    expect(await screen.findByText(/Sin rendición de imprenta lista/i)).toBeInTheDocument();
    expect(screen.getByText(/ad_not_printable/i)).toBeInTheDocument();

    // Now simulate print rendition ready and reopen modal on fresh render
    hasPrintRendition = true;
    view.unmount();

    renderWithProviders(<AdvertisingPage />);
    expect(await screen.findByText('Banco Pacífico')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Arte y aprobación/i }));
    expect(
      await screen.findByText(/Rendición de imprenta lista \(application\/pdf\)/i),
    ).toBeInTheDocument();
  });
});
