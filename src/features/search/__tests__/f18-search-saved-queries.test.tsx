import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EditorialContextProvider } from '@/app/context/EditorialContext';
import { SearchPage } from '@/features/search/pages/SearchPage';
import { configureApiClient } from '@/shared/api/client';
import type { AssetSummary, SavedQueryRead } from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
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
      username: options.adm ? 'admin' : 'editor',
      adm: options.adm ?? false,
      grp: options.grp ?? [2, 5],
      iat: now,
      exp: now + 900,
    }),
  );
  return `${header}.${payload}.sig`;
}

function renderSearchApp(ui: ReactNode) {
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

const sampleAssets: Array<AssetSummary> = [
  {
    id: 11,
    public_uid: 'AST-11',
    brand_id: 1,
    issue_id: 101,
    section_id: 21,
    state_id: 31,
    asset_type: 'article',
    name: 'Crónica económica',
    slugline: 'cronica-economica',
    routed_to_user_id: 2,
    routed_to_group_id: null,
    major_version: 0,
    minor_version: 2,
    deadline: null,
    deadline_soft: null,
    deadline_manually_changed: false,
    word_count: 350,
    char_count: 2100,
    line_count: 30,
    paragraph_count: 4,
    planned_page_range: null,
    placed_page_range: '4-5',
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
    updated_at: '2026-11-18T09:00:00Z',
  },
];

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
    access_token: createJwt({ sub: '2', adm: false, grp: [2, 5] }),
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
    http.get(`${API_BASE}/brands/1/sections`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/issues/101/sections`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/workflow-states`, () => HttpResponse.json([])),
  );
});

describe('F18 Search, Inboxes & Saved Queries', () => {
  it('queries GET /search/assets with AND filters, omits empty fields, and resets offset when filters change', async () => {
    const searchRequests: Array<Record<string, string>> = [];

    server.use(
      http.get(`${API_BASE}/saved-queries`, () =>
        HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/search/assets`, ({ request }) => {
        const url = new URL(request.url);
        const params: Record<string, string> = {};
        url.searchParams.forEach((v, k) => {
          params[k] = v;
        });
        searchRequests.push(params);
        const offset = Number(params.offset ?? '0');
        return HttpResponse.json({
          items: offset === 0 ? sampleAssets : [{ ...sampleAssets[0], id: 99, name: 'Página 2' }],
          total: 60,
          limit: 50,
          offset,
        });
      }),
    );

    renderSearchApp(<SearchPage />);
    expect(await screen.findByText('Crónica económica')).toBeInTheDocument();

    // Advance to page 2 (offset = 50)
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }));
    await waitFor(() => {
      expect(searchRequests.some((r) => r.offset === '50')).toBe(true);
    });

    // Apply q + advertiser_name + inbox=mine filters -> must reset offset to 0 and omit empty fields
    fireEvent.change(screen.getByLabelText(/Texto en contenido/i), {
      target: { value: 'inflación' },
    });
    fireEvent.change(screen.getByLabelText(/Anunciante/i), {
      target: { value: 'Banco' },
    });
    fireEvent.click(screen.getByText('Asignados a mí'));

    await waitFor(() => {
      const latest = searchRequests[searchRequests.length - 1];
      expect(latest.q).toBe('inflación');
      expect(latest.advertiser_name).toBe('Banco');
      expect(latest.inbox).toBe('mine');
      expect(latest.offset).toBe('0');
      expect('publication_date_from' in latest).toBe(false);
    });
  });

  it('creates, updates, unshares, executes, and respects permissions on saved queries', async () => {
    const createdPayloads: Array<Record<string, unknown>> = [];
    let updatedPayload: Record<string, unknown> | null = null;
    let deletedId: number | null = null;
    let executedParams: Record<string, string> | null = null;

    const ownQuery: SavedQueryRead = {
      id: 1,
      name: 'Mis artículos',
      owner_user_id: 2,
      is_global: false,
      check_access_rights: true,
      description: 'Bandeja personal',
      filter_definition: { inbox: 'mine' },
      shared_with_group_ids: [2],
      created_at: '2026-11-18T08:00:00Z',
    };

    const sharedForeignQuery: SavedQueryRead = {
      id: 2,
      name: 'Compartida de otro',
      owner_user_id: 99,
      is_global: false,
      check_access_rights: true,
      description: 'Solo lectura',
      filter_definition: { inbox: 'my_group' },
      shared_with_group_ids: [2],
      created_at: '2026-11-18T08:00:00Z',
    };

    const queriesList: Array<SavedQueryRead> = [ownQuery, sharedForeignQuery];

    server.use(
      http.get(`${API_BASE}/search/assets`, () =>
        HttpResponse.json({ items: sampleAssets, total: 1, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/saved-queries`, () =>
        HttpResponse.json({ items: queriesList, total: queriesList.length, limit: 50, offset: 0 }),
      ),
      http.post(`${API_BASE}/saved-queries`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        createdPayloads.push(body);
        const created: SavedQueryRead = {
          id: 3,
          name: String(body.name),
          owner_user_id: 2,
          is_global: Boolean(body.is_global),
          check_access_rights: true,
          description: (body.description as string | null) ?? null,
          filter_definition: (body.filter_definition as Record<string, unknown>) ?? {},
          shared_with_group_ids: (body.shared_with_group_ids as Array<number>) ?? [],
          created_at: '2026-11-18T09:00:00Z',
        };
        queriesList.push(created);
        return HttpResponse.json(created, { status: 201 });
      }),
      http.patch(`${API_BASE}/saved-queries/:queryId`, async ({ params, request }) => {
        updatedPayload = (await request.json()) as Record<string, unknown>;
        const id = Number(params.queryId);
        const existing = queriesList.find((q) => q.id === id)!;
        const patched: SavedQueryRead = {
          ...existing,
          name: typeof updatedPayload.name === 'string' ? updatedPayload.name : existing.name,
          shared_with_group_ids: Array.isArray(updatedPayload.shared_with_group_ids)
            ? (updatedPayload.shared_with_group_ids as Array<number>)
            : existing.shared_with_group_ids,
        };
        return HttpResponse.json(patched);
      }),
      http.delete(`${API_BASE}/saved-queries/:queryId`, ({ params }) => {
        deletedId = Number(params.queryId);
        return new HttpResponse(null, { status: 204 });
      }),
      http.get(`${API_BASE}/saved-queries/:queryId/results`, ({ request }) => {
        const url = new URL(request.url);
        const p: Record<string, string> = {};
        url.searchParams.forEach((v, k) => {
          p[k] = v;
        });
        executedParams = p;
        return HttpResponse.json({
          items: [{ ...sampleAssets[0], id: 55, name: 'Resultado de consulta guardada' }],
          total: 1,
          limit: 50,
          offset: 0,
        });
      }),
    );

    renderSearchApp(<SearchPage />);
    expect(await screen.findByText('Mis artículos')).toBeInTheDocument();
    expect(screen.getByText('Compartida de otro')).toBeInTheDocument();

    // Non-admin must NOT see is_global switch when creating a saved query
    fireEvent.click(screen.getByRole('button', { name: /Guardar consulta/i }));
    expect(screen.queryByLabelText(/Consulta global/i)).not.toBeInTheDocument();

    fireEvent.change(await screen.findByLabelText(/Nombre de la consulta/i), {
      target: { value: 'Notas de cierre' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Crear consulta/i }));

    await waitFor(() => {
      expect(createdPayloads.length).toBe(1);
    });
    const latestCreated = createdPayloads[0];
    // filter_definition must never store limit/offset
    expect(latestCreated?.filter_definition).not.toHaveProperty('limit');
    expect(latestCreated?.filter_definition).not.toHaveProperty('offset');
    expect(latestCreated?.is_global).toBe(false);

    // Execute shared query
    fireEvent.click(screen.getByRole('button', { name: /Ejecutar Compartida de otro/i }));
    expect(await screen.findByText('Resultado de consulta guardada')).toBeInTheDocument();
    expect(executedParams).toEqual({ limit: '50', offset: '0' });

    // Shared foreign query must NOT have Edit or Delete buttons for non-owner
    expect(
      screen.queryByRole('button', { name: /Editar Compartida de otro/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Eliminar Compartida de otro/i }),
    ).not.toBeInTheDocument();

    // Owner CAN edit and unshare (shared_with_group_ids: [])
    fireEvent.click(screen.getByRole('button', { name: /Editar Mis artículos/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Dejar de compartir/i }));
    fireEvent.click(screen.getByRole('button', { name: /Guardar cambios/i }));

    await waitFor(() => {
      expect(updatedPayload).toMatchObject({ shared_with_group_ids: [] });
    });

    // Owner CAN delete
    fireEvent.click(screen.getByRole('button', { name: /Eliminar Mis artículos/i }));
    await waitFor(() => {
      expect(deletedId).toBe(1);
    });
  });

  it('allows system admin to create and edit global saved queries and select any group', async () => {
    let createdPayload: Record<string, unknown> | null = null;

    sessionStore.setTokens({
      access_token: createJwt({ sub: '1', adm: true, grp: [1] }),
      refresh_token: 'refresh-admin',
      token_type: 'bearer',
      expires_in: 900,
    });

    const globalQuery: SavedQueryRead = {
      id: 10,
      name: 'Global cierre',
      owner_user_id: null,
      is_global: true,
      check_access_rights: true,
      description: 'Para toda la redacción',
      filter_definition: { inbox: 'my_group' },
      shared_with_group_ids: [],
      created_at: '2026-11-18T08:00:00Z',
    };

    server.use(
      http.get(`${API_BASE}/groups`, () =>
        HttpResponse.json({
          items: [
            { id: 1, name: 'Admins', description: null, is_system_admin: true, is_routable: false, created_at: '2026-11-18T08:00:00Z' },
            { id: 8, name: 'Diseño', description: null, is_system_admin: false, is_routable: true, created_at: '2026-11-18T08:00:00Z' },
          ],
          total: 2,
          limit: 100,
          offset: 0,
        }),
      ),
      http.get(`${API_BASE}/search/assets`, () =>
        HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/saved-queries`, () =>
        HttpResponse.json({ items: [globalQuery], total: 1, limit: 50, offset: 0 }),
      ),
      http.post(`${API_BASE}/saved-queries`, async ({ request }) => {
        createdPayload = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          { ...globalQuery, id: 11, name: String(createdPayload.name) },
          { status: 201 },
        );
      }),
    );

    renderSearchApp(<SearchPage />);
    expect(await screen.findByText('Global cierre')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Editar Global cierre/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Guardar consulta/i }));
    const globalSwitch = await screen.findByLabelText(/Consulta global/i);
    fireEvent.click(globalSwitch);
    fireEvent.change(screen.getByLabelText(/Nombre de la consulta/i), {
      target: { value: 'Portada global' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Crear consulta/i }));

    await waitFor(() => {
      expect(createdPayload).toMatchObject({
        name: 'Portada global',
        is_global: true,
      });
    });
  });
});
