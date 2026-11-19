import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EditorialContextProvider } from '@/app/context/EditorialContext';
import { PropertiesAdminPage } from '@/features/properties/pages/PropertiesAdminPage';
import { configureApiClient } from '@/shared/api/client';
import type { AuthorizationRead, BrandAdminRead } from '@/shared/api/generated';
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

function renderAccessApp(ui: ReactNode) {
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

const sampleGroups = [
  { id: 1, name: 'Editores Jefe', description: null, is_routable: true, created_at: '2026-11-15T10:00:00Z' },
  { id: 2, name: 'Redacción', description: null, is_routable: true, created_at: '2026-11-15T10:00:00Z' },
];

const sampleUsers = [
  {
    id: 1,
    username: 'admin',
    full_name: 'Admin Sistema',
    email: 'admin@example.com',
    is_active: true,
    organization: null,
    location: null,
    external_auth_id: null,
    valid_from: null,
    valid_until: null,
    language: 'es',
    track_changes_color: null,
    created_at: '2026-11-15T10:00:00Z',
    updated_at: '2026-11-15T10:00:00Z',
  },
  {
    id: 2,
    username: 'reporter1',
    full_name: 'Lucía Reportera',
    email: 'lucia@example.com',
    is_active: true,
    organization: null,
    location: null,
    external_auth_id: null,
    valid_from: null,
    valid_until: null,
    language: 'es',
    track_changes_color: null,
    created_at: '2026-11-15T10:00:00Z',
    updated_at: '2026-11-15T10:00:00Z',
  },
];

const sampleProfile = {
  id: 41,
  name: 'Redactor de Mesa',
  description: 'Edición y lectura',
  sort_order: 1,
  permissions: {
    listed: true,
    read: true,
    edit: true,
    edit_geometry: false,
    change_state_forward: true,
    change_state_backward: false,
    delete: false,
    download_original: true,
  },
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

const sampleState = {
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
};

const initialAuth: AuthorizationRead = {
  id: 501,
  brand_id: 1,
  issue_id: null,
  group_id: 2,
  section_id: 21,
  state_id: null,
  access_profile_id: 41,
  created_at: '2026-11-15T10:00:00Z',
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
    http.get(`${API_BASE}/custom-properties`, () =>
      HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
    ),
    http.get(`${API_BASE}/access-profiles`, () =>
      HttpResponse.json({ items: [sampleProfile], total: 1, limit: 100, offset: 0 }),
    ),
    http.get(`${API_BASE}/groups`, () =>
      HttpResponse.json({ items: sampleGroups, total: sampleGroups.length, limit: 100, offset: 0 }),
    ),
    http.get(`${API_BASE}/users`, () =>
      HttpResponse.json({ items: sampleUsers, total: sampleUsers.length, limit: 100, offset: 0 }),
    ),
    http.get(`${API_BASE}/brands/1/sections`, () => HttpResponse.json([sampleSection])),
    http.get(`${API_BASE}/issues/101/sections`, () => HttpResponse.json([sampleSection])),
    http.get(`${API_BASE}/brands/1/workflow-states`, () => HttpResponse.json([sampleState])),
  );
});

describe('F09 Permissions Matrix (Authorizations, Brand Admins, Effective Permissions)', () => {
  it('renders <All> for null scopes, maps 422 on create, and handles 409 conflict', async () => {
    let auths: Array<AuthorizationRead> = [initialAuth];
    let createAttempt = 0;

    server.use(
      http.get(`${API_BASE}/brands/1/authorizations`, () =>
        HttpResponse.json({ items: auths, total: auths.length, limit: 50, offset: 0 }),
      ),
      http.post(`${API_BASE}/brands/1/authorizations`, async ({ request }) => {
        createAttempt += 1;
        const body = (await request.json()) as Record<string, unknown>;
        if (createAttempt === 1) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Unprocessable Content',
              status: 422,
              instance: '/brands/1/authorizations',
              detail: 'Validation failed',
              errors: [
                {
                  loc: ['body', 'access_profile_id'],
                  msg: 'Perfil inválido para el alcance',
                  type: 'value_error',
                },
              ],
            },
            { status: 422 },
          );
        }
        const created: AuthorizationRead = {
          id: 502,
          brand_id: 1,
          group_id: Number(body.group_id),
          access_profile_id: Number(body.access_profile_id),
          issue_id: (body.issue_id as number | null) ?? null,
          section_id: (body.section_id as number | null) ?? null,
          state_id: (body.state_id as number | null) ?? null,
          created_at: '2026-11-15T10:05:00Z',
        };
        auths = [...auths, created];
        return HttpResponse.json(created, { status: 201 });
      }),
      http.delete(`${API_BASE}/brands/1/authorizations/501`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Conflict',
            status: 409,
            instance: '/brands/1/authorizations/501',
            detail: 'Authorization locked by policy.',
          },
          { status: 409 },
        ),
      ),
    );

    renderAccessApp(<PropertiesAdminPage defaultTab="authorizations" />);

    await waitFor(
      () => {
        expect(screen.getAllByText('<All>').length).toBeGreaterThanOrEqual(2);
        expect(screen.getByText('Redactor de Mesa')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    fireEvent.click(screen.getByRole('button', { name: /Nueva autorización/i }));
    const dialog = await screen.findByRole('dialog');

    fireEvent.click(within(dialog).getByLabelText(/Grupo/i, { selector: 'input' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Editores Jefe' }));

    fireEvent.click(within(dialog).getByLabelText(/Perfil de acceso/i, { selector: 'input' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Redactor de Mesa' }));

    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(screen.getByText('Perfil inválido para el alcance')).toBeInTheDocument();
    });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      const table = screen.getByRole('table');
      expect(within(table).getByText('Editores Jefe')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Eliminar autorización 501/i }));

    await waitFor(() => {
      expect(
        screen.getByText('No se pudo completar la operación por un conflicto con el estado actual.'),
      ).toBeInTheDocument();
    });
  });

  it('adds and removes brand admin groups via PUT and DELETE', async () => {
    let admins: Array<BrandAdminRead> = [{ brand_id: 1, group_id: 1 }];

    server.use(
      http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json(admins)),
      http.put(`${API_BASE}/brands/1/admins/2`, () => {
        admins = [...admins, { brand_id: 1, group_id: 2 }];
        return new HttpResponse(null, { status: 204 });
      }),
      http.delete(`${API_BASE}/brands/1/admins/1`, () => {
        admins = admins.filter((item) => item.group_id !== 1);
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderAccessApp(<PropertiesAdminPage defaultTab="brand-admins" />);

    await waitFor(
      () => {
        expect(screen.getByText('Editores Jefe')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    fireEvent.click(screen.getByLabelText(/Seleccionar grupo/i, { selector: 'input' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Redacción' }));
    fireEvent.click(screen.getByRole('button', { name: /Agregar grupo admin/i }));

    await waitFor(() => {
      const table = screen.getByRole('table');
      expect(within(table).getByText('Redacción')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Quitar admin Editores Jefe/i }));

    await waitFor(() => {
      const table = screen.getByRole('table');
      expect(within(table).queryByText('Editores Jefe')).not.toBeInTheDocument();
    });
  });

  it('inspects effective permissions for a selected user and scope across all 8 flags', async () => {
    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, ({ request }) => {
        const url = new URL(request.url);
        const userId = Number(url.searchParams.get('user_id') ?? '1');
        return HttpResponse.json({
          user_id: userId,
          brand_id: 1,
          issue_id: null,
          section_id: null,
          state_id: null,
          permissions: userId === 2 ? ['listed', 'read', 'edit'] : ['listed', 'read'],
        });
      }),
    );

    renderAccessApp(<PropertiesAdminPage defaultTab="effective-permissions" />);

    await waitFor(
      () => {
        expect(screen.getByText(/Permisos efectivos concedidos/i)).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    fireEvent.click(screen.getByLabelText(/Usuario/i, { selector: 'input' }));
    fireEvent.click(await screen.findByRole('option', { name: /Lucía Reportera/i }));

    await waitFor(() => {
      expect(screen.getByTestId('effective-perm-edit')).toHaveAttribute('data-granted', 'true');
      expect(screen.getByTestId('effective-perm-delete')).toHaveAttribute('data-granted', 'false');
    });
  });
});
