import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { useState, type ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EditorialContextProvider } from '@/app/context/EditorialContext';
import { AnnotationsInboxPage } from '@/features/annotations/pages/AnnotationsInboxPage';
import { StructuredBlockEditor } from '@/features/assets/components/StructuredBlockEditor';
import { configureApiClient } from '@/shared/api/client';
import type { AnnotationRead } from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import {
  getAuthorTrackChangesColor,
  TRACK_CHANGES_AUTHOR_PALETTE,
} from '@/shared/ui/theme/color';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import '@/shared/i18n';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

function createJwt(sub = '2', adm = false): string {
  const now = Math.floor(Date.now() / 1000);
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({
      sub,
      username: 'editor',
      adm,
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

function ControlledArticleEditor({ initial }: { initial: Record<string, unknown> }) {
  const [blocks, setBlocks] = useState<Record<string, unknown>>(initial);
  return (
    <div>
      <StructuredBlockEditor assetType="article" value={blocks} onChange={setBlocks} />
      <pre data-testid="serialized-blocks">{JSON.stringify(blocks)}</pre>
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
});

afterAll(() => {
  server.close();
});

beforeEach(() => {
  sessionStore.setTokens({
    access_token: createJwt('2', false),
    refresh_token: 'refresh-editor',
    token_type: 'bearer',
    expires_in: 900,
  });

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
            grid_config: {
              columns: 6,
              modules_per_col: 12,
              page_width_mm: 280,
              page_height_mm: 410,
            },
            config: {},
            sort_order: 1,
            created_at: '2026-11-18T08:00:00Z',
          },
        ],
        total: 1,
        limit: 100,
        offset: 0,
      }),
    ),
    http.get(`${API_BASE}/brands/1/channels`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
  );
});

describe('F14 Sticky Notes, Messages & Article Tracked Changes', () => {
  it('assigns deterministic 12-color palette per user_id', () => {
    const firstTwelve = Array.from({ length: 12 }, (_, idx) =>
      getAuthorTrackChangesColor(idx + 1),
    );
    expect(new Set(firstTwelve).size).toBe(12);
    expect(firstTwelve[0]).toBe(TRACK_CHANGES_AUTHOR_PALETTE[0]);
    expect(getAuthorTrackChangesColor(13)).toBe(TRACK_CHANGES_AUTHOR_PALETTE[0]);
  });

  it('preserves TipTap track-change marks on block edits, excludes deletions from word count, and accepts/rejects marks', async () => {
    renderApp(
      <ControlledArticleEditor
        initial={{
          kicker: {
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Análisis' }] }],
          },
          headline: {
            type: 'doc',
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'text', text: 'Titular ' },
                  {
                    type: 'text',
                    text: 'extra',
                    marks: [
                      {
                        type: 'insertion',
                        attrs: { id: 'm1', user_id: 2, created_at: '2026-11-18T08:00:00Z' },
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
                  { type: 'text', text: 'Primer párrafo ' },
                  {
                    type: 'text',
                    text: 'viejo',
                    marks: [
                      {
                        type: 'deletion',
                        attrs: { id: 'm2', user_id: 5, created_at: '2026-11-18T08:01:00Z' },
                      },
                    ],
                  },
                ],
              },
            ],
          },
          highlights: { type: 'doc', content: [{ type: 'paragraph' }] },
          captions: { type: 'doc', content: [{ type: 'paragraph' }] },
        }}
      />,
    );

    expect(screen.getByText('extra')).toBeInTheDocument();
    expect(screen.getByText('viejo')).toBeInTheDocument();

    // Local word count includes insertion ("extra") and excludes deletion ("viejo"):
    // "Análisis Titular extra Primer párrafo" = 5 words
    expect(screen.getByText(/Conteo local: 5 palabras/i)).toBeInTheDocument();

    // Edit kicker and confirm TipTap marks in headline & body stay preserved without legacy tracked_changes
    fireEvent.change(screen.getByLabelText(/Volanta \(kicker\)/i), {
      target: { value: 'Opinión' },
    });

    const parsedAfterEdit = JSON.parse(
      screen.getByTestId('serialized-blocks').textContent ?? '{}',
    ) as Record<string, unknown>;
    expect(parsedAfterEdit).not.toHaveProperty('tracked_changes');
    expect(JSON.stringify(parsedAfterEdit.headline)).toContain('"insertion"');
    expect(JSON.stringify(parsedAfterEdit.body)).toContain('"deletion"');

    // Accept the insertion in headline -> keeps text "extra", removes mark
    const acceptButtons = screen.getAllByRole('button', { name: /Aceptar/i });
    fireEvent.click(acceptButtons[0]);

    const parsedAfterAcceptInsertion = JSON.parse(
      screen.getByTestId('serialized-blocks').textContent ?? '{}',
    ) as Record<string, unknown>;
    expect(JSON.stringify(parsedAfterAcceptInsertion.headline)).toContain('extra');
    expect(JSON.stringify(parsedAfterAcceptInsertion.headline)).not.toContain('"insertion"');

    // Accept the deletion in body -> removes deleted text "viejo" and its mark
    fireEvent.click(screen.getByRole('button', { name: /Aceptar/i }));

    const parsedAfterAcceptDeletion = JSON.parse(
      screen.getByTestId('serialized-blocks').textContent ?? '{}',
    ) as Record<string, unknown>;
    expect(JSON.stringify(parsedAfterAcceptDeletion.body)).not.toContain('viejo');
    expect(screen.getByText(/No hay marcas de control de cambios/i)).toBeInTheDocument();
  });

  it('rejects TipTap insertion (removes text) and deletion (restores text without mark)', async () => {
    renderApp(
      <ControlledArticleEditor
        initial={{
          kicker: { type: 'doc', content: [{ type: 'paragraph' }] },
          headline: {
            type: 'doc',
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'text', text: 'Titular ' },
                  {
                    type: 'text',
                    text: 'propuesto',
                    marks: [{ type: 'insertion', attrs: { id: 'ins-1', user_id: 2 } }],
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
                  { type: 'text', text: 'Texto ' },
                  {
                    type: 'text',
                    text: 'conservado',
                    marks: [{ type: 'deletion', attrs: { id: 'del-1', user_id: 3 } }],
                  },
                ],
              },
            ],
          },
          highlights: { type: 'doc', content: [{ type: 'paragraph' }] },
          captions: { type: 'doc', content: [{ type: 'paragraph' }] },
        }}
      />,
    );

    // Reject insertion -> removes "propuesto"
    const rejectButtons = screen.getAllByRole('button', { name: /Rechazar/i });
    fireEvent.click(rejectButtons[0]);

    const afterRejectIns = JSON.parse(
      screen.getByTestId('serialized-blocks').textContent ?? '{}',
    ) as Record<string, unknown>;
    expect(JSON.stringify(afterRejectIns.headline)).not.toContain('propuesto');

    // Reject deletion -> restores "conservado" without deletion mark
    fireEvent.click(screen.getByRole('button', { name: /Rechazar/i }));

    const afterRejectDel = JSON.parse(
      screen.getByTestId('serialized-blocks').textContent ?? '{}',
    ) as Record<string, unknown>;
    expect(JSON.stringify(afterRejectDel.body)).toContain('conservado');
    expect(JSON.stringify(afterRejectDel.body)).not.toContain('"deletion"');
  });

  it('lists inbox notes, hides expired notes, creates user_message, resolves/reopens with 409 feedback, and gates edit/delete by author', async () => {
    const activeNote: AnnotationRead = {
      id: 1,
      asset_id: 101,
      issue_page_id: null,
      ad_booking_id: null,
      author_user_id: 2,
      recipient_user_id: 2,
      annotation_type: 'sticky_note',
      severity: 'warning',
      message: 'Revisar cierre de nota',
      color: null,
      page_number: null,
      anchor_x: 4,
      anchor_y: 0,
      box_left: 0,
      box_top: 0,
      box_width: 0,
      box_height: 0,
      is_resolved: false,
      resolved_by_user_id: null,
      resolved_at: null,
      expires_at: new Date(Date.now() + 60 * 60_000).toISOString(),
      created_at: '2026-11-18T08:00:00Z',
      updated_at: '2026-11-18T08:00:00Z',
    };

    const otherAuthorExpiredNote: AnnotationRead = {
      ...activeNote,
      id: 2,
      author_user_id: 9,
      recipient_user_id: 2,
      annotation_type: 'user_message',
      severity: 'info',
      message: 'Nota vencida de otro autor',
      expires_at: '2020-01-01T00:00:00Z',
    };

    let notes: Array<AnnotationRead> = [activeNote, otherAuthorExpiredNote];
    let resolveAttempt = 0;

    server.use(
      http.get(`${API_BASE}/annotations`, () =>
        HttpResponse.json({
          items: notes,
          total: notes.length,
          limit: 50,
          offset: 0,
        }),
      ),
      http.post(`${API_BASE}/annotations`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        const created: AnnotationRead = {
          ...activeNote,
          id: 3,
          asset_id: (body.asset_id as number | null) ?? 101,
          author_user_id: 2,
          recipient_user_id: (body.recipient_user_id as number | null) ?? null,
          annotation_type: String(body.annotation_type ?? 'sticky_note'),
          severity: String(body.severity ?? 'info'),
          message: String(body.message),
          expires_at: null,
        };
        notes = [created, ...notes];
        return HttpResponse.json(created, { status: 201 });
      }),
      http.post(`${API_BASE}/annotations/1/resolve`, () => {
        resolveAttempt += 1;
        if (resolveAttempt === 1) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Conflict',
              status: 409,
              instance: '/annotations/1/resolve',
              detail: 'Annotation already resolved.',
              code: 'annotation_already_resolved',
            },
            { status: 409 },
          );
        }
        notes = notes.map((n) =>
          n.id === 1 ? { ...n, is_resolved: true, resolved_by_user_id: 2 } : n,
        );
        return HttpResponse.json(notes.find((n) => n.id === 1));
      }),
      http.post(`${API_BASE}/annotations/1/reopen`, () => {
        notes = notes.map((n) =>
          n.id === 1 ? { ...n, is_resolved: false, resolved_by_user_id: null } : n,
        );
        return HttpResponse.json(notes.find((n) => n.id === 1));
      }),
      http.delete(`${API_BASE}/annotations/1`, () => {
        notes = notes.filter((n) => n.id !== 1);
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderApp(<AnnotationsInboxPage />);

    expect(await screen.findByText('Revisar cierre de nota')).toBeInTheDocument();
    // Expired note hidden by default, shown when toggle is turned off
    expect(screen.queryByText('Nota vencida de otro autor')).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/Ocultar vencidas/i));
    expect(await screen.findByText('Nota vencida de otro autor')).toBeInTheDocument();

    // Other author's note (#2) does not show delete button for non-admin user #2
    const otherCard = screen.getByTestId('annotation-card-2');
    expect(within(otherCard).queryByRole('button', { name: /Eliminar/i })).not.toBeInTheDocument();

    // Own note (#1) resolves (handling 409 first) and reopens
    const ownCard = screen.getByTestId('annotation-card-1');
    fireEvent.click(within(ownCard).getByRole('button', { name: /Resolver/i }));

    expect(await screen.findByText(/ya estaba resuelta/i)).toBeInTheDocument();

    fireEvent.click(within(ownCard).getByRole('button', { name: /Resolver/i }));
    await waitFor(() => {
      expect(within(screen.getByTestId('annotation-card-1')).getByText('Resuelta')).toBeInTheDocument();
    });

    fireEvent.click(
      within(screen.getByTestId('annotation-card-1')).getByRole('button', { name: /Reabrir/i }),
    );
    await waitFor(() => {
      expect(within(screen.getByTestId('annotation-card-1')).getByText('Abierta')).toBeInTheDocument();
    });

    // Create a user_message
    const typeSelect = screen.getByRole('combobox', { name: /Tipo/i });
    fireEvent.click(typeSelect);
    fireEvent.click(await screen.findByRole('option', { name: /Mensaje a usuario/i }));
    fireEvent.change(screen.getByLabelText(/ID usuario destinatario/i), { target: { value: '7' } });
    fireEvent.change(screen.getByLabelText(/ID de activo/i), { target: { value: '101' } });
    fireEvent.change(screen.getByLabelText(/Mensaje/i), {
      target: { value: 'Por favor validar foto' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Nueva nota \/ mensaje/i }));

    expect(await screen.findByText('Por favor validar foto')).toBeInTheDocument();
  });
});
