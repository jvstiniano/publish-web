import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EditorialContextProvider } from '@/app/context/EditorialContext';
import { LayoutTemplatesPanel } from '@/features/flatplan/components/LayoutTemplatesPanel';
import { PagePlacementsPanel } from '@/features/flatplan/components/PagePlacementsPanel';
import { configureApiClient } from '@/shared/api/client';
import type { LayoutTemplateRead, PageRead, PlacementRead } from '@/shared/api/generated';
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

function renderApp(ui: ReactNode) {
  const testQueryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <MantineProvider theme={theme} cssVariablesResolver={resolver} defaultColorScheme="light" env="test">
      <Notifications />
      <QueryClientProvider client={testQueryClient}>
        <EditorialContextProvider>{ui}</EditorialContextProvider>
      </QueryClientProvider>
    </MantineProvider>,
  );
}

const samplePage: PageRead = {
  id: 1001,
  issue_id: 101,
  section_id: 501,
  template_id: null,
  layout_asset_id: null,
  state_id: 31,
  page_order: 1,
  page_number: '1',
  is_spread_with_next: false,
  is_color: true,
  layout_engine: 'web_canvas',
  width: 280,
  height: 410,
  web_canvas_state: {},
  preview_storage_key: null,
  output_pdf_storage_key: null,
  metadata: {},
  updated_at: '2026-12-01T10:00:00Z',
};

const basePlacement: PlacementRead = {
  id: 501,
  issue_page_id: 1001,
  layout_asset_id: null,
  placed_asset_id: 201,
  ad_booking_id: null,
  placement_type: 'article_frame',
  element_guid: 'el-501',
  element_name: 'Titular',
  frame_id: 'f-501',
  frame_order: 1,
  layer_name: null,
  width: 120,
  height: 50,
  pos_left: 15,
  pos_top: 20,
  columns_count: 2,
  char_capacity: 400,
  overset_height: 0,
  overset_chars: 0,
  overset_lines: 0,
  content_dx: 0,
  content_dy: 0,
  scale_x: 1,
  scale_y: 1,
  gutter_mm: 4,
  article_field: 'headline',
  pinned_major_version: null,
  pinned_minor_version: null,
  style_role: 'headline',
  style_variant: 'default',
  style_overrides: {},
  geometry_snapshot: {},
  updated_at: '2026-12-01T10:00:00Z',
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
  sessionStore.setTokens({
    access_token: createAdminJwt(),
    refresh_token: 'refresh-admin',
    token_type: 'bearer',
    expires_in: 900,
  });

  server.use(
    http.get(`${API_BASE}/brands/1/sections`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
      HttpResponse.json({
        user_id: 1,
        brand_id: 1,
        issue_id: 101,
        section_id: 501,
        state_id: 31,
        permissions: ['listed', 'read', 'edit_geometry'],
      }),
    ),
    http.get(`${API_BASE}/assets`, () =>
      HttpResponse.json({
        items: [
          {
            id: 201,
            public_uid: 'ART-201',
            brand_id: 1,
            issue_id: 101,
            section_id: 501,
            state_id: 31,
            asset_type: 'article',
            name: 'Nota Principal',
            slugline: 'nota-principal',
            major_version: 1,
            minor_version: 2,
            placed_page_range: null,
            word_count: 100,
            char_count: 500,
            line_count: 10,
            deadline: null,
            deadline_soft: null,
            is_closed: false,
            created_by: 1,
            updated_by: 1,
            created_at: '2026-12-01T10:00:00Z',
            updated_at: '2026-12-01T10:00:00Z',
          },
        ],
        total: 1,
        limit: 100,
        offset: 0,
      }),
    ),
    http.get(`${API_BASE}/issues/101/ad-bookings`, () =>
      HttpResponse.json({ items: [], total: 0, limit: 100, offset: 0 }),
    ),
  );
});

describe('M3 Modular Templates & Placement Composition', () => {
  it('creates a modular template with web_schema v1 text and image slots without chains', async () => {
    let templates: Array<LayoutTemplateRead> = [];
    const createdBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.get(`${API_BASE}/brands/1/layout-templates`, () =>
        HttpResponse.json({ items: templates, total: templates.length, limit: 20, offset: 0 }),
      ),
      http.post(`${API_BASE}/brands/1/layout-templates`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        createdBodies.push(body);
        const created: LayoutTemplateRead = {
          id: 901,
          brand_id: 1,
          section_id: null,
          name: String(body.name),
          template_type: String(body.template_type ?? 'full_page'),
          engine_type: String(body.engine_type ?? 'web_canvas'),
          columns_span: Number(body.columns_span ?? 5),
          modules_span: Number(body.modules_span ?? 6),
          web_schema: (body.web_schema as Record<string, unknown>) ?? {},
          native_storage_key: null,
          preview_storage_key: null,
          is_active: true,
          created_at: '2026-12-01T10:00:00Z',
        };
        templates = [created];
        return HttpResponse.json(created, { status: 201 });
      }),
    );

    renderApp(<LayoutTemplatesPanel brandId={1} />);

    fireEvent.click(await screen.findByRole('button', { name: /Nueva plantilla/i }));
    const drawer = await screen.findByRole('dialog');

    fireEvent.change(within(drawer).getByLabelText(/Nombre/i), {
      target: { value: 'Portada Modular' },
    });

    // Enable web_schema v1 and add 1 text slot + 1 image slot
    fireEvent.click(within(drawer).getByLabelText(/Esquema modular web v1/i));
    fireEvent.click(within(drawer).getByRole('button', { name: /Agregar hueco/i }));
    fireEvent.click(within(drawer).getByRole('button', { name: /Agregar hueco/i }));

    const fieldSelects = within(drawer).getAllByRole('combobox', { name: /Campo del artículo/i });
    fireEvent.click(fieldSelects[0]);
    fireEvent.click(await screen.findByRole('option', { name: 'headline' }));

    const roleSelects = within(drawer).getAllByRole('combobox', { name: /Rol de estilo/i });
    fireEvent.click(roleSelects[0]);
    fireEvent.click(await screen.findByRole('option', { name: 'headline' }));

    // Change second slot kind to image
    const kindSelects = within(drawer).getAllByRole('combobox', { name: /Tipo de hueco/i });
    fireEvent.click(kindSelects[1]);
    fireEvent.click(await screen.findByRole('option', { name: 'Imagen' }));

    fireEvent.click(within(drawer).getByRole('button', { name: /^Guardar$/i }));

    await waitFor(() => {
      expect(createdBodies).toHaveLength(1);
    });

    const schema = createdBodies[0].web_schema as Record<string, unknown>;
    expect(schema.schema_version).toBe(1);
    expect(schema).not.toHaveProperty('chains');
    expect(schema.slots).toEqual([
      {
        id: 'slot-1',
        kind: 'text',
        left: 15,
        top: 15,
        width: 100,
        height: 80,
        z: 1,
        columns_count: 1,
        article_field: 'headline',
        style_role: 'headline',
      },
      {
        id: 'slot-2',
        kind: 'image',
        left: 15,
        top: 15,
        width: 100,
        height: 80,
        z: 2,
        columns_count: 1,
      },
    ]);

    expect(await screen.findByText('2 huecos')).toBeInTheDocument();
  });

  it('creates and updates article_frame placement with M3 composition fields and enforces pinned version pair', async () => {
    let placements: Array<PlacementRead> = [{ ...basePlacement }];
    const createdBodies: Array<Record<string, unknown>> = [];
    const patchedBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.get(`${API_BASE}/issue-pages/1001/placements`, () => HttpResponse.json(placements)),
      http.post(`${API_BASE}/issue-pages/1001/placements`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        createdBodies.push(body);
        const created: PlacementRead = {
          ...basePlacement,
          id: 502,
          gutter_mm: (body.gutter_mm as number | null) ?? null,
          article_field: (body.article_field as string | null) ?? null,
          style_role: (body.style_role as string | null) ?? null,
          style_variant: (body.style_variant as string | null) ?? null,
          pinned_major_version: (body.pinned_major_version as number | null) ?? null,
          pinned_minor_version: (body.pinned_minor_version as number | null) ?? null,
          style_overrides: (body.style_overrides as Record<string, unknown>) ?? {},
        };
        placements = [...placements, created];
        return HttpResponse.json(created, { status: 201 });
      }),
      http.patch(`${API_BASE}/placements/501`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        patchedBodies.push(body);
        const updated: PlacementRead = {
          ...basePlacement,
          ...(body as Partial<PlacementRead>),
        };
        placements = placements.map((p) => (p.id === 501 ? updated : p));
        return HttpResponse.json(updated);
      }),
    );

    renderApp(
      <PagePlacementsPanel
        issueId={101}
        brandId={1}
        page={samplePage}
        allPages={[samplePage]}
      />,
    );

    expect(await screen.findByTestId('placement-box-501')).toBeInTheDocument();

    // Validate pinned version pair rule on create: major without minor must block submit
    const createMajorInput = screen.getByLabelText(/Versión fija mayor/i);
    fireEvent.change(createMajorInput, { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: /Agregar caja/i }));

    expect(
      await screen.findByText(/Fija versión mayor y menor juntas, o deja ambas vacías\./i),
    ).toBeInTheDocument();
    expect(createdBodies).toHaveLength(0);

    // Complete minor version + M3 composition fields and submit
    fireEvent.change(screen.getByLabelText(/Versión fija menor/i), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText(/Medianil \(mm\)/i), { target: { value: '5' } });

    fireEvent.click(screen.getByRole('combobox', { name: /Campo del artículo/i }));
    fireEvent.click(await screen.findByRole('option', { name: 'body' }));

    fireEvent.click(screen.getByRole('combobox', { name: /Rol de estilo/i }));
    fireEvent.click(await screen.findByRole('option', { name: 'body' }));

    fireEvent.change(screen.getByLabelText(/Variante de estilo/i), {
      target: { value: 'apertura' },
    });
    fireEvent.change(screen.getByLabelText(/Cuerpo \(pt\)/i), { target: { value: '10.5' } });

    fireEvent.click(screen.getByRole('button', { name: /Agregar caja/i }));

    await waitFor(() => {
      expect(createdBodies).toHaveLength(1);
    });
    expect(createdBodies[0]).toMatchObject({
      placement_type: 'article_frame',
      gutter_mm: 5,
      article_field: 'body',
      style_role: 'body',
      style_variant: 'apertura',
      pinned_major_version: 1,
      pinned_minor_version: 2,
      style_overrides: { size_pt: 10.5 },
    });

    // Select placement #501 and update style_overrides via edit form
    fireEvent.click(screen.getByTestId('placement-box-501'));
    const saveButton = await screen.findByRole('button', { name: /Actualizar caja/i });
    const editFormEl = saveButton.closest('form')!;

    fireEvent.change(within(editFormEl).getByLabelText(/Cuerpo \(pt\)/i), {
      target: { value: '28' },
    });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(patchedBodies).toHaveLength(1);
    });
    expect(patchedBodies[0]).toMatchObject({
      article_field: 'headline',
      style_role: 'headline',
      style_variant: 'default',
      style_overrides: { size_pt: 28 },
    });
  });
});
