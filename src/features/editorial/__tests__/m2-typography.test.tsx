import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EditorialContextProvider } from '@/app/context/EditorialContext';
import { EditorialAdminPage } from '@/features/editorial/pages/EditorialAdminPage';
import { configureApiClient } from '@/shared/api/client';
import type {
  CatalogRead,
  ColorRead,
  FontRead,
  StyleRead,
} from '@/shared/api/generated';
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

function renderEditorialApp(ui: ReactNode) {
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

const sampleBrand = {
  id: 1,
  name: 'El País',
  code: 'ELPAIS',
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
    margin_top_mm: 15,
    margin_bottom_mm: 15,
    margin_inside_mm: 15,
    margin_outside_mm: 15,
    gutter_mm: 4,
    baseline_pt: 12,
    module_lines: 6,
    module_gap_lines: 1,
  },
  config: {},
  sort_order: 1,
  created_at: '2026-11-14T10:00:00Z',
};

const baseFont: FontRead = {
  id: 10,
  brand_id: 1,
  family: 'Newsreader',
  face: 'Regular',
  version: '1.0',
  file_format: 'otf',
  license_print: 'allowed',
  license_pdf_embedding: 'allowed',
  license_web: 'allowed',
  license_notes: null,
  file_size_bytes: 40960,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

const baseColor: ColorRead = {
  id: 20,
  brand_id: 1,
  name: 'Negro Texto',
  c: 0,
  m: 0,
  y: 0,
  k: 100,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

const baseStyle: StyleRead = {
  id: 30,
  brand_id: 1,
  role: 'body',
  variant: 'default',
  source_name: 'Cuerpo Base',
  font_id: 10,
  size_pt: 9.5,
  leading_pt: 11,
  tracking: 0,
  horizontal_scale: 100,
  alignment: 'justify',
  capitalization: 'normal',
  first_line_indent_pt: 9,
  left_indent_pt: 0,
  right_indent_pt: 0,
  space_before_pt: 0,
  space_after_pt: 0,
  hyphenation: true,
  orphans: 2,
  widows: 2,
  color_id: 20,
  next_style_id: null,
  bounds: { size_pt: { min: 9, max: 10 } },
  rules: [],
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

let catalogState: CatalogRead;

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
  catalogState = {
    brand_id: 1,
    fonts: [{ ...baseFont }],
    colors: [{ ...baseColor }],
    paragraph_styles: [{ ...baseStyle }],
  };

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
    http.get(`${API_BASE}/brands/1/channels`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/sections`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/typography`, () => HttpResponse.json(catalogState)),
  );
});

describe('M2 Brand Typography Catalog Admin', () => {
  it('displays fonts, CMYK colors, and paragraph styles from GET /brands/1/typography', async () => {
    renderEditorialApp(<EditorialAdminPage />);

    fireEvent.click(await screen.findByRole('tab', { name: /Tipografía/i }));

    expect(await screen.findByText('Newsreader')).toBeInTheDocument();
    expect(screen.getByText('40.0 KB')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Colores CMYK/i }));
    expect(await screen.findByText('Negro Texto')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Estilos de párrafo/i }));
    expect(await screen.findByText('Cuerpo Base')).toBeInTheDocument();
  });

  it('creates a font, uploads and deletes its file, and surfaces 409 when deleting a font in use', async () => {
    server.use(
      http.post(`${API_BASE}/brands/1/fonts`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        const created: FontRead = {
          ...baseFont,
          id: 11,
          family: String(body.family),
          face: String(body.face),
          version: null,
          file_format: String(body.file_format ?? 'ttf'),
          file_size_bytes: null,
        };
        catalogState = { ...catalogState, fonts: [...catalogState.fonts, created] };
        return HttpResponse.json(created, { status: 201 });
      }),
      http.put(`${API_BASE}/fonts/11/file`, () => {
        catalogState = {
          ...catalogState,
          fonts: catalogState.fonts.map((f) => (f.id === 11 ? { ...f, file_size_bytes: 2048 } : f)),
        };
        return HttpResponse.json(catalogState.fonts.find((f) => f.id === 11));
      }),
      http.delete(`${API_BASE}/fonts/11/file`, () => {
        catalogState = {
          ...catalogState,
          fonts: catalogState.fonts.map((f) => (f.id === 11 ? { ...f, file_size_bytes: null } : f)),
        };
        return HttpResponse.json(catalogState.fonts.find((f) => f.id === 11));
      }),
      http.delete(`${API_BASE}/fonts/10`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Conflict',
            status: 409,
            instance: '/fonts/10',
            detail: 'Font is in use by a paragraph style.',
          },
          { status: 409 },
        ),
      ),
    );

    renderEditorialApp(<EditorialAdminPage />);
    fireEvent.click(await screen.findByRole('tab', { name: /Tipografía/i }));
    expect(await screen.findByText('Newsreader')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Nueva fuente/i }));
    fireEvent.change(screen.getByLabelText(/Familia/i), { target: { value: 'Inter' } });
    fireEvent.change(screen.getByLabelText(/Estilo \/ variante/i), { target: { value: 'Bold' } });
    fireEvent.click(screen.getByRole('button', { name: /^Guardar$/i }));

    expect(await screen.findByText('Inter')).toBeInTheDocument();
    expect(screen.getByText('Sin archivo')).toBeInTheDocument();

    // Upload binary via hidden FileButton input
    const fileInputs = document.querySelectorAll('input[type="file"]');
    const interFileInput = fileInputs[fileInputs.length - 1] as HTMLInputElement;
    const fontFile = new File(['dummy-font-bytes'], 'Inter-Bold.otf', { type: 'font/otf' });
    fireEvent.change(interFileInput, { target: { files: [fontFile] } });

    expect(await screen.findByText('2.0 KB')).toBeInTheDocument();

    // Remove uploaded font file
    fireEvent.click(screen.getByRole('button', { name: /Quitar archivo Inter Bold/i }));
    await waitFor(() => {
      expect(screen.getByText('Sin archivo')).toBeInTheDocument();
    });

    // Attempt to delete Newsreader (id=10) -> surfaces 409
    fireEvent.click(screen.getByRole('button', { name: /Eliminar Newsreader Regular/i }));
    expect(
      await screen.findByText('No se pudo completar la operación por un conflicto con el estado actual.'),
    ).toBeInTheDocument();
  });

  it('creates and deletes a CMYK color', async () => {
    server.use(
      http.post(`${API_BASE}/brands/1/colors`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        const created: ColorRead = {
          id: 21,
          brand_id: 1,
          name: String(body.name),
          c: Number(body.c),
          m: Number(body.m),
          y: Number(body.y),
          k: Number(body.k),
          created_at: '2026-12-01T10:00:00Z',
          updated_at: '2026-12-01T10:00:00Z',
        };
        catalogState = { ...catalogState, colors: [...catalogState.colors, created] };
        return HttpResponse.json(created, { status: 201 });
      }),
      http.delete(`${API_BASE}/colors/21`, () => {
        catalogState = {
          ...catalogState,
          colors: catalogState.colors.filter((c) => c.id !== 21),
        };
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderEditorialApp(<EditorialAdminPage />);
    fireEvent.click(await screen.findByRole('tab', { name: /Tipografía/i }));
    fireEvent.click(await screen.findByRole('tab', { name: /Colores CMYK/i }));

    fireEvent.click(screen.getByRole('button', { name: /Nuevo color/i }));
    fireEvent.change(screen.getByLabelText(/Nombre del color/i), { target: { value: 'Rojo Marca' } });
    fireEvent.click(screen.getByRole('button', { name: /^Guardar$/i }));

    expect(await screen.findByText('Rojo Marca')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Eliminar Rojo Marca/i }));
    await waitFor(() => {
      expect(screen.queryByText('Rojo Marca')).not.toBeInTheDocument();
    });
  });

  it('creates a paragraph style with bounds and rule, and locks role when editing', async () => {
    const createdPayloads: Array<Record<string, unknown>> = [];
    const updatedPayloads: Array<Record<string, unknown>> = [];

    server.use(
      http.post(`${API_BASE}/brands/1/paragraph-styles`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        createdPayloads.push(body);
        const created: StyleRead = {
          ...baseStyle,
          id: 31,
          role: String(body.role),
          variant: String(body.variant),
          source_name: (body.source_name as string | null) ?? null,
          bounds: (body.bounds as Record<string, unknown>) ?? {},
          rules: (body.rules as Array<Record<string, unknown>>) ?? [],
        };
        catalogState = {
          ...catalogState,
          paragraph_styles: [...catalogState.paragraph_styles, created],
        };
        return HttpResponse.json(created, { status: 201 });
      }),
      http.patch(`${API_BASE}/paragraph-styles/30`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        updatedPayloads.push(body);
        const updated: StyleRead = { ...baseStyle, variant: String(body.variant ?? baseStyle.variant) };
        catalogState = {
          ...catalogState,
          paragraph_styles: catalogState.paragraph_styles.map((s) => (s.id === 30 ? updated : s)),
        };
        return HttpResponse.json(updated);
      }),
    );

    renderEditorialApp(<EditorialAdminPage />);
    fireEvent.click(await screen.findByRole('tab', { name: /Tipografía/i }));
    fireEvent.click(await screen.findByRole('tab', { name: /Estilos de párrafo/i }));

    // Create style with bounds and one first_words rule
    fireEvent.click(screen.getByRole('button', { name: /Nuevo estilo/i }));
    fireEvent.change(screen.getByLabelText(/Variante/i), { target: { value: 'apertura' } });
    fireEvent.change(screen.getByLabelText(/Cuerpo \(pt\) Mín\./i), { target: { value: '18' } });
    fireEvent.change(screen.getByLabelText(/Cuerpo \(pt\) Máx\./i), { target: { value: '24' } });
    fireEvent.click(screen.getByRole('button', { name: /Agregar regla/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Guardar$/i }));

    await waitFor(() => {
      expect(createdPayloads).toHaveLength(1);
    });
    expect(createdPayloads[0].bounds).toEqual({ size_pt: { min: 18, max: 24 } });
    expect(createdPayloads[0].rules).toEqual([
      { kind: 'first_words', count: 2, font_id: null, color_id: null, capitalization: 'all_caps' },
    ]);
    expect(await screen.findByText('apertura')).toBeInTheDocument();

    // Edit existing style: role select must be disabled and omitted from PATCH body
    fireEvent.click(screen.getByRole('button', { name: /Editar body default/i }));
    const roleInput = screen.getByRole('combobox', { name: /Rol editorial/i });
    expect(roleInput).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Variante/i), { target: { value: 'principal' } });
    fireEvent.click(screen.getByRole('button', { name: /^Guardar$/i }));

    await waitFor(() => {
      expect(updatedPayloads).toHaveLength(1);
    });
    expect(updatedPayloads[0]).not.toHaveProperty('role');
    expect(updatedPayloads[0].variant).toBe('principal');
  });

  it('imports an IDML draft JSON and renders the import report', async () => {
    server.use(
      http.post(`${API_BASE}/brands/1/typography/import`, () =>
        HttpResponse.json({
          fonts_created: 2,
          colors_created: 1,
          styles_created: 4,
          styles_updated: 1,
          skipped: ['Estilo Decorativo'],
        }),
      ),
    );

    renderEditorialApp(<EditorialAdminPage />);
    fireEvent.click(await screen.findByRole('tab', { name: /Tipografía/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Importar borrador IDML/i }));

    const draftInput = await screen.findByLabelText(/JSON del borrador/i);
    fireEvent.change(draftInput, {
      target: {
        value: JSON.stringify({
          source: 'republica.idml',
          fonts: [],
          colors: [],
          paragraph_styles: [],
        }),
      },
    });

    fireEvent.click(screen.getByRole('button', { name: /Importar catálogo/i }));

    expect(
      await screen.findByText(
        /Fuentes creadas: 2 · Colores creados: 1 · Estilos creados: 4 · Estilos actualizados: 1/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Estilos omitidos sin rol: Estilo Decorativo/i)).toBeInTheDocument();
  });
});
