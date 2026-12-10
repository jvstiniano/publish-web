import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EditorialContextProvider } from '@/app/context/EditorialContext';
import { AssetsPage } from '@/features/assets/pages/AssetsPage';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import type { AssetDetail, LockRead } from '@/shared/api/generated';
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
      username: 'editor',
      adm: false,
      grp: [2],
      iat: now,
      exp: now + 900,
    }),
  );
  return `${header}.${payload}.sig`;
}

function renderAssetsApp(ui: ReactNode) {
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

function registerBaseAssetHandlers(imageAsset: AssetDetail, lock: LockRead | null = null) {
  server.use(
    http.get(`${API_BASE}/brands`, () =>
      HttpResponse.json({
        items: [
          {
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
            grid_config: { columns: 6, modules_per_col: 12, page_width_mm: 280, page_height_mm: 410 },
            config: {},
            sort_order: 1,
            created_at: '2026-11-15T10:00:00Z',
          },
        ],
        total: 1,
        limit: 100,
        offset: 0,
      }),
    ),
    http.get(`${API_BASE}/brands/1/channels`, () =>
      HttpResponse.json([
        {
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
        },
      ]),
    ),
    http.get(`${API_BASE}/channels/10/issues`, () =>
      HttpResponse.json({
        items: [
          {
            id: 101,
            brand_id: 1,
            channel_id: 10,
            name: 'Edición 15/11',
            code: 'ED-1115',
            publication_date: '2026-11-15',
            deadline: '2026-11-15T22:30:00Z',
            expected_pages: 32,
            is_active: true,
            is_current: true,
            overrule_brand_config: false,
            reading_order_reversed: false,
            description: null,
            metadata: {},
            sort_order: 1,
            created_at: '2026-11-15T10:00:00Z',
          },
        ],
        total: 1,
        limit: 50,
        offset: 0,
      }),
    ),
    http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
      HttpResponse.json({
        permissions: ['read', 'create', 'edit', 'delete', 'download_original', 'change_state_forward'],
      }),
    ),
    http.get(`${API_BASE}/brands/1/sections`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/issues/101/sections`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/workflow-states`, () =>
      HttpResponse.json([
        {
          id: 11,
          brand_id: 1,
          issue_id: null,
          name: 'Lista',
          asset_type: 'image',
          sort_order: 1,
          color: '#228be6',
          code: null,
          next_state_id: null,
          is_output_trigger: false,
          create_permanent_version: false,
          remove_intermediate_versions: false,
          auto_send_to_next: false,
          advance_on_first_placement: true,
          relative_deadline_mins: 0,
          created_at: '2026-11-15T10:00:00Z',
        },
      ]),
    ),
    http.get(`${API_BASE}/custom-properties`, () =>
      HttpResponse.json({ items: [], total: 0, limit: 100, offset: 0 }),
    ),
    http.get(`${API_BASE}/assets/${imageAsset.id}/issues`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/assets`, () =>
      HttpResponse.json({
        items: [
          {
            id: imageAsset.id,
            public_uid: imageAsset.public_uid,
            brand_id: 1,
            issue_id: 101,
            section_id: null,
            state_id: imageAsset.state_id,
            asset_type: imageAsset.asset_type,
            name: imageAsset.name,
            slugline: imageAsset.slugline,
            major_version: imageAsset.major_version,
            minor_version: imageAsset.minor_version,
            word_count: 0,
            char_count: 0,
            line_count: 0,
            paragraph_count: 0,
            is_closed: false,
            updated_at: imageAsset.updated_at,
          },
        ],
        total: 1,
        limit: 50,
        offset: 0,
      }),
    ),
    http.get(`${API_BASE}/assets/${imageAsset.id}`, () => HttpResponse.json(imageAsset)),
    http.get(`${API_BASE}/assets/${imageAsset.id}/lock`, () => HttpResponse.json(lock)),
    http.post(`${API_BASE}/assets/${imageAsset.id}/checkout`, () =>
      HttpResponse.json({
        asset_id: imageAsset.id,
        user_id: 2,
        full_name: 'Editor',
        lock_mode: 'edit',
        app_name: 'MyPublish Web',
        locked_at: '2026-12-10T10:00:00Z',
        expires_at: '2026-12-10T10:30:00Z',
      }),
    ),
    http.post(`${API_BASE}/assets/${imageAsset.id}/checkin`, () =>
      new HttpResponse(null, { status: 204 }),
    ),
    http.get(`${API_BASE}/assets/${imageAsset.id}/versions`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/assets/${imageAsset.id}/renditions`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/assets/${imageAsset.id}/fit`, () =>
      HttpResponse.json({
        asset_id: imageAsset.id,
        word_count: 0,
        char_count: 0,
        line_count: 0,
        char_capacity: null,
        difference: null,
        status: null,
        frames: [],
        jumps: [],
      }),
    ),
    http.get(`${API_BASE}/workflow-states/11/transitions`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/annotations`, () => HttpResponse.json({ items: [], total: 0 })),
    http.get(`${API_BASE}/deadlines/assets/${imageAsset.id}`, () => HttpResponse.json([])),
  );
}

describe('Fase 5 — Assets (API-8 Smart Image y API-10 Usage)', () => {
  beforeAll(() => server.listen());
  afterEach(() => {
    server.resetHandlers();
    sessionStore.clearSession();
    resetApiClientForTests();
  });
  afterAll(() => server.close());

  beforeEach(() => {
    configureApiClient(API_BASE);
    sessionStore.setTokens({
      access_token: createEditorJwt(),
      refresh_token: 'refresh-tok',
      token_type: 'bearer',
      expires_in: 900,
    });
  });

  it('5.1 (API-8): edits image caption and credit only when checked out and sends PATCH /assets/{id}', async () => {
    const imageAsset: AssetDetail = {
      id: 42,
      public_uid: 'img-42',
      brand_id: 1,
      issue_id: 101,
      section_id: null,
      state_id: 11,
      asset_type: 'image',
      name: 'Foto marcha',
      slugline: 'FOTO-MARCHA',
      routed_to_user_id: null,
      routed_to_group_id: null,
      major_version: 1,
      minor_version: 0,
      deadline: null,
      deadline_soft: null,
      deadline_manually_changed: false,
      word_count: 0,
      char_count: 0,
      line_count: 0,
      paragraph_count: 0,
      planned_page_range: null,
      placed_page_range: null,
      storage_key: null,
      file_format: 'jpg',
      file_size_bytes: 12000,
      content_source: null,
      external_document_id: null,
      rating: 0,
      is_closed: false,
      created_by: 2,
      updated_by: 2,
      created_at: '2026-12-01T10:00:00Z',
      updated_at: '2026-12-01T10:00:00Z',
      content_blocks: {},
      plain_content: '',
      metadata: {},
      caption: 'Multitud en la plaza',
      credit: 'Archivo / LR',
      lock: {
        asset_id: 42,
        user_id: 2,
        full_name: 'Editor',
        lock_mode: 'edit',
        app_name: 'web',
        locked_at: '2026-12-10T10:00:00Z',
        expires_at: '2026-12-10T10:30:00Z',
      },
    };

    let patchedBody: Record<string, unknown> | null = null;
    registerBaseAssetHandlers(imageAsset, {
      asset_id: 42,
      user_id: 2,
      full_name: 'Editor',
      lock_mode: 'edit',
      app_name: 'web',
      locked_at: '2026-12-10T10:00:00Z',
      expires_at: '2026-12-10T10:30:00Z',
    });

    server.use(
      http.patch(`${API_BASE}/assets/42`, async ({ request }) => {
        patchedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          ...imageAsset,
          minor_version: 1,
          caption: patchedBody.caption ?? null,
          credit: patchedBody.credit ?? null,
        });
      }),
    );

    renderAssetsApp(<AssetsPage />);

    const assetRow = await screen.findByText('Foto marcha');
    fireEvent.click(assetRow);

    const captionInput = (await screen.findByTestId('asset-caption-input')) as HTMLInputElement;
    const creditInput = screen.getByTestId('asset-credit-input') as HTMLInputElement;

    expect(captionInput.value).toBe('Multitud en la plaza');
    expect(creditInput.value).toBe('Archivo / LR');
    await waitFor(() => expect(captionInput).not.toHaveAttribute('readonly'));

    fireEvent.change(captionInput, { target: { value: 'Nuevo epígrafe central' } });
    fireEvent.change(creditInput, { target: { value: 'Juan Pérez / EFE' } });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(patchedBody).not.toBeNull();
    });
    expect(patchedBody).toMatchObject({
      caption: 'Nuevo epígrafe central',
      credit: 'Juan Pérez / EFE',
    });
  });

  it('5.3 (API-10): shows Dónde se usa tab with pages (null page_state_id tolerated) and dossiers from GET /assets/{id}/usage', async () => {
    const imageAsset: AssetDetail = {
      id: 42,
      public_uid: 'img-42',
      brand_id: 1,
      issue_id: 101,
      section_id: null,
      state_id: 11,
      asset_type: 'image',
      name: 'Foto marcha',
      slugline: 'FOTO-MARCHA',
      routed_to_user_id: null,
      routed_to_group_id: null,
      major_version: 1,
      minor_version: 0,
      deadline: null,
      deadline_soft: null,
      deadline_manually_changed: false,
      word_count: 0,
      char_count: 0,
      line_count: 0,
      paragraph_count: 0,
      planned_page_range: null,
      placed_page_range: null,
      storage_key: null,
      file_format: 'jpg',
      file_size_bytes: 12000,
      content_source: null,
      external_document_id: null,
      rating: 0,
      is_closed: false,
      created_by: 2,
      updated_by: 2,
      created_at: '2026-12-01T10:00:00Z',
      updated_at: '2026-12-01T10:00:00Z',
      content_blocks: {},
      plain_content: '',
      metadata: {},
      caption: 'Multitud en la plaza',
      credit: 'Archivo / LR',
      lock: null,
    };

    registerBaseAssetHandlers(imageAsset);
    server.use(
      http.get(`${API_BASE}/assets/42/usage`, () =>
        HttpResponse.json({
          asset_id: 42,
          pages: [
            {
              issue_id: 101,
              issue_page_id: 67,
              page_number: '11',
              page_state_id: null,
              placements: [{ id: 15, article_field: 'image_caption' }],
            },
          ],
          dossiers: [{ id: 31, name: 'Cobertura Reforma' }],
        }),
      ),
    );

    renderAssetsApp(<AssetsPage />);

    fireEvent.click(await screen.findByText('Foto marcha'));
    const usageTab = await screen.findByRole('tab', { name: 'Dónde se usa' });
    fireEvent.click(usageTab);

    const usagePanel = await screen.findByTestId('asset-usage-panel');
    expect(usagePanel).toHaveTextContent('Pág. 11');
    expect(usagePanel).toHaveTextContent('Cobertura Reforma');
    expect(screen.getByTestId('asset-usage-page-link-67')).toHaveAttribute(
      'href',
      '/maquetacion/paginas/67?issueId=101&brandId=1',
    );
  });
});
