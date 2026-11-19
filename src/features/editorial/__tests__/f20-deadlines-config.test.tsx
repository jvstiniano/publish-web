import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorialContextProvider } from '@/app/context/EditorialContext';
import { EditorialAdminPage } from '@/features/editorial/pages/EditorialAdminPage';
import { configureApiClient } from '@/shared/api/client';
import { sessionStore } from '@/shared/auth/sessionStore';
import { DEFAULT_SECTION_COLOR } from '@/shared/ui/theme/color';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import { isoToLocalDateTimeInput } from '@/shared/utils/dateTime';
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

function renderWithQueryClient(ui: ReactNode) {
  const testQueryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  const rendered = render(
    <MantineProvider theme={theme} cssVariablesResolver={resolver} defaultColorScheme="light">
      <Notifications />
      <QueryClientProvider client={testQueryClient}>
        <EditorialContextProvider>{ui}</EditorialContextProvider>
      </QueryClientProvider>
    </MantineProvider>,
  );

  return { ...rendered, queryClient: testQueryClient };
}

const sampleBrand = {
  id: 1,
  name: 'El País',
  code: 'ELPAIS',
  description: 'Edición nacional',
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
  name: 'Edición Impresa',
  channel_type: 'print',
  publish_system: 'internal',
  description: null,
  relative_deadline_mins: -120,
  sort_order: 1,
  config: {},
  created_at: '2026-11-14T10:00:00Z',
};

const currentIssue = {
  id: 101,
  brand_id: 1,
  channel_id: 10,
  name: 'Edición #10',
  code: 'ED-10',
  publication_date: '2026-11-15',
  deadline: '2026-11-14T22:00:00Z',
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

beforeAll(() => {
  configureApiClient(API_BASE);
  server.listen({ onUnhandledRequest: 'error' });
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
      HttpResponse.json({ items: [sampleBrand], total: 1, limit: 20, offset: 0 }),
    ),
    http.get(`${API_BASE}/brands/1/channels`, () => HttpResponse.json([sampleChannel])),
    http.get(`${API_BASE}/channels/10/issues`, () =>
      HttpResponse.json({ items: [currentIssue], total: 1, limit: 20, offset: 0 }),
    ),
    http.get(`${API_BASE}/channels/10/issues/current`, () =>
      HttpResponse.json({ previous: null, current: currentIssue, next: null }),
    ),
    http.get(`${API_BASE}/brands/1/sections`, () =>
      HttpResponse.json([
        {
          id: 501,
          brand_id: 1,
          issue_id: null,
          name: 'Política',
          code: 'POL',
          color: DEFAULT_SECTION_COLOR,
          description: null,
          expected_pages: 8,
          relative_deadline_mins: -60,
          sort_order: 1,
          created_at: '2026-11-14T10:00:00Z',
        },
      ]),
    ),
    http.get(`${API_BASE}/issues/101/sections`, () => HttpResponse.json([])),
  );
});

describe('F20 Deadline & Policy Configuration', () => {
  it('edits brand deadline policy fields, validates minimum 1, maps 422, and invalidates dependent queries', async () => {
    const patchBodies: Array<Record<string, unknown>> = [];
    let attempt = 0;

    server.use(
      http.patch(`${API_BASE}/brands/1`, async ({ request }) => {
        attempt += 1;
        const body = (await request.json()) as Record<string, unknown>;
        patchBodies.push(body);
        if (attempt === 1) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Unprocessable Content',
              status: 422,
              instance: '/brands/1',
              detail: 'Validation failed',
              errors: [
                {
                  loc: ['body', 'artwork_alert_lead_minutes'],
                  msg: 'Input should be greater than or equal to 1',
                  type: 'greater_than_equal',
                },
              ],
            },
            { status: 422 },
          );
        }
        return HttpResponse.json({ ...sampleBrand, ...body });
      }),
    );

    const { queryClient } = renderWithQueryClient(<EditorialAdminPage />);
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    await waitFor(() => {
      expect(screen.getAllByText('El País').length).toBeGreaterThan(0);
    });

    // Policy summary is shown in the brands table
    expect(screen.getByText(/60 min/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Editar El País' }));

    const softSwitch = await screen.findByLabelText(/Aviso preventivo de producción/i);
    const softLeadInput = screen.getByLabelText(/Antelación aviso preventivo/i);
    const artworkLeadInput = screen.getByLabelText(/Antelación alerta de arte/i);

    expect(softSwitch).not.toBeChecked();
    expect(softLeadInput).toHaveValue('120');
    expect(artworkLeadInput).toHaveValue('60');

    // Client-side validation rejects < 1
    fireEvent.change(softLeadInput, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(patchBodies).toHaveLength(0);
    });

    // Valid values trigger PATCH -> 422 maps to artwork_alert_lead_minutes -> retry succeeds
    fireEvent.click(softSwitch);
    fireEvent.change(softLeadInput, { target: { value: '90' } });
    fireEvent.change(artworkLeadInput, { target: { value: '45' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(screen.getByText('Input should be greater than or equal to 1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(patchBodies).toHaveLength(2);
    });

    expect(patchBodies[1]).toMatchObject({
      deadline_soft_enabled: true,
      deadline_soft_lead_minutes: 90,
      artwork_alert_lead_minutes: 45,
    });

    const invalidatedIds = invalidateSpy.mock.calls.map((call) => {
      const arg = call[0] as { predicate?: (q: { queryKey: Array<{ _id?: string }> }) => boolean };
      return ['listBrands', 'readBrand', 'listAssets', 'readAsset', 'listAnnotations', 'readFlatplanAlerts'].filter(
        (id) => arg?.predicate?.({ queryKey: [{ _id: id }] }),
      );
    }).flat();

    expect(invalidatedIds).toEqual(
      expect.arrayContaining([
        'listBrands',
        'readBrand',
        'listAssets',
        'readAsset',
        'listAnnotations',
        'readFlatplanAlerts',
      ]),
    );
  });

  it('edits issue deadline in local display TZ preserving offset, supports clearing to null, and invalidates dependents', async () => {
    const patchBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.patch(`${API_BASE}/issues/101`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        patchBodies.push(body);
        return HttpResponse.json({ ...currentIssue, ...body });
      }),
    );

    const { queryClient } = renderWithQueryClient(<EditorialAdminPage />);
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    await waitFor(() => {
      expect(screen.getAllByText('El País').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Ejemplares' }));

    await waitFor(() => {
      expect(screen.getAllByText('Edición #10').length).toBeGreaterThan(0);
    });

    // Issues table includes deadline header
    expect(screen.getByRole('columnheader', { name: /Fecha y hora de cierre/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Editar Edición #10' }));

    const deadlineInput = (await screen.findByLabelText(/Fecha y hora de cierre/i)) as HTMLInputElement;
    expect(deadlineInput.value).toBe(isoToLocalDateTimeInput(currentIssue.deadline));

    fireEvent.change(deadlineInput, { target: { value: '2026-11-15T18:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(patchBodies).toHaveLength(1);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(patchBodies[0].deadline).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00[+-]\d{2}:\d{2}$/);
    expect(new Date(String(patchBodies[0].deadline)).getTime()).toBe(
      new Date('2026-11-15T18:30').getTime(),
    );

    // Clear deadline -> sends null
    fireEvent.click(screen.getByRole('button', { name: 'Editar Edición #10' }));
    const clearButton = await screen.findByRole('button', { name: /Limpiar cierre/i });
    fireEvent.click(clearButton);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(patchBodies).toHaveLength(2);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(patchBodies[1].deadline).toBeNull();

    const invalidatedIds = invalidateSpy.mock.calls.map((call) => {
      const arg = call[0] as { predicate?: (q: { queryKey: Array<{ _id?: string }> }) => boolean };
      return [
        'listIssues',
        'readCurrentIssue',
        'readIssue',
        'listAssets',
        'readAsset',
        'listDeadlines',
        'listAnnotations',
        'readFlatplanAlerts',
      ].filter((id) => arg?.predicate?.({ queryKey: [{ _id: id }] }));
    }).flat();

    expect(invalidatedIds).toEqual(
      expect.arrayContaining([
        'listIssues',
        'readCurrentIssue',
        'readIssue',
        'listAssets',
        'readAsset',
        'listDeadlines',
        'listAnnotations',
        'readFlatplanAlerts',
      ]),
    );
  });

  it('displays and edits section relative_deadline_mins and invalidates deadlines and alerts', async () => {
    const patchBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.patch(`${API_BASE}/sections/501`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        patchBodies.push(body);
        return HttpResponse.json({
          id: 501,
          brand_id: 1,
          issue_id: null,
          name: 'Política',
          code: 'POL',
          color: DEFAULT_SECTION_COLOR,
          description: null,
          expected_pages: 8,
          relative_deadline_mins: Number(body.relative_deadline_mins),
          sort_order: 1,
          created_at: '2026-11-14T10:00:00Z',
        });
      }),
    );

    const { queryClient } = renderWithQueryClient(<EditorialAdminPage />);
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    await waitFor(() => {
      expect(screen.getAllByText('El País').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Secciones' }));

    await waitFor(() => {
      expect(screen.getByText('Política')).toBeInTheDocument();
    });

    const row = screen.getByText('Política').closest('tr');
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText('-60 min')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Editar Política' }));

    const offsetInput = await screen.findByLabelText(/Cierre relativo \(min\)/i);
    expect(offsetInput).toHaveValue('-60');

    fireEvent.change(offsetInput, { target: { value: '-90' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(patchBodies).toHaveLength(1);
    });
    expect(patchBodies[0].relative_deadline_mins).toBe(-90);

    const invalidatedIds = invalidateSpy.mock.calls.map((call) => {
      const arg = call[0] as { predicate?: (q: { queryKey: Array<{ _id?: string }> }) => boolean };
      return [
        'listBrandSections',
        'listIssueSections',
        'listDeadlines',
        'listAssets',
        'readAsset',
        'listAnnotations',
        'readFlatplanAlerts',
      ].filter((id) => arg?.predicate?.({ queryKey: [{ _id: id }] }));
    }).flat();

    expect(invalidatedIds).toEqual(
      expect.arrayContaining([
        'listBrandSections',
        'listIssueSections',
        'listDeadlines',
        'listAssets',
        'readAsset',
        'listAnnotations',
        'readFlatplanAlerts',
      ]),
    );
  });
});
