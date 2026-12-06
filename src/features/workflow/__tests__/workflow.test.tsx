import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EditorialContextProvider } from '@/app/context/EditorialContext';
import { WorkflowAdminPage } from '@/features/workflow/pages/WorkflowAdminPage';
import { configureApiClient } from '@/shared/api/client';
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

function renderWorkflowApp(ui: ReactNode) {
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

const stateDraft = {
  id: 10,
  brand_id: 1,
  issue_id: null,
  asset_type: 'article',
  name: 'Borrador',
  code: 'DRAFT',
  color: DEFAULT_WORKFLOW_STATE_COLOR,
  sort_order: 1,
  next_state_id: 11,
  is_output_trigger: false,
  create_permanent_version: false,
  remove_intermediate_versions: false,
  auto_send_to_next: false,
  advance_on_first_placement: false,
  relative_deadline_mins: -180,
  created_at: '2026-11-14T10:00:00Z',
};

const stateReview = {
  ...stateDraft,
  id: 11,
  name: 'Edición',
  code: 'EDIT',
  color: '#5B43E5',
  sort_order: 2,
  next_state_id: null,
  relative_deadline_mins: -60,
};

const brandSection = {
  id: 501,
  brand_id: 1,
  issue_id: null,
  name: 'Política',
  code: 'POL',
  color: '#2F4BE0',
  description: null,
  expected_pages: 8,
  relative_deadline_mins: -60,
  sort_order: 1,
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
    http.get(`${API_BASE}/brands/1/sections`, () => HttpResponse.json([brandSection])),
    http.get(`${API_BASE}/issues/101/sections`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/workflow-states`, ({ request }) => {
      const url = new URL(request.url);
      const assetType = url.searchParams.get('asset_type');
      const items = [stateDraft, stateReview].filter(
        (s) => !assetType || s.asset_type === assetType,
      );
      return HttpResponse.json(items);
    }),
    http.get(`${API_BASE}/issues/101/workflow-states`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/workflow-states/10/transitions`, () =>
      HttpResponse.json([
        {
          id: 901,
          from_state_id: 10,
          to_state_id: 11,
          direction: 'forward',
          created_at: '2026-11-14T10:00:00Z',
        },
      ]),
    ),
    http.get(`${API_BASE}/workflow-states/11/transitions`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/routing-rules`, () =>
      HttpResponse.json({
        items: [
          {
            id: 301,
            brand_id: 1,
            issue_id: null,
            section_id: null,
            state_id: 10,
            route_to_user_id: null,
            route_to_group_id: 2,
            created_at: '2026-11-14T10:00:00Z',
          },
        ],
        total: 1,
        limit: 20,
        offset: 0,
      }),
    ),
    http.get(`${API_BASE}/users`, () =>
      HttpResponse.json({
        items: [
          {
            id: 7,
            username: 'laura',
            full_name: 'Laura Gómez',
            email: 'laura@diario.test',
            is_active: true,
            track_changes_color: '#2563EB',
            language: 'es',
            organization: null,
            location: null,
            notify_direct_route: true,
            notify_group_route: true,
            external_auth_id: null,
            valid_from: null,
            valid_until: null,
            last_login_at: null,
            created_at: '2026-11-14T10:00:00Z',
            updated_at: '2026-11-14T10:00:00Z',
          },
        ],
        total: 1,
        limit: 100,
        offset: 0,
      }),
    ),
    http.get(`${API_BASE}/groups`, () =>
      HttpResponse.json({
        items: [
          {
            id: 2,
            name: 'Editores Mesa',
            description: null,
            is_system_admin: false,
            is_routable: true,
            external_ldap_id: null,
            created_at: '2026-11-14T10:00:00Z',
          },
        ],
        total: 1,
        limit: 100,
        offset: 0,
      }),
    ),
    http.get(`${API_BASE}/sections/501/state-deadlines`, () => {
      const overdueIso = new Date(Date.now() - 12 * 60_000).toISOString();
      return HttpResponse.json([
        {
          id: 701,
          issue_id: null,
          section_id: 501,
          state_id: 10,
          relative_deadline_mins: -90,
          calculated_deadline: overdueIso,
        },
      ]);
    }),
  );
});

describe('F05 Workflow & Deadlines', () => {
  it('renders workflow thread, creates a state, adds a backward transition, and shows 409 on state delete', async () => {
    const createdState: { body: Record<string, unknown> | null } = { body: null };
    const createdTransition: { body: Record<string, unknown> | null } = { body: null };

    server.use(
      http.post(`${API_BASE}/brands/1/workflow-states`, async ({ request }) => {
        createdState.body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            ...stateReview,
            id: 12,
            name: String(createdState.body.name),
            code: String(createdState.body.code),
            sort_order: Number(createdState.body.sort_order ?? 3),
          },
          { status: 201 },
        );
      }),
      http.post(`${API_BASE}/workflow-states/10/transitions`, async ({ request }) => {
        createdTransition.body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            id: 902,
            from_state_id: 10,
            to_state_id: Number(createdTransition.body.to_state_id),
            direction: String(createdTransition.body.direction),
            created_at: '2026-11-14T10:00:00Z',
          },
          { status: 201 },
        );
      }),
      http.delete(`${API_BASE}/workflow-states/10`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Conflict',
            status: 409,
            instance: '/workflow-states/10',
            detail: 'State is currently assigned to active assets.',
          },
          { status: 409 },
        ),
      ),
    );

    renderWorkflowApp(<WorkflowAdminPage />);

    await waitFor(() => {
      expect(screen.getAllByText('Borrador').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Edición').length).toBeGreaterThan(0);
    });

    expect(screen.getByTestId('workflow-thread-diagram')).toBeInTheDocument();

    // Create new workflow state
    fireEvent.click(screen.getByRole('button', { name: /Nuevo estado/i }));
    fireEvent.change(await screen.findByLabelText(/Nombre del estado/i), {
      target: { value: 'Listo para imprenta' },
    });
    fireEvent.change(screen.getByLabelText(/^Código/i), {
      target: { value: 'READY' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(createdState.body).not.toBeNull();
    });
    expect(createdState.body?.name).toBe('Listo para imprenta');
    expect(createdState.body?.asset_type).toBe('article');

    // Add backward transition from state 10 -> 11
    const targetStateSelect = screen.getByLabelText(/Estado destino/i, { selector: 'input' });
    fireEvent.click(targetStateSelect);
    const option = await screen.findByRole('option', { name: 'Edición' });
    fireEvent.click(option);

    fireEvent.click(screen.getByRole('radio', { name: 'Retroceso (backward)' }));
    fireEvent.click(screen.getByRole('button', { name: /Agregar transición/i }));

    await waitFor(() => {
      expect(createdTransition.body).toEqual({
        to_state_id: 11,
        direction: 'backward',
      });
    });

    // Attempt deleting state in use -> 409 Conflict alert
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar Borrador' }));
    await waitFor(() => {
      expect(
        screen.getByText('No se pudo completar la operación por un conflicto con el estado actual.'),
      ).toBeInTheDocument();
    });
  });

  it('lists routing rules with <All>, enforces exclusive user/group target, and maps 422', async () => {
    let attempt = 0;
    const capturedBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.post(`${API_BASE}/brands/1/routing-rules`, async ({ request }) => {
        attempt += 1;
        const body = (await request.json()) as Record<string, unknown>;
        capturedBodies.push(body);

        if (attempt === 1) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Unprocessable Content',
              status: 422,
              instance: '/brands/1/routing-rules',
              detail: 'Validation failed',
              errors: [
                {
                  loc: ['body', 'state_id'],
                  msg: 'Invalid state for this brand',
                  type: 'value_error',
                },
              ],
            },
            { status: 422 },
          );
        }

        return HttpResponse.json(
          {
            id: 302,
            brand_id: 1,
            issue_id: null,
            section_id: null,
            state_id: Number(body.state_id),
            route_to_user_id: body.route_to_user_id ?? null,
            route_to_group_id: body.route_to_group_id ?? null,
            created_at: '2026-11-14T10:00:00Z',
          },
          { status: 201 },
        );
      }),
    );

    renderWorkflowApp(<WorkflowAdminPage />);

    await waitFor(() => {
      expect(screen.getAllByText('Diario Central').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Reglas de ruteo' }));

    await waitFor(() => {
      expect(screen.getAllByText('<All>').length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText(/Editores Mesa/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Nueva regla de ruteo/i }));

    const dialog = await screen.findByRole('dialog');
    const stateInput = within(dialog).getByLabelText(/Estado/i, { selector: 'input' });
    fireEvent.click(stateInput);
    fireEvent.click(await screen.findByRole('option', { name: 'Borrador' }));

    // Select User mode (exclusive) and pick Laura Gómez
    fireEvent.click(within(dialog).getByText('Usuario'));
    const userInput = within(dialog).getByRole('combobox', { name: /^Usuario/i });
    fireEvent.click(userInput);
    fireEvent.click(await screen.findByRole('option', { name: /Laura Gómez/i }));

    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(screen.getByText('Invalid state for this brand')).toBeInTheDocument();
    });

    // Submit again -> 201 Created, verifying route_to_group_id is strictly null
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(capturedBodies.length).toBe(2);
    });
    expect(capturedBodies[1]?.route_to_user_id).toBe(7);
    expect(capturedBodies[1]?.route_to_group_id).toBeNull();
  });

  it('lists section deadlines with urgency badge and creates a deadline', async () => {
    const createdDeadline: { body: Record<string, unknown> | null } = { body: null };

    server.use(
      http.post(`${API_BASE}/sections/501/state-deadlines`, async ({ request }) => {
        createdDeadline.body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            id: 702,
            issue_id: null,
            section_id: 501,
            state_id: Number(createdDeadline.body.state_id),
            relative_deadline_mins: Number(createdDeadline.body.relative_deadline_mins ?? 0),
            calculated_deadline: new Date(Date.now() + 90 * 60_000).toISOString(),
          },
          { status: 201 },
        );
      }),
    );

    renderWorkflowApp(<WorkflowAdminPage />);

    await waitFor(() => {
      expect(screen.getAllByText('Diario Central').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Cierres por sección' }));

    await waitFor(() => {
      expect(screen.getByText(/Vencido hace 12 min/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Nuevo cierre/i }));
    const dialog = await screen.findByRole('dialog');
    const stateInput = within(dialog).getByLabelText(/Estado/i, { selector: 'input' });
    fireEvent.click(stateInput);
    fireEvent.click(await screen.findByRole('option', { name: 'Edición' }));

    fireEvent.change(within(dialog).getByLabelText(/Cierre relativo/i), {
      target: { value: '-45' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(createdDeadline.body).not.toBeNull();
    });
    expect(createdDeadline.body?.state_id).toBe(11);
    expect(createdDeadline.body?.relative_deadline_mins).toBe(-45);
  });

  it('sends advance_on_first_placement when creating and editing a workflow state', async () => {
    const createdState: { body: Record<string, unknown> | null } = { body: null };
    const updatedState: { body: Record<string, unknown> | null } = { body: null };

    server.use(
      http.post(`${API_BASE}/brands/1/workflow-states`, async ({ request }) => {
        createdState.body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            ...stateDraft,
            id: 15,
            name: String(createdState.body.name),
            advance_on_first_placement: Boolean(createdState.body.advance_on_first_placement),
          },
          { status: 201 },
        );
      }),
      http.patch(`${API_BASE}/workflow-states/10`, async ({ request }) => {
        updatedState.body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          ...stateDraft,
          advance_on_first_placement: Boolean(updatedState.body.advance_on_first_placement),
        });
      }),
    );

    renderWorkflowApp(<WorkflowAdminPage />);

    await waitFor(() => {
      expect(screen.getAllByText('Borrador').length).toBeGreaterThan(0);
    });

    // Create a state with advance_on_first_placement checked
    fireEvent.click(screen.getByRole('button', { name: /Nuevo estado/i }));
    const createDialog = await screen.findByRole('dialog');
    fireEvent.change(within(createDialog).getByLabelText(/Nombre del estado/i), {
      target: { value: 'Foto nueva' },
    });
    const createCheckbox = within(createDialog).getByLabelText(
      /Permitir avanzar al colocar por primera vez/i,
    );
    expect(createCheckbox).not.toBeChecked();
    fireEvent.click(createCheckbox);
    expect(createCheckbox).toBeChecked();
    fireEvent.click(within(createDialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(createdState.body).not.toBeNull();
    });
    expect(createdState.body?.advance_on_first_placement).toBe(true);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Edit existing state and enable advance_on_first_placement
    fireEvent.click(screen.getByRole('button', { name: 'Editar Borrador' }));
    const editDialog = await screen.findByRole('dialog');
    const editCheckbox = within(editDialog).getByRole('checkbox', {
      name: /Permitir avanzar al colocar por primera vez/i,
    });
    expect(editCheckbox).not.toBeChecked();
    fireEvent.click(editCheckbox);
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(updatedState.body).not.toBeNull();
    });
    expect(updatedState.body?.advance_on_first_placement).toBe(true);
  });
});
