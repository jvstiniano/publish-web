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
import type { AccessProfileRead, CustomPropertyRead } from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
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

function renderPropertiesApp(ui: ReactNode) {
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
    columns: 5,
    modules_per_col: 6,
    page_width_mm: 280,
    page_height_mm: 390,
  },
  config: {},
  sort_order: 1,
  created_at: '2026-11-14T10:00:00Z',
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
  created_at: '2026-11-14T10:00:00Z',
};

const sampleIssue = {
  id: 101,
  brand_id: 1,
  channel_id: 10,
  name: 'Edición 14/11',
  code: 'ED-1114',
  publication_date: '2026-11-15',
  deadline: '2026-11-14T22:30:00Z',
  expected_pages: 32,
  is_active: true,
  is_current: true,
  overrule_brand_config: false,
  reading_order_reversed: false,
  description: null,
  metadata: {},
  sort_order: 1,
  created_at: '2026-11-14T10:00:00Z',
};

function makeProperty(
  id: number,
  overrides: Partial<CustomPropertyRead> = {},
): CustomPropertyRead {
  return {
    id,
    brand_id: null,
    asset_type: 'All',
    name: `prop_${id}`,
    display_name: `Propiedad ${id}`,
    ui_group_tab: null,
    data_type: 'string',
    default_value: null,
    value_list: null,
    is_editable: true,
    is_mandatory: false,
    is_restricted: false,
    dialog_actions: [],
    sort_order: id,
    created_at: '2026-11-14T10:00:00Z',
    ...overrides,
  };
}

const samplePropertiesAll10: Array<CustomPropertyRead> = [
  makeProperty(1, {
    name: 'kicker',
    display_name: 'Volanta',
    data_type: 'string',
    is_mandatory: true,
    sort_order: 1,
  }),
  makeProperty(2, {
    name: 'tags',
    display_name: 'Etiquetas',
    data_type: 'multistring',
    default_value: 'política',
    sort_order: 2,
  }),
  makeProperty(3, {
    name: 'summary',
    display_name: 'Copete largo',
    data_type: 'multiline',
    sort_order: 3,
  }),
  makeProperty(4, {
    name: 'breaking',
    display_name: 'Último momento',
    data_type: 'boolean',
    sort_order: 4,
  }),
  makeProperty(5, {
    name: 'word_limit',
    display_name: 'Límite de palabras',
    data_type: 'int',
    sort_order: 5,
  }),
  makeProperty(6, {
    name: 'weight_score',
    display_name: 'Peso editorial',
    data_type: 'double',
    is_editable: false,
    sort_order: 6,
  }),
  makeProperty(7, {
    name: 'embargo_date',
    display_name: 'Fecha de embargo',
    data_type: 'date',
    ui_group_tab: 'Cierre',
    sort_order: 1,
  }),
  makeProperty(8, {
    name: 'publish_at',
    display_name: 'Publicación exacta',
    data_type: 'datetime',
    ui_group_tab: 'Cierre',
    sort_order: 2,
  }),
  makeProperty(9, {
    name: 'desk_channel',
    display_name: 'Mesa asignada',
    data_type: 'list',
    ui_group_tab: 'Cierre',
    value_list: ['Nacional', 'Internacional'],
    sort_order: 3,
  }),
  makeProperty(10, {
    name: 'distribution_targets',
    display_name: 'Destinos',
    data_type: 'multilist',
    ui_group_tab: 'Cierre',
    value_list: ['Web', 'Impreso', 'Newsletter'],
    is_restricted: true,
    sort_order: 4,
  }),
];

const sampleProfile: AccessProfileRead = {
  id: 41,
  name: 'Redactor de Mesa',
  description: 'Edición y lectura en cierre',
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
  created_at: '2026-11-14T10:00:00Z',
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
      HttpResponse.json({
        items: samplePropertiesAll10,
        total: samplePropertiesAll10.length,
        limit: 50,
        offset: 0,
      }),
    ),
    http.get(`${API_BASE}/access-profiles`, () =>
      HttpResponse.json({
        items: [sampleProfile],
        total: 1,
        limit: 50,
        offset: 0,
      }),
    ),
  );
});

describe('F07 Custom Properties & Access Profiles', () => {
  it('lists global wildcards, creates a list property with 422 mapping, and handles 409 on delete', async () => {
    let attempt = 0;
    const createdBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.post(`${API_BASE}/custom-properties`, async ({ request }) => {
        attempt += 1;
        const body = (await request.json()) as Record<string, unknown>;
        createdBodies.push(body);

        if (attempt === 1) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Unprocessable Content',
              status: 422,
              instance: '/custom-properties',
              detail: 'Validation failed',
              errors: [
                {
                  loc: ['body', 'name'],
                  msg: 'Property key already exists for scope',
                  type: 'value_error',
                },
              ],
            },
            { status: 422 },
          );
        }

        return HttpResponse.json(
          makeProperty(99, {
            brand_id: null,
            asset_type: 'All',
            name: String(body.name),
            display_name: String(body.display_name),
            data_type: 'list',
            value_list: (body.value_list as Array<string>) ?? null,
          }),
          { status: 201 },
        );
      }),
      http.delete(`${API_BASE}/custom-properties/1`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Conflict',
            status: 409,
            instance: '/custom-properties/1',
            detail: 'Property is in use by existing asset versions.',
          },
          { status: 409 },
        ),
      ),
    );

    renderPropertiesApp(<PropertiesAdminPage />);

    await waitFor(() => {
      expect(screen.getAllByText('<All>').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Volanta').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('button', { name: /Nueva propiedad/i }));
    const dialog = await screen.findByRole('dialog');

    fireEvent.change(within(dialog).getByLabelText(/Clave técnica/i), {
      target: { value: 'urgency_tier' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Etiqueta visible/i), {
      target: { value: 'Prioridad editorial' },
    });

    const dataTypeSelect = within(dialog).getByLabelText(/Tipo de dato/i, { selector: 'input' });
    fireEvent.click(dataTypeSelect);
    fireEvent.click(await screen.findByRole('option', { name: /^list$/i }));

    fireEvent.change(within(dialog).getByLabelText(/Lista de opciones/i), {
      target: { value: 'Urgente\nNormal' },
    });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(screen.getByText('Property key already exists for scope')).toBeInTheDocument();
    });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(createdBodies.length).toBe(2);
    });
    expect(createdBodies[1]?.brand_id).toBeNull();
    expect(createdBodies[1]?.asset_type).toBe('All');
    expect(createdBodies[1]?.data_type).toBe('list');
    expect(createdBodies[1]?.value_list).toEqual(['Urgente', 'Normal']);

    // Delete in-use property -> 409 ProblemAlert
    fireEvent.click(screen.getByRole('button', { name: /Eliminar Volanta/i }));
    await waitFor(() => {
      expect(
        screen.getByText('No se pudo completar la operación por un conflicto con el estado actual.'),
      ).toBeInTheDocument();
    });
  });

  it('renders DynamicMetadataPreview grouped by ui_group_tab across all 10 data types and field flags', async () => {
    renderPropertiesApp(<PropertiesAdminPage />);

    const preview = screen.getByTestId('dynamic-metadata-preview');
    await waitFor(() => {
      expect(within(preview).getByLabelText(/Volanta/i)).toBeRequired();
    });
    expect(within(preview).getByLabelText(/Copete largo/i)).toBeInTheDocument();
    expect(within(preview).getByLabelText(/Último momento/i)).toBeInTheDocument();
    expect(within(preview).getByLabelText(/Límite de palabras/i)).toBeInTheDocument();
    expect(within(preview).getByLabelText(/Peso editorial/i)).toBeDisabled();

    // Switch to custom ui_group_tab 'Cierre'
    fireEvent.click(within(preview).getByRole('tab', { name: 'Cierre' }));
    await waitFor(() => {
      expect(within(preview).getByLabelText(/Fecha de embargo/i)).toBeInTheDocument();
      expect(within(preview).getByLabelText(/Publicación exacta/i)).toBeInTheDocument();
      expect(
        within(preview).getByLabelText(/Mesa asignada/i, { selector: 'input' }),
      ).toBeInTheDocument();
      expect(within(preview).getByLabelText(/Destinos/i, { selector: 'input' })).toBeInTheDocument();
    });
  });

  it('lists access profiles and sends the full 8-flag Permissions catalog on create and edit', async () => {
    const createdProfileBody: { body: Record<string, unknown> | null } = { body: null };
    const updatedProfileBody: { body: Record<string, unknown> | null } = { body: null };

    server.use(
      http.post(`${API_BASE}/access-profiles`, async ({ request }) => {
        createdProfileBody.body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            ...sampleProfile,
            id: 42,
            name: String(createdProfileBody.body.name),
            permissions: createdProfileBody.body.permissions,
          },
          { status: 201 },
        );
      }),
      http.patch(`${API_BASE}/access-profiles/41`, async ({ request }) => {
        updatedProfileBody.body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          ...sampleProfile,
          permissions: updatedProfileBody.body.permissions,
        });
      }),
    );

    renderPropertiesApp(<PropertiesAdminPage defaultTab="profiles" />);

    await waitFor(() => {
      expect(screen.getByText('Redactor de Mesa')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Nuevo perfil/i }));
    const dialog = await screen.findByRole('dialog');

    fireEvent.change(within(dialog).getByLabelText(/^Nombre/i), {
      target: { value: 'Solo lectura' },
    });
    fireEvent.click(within(dialog).getByLabelText(/Listado \(listed\)/i));
    fireEvent.click(within(dialog).getByLabelText(/Lectura \(read\)/i));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(createdProfileBody.body).not.toBeNull();
    });
    expect(createdProfileBody.body?.permissions).toEqual({
      listed: true,
      read: true,
      edit: false,
      edit_geometry: false,
      change_state_forward: false,
      change_state_backward: false,
      delete: false,
      download_original: false,
    });

    // Edit existing profile
    fireEvent.click(screen.getByRole('button', { name: /Editar Redactor de Mesa/i }));
    const editDialog = await screen.findByRole('dialog');
    fireEvent.click(within(editDialog).getByLabelText(/Eliminar \(delete\)/i));
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(updatedProfileBody.body).not.toBeNull();
    });
    expect((updatedProfileBody.body?.permissions as Record<string, boolean>)?.delete).toBe(true);
  });
});
