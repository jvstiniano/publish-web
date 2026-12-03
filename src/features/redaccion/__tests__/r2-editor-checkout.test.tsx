import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { RedaccionEditorPage } from '@/features/redaccion/pages/RedaccionEditorPage';
import { normalizeFieldDoc } from '@/features/redaccion/utils/contentBlocks';
import { configureApiClient } from '@/shared/api/client';
import type { AssetDetail, LockRead } from '@/shared/api/generated';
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

function makeArticleDetail(overrides: Partial<AssetDetail> = {}): AssetDetail {
  return {
    id: 101,
    public_uid: 'art-101',
    brand_id: 1,
    issue_id: 10,
    section_id: 3,
    state_id: 20,
    asset_type: 'article',
    name: 'Nota en edición',
    slugline: 'nota-edicion',
    routed_to_user_id: 7,
    routed_to_group_id: null,
    major_version: 1,
    minor_version: 2,
    deadline: '2026-12-03T18:00:00Z',
    deadline_soft: null,
    deadline_manually_changed: false,
    word_count: 10,
    char_count: 60,
    line_count: 2,
    paragraph_count: 1,
    planned_page_range: '4',
    placed_page_range: '4',
    storage_key: null,
    file_format: null,
    file_size_bytes: 0,
    content_source: null,
    external_document_id: null,
    rating: 0,
    is_closed: false,
    created_by: 7,
    updated_by: 7,
    created_at: '2026-12-02T10:00:00Z',
    updated_at: '2026-12-02T12:00:00Z',
    content_blocks: {
      kicker: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Política' }] }] },
      headline: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Titular original' }] }] },
      standfirst: { type: 'doc', content: [{ type: 'paragraph' }] },
      byline: { type: 'doc', content: [{ type: 'paragraph' }] },
      body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Cuerpo inicial.' }] }] },
      highlights: { type: 'doc', content: [{ type: 'paragraph' }] },
      captions: { type: 'doc', content: [{ type: 'paragraph' }] },
    },
    plain_content: 'Cuerpo inicial.',
    metadata: {},
    lock: null,
    ...overrides,
  };
}

function renderWithProviders(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MantineProvider theme={theme} cssVariablesResolver={resolver} defaultColorScheme="light">
        {ui}
      </MantineProvider>
    </QueryClientProvider>,
  );
}

describe('R2 Redacción — Editor TipTap, reserva, heartbeat, BroadcastChannel y guardado', () => {
  beforeAll(() => {
    server.listen({ onUnhandledFrame: 'error' });
  });

  afterAll(() => {
    server.close();
  });

  beforeEach(() => {
    configureApiClient(API_BASE);
    sessionStore.setTokens({
      access_token: makeJwt(7, 'redactor', false),
      refresh_token: 'refresh-token',
      expires_in: 3600,
    });
  });

  afterEach(() => {
    server.resetHandlers();
    sessionStore.clearSession();
    vi.restoreAllMocks();
  });

  function setupBaseHandlers(initialAsset: AssetDetail) {
    let currentAsset = initialAsset;
    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['listed', 'read', 'edit'] }),
      ),
      http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/workflow-states`, () =>
        HttpResponse.json([
          { id: 20, brand_id: 1, asset_type: 'article', name: 'Redacción', code: 'AR_Redaccion', sort_order: 1 },
        ]),
      ),
      http.get(`${API_BASE}/assets/101`, () => HttpResponse.json(currentAsset)),
    );
    return {
      getAsset: () => currentAsset,
      setAsset: (next: AssetDetail) => {
        currentAsset = next;
      },
    };
  }

  it('normalizes TipTap docs strictly to API schema (H2 only in body, no bold/italic/links, keeps track-change marks)', () => {
    const rawBody = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: 'Intertítulo válido', marks: [{ type: 'bold' }] }],
        },
        {
          type: 'heading',
          attrs: { level: 1 },
          content: [{ type: 'text', text: 'H1 degradado a párrafo' }],
        },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Texto marcado',
              marks: [{ type: 'insertion', attrs: { user_id: 7 } }, { type: 'italic' }],
            },
            { type: 'hardBreak' },
            { type: 'text', text: 'Segunda línea' },
          ],
        },
      ],
    };

    const bodyDoc = normalizeFieldDoc(rawBody, 'body');
    expect(bodyDoc.content[0].type).toBe('heading');
    expect(bodyDoc.content[0].attrs).toEqual({ level: 2 });
    expect(bodyDoc.content[0].content?.[0].marks).toBeUndefined();
    expect(bodyDoc.content[1].type).toBe('paragraph');
    expect(bodyDoc.content[2].content?.[0].marks).toEqual([
      { type: 'insertion', attrs: { user_id: 7 } },
    ]);
    expect(bodyDoc.content[2].content?.[1]).toEqual({ type: 'hardBreak' });

    // Non-body fields must downgrade even H2 to paragraph
    const headlineDoc = normalizeFieldDoc(rawBody, 'headline');
    expect(headlineDoc.content[0].type).toBe('paragraph');
  });

  it('triggers implicit checkout with app_name="publish-web/redaccion", saves via Ctrl+S, and checks in via Devolver', async () => {
    const state = setupBaseHandlers(makeArticleDetail({ lock: null }));
    const checkoutBodies: unknown[] = [];
    const patchBodies: unknown[] = [];
    let checkinCalled = false;

    const myLock: LockRead = {
      asset_id: 101,
      user_id: 7,
      full_name: 'Redactor Uno',
      lock_mode: 'edit',
      app_name: 'publish-web/redaccion',
      locked_at: '2026-12-03T10:00:00Z',
      expires_at: '2026-12-03T10:30:00Z',
    };

    server.use(
      http.post(`${API_BASE}/assets/101/checkout`, async ({ request }) => {
        checkoutBodies.push(await request.json());
        state.setAsset({ ...state.getAsset(), lock: myLock });
        return HttpResponse.json(myLock);
      }),
      http.patch(`${API_BASE}/assets/101`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        patchBodies.push(body);
        const updated = {
          ...state.getAsset(),
          minor_version: state.getAsset().minor_version + 1,
          content_blocks: (body.content_blocks as Record<string, unknown>) ?? state.getAsset().content_blocks,
        };
        state.setAsset(updated);
        return HttpResponse.json(updated);
      }),
      http.post(`${API_BASE}/assets/101/checkin`, () => {
        checkinCalled = true;
        state.setAsset({ ...state.getAsset(), lock: null });
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<RedaccionEditorPage assetId={101} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Reservar' })).toBeEnabled();
    });

    // First typing attempt on free article triggers implicit checkout
    const bodySection = screen.getByTestId('redaccion-field-body');
    fireEvent.keyDown(bodySection, { key: 'a' });

    await waitFor(() => {
      expect(checkoutBodies).toHaveLength(1);
    });
    expect(checkoutBodies[0]).toEqual({
      lock_mode: 'edit',
      app_name: 'publish-web/redaccion',
    });

    // Intertítulo button appears ONLY in body when editing
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Intertítulo' })).toBeInTheDocument();
    });

    // Toggle Intertítulo changes body doc -> marks unsaved changes
    await user.click(screen.getByRole('button', { name: 'Intertítulo' }));
    await waitFor(() => {
      expect(screen.getByTestId('redaccion-save-status')).toHaveTextContent('Cambios sin guardar');
    });

    // Ctrl+S saves via PATCH /assets/101
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    await waitFor(() => {
      expect(patchBodies).toHaveLength(1);
    });
    await waitFor(() => {
      expect(screen.getByTestId('redaccion-save-status')).toHaveTextContent('Guardado');
    });

    // Devolver calls POST /assets/101/checkin and returns to read-only
    await user.click(screen.getByRole('button', { name: 'Devolver' }));
    await waitFor(() => {
      expect(checkinCalled).toBe(true);
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Reservar' })).toBeInTheDocument();
    });
  });

  it('handles 409 on implicit checkout without mutating text and shows who holds the lock', async () => {
    setupBaseHandlers(makeArticleDetail({ lock: null }));

    server.use(
      http.post(`${API_BASE}/assets/101/checkout`, () =>
        HttpResponse.json(
          {
            title: 'Conflict',
            status: 409,
            instance: '/assets/101/checkout',
            detail: 'Asset is locked by María Editora',
            code: 'asset_locked',
            user_id: 99,
            full_name: 'María Editora',
          },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );

    renderWithProviders(<RedaccionEditorPage assetId={101} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Reservar' })).toBeEnabled();
    });

    fireEvent.keyDown(screen.getByTestId('redaccion-field-body'), { key: 'x' });

    await waitFor(() => {
      expect(screen.getByText('Reservado por María Editora')).toBeInTheDocument();
    });
    expect(screen.getByTestId('redaccion-field-body')).toHaveTextContent('Cuerpo inicial.');
  });

  it('switches to read-only on heartbeat 409 without losing local text and offers copying it', async () => {
    const state = setupBaseHandlers(makeArticleDetail({ lock: null }));
    const myLock: LockRead = {
      asset_id: 101,
      user_id: 7,
      full_name: 'Redactor Uno',
      lock_mode: 'edit',
      app_name: 'publish-web/redaccion',
      locked_at: '2026-12-03T10:00:00Z',
      expires_at: '2026-12-03T10:30:00Z',
    };

    server.use(
      http.post(`${API_BASE}/assets/101/checkout`, () => {
        state.setAsset({ ...state.getAsset(), lock: myLock });
        return HttpResponse.json(myLock);
      }),
      http.post(`${API_BASE}/assets/101/heartbeat`, () =>
        HttpResponse.json(
          {
            title: 'Conflict',
            status: 409,
            instance: '/assets/101/heartbeat',
            detail: 'Lock expired or released',
            code: 'asset_not_checked_out',
          },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );

    const user = userEvent.setup();
    renderWithProviders(<RedaccionEditorPage assetId={101} heartbeatIntervalMs={80} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Reservar' })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Reservar' }));

    await waitFor(() => {
      expect(screen.getByTestId('redaccion-lock-lost-alert')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Copiar texto local' })).toBeInTheDocument();
    expect(screen.getByTestId('redaccion-field-body')).toHaveTextContent('Cuerpo inicial.');
  });

  it('allows system admin to abort another user checkout with confirmation modal', async () => {
    sessionStore.setTokens({
      access_token: makeJwt(1, 'admin', true),
      refresh_token: 'refresh-token',
      expires_in: 3600,
    });

    const state = setupBaseHandlers(
      makeArticleDetail({
        lock: {
          asset_id: 101,
          user_id: 99,
          full_name: 'Carlos Editor',
          lock_mode: 'edit',
          app_name: 'publish-web/redaccion',
          locked_at: '2026-12-03T10:00:00Z',
          expires_at: '2026-12-03T10:30:00Z',
        },
      }),
    );

    let abortCalled = false;
    server.use(
      http.post(`${API_BASE}/assets/101/abort-checkout`, () => {
        abortCalled = true;
        state.setAsset({ ...state.getAsset(), lock: null });
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<RedaccionEditorPage assetId={101} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Liberar reserva' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Liberar reserva' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Liberar reserva' }));

    await waitFor(() => {
      expect(abortCalled).toBe(true);
    });
  });

  it('demotes editor to read-only when another tab claims the article via BroadcastChannel', async () => {
    const channels: Array<{ name: string; listeners: Set<(e: MessageEvent) => void> }> = [];

    class MockBroadcastChannel {
      name: string;
      private entry: { name: string; listeners: Set<(e: MessageEvent) => void> };
      constructor(name: string) {
        this.name = name;
        this.entry = { name, listeners: new Set() };
        channels.push(this.entry);
      }
      addEventListener(_type: string, listener: (e: MessageEvent) => void) {
        this.entry.listeners.add(listener);
      }
      removeEventListener(_type: string, listener: (e: MessageEvent) => void) {
        this.entry.listeners.delete(listener);
      }
      postMessage(data: unknown) {
        for (const ch of channels) {
          if (ch.name === this.name && ch !== this.entry) {
            for (const fn of ch.listeners) {
              fn(new MessageEvent('message', { data }));
            }
          }
        }
      }
      close() {
        this.entry.listeners.clear();
      }
    }

    vi.stubGlobal('BroadcastChannel', MockBroadcastChannel);

    const state = setupBaseHandlers(makeArticleDetail({ lock: null }));
    const myLock: LockRead = {
      asset_id: 101,
      user_id: 7,
      full_name: 'Redactor Uno',
      lock_mode: 'edit',
      app_name: 'publish-web/redaccion',
      locked_at: '2026-12-03T10:00:00Z',
      expires_at: '2026-12-03T10:30:00Z',
    };

    server.use(
      http.post(`${API_BASE}/assets/101/checkout`, () => {
        state.setAsset({ ...state.getAsset(), lock: myLock });
        return HttpResponse.json(myLock);
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<RedaccionEditorPage assetId={101} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Reservar' })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Reservar' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Devolver' })).toBeInTheDocument();
    });

    // Simulate a second tab claiming editing control
    const peerTab = new MockBroadcastChannel('mypublish-redaccion-tab-101');
    act(() => {
      peerTab.postMessage({ type: 'claim', tabId: 'peer-tab-2' });
    });

    await waitFor(() => {
      expect(screen.getByTestId('redaccion-other-tab-alert')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'Devolver' })).not.toBeInTheDocument();

    peerTab.close();
    vi.unstubAllGlobals();
  });
});
