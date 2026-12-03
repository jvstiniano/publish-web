import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PageArtifactsSection } from '@/features/flatplan/components/PageArtifactsSection';
import { PageLayoutCatalogSection } from '@/features/flatplan/components/PageLayoutCatalogSection';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import type { PageContent, PageRead, RenditionRead } from '@/shared/api/generated';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { sessionStore } from '@/shared/auth/sessionStore';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import '@/shared/i18n';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

function createEditorJwt(): string {
  const now = Math.floor(Date.now() / 1000);
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({
      sub: '2',
      username: 'designer',
      adm: false,
      grp: [2],
      iat: now,
      exp: now + 900,
    }),
  );
  return `${header}.${payload}.sig`;
}

function renderWithQueryClient(ui: ReactNode, existingClient?: QueryClient) {
  const queryClient =
    existingClient ??
    new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

  const view = render(
    <MantineProvider
      theme={theme}
      cssVariablesResolver={resolver}
      defaultColorScheme="light"
      env="test"
    >
      <Notifications />
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </MantineProvider>,
  );

  return { ...view, queryClient };
}

const samplePage: PageRead = {
  id: 10,
  issue_id: 101,
  section_id: 21,
  template_id: null,
  layout_asset_id: null,
  state_id: 31,
  page_number: '3',
  page_order: 3,
  is_spread_with_next: false,
  layout_engine: 'indesign',
  width: 280,
  height: 390,
  is_color: true,
  web_canvas_state: {},
  preview_storage_key: null,
  output_pdf_storage_key: null,
  metadata: {},
  updated_at: '2026-11-23T10:00:00Z',
};

beforeAll(() => {
  configureApiClient(API_BASE);
  server.listen();
});

afterEach(() => {
  server.resetHandlers();
  sessionStore.clearSession();
  resetApiClientForTests();
  vi.restoreAllMocks();
});

afterAll(() => {
  server.close();
});

beforeEach(() => {
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:mock-object-url');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  sessionStore.setTokens({
    access_token: createEditorJwt(),
    refresh_token: 'refresh-1',
    token_type: 'bearer',
    expires_in: 900,
  });
});

describe('F24 PageLayoutCatalogSection & PageArtifactsSection', () => {
  it('paginates dossiers, renders approved ads with F16 renditions, and removes ads whose artwork changes', async () => {
    let adStillApproved = true;
    const contentRequests: Array<{ limit: string | null; offset: string | null }> = [];
    let authHeaderSeen = '';

    const page0Dossiers = Array.from({ length: 20 }, (_, idx) => ({
      id: idx + 1,
      name: `Dossier ${idx + 1}`,
      slugline: `slug-${idx + 1}`,
    }));
    const page1Dossiers = [
      { id: 21, name: 'Dossier 21', slugline: 'slug-21' },
      { id: 22, name: 'Dossier 22', slugline: 'slug-22' },
    ];

    const adRenditions: Array<RenditionRead> = [
      {
        id: 501,
        asset_id: 900,
        major_version: 2,
        minor_version: 1,
        rendition_type: 'thumb',
        file_format: 'image/jpeg',
        file_size_bytes: 1400,
        width: 256,
        height: 180,
        dpi: 72,
        created_at: '2026-11-23T09:00:00Z',
      },
      {
        id: 502,
        asset_id: 900,
        major_version: 2,
        minor_version: 1,
        rendition_type: 'native',
        file_format: 'image/png',
        file_size_bytes: 42000,
        width: 1200,
        height: 800,
        dpi: 300,
        created_at: '2026-11-23T09:00:00Z',
      },
    ];

    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['listed', 'read', 'edit_geometry'] }),
      ),
      http.get(`${API_BASE}/issue-pages/10/layout/content`, ({ request }) => {
        const url = new URL(request.url);
        const limit = url.searchParams.get('limit');
        const offset = url.searchParams.get('offset');
        contentRequests.push({ limit, offset });

        const offsetNum = Number(offset ?? '0');
        const body: PageContent = {
          page_id: 10,
          dossiers: {
            items: offsetNum === 0 ? page0Dossiers : page1Dossiers,
            total: 22,
            limit: 20,
            offset: offsetNum,
          },
          approved_ads: adStillApproved
            ? [
                {
                  booking_id: 77,
                  artwork_asset_id: 900,
                  major_version: 2,
                  minor_version: 1,
                  file_format: 'image/png',
                  grid_col_start: 1,
                  grid_row_start: 4,
                  columns_width: 3,
                  modules_height: 2,
                  pos_left: 15,
                  pos_top: 120,
                  width_mm: 120,
                  height_mm: 60,
                },
              ]
            : [],
        };
        return HttpResponse.json(body);
      }),
      http.get(`${API_BASE}/assets/900/renditions`, ({ request }) => {
        const url = new URL(request.url);
        expect(url.searchParams.get('major')).toBe('2');
        expect(url.searchParams.get('minor')).toBe('1');
        return HttpResponse.json(adRenditions);
      }),
      http.get(`${API_BASE}/assets/900/renditions/501/content`, ({ request }) => {
        authHeaderSeen = request.headers.get('authorization') ?? '';
        return new HttpResponse(new Uint8Array([255, 216, 255]), {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg' },
        });
      }),
    );

    const onQuickAddAd = vi.fn();
    const { queryClient } = renderWithQueryClient(
      <PageLayoutCatalogSection
        issueId={101}
        brandId={1}
        page={samplePage}
        onQuickAddAd={onQuickAddAd}
      />,
    );

    expect(await screen.findByText('Dossier 1')).toBeInTheDocument();
    expect(screen.getByText('Total: 22 · 1–20')).toBeInTheDocument();
    expect(screen.getByTestId('catalog-ad-77')).toBeInTheDocument();
    expect(screen.getByText('Arte #900 · v2.1')).toBeInTheDocument();

    await waitFor(() => {
      expect(authHeaderSeen).toMatch(/^Bearer /);
      expect(screen.getByAltText('Reserva #77')).toHaveAttribute('src', 'blob:mock-object-url');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Añadir a sincronización' }));
    expect(onQuickAddAd).toHaveBeenCalledWith(
      expect.objectContaining({ booking_id: 77, artwork_asset_id: 900 }),
    );

    // Pagination next page
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(await screen.findByText('Dossier 21')).toBeInTheDocument();
    expect(screen.getByText('Total: 22 · 21–22')).toBeInTheDocument();
    expect(contentRequests).toEqual([
      { limit: '20', offset: '0' },
      { limit: '20', offset: '20' },
    ]);

    // Artwork changes -> ad loses approval and disappears on refetch without error
    adStillApproved = false;
    await invalidateQueryById(queryClient, 'readContent');

    await waitFor(() => {
      expect(screen.queryByTestId('catalog-ad-77')).not.toBeInTheDocument();
      expect(screen.getByText('No hay avisos aprobados vigentes en esta página.')).toBeInTheDocument();
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows empty placeholders on 404, uploads preview/PDF, and surfaces 413/422 errors', async () => {
    let previewBytes: Uint8Array | null = null;
    let pdfBytes: Uint8Array | null = null;
    let nextUploadError: 'none' | '413' | '422' = 'none';

    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['listed', 'read', 'edit_geometry'] }),
      ),
      http.get(`${API_BASE}/issue-pages/10/layout/artifacts/:kind`, ({ params }) => {
        if (params.kind === 'preview') {
          if (!previewBytes) {
            return HttpResponse.json(
              {
                type: 'about:blank',
                title: 'Not Found',
                status: 404,
                instance: '/issue-pages/10/layout/artifacts/preview',
                detail: 'Missing preview.',
              },
              { status: 404, headers: { 'Content-Type': 'application/problem+json' } },
            );
          }
          return new HttpResponse(new Uint8Array(previewBytes), {
            status: 200,
            headers: { 'Content-Type': 'image/png' },
          });
        }

        if (!pdfBytes) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Not Found',
              status: 404,
              instance: '/issue-pages/10/layout/artifacts/pdf',
              detail: 'Missing pdf.',
            },
            { status: 404, headers: { 'Content-Type': 'application/problem+json' } },
          );
        }
        return new HttpResponse(new Uint8Array(pdfBytes), {
          status: 200,
          headers: { 'Content-Type': 'application/pdf' },
        });
      }),
      http.put(`${API_BASE}/issue-pages/10/layout/artifacts/:kind`, async ({ params }) => {
        if (nextUploadError === '413') {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Content Too Large',
              status: 413,
              instance: `/issue-pages/10/layout/artifacts/${String(params.kind)}`,
              detail: 'The file exceeds UPLOAD_MAX_BYTES.',
            },
            { status: 413, headers: { 'Content-Type': 'application/problem+json' } },
          );
        }
        if (nextUploadError === '422') {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Unprocessable Content',
              status: 422,
              instance: `/issue-pages/10/layout/artifacts/${String(params.kind)}`,
              detail: 'PDF has multiple pages or is encrypted.',
            },
            { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
          );
        }

        if (params.kind === 'preview') {
          previewBytes = new Uint8Array([137, 80, 78, 71]);
          return HttpResponse.json({
            page_id: 10,
            kind: 'preview',
            media_type: 'image/png',
            size_bytes: previewBytes.byteLength,
          });
        }

        pdfBytes = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55]);
        return HttpResponse.json({
          page_id: 10,
          kind: 'pdf',
          media_type: 'application/pdf',
          size_bytes: pdfBytes.byteLength,
        });
      }),
    );

    renderWithQueryClient(<PageArtifactsSection issueId={101} brandId={1} page={samplePage} />);

    // 404 renders empty placeholders without error alerts
    expect(await screen.findByTestId('artifact-preview-empty')).toBeInTheDocument();
    expect(screen.getByTestId('artifact-pdf-empty')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // Upload preview succeeds and refreshes image
    const previewInput = screen.getByTestId('artifact-preview-input') as HTMLInputElement;
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'page3.png', {
      type: 'image/png',
    });
    fireEvent.change(previewInput, { target: { files: [pngFile] } });

    expect(await screen.findByAltText('Vista previa de la página 3')).toHaveAttribute(
      'src',
      'blob:mock-object-url',
    );

    // 413 on PDF upload shows size limit error
    nextUploadError = '413';
    const pdfInput = screen.getByTestId('artifact-pdf-input') as HTMLInputElement;
    const bigPdf = new File([new Uint8Array([37, 80, 68, 70])], 'big.pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(pdfInput, { target: { files: [bigPdf] } });

    expect(
      await screen.findByText('El archivo supera el límite permitido (100 MiB por defecto).'),
    ).toBeInTheDocument();

    // 422 on PDF upload shows validation message
    nextUploadError = '422';
    fireEvent.change(pdfInput, { target: { files: [bigPdf] } });
    expect(
      await screen.findByText(/Archivo rechazado: verifica que la vista previa/),
    ).toBeInTheDocument();
    expect(screen.getByText('PDF has multiple pages or is encrypted.')).toBeInTheDocument();

    // Valid PDF upload succeeds and shows download action
    nextUploadError = 'none';
    fireEvent.change(pdfInput, { target: { files: [bigPdf] } });

    expect(await screen.findByTestId('artifact-pdf-ready')).toBeInTheDocument();
    expect(screen.getByText('page-10.pdf')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeInTheDocument();
  });

  it('disables uploads without edit_geometry and blocks catalog/artifacts without read', async () => {
    let contentCalled = false;
    let artifactCalled = false;

    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['listed', 'read'] }),
      ),
      http.get(`${API_BASE}/issue-pages/10/layout/artifacts/:kind`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Not Found',
            status: 404,
            instance: '/issue-pages/10/layout/artifacts/preview',
            detail: 'Not found',
          },
          { status: 404, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );

    const { unmount } = renderWithQueryClient(
      <PageArtifactsSection issueId={101} brandId={1} page={samplePage} />,
    );

    expect(await screen.findByText('Sin permiso edit_geometry para subir archivos.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Subir vista previa' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Subir PDF' })).toBeDisabled();
    unmount();

    // Now simulate missing `read` permission
    server.use(
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['listed'] }),
      ),
      http.get(`${API_BASE}/issue-pages/10/layout/content`, () => {
        contentCalled = true;
        return HttpResponse.json({ page_id: 10, dossiers: { items: [], total: 0, limit: 20, offset: 0 }, approved_ads: [] });
      }),
      http.get(`${API_BASE}/issue-pages/10/layout/artifacts/:kind`, () => {
        artifactCalled = true;
        return new HttpResponse(null, { status: 404 });
      }),
    );

    renderWithQueryClient(
      <>
        <PageLayoutCatalogSection issueId={101} brandId={1} page={samplePage} />
        <PageArtifactsSection issueId={101} brandId={1} page={samplePage} />
      </>,
    );

    const notices = await screen.findAllByText(
      'No tienes permiso de lectura (read) sobre esta página.',
    );
    expect(notices).toHaveLength(2);
    expect(contentCalled).toBe(false);
    expect(artifactCalled).toBe(false);
  });
});
