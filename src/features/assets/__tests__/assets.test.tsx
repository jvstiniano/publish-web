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
import { AssetsPage } from '@/features/assets/pages/AssetsPage';
import { DossiersPage } from '@/features/assets/pages/DossiersPage';
import { textToTipTapDoc } from '@/shared/utils/tiptapArticleBlocks';
import { configureApiClient } from '@/shared/api/client';
import type {
  AssetRead,
  AssetSummary,
  CustomPropertyRead,
  MemberRead,
  VersionSummary,
} from '@/shared/api/generated';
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
  expected_pages: 32,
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
  name: 'Política',
  code: 'POL',
  color: DEFAULT_WORKFLOW_STATE_COLOR,
  sort_order: 1,
  created_at: '2026-11-15T10:00:00Z',
};

const sampleStates = [
  {
    id: 31,
    brand_id: 1,
    issue_id: null,
    asset_type: 'article',
    name: 'Borrador',
    code: 'DRAFT',
    color: DEFAULT_WORKFLOW_STATE_COLOR,
    sort_order: 1,
    next_state_id: null,
    remove_intermediate_versions: false,
    auto_send_to_next: false,
    relative_deadline_mins: null,
    created_at: '2026-11-15T10:00:00Z',
  },
  {
    id: 32,
    brand_id: 1,
    issue_id: null,
    asset_type: 'dossier',
    name: 'Activo',
    code: 'ACTIVE',
    color: DEFAULT_WORKFLOW_STATE_COLOR,
    sort_order: 1,
    next_state_id: null,
    remove_intermediate_versions: false,
    auto_send_to_next: false,
    relative_deadline_mins: null,
    created_at: '2026-11-15T10:00:00Z',
  },
];

const sampleCustomProps: Array<CustomPropertyRead> = [
  {
    id: 1,
    brand_id: 1,
    asset_type: 'article',
    name: 'source_desk',
    display_name: 'Mesa de origen',
    ui_group_tab: 'Edición',
    data_type: 'string',
    default_value: 'Nacional',
    value_list: null,
    is_editable: true,
    is_mandatory: false,
    is_restricted: false,
    dialog_actions: [],
    sort_order: 1,
    created_at: '2026-11-15T10:00:00Z',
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
  created_at: '2026-11-15T10:00:00Z',
  updated_at: '2026-11-15T10:15:00Z',
};

const articleDetail: AssetRead = {
  ...articleSummary,
  content_blocks: {
    kicker: textToTipTapDoc('Análisis'),
    headline: textToTipTapDoc('Titular inicial'),
    standfirst: textToTipTapDoc('Bajada de prueba'),
    byline: textToTipTapDoc('Por Redacción'),
    body: textToTipTapDoc('Primer párrafo editorial.'),
    highlights: textToTipTapDoc('Dato clave'),
    captions: textToTipTapDoc('Foto principal'),
  },
  plain_content: 'Titular inicial\nPrimer párrafo editorial.',
  metadata: {
    source_desk: 'Nacional',
  },
};

const dossierSummary: AssetSummary = {
  ...articleSummary,
  id: 200,
  public_uid: 'DOS-200',
  asset_type: 'dossier',
  state_id: 32,
  name: 'Especial Elecciones',
  slugline: 'especial-elecciones',
  minor_version: 1,
};

const dossierDetail: AssetRead = {
  ...dossierSummary,
  content_blocks: { summary: 'Cobertura especial de elecciones' },
  plain_content: 'Cobertura especial de elecciones',
  metadata: {},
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
    http.get(`${API_BASE}/brands/1/workflow-states`, () => HttpResponse.json(sampleStates)),
    http.get(`${API_BASE}/custom-properties`, () =>
      HttpResponse.json({
        items: sampleCustomProps,
        total: sampleCustomProps.length,
        limit: 100,
        offset: 0,
      }),
    ),
    http.get(`${API_BASE}/assets/:assetId/issues`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/assets/:assetId/fit`, ({ params }) =>
      HttpResponse.json({
        asset_id: Number(params.assetId),
        word_count: 120,
        char_count: 740,
        line_count: 14,
        char_capacity: null,
        difference: null,
        status: null,
        frames: [],
      }),
    ),
    http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/workflow-states/:stateId/transitions`, () => HttpResponse.json([])),
    http.post(`${API_BASE}/assets/:assetId/checkout`, ({ params }) =>
      HttpResponse.json({
        asset_id: Number(params.assetId),
        user_id: 2,
        full_name: 'Editor',
        lock_mode: 'edit',
        app_name: 'MyPublish Web',
        locked_at: '2026-11-15T10:00:00Z',
        expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
      }),
    ),
    http.post(`${API_BASE}/assets/:assetId/checkin`, () => new HttpResponse(null, { status: 204 })),
    http.post(`${API_BASE}/assets/:assetId/heartbeat`, ({ params }) =>
      HttpResponse.json({
        asset_id: Number(params.assetId),
        user_id: 2,
        full_name: 'Editor',
        lock_mode: 'edit',
        app_name: 'MyPublish Web',
        locked_at: '2026-11-15T10:00:00Z',
        expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
      }),
    ),
    http.get(`${API_BASE}/annotations`, () =>
      HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
    ),
  );
});

describe('F08 Core Assets & Dossiers', () => {
  it('lists and edits article blocks and metadata with PATCH and maps 422 errors', async () => {
    let patchAttempt = 0;
    const patchedBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({
          user_id: 2,
          brand_id: 1,
          issue_id: 101,
          section_id: 21,
          state_id: 31,
          permissions: ['listed', 'read', 'edit', 'delete', 'download_original'],
        }),
      ),
      http.get(`${API_BASE}/assets`, () =>
        HttpResponse.json({ items: [articleSummary], total: 1, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/assets/101`, () => HttpResponse.json(articleDetail)),
      http.patch(`${API_BASE}/assets/101`, async ({ request }) => {
        patchAttempt += 1;
        const body = (await request.json()) as Record<string, unknown>;
        patchedBodies.push(body);
        if (patchAttempt === 1) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Unprocessable Content',
              status: 422,
              instance: '/assets/101',
              detail: 'Validation failed',
              errors: [
                {
                  loc: ['body', 'name'],
                  msg: 'Nombre ya existe en el ejemplar',
                  type: 'value_error',
                },
              ],
            },
            { status: 422 },
          );
        }
        return HttpResponse.json({
          ...articleDetail,
          minor_version: 3,
          content_blocks: body.content_blocks,
          metadata: body.metadata,
        });
      }),
    );

    renderAssetsApp(<AssetsPage />);

    const assetItem = await screen.findByText('Crónica de portada', {}, { timeout: 4000 });
    fireEvent.click(assetItem);

    const headlineInput = await screen.findByLabelText(/Titular \(headline\)/i);
    fireEvent.change(headlineInput, { target: { value: 'Titular actualizado' } });

    // Switch to Metadata tab and edit custom property
    fireEvent.click(screen.getByRole('tab', { name: /Metadatos/i }));
    const deskInput = await screen.findByLabelText(/Mesa de origen/i);
    fireEvent.change(deskInput, { target: { value: 'Investigación' } });

    fireEvent.click(screen.getByRole('button', { name: /Guardar/i }));

    await waitFor(() => {
      expect(screen.getByText('Nombre ya existe en el ejemplar')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Guardar/i }));

    await waitFor(() => {
      expect(patchedBodies.length).toBe(2);
    });
    const patchedContentBlocks = patchedBodies[1]?.content_blocks as Record<string, unknown>;
    expect(patchedContentBlocks?.headline).toEqual({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Titular actualizado' }] }],
    });
    expect(patchedContentBlocks).not.toHaveProperty('tracked_changes');
    expect((patchedBodies[1]?.metadata as Record<string, unknown>)?.source_desk).toBe(
      'Investigación',
    );
  });

  it('renders AssetFitBar M4 engine metrics (method, delta_lines, overflow_chars)', async () => {
    server.use(
      http.get(`${API_BASE}/assets/101/fit`, () =>
        HttpResponse.json({
          asset_id: 101,
          word_count: 180,
          char_count: 1020,
          line_count: 24,
          char_capacity: 900,
          difference: 120,
          status: 'overset',
          method: 'engine',
          delta_lines: 3,
          overflow_chars: 95,
          frames: [
            {
              id: 1,
              issue_page_id: 10,
              page_number: '4',
              frame_id: 'F1',
              char_capacity: 900,
              overset_chars: 95,
            },
          ],
        }),
      ),
    );

    renderAssetsApp(<AssetFitBar asset={{ ...articleDetail, placed_page_range: '4' }} />);

    expect(await screen.findByText('Motor')).toBeInTheDocument();
    expect(screen.getByText('ΔL +3')).toBeInTheDocument();
    expect(screen.getByText(/Desborde de texto: \+95 caracteres \(\+3 líneas\)/i)).toBeInTheDocument();
  });

  it('disables edit, delete, download, and restore actions when effective permissions omit them', async () => {
    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({
          user_id: 2,
          brand_id: 1,
          issue_id: 101,
          section_id: null,
          state_id: null,
          permissions: ['listed', 'read'],
        }),
      ),
      http.get(`${API_BASE}/assets`, () =>
        HttpResponse.json({ items: [articleSummary], total: 1, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/assets/101`, () => HttpResponse.json(articleDetail)),
      http.get(`${API_BASE}/assets/101/versions`, () =>
        HttpResponse.json({
          items: [
            {
              id: 1,
              asset_id: 101,
              major_version: 0,
              minor_version: 1,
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
              created_at: '2026-11-15T10:00:00Z',
            },
          ],
          total: 1,
          limit: 50,
          offset: 0,
        }),
      ),
    );

    renderAssetsApp(<AssetsPage />);

    const newBtn = await screen.findByRole('button', { name: /Nuevo activo/i }, { timeout: 4000 });
    await waitFor(() => {
      expect(newBtn).toBeDisabled();
    });

    fireEvent.click(await screen.findByText('Crónica de portada'));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Guardar/i })).toBeDisabled();
      expect(screen.getByRole('button', { name: /Eliminar/i })).toBeDisabled();
      expect(screen.getByRole('button', { name: /Descargar original/i })).toBeDisabled();
    });

    fireEvent.click(screen.getByRole('tab', { name: /Historial y diff/i }));
    const restoreBtn = await screen.findByRole('button', { name: /Restaurar versión/i });
    expect(restoreBtn).toBeDisabled();
  });

  it('displays version history, unified diff, and creates a new visible version on restore', async () => {
    let versions: Array<VersionSummary> = [
      {
        id: 2,
        asset_id: 101,
        major_version: 0,
        minor_version: 2,
        is_permanent: false,
        state_id: 31,
        slugline: 'cronica-portada',
        comment: 'Edición dos',
        word_count: 120,
        char_count: 740,
        line_count: 14,
        storage_key: null,
        file_format: null,
        file_size_bytes: 0,
        created_by: 2,
        created_at: '2026-11-15T10:15:00Z',
      },
      {
        id: 1,
        asset_id: 101,
        major_version: 0,
        minor_version: 1,
        is_permanent: false,
        state_id: 31,
        slugline: 'cronica-portada',
        comment: 'Inicial',
        word_count: 90,
        char_count: 500,
        line_count: 10,
        storage_key: null,
        file_format: null,
        file_size_bytes: 0,
        created_by: 2,
        created_at: '2026-11-15T10:00:00Z',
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
          permissions: ['listed', 'read', 'edit', 'delete'],
        }),
      ),
      http.get(`${API_BASE}/assets`, () =>
        HttpResponse.json({ items: [articleSummary], total: 1, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/assets/101`, () => HttpResponse.json(articleDetail)),
      http.get(`${API_BASE}/assets/101/versions`, () =>
        HttpResponse.json({ items: versions, total: versions.length, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/assets/101/versions/diff`, () =>
        HttpResponse.json({
          asset_id: 101,
          from_version: { id: 1, major_version: 0, minor_version: 1 },
          to_version: { id: 2, major_version: 0, minor_version: 2 },
          diff: '-Titular anterior\n+Titular inicial',
        }),
      ),
      http.post(`${API_BASE}/assets/101/versions/1/restore`, () => {
        versions = [
          {
            ...versions[1],
            id: 3,
            minor_version: 3,
            comment: 'Restaurada desde v0.1',
            created_at: '2026-11-15T10:30:00Z',
          },
          ...versions,
        ];
        return HttpResponse.json({ ...articleDetail, minor_version: 3 });
      }),
    );

    renderAssetsApp(<AssetsPage />);
    fireEvent.click(await screen.findByText('Crónica de portada', {}, { timeout: 4000 }));
    fireEvent.click(await screen.findByRole('tab', { name: /Historial y diff/i }));

    await waitFor(() => {
      const timeline = screen.getByTestId('asset-versions-timeline');
      expect(within(timeline).getByText('v0.2')).toBeInTheDocument();
      expect(within(timeline).getByText('v0.1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Ver diff/i }));
    await waitFor(() => {
      expect(screen.getByText('-Titular anterior')).toBeInTheDocument();
      expect(screen.getByText('+Titular inicial')).toBeInTheDocument();
    });

    const restoreButtons = screen.getAllByRole('button', { name: /Restaurar versión/i });
    fireEvent.click(restoreButtons[1]);

    await waitFor(() => {
      const timeline = screen.getByTestId('asset-versions-timeline');
      expect(within(timeline).getByText('v0.3')).toBeInTheDocument();
    });
  });

  it('manages dossier members (handling 409 duplicate) and creates tasks routed to a group', async () => {
    let members: Array<MemberRead> = [];
    let tasks: Array<MemberRead> = [];
    let addMemberAttempt = 0;

    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({
          user_id: 2,
          brand_id: 1,
          issue_id: 101,
          section_id: 21,
          state_id: 32,
          permissions: ['listed', 'read', 'edit', 'delete'],
        }),
      ),
      http.get(`${API_BASE}/assets`, ({ request }) => {
        const url = new URL(request.url);
        const typeFilter = url.searchParams.get('asset_type');
        const items = typeFilter === 'dossier' ? [dossierSummary] : [articleSummary, dossierSummary];
        return HttpResponse.json({ items, total: items.length, limit: 50, offset: 0 });
      }),
      http.get(`${API_BASE}/assets/200`, () => HttpResponse.json(dossierDetail)),
      http.get(`${API_BASE}/assets/200/members`, ({ request }) => {
        const url = new URL(request.url);
        return HttpResponse.json(url.searchParams.get('asset_type') === 'task' ? tasks : members);
      }),
      http.get(`${API_BASE}/users`, () =>
        HttpResponse.json({ items: [], total: 0, limit: 100, offset: 0 }),
      ),
      http.get(`${API_BASE}/groups`, () =>
        HttpResponse.json({
          items: [
            {
              id: 2,
              name: 'Redacción',
              description: null,
              is_routable: true,
              created_at: '2026-11-15T10:00:00Z',
            },
          ],
          total: 1,
          limit: 100,
          offset: 0,
        }),
      ),
      http.post(`${API_BASE}/assets/200/members`, () => {
        addMemberAttempt += 1;
        if (addMemberAttempt === 1) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Conflict',
              status: 409,
              instance: '/assets/200/members',
              detail: 'Asset is already a member of this dossier.',
            },
            { status: 409 },
          );
        }
        const added: MemberRead = { relation_id: 901, sort_order: 1, asset: articleSummary };
        members = [added];
        return HttpResponse.json(added, { status: 201 });
      }),
      http.post(`${API_BASE}/assets/200/tasks`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        const createdTask: AssetRead = {
          ...articleDetail,
          id: 301,
          asset_type: 'task',
          name: String(body.name),
          routed_to_user_id: (body.routed_to_user_id as number | null) ?? null,
          routed_to_group_id: (body.routed_to_group_id as number | null) ?? null,
          content_blocks: { description: body.description ?? '' },
          plain_content: String(body.description ?? ''),
        };
        tasks = [
          ...tasks,
          {
            relation_id: 902,
            sort_order: 2,
            asset: createdTask,
          },
        ];
        return HttpResponse.json(createdTask, { status: 201 });
      }),
    );

    renderAssetsApp(<DossiersPage />);
    fireEvent.click(await screen.findByText('Especial Elecciones', {}, { timeout: 4000 }));
    fireEvent.click(await screen.findByRole('tab', { name: /Miembros y tareas/i }));

    fireEvent.click(await screen.findByLabelText(/Activo a vincular/i, { selector: 'input' }));
    fireEvent.click(await screen.findByRole('option', { name: /Crónica de portada/i }));
    fireEvent.click(screen.getByRole('button', { name: /Vincular activo/i }));

    await waitFor(() => {
      expect(
        screen.getByText('No se pudo completar la operación por un conflicto con el estado actual.'),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Vincular activo/i }));

    await waitFor(() => {
      const membersSection = screen.getByTestId('dossier-members-list');
      expect(within(membersSection).getByText('Crónica de portada')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Nombre de la tarea/i), {
      target: { value: 'Revisar infografía' },
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Grupo' }));
    fireEvent.click(await screen.findByRole('combobox', { name: 'Grupo' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Redacción' }));
    fireEvent.click(screen.getByRole('button', { name: /Nueva tarea/i }));

    await waitFor(() => {
      expect(screen.getByText('Revisar infografía')).toBeInTheDocument();
    });
  });
});
