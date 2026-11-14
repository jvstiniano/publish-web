import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuditLogsPage } from '@/features/audit/pages/AuditLogsPage';
import { configureApiClient } from '@/shared/api/client';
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

function renderAuditApp(ui: ReactNode) {
  const testQueryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
    <MantineProvider theme={theme} cssVariablesResolver={resolver} defaultColorScheme="light">
      <QueryClientProvider client={testQueryClient}>{ui}</QueryClientProvider>
    </MantineProvider>,
  );
}

const sampleLogs = [
  {
    id: 901,
    user_id: 5,
    username: 'marta',
    service_action: 'asset.update',
    client_ip: '10.12.0.14',
    asset_id: 42,
    asset_type: 'article',
    brand_id: 1,
    issue_id: 101,
    section_id: 501,
    state_id: 3,
    major_version: 2,
    minor_version: 1,
    details: { field: 'headline' },
    created_at: '2026-11-14T15:30:00Z',
  },
  {
    id: 900,
    user_id: 1,
    username: 'admin',
    service_action: 'issue.mark_current',
    client_ip: '10.12.0.2',
    asset_id: null,
    asset_type: null,
    brand_id: 1,
    issue_id: 101,
    section_id: null,
    state_id: null,
    major_version: null,
    minor_version: null,
    details: {},
    created_at: '2026-11-14T14:00:00Z',
  },
];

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
});

describe('F04 Audit Log Viewer', () => {
  it('renders chronological audit logs with monospace metadata, filters, reset, and pagination', async () => {
    const capturedUrls: URL[] = [];

    server.use(
      http.get(`${API_BASE}/audit-logs`, ({ request }) => {
        const url = new URL(request.url);
        capturedUrls.push(url);
        const offset = Number(url.searchParams.get('offset') ?? '0');

        if (offset === 50) {
          return HttpResponse.json({
            items: [
              {
                ...sampleLogs[1],
                id: 850,
                service_action: 'brand.create',
                created_at: '2026-11-13T09:10:00Z',
              },
            ],
            total: 55,
            limit: 50,
            offset: 50,
          });
        }

        if (url.searchParams.get('asset_id') === '42') {
          return HttpResponse.json({
            items: [sampleLogs[0]],
            total: 1,
            limit: 50,
            offset: 0,
          });
        }

        return HttpResponse.json({
          items: sampleLogs,
          total: 55,
          limit: 50,
          offset: 0,
        });
      }),
    );

    renderAuditApp(<AuditLogsPage />);

    await waitFor(() => {
      expect(screen.getByText('asset.update')).toBeInTheDocument();
      expect(screen.getByText('10.12.0.14')).toBeInTheDocument();
      expect(screen.getByText('2026-11-14T15:30:00Z')).toBeInTheDocument();
    });

    // Advance pagination to offset=50
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => {
      expect(screen.getByText('brand.create')).toBeInTheDocument();
    });
    expect(capturedUrls.at(-1)?.searchParams.get('offset')).toBe('50');
    expect(capturedUrls.at(-1)?.searchParams.get('limit')).toBe('50');

    // Apply filters and ensure offset resets to 0 and YYYY-MM-DD converts to ISO date-time
    fireEvent.change(screen.getByLabelText('ID de activo'), { target: { value: '42' } });
    fireEvent.change(screen.getByLabelText('ID de usuario'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-11-10' } });
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-11-14' } });
    fireEvent.click(screen.getByRole('button', { name: 'Filtrar' }));

    await waitFor(() => {
      const last = capturedUrls.at(-1);
      expect(last?.searchParams.get('asset_id')).toBe('42');
      expect(last?.searchParams.get('user_id')).toBe('5');
      expect(last?.searchParams.get('from')).toBe('2026-11-10T00:00:00Z');
      expect(last?.searchParams.get('to')).toBe('2026-11-14T23:59:59Z');
      expect(last?.searchParams.get('offset')).toBe('0');
    });

    // Clear filters resets query params
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar' }));
    await waitFor(() => {
      const last = capturedUrls.at(-1);
      expect(last?.searchParams.get('asset_id')).toBeNull();
      expect(last?.searchParams.get('user_id')).toBeNull();
      expect(last?.searchParams.get('from')).toBeNull();
      expect(last?.searchParams.get('to')).toBeNull();
    });
    expect(screen.getByText('issue.mark_current')).toBeInTheDocument();
  });
});
