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
import { configureApiClient } from '@/shared/api/client';
import type {
  AssetDetail,
  AssetSummary,
  LockRead,
  StateRead,
  TransitionRead,
  VersionSummary,
} from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import { DEFAULT_WORKFLOW_STATE_COLOR } from '@/shared/ui/theme/color';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import '@/shared/i18n';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

function createJwt(options: { sub?: string; adm?: boolean; grp?: number[] } = {}): string {
  const now = Math.floor(Date.now() / 1000);
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({
      sub: options.sub ?? '2',
      username: 'editor',
      adm: options.adm ?? false,
      grp: options.grp ?? [2],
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
  expected_pages: 32,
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
  sort_order: 1,
  created_at: '2026-11-18T08:00:00Z',
};

const sampleStates: Array<StateRead> = [
  {
    id: 30,
    brand_id: 1,
    issue_id: null,
    asset_type: 'article',
    name: 'Propuesta',
    code: 'PITCH',
    color: '#64748B',
    sort_order: 0,
    next_state_id: 31,
    is_output_trigger: false,
    create_permanent_version: false,
    remove_intermediate_versions: false,
    auto_send_to_next: false,
    advance_on_first_placement: false,
    relative_deadline_mins: 0,
    created_at: '2026-11-18T08:00:00Z',
  },
  {
    id: 31,
    brand_id: 1,
    issue_id: null,
    asset_type: 'article',
    name: 'Redacción',
    code: 'WRITING',
    color: '#3B82F6',
    sort_order: 1,
    next_state_id: 32,
    is_output_trigger: false,
    create_permanent_version: false,
    remove_intermediate_versions: false,
    auto_send_to_next: false,
    advance_on_first_placement: false,
    relative_deadline_mins: 0,
    created_at: '2026-11-18T08:00:00Z',
  },
  {
    id: 32,
    brand_id: 1,
    issue_id: null,
    asset_type: 'article',
    name: 'Edición',
    code: 'EDITING',
    color: '#F59E0B',
    sort_order: 2,
    next_state_id: 33,
    is_output_trigger: false,
    create_permanent_version: false,
    remove_intermediate_versions: false,
    auto_send_to_next: false,
    advance_on_first_placement: false,
    relative_deadline_mins: 0,
    created_at: '2026-11-18T08:00:00Z',
  },
  {
    id: 33,
    brand_id: 1,
    issue_id: null,
    asset_type: 'article',
    name: 'Aprobado',
    code: 'APPROVED',
    color: '#10B981',
    sort_order: 3,
    next_state_id: null,
    is_output_trigger: true,
    create_permanent_version: true,
    remove_intermediate_versions: false,
    auto_send_to_next: false,
    advance_on_first_placement: false,
    relative_deadline_mins: 0,
    created_at: '2026-11-18T08:00:00Z',
  },
];

const sampleTransitionsFrom31: Array<TransitionRead> = [
  {
    id: 1,
    from_state_id: 31,
    to_state_id: 30,
    direction: 'backward',
    created_at: '2026-11-18T08:00:00Z',
  },
];

const articleSummary: AssetSummary = {
  id: 101,
  public_uid: 'AST-101',
  brand_id: 1,
  issue_id: 101,
  section_id: 21,
  state_id: 31,
  asset_type: 'article',
  name: 'Crónica de portada',
  slugline: 'cronica-portada',
  routed_to_user_id: null,
  routed_to_group_id: null,
  major_version: 0,
  minor_version: 2,
  deadline: null,
  deadline_soft: null,
  deadline_manually_changed: false,
  word_count: 120,
  char_count: 740,
  line_count: 14,
  paragraph_count: 2,
  planned_page_range: null,
  placed_page_range: null,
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
  updated_at: '2026-11-18T08:15:00Z',
};

const baseArticleDetail: AssetDetail = {
  ...articleSummary,
  content_blocks: {
    kicker: 'Análisis',
    headline: 'Titular inicial',
    standfirst: 'Bajada de prueba',
    byline: 'Por Redacción',
    body: ['Primer párrafo editorial.'],
    highlights: [],
    captions: [],
  },
  plain_content: 'Titular inicial\nPrimer párrafo editorial.',
  metadata: {},
  lock: null,
};

const ownLock: LockRead = {
  asset_id: 101,
  user_id: 2,
  full_name: 'Editor Uno',
  lock_mode: 'edit',
  app_name: 'MyPublish Web',
  locked_at: '2026-11-18T08:20:00Z',
  expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
};

const otherUserLock: LockRead = {
  asset_id: 101,
  user_id: 9,
  full_name: 'María Pérez',
  lock_mode: 'edit',
  app_name: 'MyPublish Web',
  locked_at: '2026-11-18T08:00:00Z',
  expires_at: new Date(Date.now() + 25 * 60_000).toISOString(),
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
    access_token: createJwt({ sub: '2', adm: false, grp: [2] }),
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
    http.get(`${API_BASE}/brands/1/workflow-states`, () => HttpResponse.json(sampleStates)),
    http.get(`${API_BASE}/workflow-states/31/transitions`, () =>
      HttpResponse.json(sampleTransitionsFrom31),
    ),
    http.get(`${API_BASE}/workflow-states/33/transitions`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/custom-properties`, () =>
      HttpResponse.json({ items: [], total: 0, limit: 100, offset: 0 }),
    ),
    http.get(`${API_BASE}/assets/:assetId/issues`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/assets/:assetId/fit`, () =>
      HttpResponse.json({
        asset_id: 101,
        word_count: 120,
        char_count: 740,
        line_count: 14,
        char_capacity: null,
        difference: null,
        status: null,
        frames: [],
      }),
    ),
    http.get(`${API_BASE}/annotations`, () =>
      HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
    ),
  );
});

describe('F11 Check-out / Check-in & F12 State Engine', () => {
  it('checks out asset on open, allows checkin to release lock, and re-acquires via checkout', async () => {
    let checkoutCalls = 0;
    let checkinCalls = 0;
    let currentDetail: AssetDetail = { ...baseArticleDetail, lock: null };

    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({
          user_id: 2,
          brand_id: 1,
          issue_id: 101,
          section_id: 21,
          state_id: 31,
          permissions: ['listed', 'read', 'edit', 'change_state_forward'],
        }),
      ),
      http.get(`${API_BASE}/assets`, () =>
        HttpResponse.json({ items: [articleSummary], total: 1, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/assets/101`, () => HttpResponse.json(currentDetail)),
      http.post(`${API_BASE}/assets/101/checkout`, () => {
        checkoutCalls += 1;
        currentDetail = { ...baseArticleDetail, lock: ownLock };
        return HttpResponse.json(ownLock);
      }),
      http.post(`${API_BASE}/assets/101/checkin`, () => {
        checkinCalls += 1;
        currentDetail = { ...baseArticleDetail, lock: null };
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderAssetsApp(<AssetsPage />);
    fireEvent.click(await screen.findByText('Crónica de portada', {}, { timeout: 4000 }));

    await waitFor(() => {
      expect(checkoutCalls).toBe(1);
    });
    expect(await screen.findByRole('button', { name: /Check-in/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Guardar/i })).not.toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Check-in/i }));

    await waitFor(() => {
      expect(checkinCalls).toBe(1);
    });
    expect(await screen.findByRole('button', { name: /Check-out/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Guardar/i })).toBeDisabled();
  });

  it('opens in read-only mode on 409 asset_locked and lets a brand admin abort-checkout', async () => {
    let currentDetail: AssetDetail = { ...baseArticleDetail, lock: otherUserLock };
    let aborted = false;

    sessionStore.setTokens({
      access_token: createJwt({ sub: '2', adm: false, grp: [5] }),
      refresh_token: 'refresh-brand-admin',
      token_type: 'bearer',
      expires_in: 900,
    });

    server.use(
      http.get(`${API_BASE}/brands/1/admins`, () =>
        HttpResponse.json([{ brand_id: 1, group_id: 5, created_at: '2026-11-18T08:00:00Z' }]),
      ),
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({
          user_id: 2,
          brand_id: 1,
          issue_id: 101,
          section_id: 21,
          state_id: 31,
          permissions: ['listed', 'read', 'edit', 'delete'],
        }),
      ),
      http.get(`${API_BASE}/assets`, () =>
        HttpResponse.json({ items: [articleSummary], total: 1, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/assets/101`, () => HttpResponse.json(currentDetail)),
      http.post(`${API_BASE}/assets/101/checkout`, () => {
        if (!aborted) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Conflict',
              status: 409,
              instance: '/assets/101/checkout',
              detail: 'Asset is locked by María Pérez.',
              code: 'asset_locked',
              user_id: 9,
              full_name: 'María Pérez',
              locked_at: '2026-11-18T08:00:00Z',
            },
            { status: 409 },
          );
        }
        currentDetail = { ...baseArticleDetail, lock: ownLock };
        return HttpResponse.json(ownLock);
      }),
      http.post(`${API_BASE}/assets/101/abort-checkout`, () => {
        aborted = true;
        currentDetail = { ...baseArticleDetail, lock: null };
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderAssetsApp(<AssetsPage />);
    fireEvent.click(await screen.findByText('Crónica de portada', {}, { timeout: 4000 }));

    await waitFor(() => {
      expect(screen.getAllByText(/Bloqueado por María Pérez desde/i).length).toBeGreaterThan(0);
    });
    expect(screen.getByRole('button', { name: /Guardar/i })).toBeDisabled();

    const abortBtn = await screen.findByRole('button', { name: /Forzar desbloqueo/i });
    fireEvent.click(abortBtn);

    await waitFor(() => {
      expect(aborted).toBe(true);
    });
    expect(await screen.findByRole('button', { name: /Check-out/i })).toBeInTheDocument();
  });

  it('retries checkout on 409 asset_not_checked_out during PATCH and preserves draft if re-checkout is asset_locked', async () => {
    let patchAttempt = 0;
    let lockStolen = false;
    let currentDetail: AssetDetail = { ...baseArticleDetail, lock: ownLock };

    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({
          user_id: 2,
          brand_id: 1,
          issue_id: 101,
          section_id: 21,
          state_id: 31,
          permissions: ['listed', 'read', 'edit'],
        }),
      ),
      http.get(`${API_BASE}/assets`, () =>
        HttpResponse.json({ items: [articleSummary], total: 1, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/assets/101`, () => HttpResponse.json(currentDetail)),
      http.post(`${API_BASE}/assets/101/checkout`, () => {
        if (lockStolen) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Conflict',
              status: 409,
              instance: '/assets/101/checkout',
              detail: 'Locked by Ana Gómez.',
              code: 'asset_locked',
              user_id: 7,
              full_name: 'Ana Gómez',
              locked_at: '2026-11-18T08:25:00Z',
            },
            { status: 409 },
          );
        }
        return HttpResponse.json(ownLock);
      }),
      http.patch(`${API_BASE}/assets/101`, async ({ request }) => {
        patchAttempt += 1;
        const body = (await request.json()) as Record<string, unknown>;
        if (patchAttempt === 1) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Conflict',
              status: 409,
              instance: '/assets/101',
              detail: 'Asset is not checked out.',
              code: 'asset_not_checked_out',
            },
            { status: 409 },
          );
        }
        if (patchAttempt === 2) {
          currentDetail = {
            ...currentDetail,
            minor_version: 3,
            content_blocks: body.content_blocks as Record<string, unknown>,
          };
          return HttpResponse.json(currentDetail);
        }
        return HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Conflict',
            status: 409,
            instance: '/assets/101',
            detail: 'Asset is not checked out.',
            code: 'asset_not_checked_out',
          },
          { status: 409 },
        );
      }),
    );

    renderAssetsApp(<AssetsPage />);
    fireEvent.click(await screen.findByText('Crónica de portada', {}, { timeout: 4000 }));

    const headlineInput = await screen.findByLabelText(/Titular \(headline\)/i);
    fireEvent.change(headlineInput, { target: { value: 'Titular recuperado' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar/i }));

    await waitFor(() => {
      expect(patchAttempt).toBe(2);
    });
    expect(await screen.findByText('v0.3')).toBeInTheDocument();

    // Now simulate lock expiration + stolen by another user on next save
    lockStolen = true;
    fireEvent.change(screen.getByLabelText(/Titular \(headline\)/i), {
      target: { value: 'Borrador local preservado' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Guardar/i }));

    await waitFor(() => {
      expect(screen.getAllByText(/Ana Gómez/i).length).toBeGreaterThan(0);
    });
    expect(screen.getByLabelText(/Titular \(headline\)/i)).toHaveValue('Borrador local preservado');
  });

  it('retries checkout on 409 asset_not_checked_out during version restore', async () => {
    let restoreAttempt = 0;
    let versions: Array<VersionSummary> = [
      {
        id: 1,
        asset_id: 101,
        major_version: 0,
        minor_version: 2,
        is_permanent: false,
        state_id: 31,
        slugline: 'cronica-portada',
        comment: 'Inicial',
        word_count: 100,
        char_count: 600,
        line_count: 10,
        storage_key: null,
        file_format: null,
        file_size_bytes: 0,
        created_by: 2,
        created_at: '2026-11-18T08:00:00Z',
      },
    ];

    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({
          user_id: 2,
          brand_id: 1,
          issue_id: 101,
          section_id: 21,
          state_id: 31,
          permissions: ['listed', 'read', 'edit'],
        }),
      ),
      http.get(`${API_BASE}/assets`, () =>
        HttpResponse.json({ items: [articleSummary], total: 1, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/assets/101`, () =>
        HttpResponse.json({ ...baseArticleDetail, lock: ownLock }),
      ),
      http.post(`${API_BASE}/assets/101/checkout`, () => HttpResponse.json(ownLock)),
      http.get(`${API_BASE}/assets/101/versions`, () =>
        HttpResponse.json({ items: versions, total: versions.length, limit: 50, offset: 0 }),
      ),
      http.post(`${API_BASE}/assets/101/versions/1/restore`, () => {
        restoreAttempt += 1;
        if (restoreAttempt === 1) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Conflict',
              status: 409,
              instance: '/assets/101/versions/1/restore',
              detail: 'Not checked out',
              code: 'asset_not_checked_out',
            },
            { status: 409 },
          );
        }
        versions = [
          {
            ...versions[0],
            id: 2,
            minor_version: 3,
            comment: 'Restaurada',
          },
          ...versions,
        ];
        return HttpResponse.json({ ...baseArticleDetail, minor_version: 3 });
      }),
    );

    renderAssetsApp(<AssetsPage />);
    fireEvent.click(await screen.findByText('Crónica de portada', {}, { timeout: 4000 }));
    fireEvent.click(await screen.findByRole('tab', { name: /Historial y diff/i }));

    const restoreBtn = await screen.findByRole('button', { name: /Restaurar versión/i });
    fireEvent.click(restoreBtn);

    await waitFor(() => {
      expect(restoreAttempt).toBe(2);
    });
    expect(await screen.findByText('v0.3')).toBeInTheDocument();
  });

  it('filters workflow transitions by permission, submits F12 state change, handles auto-send final state and 409 invalid_transition', async () => {
    let currentDetail: AssetDetail = { ...baseArticleDetail, lock: ownLock };
    let stateAttempt = 0;

    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({
          user_id: 2,
          brand_id: 1,
          issue_id: 101,
          section_id: 21,
          state_id: currentDetail.state_id,
          permissions: ['listed', 'read', 'edit', 'change_state_forward'],
        }),
      ),
      http.get(`${API_BASE}/assets`, () =>
        HttpResponse.json({
          items: [{ ...articleSummary, state_id: currentDetail.state_id }],
          total: 1,
          limit: 50,
          offset: 0,
        }),
      ),
      http.get(`${API_BASE}/assets/101`, () => HttpResponse.json(currentDetail)),
      http.post(`${API_BASE}/assets/101/checkout`, () => HttpResponse.json(ownLock)),
      http.get(`${API_BASE}/assets/101/versions`, () =>
        HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
      ),
      http.post(`${API_BASE}/assets/101/state`, async ({ request }) => {
        stateAttempt += 1;
        const body = (await request.json()) as { state_id?: number | null; comment?: string | null };
        if (stateAttempt === 1) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Conflict',
              status: 409,
              instance: '/assets/101/state',
              detail: 'Transition is not valid from current state.',
              code: 'invalid_transition',
              from_state_id: 31,
              to_state_id: body.state_id ?? null,
            },
            { status: 409 },
          );
        }
        // Simulate auto_send_to_next landing in state 33 (Aprobado) with permanent version 1.0 & is_closed
        currentDetail = {
          ...currentDetail,
          state_id: 33,
          major_version: 1,
          minor_version: 0,
          is_closed: true,
        };
        return HttpResponse.json(currentDetail);
      }),
    );

    renderAssetsApp(<AssetsPage />);
    fireEvent.click(await screen.findByText('Crónica de portada', {}, { timeout: 4000 }));

    const targetSelect = await screen.findByRole('combobox', { name: /Estado destino/i });
    await waitFor(() => {
      expect(targetSelect).not.toBeDisabled();
    });
    fireEvent.click(targetSelect);

    // Forward transition (Edición from next_state_id) is offered; backward (Propuesta) is hidden without change_state_backward
    expect(await screen.findByRole('option', { name: /Edición/i })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Propuesta/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('option', { name: /Edición/i }));
    fireEvent.change(screen.getByLabelText(/Comentario de cambio de estado/i), {
      target: { value: 'Listo para edición' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Cambiar estado/i }));

    await waitFor(() => {
      expect(screen.getByText(/transición.*no es válida/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Cambiar estado/i }));

    await waitFor(() => {
      expect(screen.getByText('v1.0')).toBeInTheDocument();
      expect(screen.getByText(/Cerrado/i)).toBeInTheDocument();
    });
  });
});
