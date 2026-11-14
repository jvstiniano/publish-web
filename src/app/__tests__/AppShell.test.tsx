import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MantineProvider } from '@mantine/core';
import { render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { configureApiClient } from '@/shared/api/client';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import { HealthStatusBadge } from '@/app/shell/HealthStatusBadge';
import '@/shared/i18n';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

describe('HealthStatusBadge in application shell', () => {
  beforeAll(() => {
    server.listen({ onUnhandledFrame: 'error' });
  });

  afterAll(() => {
    server.close();
  });

  beforeEach(() => {
    configureApiClient(API_BASE);
  });

  afterEach(() => {
    server.resetHandlers();
  });

  function renderWithProviders() {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
    return render(
      <QueryClientProvider client={queryClient}>
        <MantineProvider theme={theme} cssVariablesResolver={resolver} defaultColorScheme="light">
          <HealthStatusBadge />
        </MantineProvider>
      </QueryClientProvider>,
    );
  }

  it('displays online indicator when GET /health returns ok', async () => {
    server.use(
      http.get(`${API_BASE}/health`, () => HttpResponse.json({ status: 'ok' })),
    );

    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('API conectada')).toBeInTheDocument();
    });
  });

  it('displays offline indicator when GET /health fails', async () => {
    server.use(
      http.get(`${API_BASE}/health`, () =>
        HttpResponse.json({ status: 'error' }, { status: 503 }),
      ),
    );

    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('API sin respuesta')).toBeInTheDocument();
    });
  });
});
