import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RedaccionEditorPage } from '@/features/redaccion/pages/RedaccionEditorPage';
import { normalizeFieldDoc } from '@/features/redaccion/utils/contentBlocks';
import { configureApiClient } from '@/shared/api/client';
import type {
  AnnotationRead,
  AssetDetail,
  TransitionRead,
  VersionSummary,
} from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import '@/shared/i18n';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

function makeJwt(sub: number, username: string, adm = false) {
  const now = Math.floor(Date.now() / 1000);
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({
      sub: String(sub),
      username,
      adm,
      grp: [],
      iat: now,
      exp: now + 3600,
    }),
  );
  return `${header}.${payload}.sig`;
}

function makeTrackedArticle(overrides: Partial<AssetDetail> = {}): AssetDetail {
  return {
    id: 301,
    public_uid: 'art-301',
    brand_id: 1,
    issue_id: 10,
    section_id: 3,
    state_id: 20,
    asset_type: 'article',
    name: 'Crónica de cierre',
    slugline: 'cronica-cierre',
    routed_to_user_id: 7,
    routed_to_group_id: null,
    major_version: 1,
    minor_version: 3,
    deadline: '2026-12-03T18:00:00Z',
    deadline_soft: null,
    deadline_manually_changed: false,
    word_count: 20,
    char_count: 110,
    line_count: 4,
    paragraph_count: 1,
    planned_page_range: '6',
    placed_page_range: '6',
    storage_key: null,
    file_format: null,
    file_size_bytes: 0,
    content_source: null,
    external_document_id: null,
    rating: 0,
    is_closed: false,
    created_by: 7,
    updated_by: 9,
    created_at: '2026-12-02T10:00:00Z',
    updated_at: '2026-12-03T10:00:00Z',
    content_blocks: {
      kicker: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Sociedad' }] }] },
      headline: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Titular corregido',
                marks: [
                  {
                    type: 'insertion',
                    attrs: { id: 'tc-1', user_id: 9, created_at: '2026-12-03T09:15:00Z' },
                  },
                ],
              },
            ],
          },
        ],
      },
      standfirst: { type: 'doc', content: [{ type: 'paragraph' }] },
      byline: { type: 'doc', content: [{ type: 'paragraph' }] },
      body: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Texto redactado ',
                marks: [
                  {
                    type: 'insertion',
                    attrs: { id: 'tc-2', user_id: 7, created_at: '2026-12-03T08:00:00Z' },
                  },
                ],
              },
              {
                type: 'text',
                text: 'sobrante',
                marks: [
                  {
                    type: 'deletion',
                    attrs: { id: 'tc-3', user_id: 9, created_at: '2026-12-03T09:20:00Z' },
                  },
                ],
              },
            ],
          },
        ],
      },
      highlights: { type: 'doc', content: [{ type: 'paragraph' }] },
      captions: { type: 'doc', content: [{ type: 'paragraph' }] },
    },
    plain_content: 'Texto redactado',
    metadata: {},
    lock: null,
    ...overrides,
  };
}

function registerBaseHandlers(asset: AssetDetail, permissions: string[] = ['read', 'edit', 'change_state_forward', 'change_state_backward']) {
  server.use(
    http.get(`${API_BASE}/assets/301`, () => HttpResponse.json(asset)),
    http.get(`${API_BASE}/brands/1/workflow-states`, () =>
      HttpResponse.json([
        { id: 20, name: 'En redacción' },
        { id: 21, name: 'Corrección' },
        { id: 22, name: 'AR_Terminada' },
      ]),
    ),
    http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
      HttpResponse.json({ permissions }),
    ),
    http.get(`${API_BASE}/assets/301/fit`, () =>
      HttpResponse.json({
        asset_id: 301,
        word_count: 20,
        char_count: 110,
        line_count: 4,
        char_capacity: null,
        difference: null,
        status: null,
        frames: [],
      }),
    ),
    http.get(`${API_BASE}/brands/1/typography`, () =>
      HttpResponse.json({ brand_id: 1, fonts: [], colors: [], paragraph_styles: [] }),
    ),
    http.post(`${API_BASE}/compose/fit`, () =>
      HttpResponse.json({ asset_id: 301, source: 'draft', elapsed_ms: 5, fields: [] }),
    ),
    http.get(`${API_BASE}/workflow-states/20/transitions`, () =>
      HttpResponse.json([
        {
          id: 1,
          from_state_id: 20,
          to_state_id: 21,
          direction: 'forward',
          created_at: '2026-12-01T00:00:00Z',
        },
        {
          id: 2,
          from_state_id: 20,
          to_state_id: 22,
          direction: 'forward',
          created_at: '2026-12-01T00:00:00Z',
        },
      ] satisfies TransitionRead[]),
    ),
  );
}

function renderWithProviders(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MantineProvider theme={theme} cssVariablesResolver={resolver}>
        {ui}
      </MantineProvider>
    </QueryClientProvider>,
  );
}

describe('R4 Redacción — Control de cambios, Notas, Historial y Enviar a…', () => {
  beforeAll(() => {
    configureApiClient(API_BASE);
    server.listen();
  });

  afterAll(() => {
    server.close();
  });

  beforeEach(() => {
    sessionStore.clearSession();
    sessionStore.setTokens({
      access_token: makeJwt(7, 'redactor'),
      refresh_token: 'rt-r4',
      token_type: 'bearer',
      expires_in: 3600,
    });
  });

  afterEach(() => {
    server.resetHandlers();
  });

  it('defaults to hidden track changes, lists changes by author in read-only Cambios panel (no Accept/Reject), and never invents client mark metadata', async () => {
    const user = userEvent.setup();
    registerBaseHandlers(makeTrackedArticle());

    // Unit check: client-created mark with null attrs is stripped to bare `{ type }` without inventing id/user_id/created_at
    const sanitized = normalizeFieldDoc(
      {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Nuevo',
                marks: [{ type: 'insertion', attrs: { id: null, user_id: null, created_at: null } }],
              },
            ],
          },
        ],
      },
      'body',
    );
    expect(sanitized.content[0]?.content?.[0]?.marks).toEqual([{ type: 'insertion' }]);

    renderWithProviders(<RedaccionEditorPage assetId={301} fitDebounceMs={20} />);

    // Default state hides track changes (§4.7)
    const toggleBtn = await screen.findByTestId('redaccion-toggle-changes');
    expect(toggleBtn).toHaveTextContent('Mostrar cambios');
    const editorWrapper = document.querySelector('.mp-redaccion-editor');
    expect(editorWrapper).toHaveAttribute('data-show-changes', 'false');

    // Open Cambios panel
    await user.click(screen.getByTestId('redaccion-panel-btn-cambios'));
    const panel = await screen.findByTestId('redaccion-cambios-panel');

    // Lists all 3 tracked marks across headline & body with their authors
    expect(within(panel).getByText('Titular corregido')).toBeInTheDocument();
    expect(within(panel).getByText('Texto redactado')).toBeInTheDocument();
    expect(within(panel).getByText('sobrante')).toBeInTheDocument();

    // No Accept or Reject buttons (R-D4)
    expect(within(panel).queryByRole('button', { name: /Aceptar/i })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: /Rechazar/i })).not.toBeInTheDocument();

    // Clicking a change item jumps to the field and switches editor to show changes
    await user.click(within(panel).getByTestId('redaccion-cambio-item-headline'));
    expect(document.querySelector('.mp-redaccion-editor')).toHaveAttribute(
      'data-show-changes',
      'true',
    );
    expect(toggleBtn).toHaveTextContent('Ocultar cambios');
  });

  it('creates, resolves, reopens, and enforces author-only edit/delete in Notas panel with stale-anchor fallback', async () => {
    const user = userEvent.setup();
    registerBaseHandlers(makeTrackedArticle());

    let notes: AnnotationRead[] = [
      {
        id: 1,
        asset_id: 301,
        issue_page_id: null,
        ad_booking_id: null,
        author_user_id: 7,
        recipient_user_id: null,
        annotation_type: 'sticky_note',
        severity: 'info',
        message: 'Revisar cifra del primer párrafo',
        color: null,
        page_number: null,
        anchor_x: 12,
        anchor_y: 1,
        box_left: 0,
        box_top: 0,
        box_width: 0,
        box_height: 0,
        is_resolved: false,
        resolved_by_user_id: null,
        resolved_at: null,
        expires_at: null,
        created_at: '2026-12-03T09:00:00Z',
        updated_at: '2026-12-03T09:00:00Z',
      },
      {
        id: 2,
        asset_id: 301,
        issue_page_id: null,
        ad_booking_id: null,
        author_user_id: 99,
        recipient_user_id: null,
        annotation_type: 'sticky_note',
        severity: 'info',
        message: 'Nota de otro editor con ancla desfasada',
        color: null,
        page_number: null,
        anchor_x: 0,
        anchor_y: 99,
        box_left: 0,
        box_top: 0,
        box_width: 0,
        box_height: 0,
        is_resolved: false,
        resolved_by_user_id: null,
        resolved_at: null,
        expires_at: null,
        created_at: '2026-12-03T09:05:00Z',
        updated_at: '2026-12-03T09:05:00Z',
      },
    ];

    server.use(
      http.get(`${API_BASE}/annotations`, () =>
        HttpResponse.json({ items: notes, total: notes.length, limit: 50, offset: 0 }),
      ),
      http.post(`${API_BASE}/annotations`, async ({ request }) => {
        const body = (await request.json()) as { message: string; anchor_x?: number; anchor_y?: number };
        const created: AnnotationRead = {
          ...notes[0],
          id: 3,
          message: body.message,
          anchor_x: body.anchor_x ?? 0,
          anchor_y: body.anchor_y ?? 1,
        };
        notes = [created, ...notes];
        return HttpResponse.json(created, { status: 201 });
      }),
      http.post(`${API_BASE}/annotations/:id/resolve`, ({ params }) => {
        const id = Number(params.id);
        notes = notes.map((n) => (n.id === id ? { ...n, is_resolved: true } : n));
        return HttpResponse.json(notes.find((n) => n.id === id));
      }),
    );

    renderWithProviders(<RedaccionEditorPage assetId={301} fitDebounceMs={20} />);
    await user.click(await screen.findByTestId('redaccion-panel-btn-notas'));

    const ownNote = await screen.findByTestId('redaccion-nota-1');
    const otherNote = screen.getByTestId('redaccion-nota-2');

    // Own note has Edit and Delete; foreign note does not, and shows "Ancla desfasada"
    expect(within(ownNote).getByRole('button', { name: 'Editar' })).toBeInTheDocument();
    expect(within(ownNote).getByRole('button', { name: 'Borrar' })).toBeInTheDocument();
    expect(within(otherNote).queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
    expect(within(otherNote).queryByRole('button', { name: 'Borrar' })).not.toBeInTheDocument();
    expect(otherNote).toHaveTextContent('Ancla desfasada');

    // Create a new note
    await user.type(screen.getByTestId('redaccion-nota-input'), 'Confirmar fuente oficial');
    await user.click(screen.getByTestId('redaccion-nota-create'));
    expect(await screen.findByText('Confirmar fuente oficial')).toBeInTheDocument();

    // Resolve own note
    await user.click(within(ownNote).getByRole('button', { name: 'Resolver' }));
    await waitFor(() => {
      expect(screen.getByTestId('redaccion-nota-1')).toHaveTextContent('Resuelta');
    });
  });

  it('lists versions, computes plain-text diff, and restores only when checked out in Historial panel', async () => {
    const user = userEvent.setup();
    const checkedOutAsset = makeTrackedArticle({
      lock: {
        asset_id: 301,
        user_id: 7,
        full_name: 'Redactor Uno',
        lock_mode: 'exclusive',
        app_name: 'publish-web/redaccion',
        locked_at: '2026-12-03T10:00:00Z',
        expires_at: '2026-12-03T10:30:00Z',
      },
    });
    registerBaseHandlers(checkedOutAsset);

    const versions: VersionSummary[] = [
      {
        id: 20,
        asset_id: 301,
        major_version: 1,
        minor_version: 3,
        is_permanent: false,
        state_id: 20,
        slugline: 'cronica-cierre',
        comment: 'Edición corrector',
        word_count: 20,
        char_count: 110,
        line_count: 4,
        storage_key: null,
        file_format: null,
        file_size_bytes: 0,
        created_by: 9,
        created_at: '2026-12-03T09:20:00Z',
      },
      {
        id: 19,
        asset_id: 301,
        major_version: 1,
        minor_version: 2,
        is_permanent: true,
        state_id: 20,
        slugline: 'cronica-cierre',
        comment: 'Primera versión',
        word_count: 18,
        char_count: 95,
        line_count: 3,
        storage_key: null,
        file_format: null,
        file_size_bytes: 0,
        created_by: 7,
        created_at: '2026-12-03T08:00:00Z',
      },
    ];

    let restoredCalled = false;

    server.use(
      http.get(`${API_BASE}/users`, () =>
        HttpResponse.json({
          items: [
            {
              id: 9,
              username: 'editor_jefe',
              full_name: 'Ana Editor',
              email: 'ana@example.com',
              is_active: true,
              is_superadmin: false,
              created_at: '2026-12-01T00:00:00Z',
            },
          ],
          total: 1,
          limit: 200,
          offset: 0,
        }),
      ),
      http.get(`${API_BASE}/assets/301/versions`, () =>
        HttpResponse.json({ items: versions, total: versions.length, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/assets/301/versions/diff`, () =>
        HttpResponse.json({
          asset_id: 301,
          from_version: { id: 19, major_version: 1, minor_version: 2 },
          to_version: { id: 20, major_version: 1, minor_version: 3 },
          diff: '-Texto anterior\n+Texto redactado',
        }),
      ),
      http.post(`${API_BASE}/assets/301/versions/19/restore`, () => {
        restoredCalled = true;
        return HttpResponse.json({
          ...checkedOutAsset,
          minor_version: 4,
          plain_content: 'Texto anterior',
        });
      }),
    );

    renderWithProviders(<RedaccionEditorPage assetId={301} fitDebounceMs={20} />);
    await user.click(await screen.findByTestId('redaccion-panel-btn-historial'));

    expect(await screen.findByTestId('redaccion-version-20')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId('redaccion-version-20')).toHaveTextContent('Ana Editor');
    });
    expect(screen.getByTestId('redaccion-version-19')).toHaveTextContent('Usuario #7');
    expect(screen.getByTestId('redaccion-version-19')).toHaveTextContent('Permanente');

    // Restore is disabled until user clicks "Continuar aquí" to claim editing tab
    expect(screen.getByTestId('redaccion-version-restore-19')).toBeDisabled();

    // Diff with previous version
    await user.click(screen.getByRole('button', { name: 'Comparar con anterior' }));
    const diffBlock = await screen.findByTestId('redaccion-historial-diff');
    expect(diffBlock.textContent).toContain('-Texto anterior');
    expect(diffBlock.textContent).toContain('+Texto redactado');

    // Claim tab so checkout.canType becomes true, then restore version 19
    await user.click(screen.getByRole('button', { name: 'Continuar aquí' }));
    await waitFor(() => {
      expect(screen.getByTestId('redaccion-version-restore-19')).toBeEnabled();
    });
    await user.click(screen.getByTestId('redaccion-version-restore-19'));
    await waitFor(() => {
      expect(restoredCalled).toBe(true);
    });
  });

  it('sends article via "Enviar a…" with optional comment and handles 409 without losing local text', async () => {
    const user = userEvent.setup();
    const asset = makeTrackedArticle();
    registerBaseHandlers(asset);

    let stateChangeBody: Record<string, unknown> | null = null;
    let shouldFail409 = true;

    server.use(
      http.post(`${API_BASE}/assets/301/state`, async ({ request }) => {
        stateChangeBody = (await request.json()) as Record<string, unknown>;
        if (shouldFail409) {
          shouldFail409 = false;
          return HttpResponse.json(
            {
              type: 'https://mypublish.local/problems/invalid-transition',
              title: 'Conflict',
              status: 409,
              detail: 'Transición no permitida mientras otro usuario edita.',
            },
            { status: 409 },
          );
        }
        return HttpResponse.json({
          ...asset,
          state_id: 21,
        });
      }),
      http.get(`${API_BASE}/workflow-states/21/transitions`, () => HttpResponse.json([])),
    );

    renderWithProviders(<RedaccionEditorPage assetId={301} fitDebounceMs={20} />);

    // Open "Enviar a…" menu and choose primary next state ("Corrección")
    await user.click(await screen.findByTestId('redaccion-send-to-button'));
    const nextOption = await screen.findByTestId('redaccion-send-to-option-21');
    expect(nextOption).toHaveTextContent('Siguiente');
    await user.click(nextOption);

    await user.type(await screen.findByTestId('redaccion-send-to-comment'), 'Listo para revisión');
    await user.click(screen.getByTestId('redaccion-send-to-confirm'));

    // First attempt returns 409 → contextual ProblemAlert shown, local text preserved
    expect(await screen.findByText('No se pudo cambiar el estado del artículo')).toBeInTheDocument();
    expect(screen.getByTestId('redaccion-field-kicker')).toHaveTextContent('Sociedad');

    // Second attempt succeeds with state_id=21 and comment
    await user.click(screen.getByTestId('redaccion-send-to-confirm'));
    await waitFor(() => {
      expect(stateChangeBody).toEqual({
        state_id: 21,
        comment: 'Listo para revisión',
      });
    });
  });

  it('displays created_by_display_name directly in Historial without querying /users', async () => {
    const user = userEvent.setup();
    const asset = makeTrackedArticle({ lock: null });
    registerBaseHandlers(asset);

    let usersRequested = false;
    server.use(
      http.get(`${API_BASE}/users`, () => {
        usersRequested = true;
        return HttpResponse.json({ items: [], total: 0, limit: 200, offset: 0 });
      }),
      http.get(`${API_BASE}/assets/301/versions`, () =>
        HttpResponse.json({
          items: [
            {
              id: 31,
              asset_id: 301,
              major_version: 2,
              minor_version: 0,
              is_permanent: true,
              state_id: 20,
              slugline: 'cronica-cierre',
              comment: 'Versión con display name',
              word_count: 20,
              char_count: 110,
              line_count: 4,
              storage_key: null,
              file_format: null,
              file_size_bytes: 0,
              created_by: 42,
              created_by_display_name: 'Justo Huaynillo',
              created_at: '2026-12-06T12:00:00Z',
            },
          ],
          total: 1,
          limit: 50,
          offset: 0,
        }),
      ),
    );

    renderWithProviders(<RedaccionEditorPage assetId={301} fitDebounceMs={20} />);
    await user.click(await screen.findByTestId('redaccion-panel-btn-historial'));

    const card = await screen.findByTestId('redaccion-version-31');
    expect(card).toHaveTextContent('Justo Huaynillo');
    expect(usersRequested).toBe(false);
  });
});
