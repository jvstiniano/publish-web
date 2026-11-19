import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EditorialContextProvider } from '@/app/context/EditorialContext';
import { TrashPage } from '@/features/trash/pages/TrashPage';
import { configureApiClient } from '@/shared/api/client';
import type { TrashItem } from '@/shared/api/generated';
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
      username: 'editor',
      adm: options.adm ?? false,
      grp: options.grp ?? [2],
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

const autoPurgeItem: TrashItem = {
  id: 101,
  name: 'Borrador temporal',
  asset_type: 'article',
  brand_id: 1,
  issue_id: 101,
  section_id: 21,
  deleted_at: '2026-11-18T08:00:00Z',
  deleted_by: 2,
  purge_after: '2026-12-18T08:00:00Z',
  has_permanent_version: false,
};

const permanentItem: TrashItem = {
  id: 102,
  name: 'Crónica publicada',
  asset_type: 'article',
  brand_id: 1,
  issue_id: 101,
  section_id: 21,
  deleted_at: '2026-11-17T08:00:00Z',
  deleted_by: 3,
  purge_after: null,
  has_permanent_version: true,
};

const manualOnlyItem: TrashItem = {
  id: 103,
  name: 'Foto archivo',
  asset_type: 'image',
  brand_id: 1,
  issue_id: 101,
  section_id: 21,
  deleted_at: '2026-11-16T08:00:00Z',
  deleted_by: 2,
  purge_after: null,
  has_permanent_version: false,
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
  server.use(
    http.get(`${API_BASE}/brands`, () =>
      HttpResponse.json({ items: [sampleBrand], total: 1, limit: 100, offset: 0 }),
    ),
    http.get(`${API_BASE}/brands/1/channels`, () => HttpResponse.json([sampleChannel])),
    http.get(`${API_BASE}/channels/10/issues`, () =>
      HttpResponse.json({ items: [sampleIssue], total: 1, limit: 50, offset: 0 }),
    ),
  );
});

describe('F15 Trash Workspace & Permanent Purge', () => {
  it('displays retention badges, disables purge for non-admin, and restores asset with delete permission', async () => {
    sessionStore.setTokens({
      access_token: createJwt({ sub: '2', adm: false, grp: [2] }),
      refresh_token: 'refresh-editor',
      token_type: 'bearer',
      expires_in: 900,
    });

    let items: Array<TrashItem> = [autoPurgeItem, permanentItem, manualOnlyItem];

    server.use(
      http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({
          user_id: 2,
          brand_id: 1,
          issue_id: 101,
          section_id: 21,
          state_id: null,
          permissions: ['listed', 'read', 'delete'],
        }),
      ),
      http.get(`${API_BASE}/trash`, () =>
        HttpResponse.json({ items, total: items.length, limit: 50, offset: 0 }),
      ),
      http.post(`${API_BASE}/trash/101/restore`, () => {
        items = items.filter((item) => item.id !== 101);
        return HttpResponse.json({ id: 101, name: 'Borrador temporal' });
      }),
    );

    renderApp(<TrashPage />);

    expect(await screen.findByText('Borrador temporal')).toBeInTheDocument();
    expect(screen.getByText(/Se purga el/i)).toBeInTheDocument();
    expect(screen.getByText(/Versión permanente \(sin purga automática\)/i)).toBeInTheDocument();
    expect(screen.getByText('Sin purga automática')).toBeInTheDocument();

    const row101 = screen.getByTestId('trash-item-101');
    // Non-admin editor cannot purge permanently even with delete permission
    expect(within(row101).getByRole('button', { name: /Purgar definitivamente/i })).toBeDisabled();

    const restoreBtn = within(row101).getByRole('button', { name: /Restaurar/i });
    await waitFor(() => {
      expect(restoreBtn).not.toBeDisabled();
    });
    fireEvent.click(restoreBtn);

    await waitFor(() => {
      expect(screen.queryByTestId('trash-item-101')).not.toBeInTheDocument();
    });
  });

  it('requires confirmation modal for permanent purge by brand admin and handles 409 conflict', async () => {
    sessionStore.setTokens({
      access_token: createJwt({ sub: '1', adm: false, grp: [9] }),
      refresh_token: 'refresh-brand-admin',
      token_type: 'bearer',
      expires_in: 900,
    });

    let items: Array<TrashItem> = [permanentItem];
    let purgeAttempt = 0;

    server.use(
      http.get(`${API_BASE}/brands/1/admins`, () =>
        HttpResponse.json([{ brand_id: 1, group_id: 9, created_at: '2026-11-18T08:00:00Z' }]),
      ),
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({
          user_id: 1,
          brand_id: 1,
          issue_id: 101,
          section_id: 21,
          state_id: null,
          permissions: ['listed', 'read', 'delete'],
        }),
      ),
      http.get(`${API_BASE}/trash`, () =>
        HttpResponse.json({ items, total: items.length, limit: 50, offset: 0 }),
      ),
      http.delete(`${API_BASE}/trash/102`, () => {
        purgeAttempt += 1;
        if (purgeAttempt === 1) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Conflict',
              status: 409,
              instance: '/trash/102',
              detail: 'The request conflicts with existing data.',
            },
            { status: 409 },
          );
        }
        items = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderApp(<TrashPage />);

    const row102 = await screen.findByTestId('trash-item-102');
    await waitFor(() => {
      expect(
        within(row102).getByRole('button', { name: /Purgar definitivamente/i }),
      ).not.toBeDisabled();
    });
    fireEvent.click(
      within(screen.getByTestId('trash-item-102')).getByRole('button', {
        name: /Purgar definitivamente/i,
      }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Esta acción no se puede deshacer/i)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Purgar definitivamente/i }));

    await waitFor(() => {
      expect(
        screen.getByText('No se pudo completar la operación por un conflicto con el estado actual.'),
      ).toBeInTheDocument();
    });

    // Retry purge via confirmation modal
    fireEvent.click(within(screen.getByTestId('trash-item-102')).getByRole('button', { name: /Purgar definitivamente/i }));
    const retryDialog = await screen.findByRole('dialog');
    fireEvent.click(within(retryDialog).getByRole('button', { name: /Purgar definitivamente/i }));

    await waitFor(() => {
      expect(screen.queryByTestId('trash-item-102')).not.toBeInTheDocument();
    });
  });

  it('disables restore button when delete permission is missing', async () => {
    sessionStore.setTokens({
      access_token: createJwt({ sub: '2', adm: false, grp: [2] }),
      refresh_token: 'refresh-reader',
      token_type: 'bearer',
      expires_in: 900,
    });

    server.use(
      http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({
          user_id: 2,
          brand_id: 1,
          issue_id: 101,
          section_id: 21,
          state_id: null,
          permissions: ['listed', 'read'],
        }),
      ),
      http.get(`${API_BASE}/trash`, () =>
        HttpResponse.json({ items: [autoPurgeItem], total: 1, limit: 50, offset: 0 }),
      ),
    );

    renderApp(<TrashPage />);

    const row101 = await screen.findByTestId('trash-item-101');
    expect(within(row101).getByRole('button', { name: /Restaurar/i })).toBeDisabled();
    expect(within(row101).getByRole('button', { name: /Purgar definitivamente/i })).toBeDisabled();
  });
});
