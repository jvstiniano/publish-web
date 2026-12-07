import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EditorialContextProvider } from '@/app/context/EditorialContext';
import { BrandsPanel } from '@/features/editorial/components/BrandsPanel';
import { configureApiClient } from '@/shared/api/client';
import type { BrandRead, ColorRead } from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import '@/shared/i18n';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

function makeAdminJwt(): string {
  const now = Math.floor(Date.now() / 1000);
  const h = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const p = btoa(
    JSON.stringify({ sub: '1', username: 'admin', adm: true, grp: [1], iat: now, exp: now + 900 }),
  );
  return `${h}.${p}.sig`;
}

function renderWithProviders(ui: ReactNode) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MantineProvider theme={theme} cssVariablesResolver={resolver} defaultColorScheme="light">
      <Notifications />
      <QueryClientProvider client={qc}>
        <EditorialContextProvider>{ui}</EditorialContextProvider>
      </QueryClientProvider>
    </MantineProvider>,
  );
}

const sampleBrand: BrandRead = {
  id: 1,
  name: 'La República',
  code: 'REPUBLICA',
  description: 'Edición nacional',
  email_notifications: true,
  deadline_soft_enabled: false,
  deadline_soft_lead_minutes: 120,
  artwork_alert_lead_minutes: 60,
  reading_order_reversed: false,
  auto_purge_trash_days: 30,
  grid_config: {
    columns: 6,
    modules_per_col: 12,
    page_width_mm: 280,
    page_height_mm: 410,
  },
  config: {},
  folio_config: null,
  sort_order: 1,
  created_at: '2026-11-14T10:00:00Z',
};

const sampleColors: ColorRead[] = [
  {
    id: 12,
    brand_id: 1,
    name: 'Rojo País',
    c: 0,
    m: 95,
    y: 90,
    k: 0,
    created_at: '2026-11-14T10:00:00Z',
    updated_at: '2026-11-14T10:00:00Z',
  },
];

beforeAll(() => {
  server.listen();
  configureApiClient(API_BASE);
});

afterEach(() => {
  server.resetHandlers();
  sessionStore.clearSession();
});

afterAll(() => server.close());

beforeEach(() => {
  sessionStore.setTokens({
    access_token: makeAdminJwt(),
    refresh_token: 'refresh-tok',
    token_type: 'bearer',
    expires_in: 900,
  });
});

describe('Fase 3.1 — Folio editorial por marca (BrandsPanel + BrandFolioEditor)', () => {
  it('configures folio_config with slots, static_text, rule_below color, and submits PATCH /brands/{id}', async () => {
    const patchBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.get(`${API_BASE}/brands`, () =>
        HttpResponse.json({ items: [sampleBrand], total: 1, limit: 20, offset: 0 }),
      ),
      http.get(`${API_BASE}/brands/1/colors`, () => HttpResponse.json(sampleColors)),
      http.patch(`${API_BASE}/brands/1`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        patchBodies.push(body);
        return HttpResponse.json({ ...sampleBrand, folio_config: body.folio_config ?? null });
      }),
    );

    renderWithProviders(<BrandsPanel selectedBrandId={1} onSelectBrand={() => {}} />);

    const editBtn = await screen.findByRole('button', { name: /Editar La República/i });
    fireEvent.click(editBtn);

    const toggle = await screen.findByTestId('brand-folio-enable-custom');
    fireEvent.click(toggle);

    const centerSlot = screen.getByTestId('folio-slot-odd-center');
    fireEvent.click(within(centerSlot).getByTestId('folio-add-static_text'));

    const staticInput = within(centerSlot).getByTestId('folio-token-static-input');
    fireEvent.change(staticInput, { target: { value: 'www.larepublica.pe' } });

    const ruleColorSelect = screen.getByTestId('folio-rule-color-select');
    fireEvent.click(ruleColorSelect);
    fireEvent.click(await screen.findByText('Rojo País'));

    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(patchBodies).toHaveLength(1);
    });

    const folio = patchBodies[0].folio_config as Record<string, unknown>;
    expect(folio).toBeTruthy();
    expect(folio.even).toBe('mirror');
    expect((folio.rule_below as Record<string, unknown>).color_id).toBe(12);
    const odd = folio.odd as Record<string, unknown[]>;
    expect(odd.center).toEqual([{ type: 'static_text', value: 'www.larepublica.pe' }]);
  });
});
