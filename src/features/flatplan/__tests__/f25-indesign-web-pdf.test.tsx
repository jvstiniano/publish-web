import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PageDetailDrawer } from '@/features/flatplan/components/PageDetailDrawer';
import { PageInDesignDocumentPanel } from '@/features/flatplan/components/PageInDesignDocumentPanel';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import type {
  AssetDetail,
  OutputRead,
  PageRead,
  RenditionRead,
  StateRead,
  VersionSummary,
} from '@/shared/api/generated';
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

function renderWithProviders(ui: ReactNode) {
  const queryClient = new QueryClient({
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
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </MantineProvider>,
  );
}

const samplePage: PageRead = {
  id: 10,
  issue_id: 101,
  section_id: 21,
  template_id: null,
  layout_asset_id: 55,
  state_id: 90,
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

const sampleLayoutAsset: AssetDetail = {
  id: 55,
  public_uid: '01J12345678901234567890123',
  brand_id: 1,
  issue_id: 101,
  section_id: 21,
  asset_type: 'layout',
  name: 'P03_Portada.indd',
  slugline: 'portada',
  state_id: 90,
  routed_to_user_id: null,
  routed_to_group_id: null,
  major_version: 2,
  minor_version: 1,
  deadline: null,
  deadline_soft: null,
  deadline_manually_changed: false,
  word_count: 0,
  char_count: 0,
  line_count: 0,
  paragraph_count: 0,
  planned_page_range: null,
  placed_page_range: '3',
  storage_key: 'layouts/55/2.1.indd',
  file_format: 'application/x-indesign',
  file_size_bytes: 204800,
  content_source: null,
  external_document_id: null,
  rating: 0,
  is_closed: true,
  created_by: 2,
  updated_by: 2,
  created_at: '2026-11-23T08:00:00Z',
  updated_at: '2026-11-23T10:00:00Z',
  content_blocks: {},
  plain_content: '',
  metadata: {},
  lock: null,
};

const sampleStates: Array<StateRead> = [
  {
    id: 89,
    brand_id: 1,
    issue_id: null,
    asset_type: 'layout',
    name: 'Maquetando',
    code: 'PG_Maquetando',
    color: '#2563eb',
    sort_order: 1,
    next_state_id: 90,
    is_output_trigger: false,
    create_permanent_version: false,
    remove_intermediate_versions: false,
    auto_send_to_next: false,
    advance_on_first_placement: false,
    relative_deadline_mins: 0,
    created_at: '2026-11-20T00:00:00Z',
  },
  {
    id: 90,
    brand_id: 1,
    issue_id: null,
    asset_type: 'layout',
    name: 'Terminada',
    code: 'PG_Terminada',
    color: '#16a34a',
    sort_order: 2,
    next_state_id: null,
    is_output_trigger: true,
    create_permanent_version: true,
    remove_intermediate_versions: false,
    auto_send_to_next: false,
    advance_on_first_placement: false,
    relative_deadline_mins: 0,
    created_at: '2026-11-20T00:00:00Z',
  },
];

const sampleVersions: Array<VersionSummary> = [
  {
    id: 201,
    asset_id: 55,
    major_version: 2,
    minor_version: 1,
    is_permanent: true,
    state_id: 90,
    slugline: 'portada',
    comment: 'Cierre web',
    word_count: 0,
    char_count: 0,
    line_count: 0,
    storage_key: 'layouts/55/2.1.indd',
    file_format: 'application/x-indesign',
    file_size_bytes: 204800,
    created_by: 2,
    created_at: '2026-11-23T10:00:00Z',
  },
  {
    id: 200,
    asset_id: 55,
    major_version: 2,
    minor_version: 0,
    is_permanent: false,
    state_id: 89,
    slugline: 'portada',
    comment: 'Borrador previo',
    word_count: 0,
    char_count: 0,
    line_count: 0,
    storage_key: 'layouts/55/2.0.indd',
    file_format: 'application/x-indesign',
    file_size_bytes: 198000,
    created_by: 2,
    created_at: '2026-11-23T09:00:00Z',
  },
];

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
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:mock-url');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  sessionStore.setTokens({
    access_token: createEditorJwt(),
    refresh_token: 'refresh-1',
    token_type: 'bearer',
    expires_in: 900,
  });
});

function setupBaseHandlers(options?: {
  assetStateId?: number;
  renditions403?: boolean;
  webPdfsByVersion?: Record<string, Array<OutputRead>>;
}) {
  const assetStateId = options?.assetStateId ?? 90;
  const webPdfsByVersion = options?.webPdfsByVersion ?? {
    '2.1': [
      {
        page_id: 10,
        page_number: '3',
        status: 'ready',
        failure_code: null,
        failure_message: null,
        size_bytes: 51200,
      },
    ],
  };

  server.use(
    http.get(`${API_BASE}/assets/55`, () =>
      HttpResponse.json({ ...sampleLayoutAsset, state_id: assetStateId }),
    ),
    http.get(`${API_BASE}/assets/55/versions`, () =>
      HttpResponse.json({
        items: sampleVersions,
        total: sampleVersions.length,
        limit: 50,
        offset: 0,
      }),
    ),
    http.get(`${API_BASE}/brands/1/workflow-states`, () => HttpResponse.json(sampleStates)),
    http.get(`${API_BASE}/issues/101/workflow-states`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/assets/55/renditions`, ({ request }) => {
      if (options?.renditions403) {
        return HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Forbidden',
            status: 403,
            instance: '/assets/55/renditions',
            detail: 'Asset read required to list renditions.',
          },
          { status: 403, headers: { 'Content-Type': 'application/problem+json' } },
        );
      }
      const url = new URL(request.url);
      const major = Number(url.searchParams.get('major') ?? 2);
      const minor = Number(url.searchParams.get('minor') ?? 1);
      const list: Array<RenditionRead> = [
        {
          id: 701,
          asset_id: 55,
          major_version: major,
          minor_version: minor,
          rendition_type: 'preview',
          file_format: 'image/png',
          file_size_bytes: 12400,
          width: 400,
          height: 560,
          dpi: 72,
          created_at: '2026-11-23T10:00:00Z',
        },
      ];
      return HttpResponse.json(list);
    }),
    http.get(`${API_BASE}/assets/55/renditions/701/content`, () =>
      new HttpResponse(new Uint8Array([137, 80, 78, 71]), {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      }),
    ),
    http.get(`${API_BASE}/layout-documents/55/versions/:major/:minor/web-pdfs`, ({ params }) => {
      const key = `${params.major}.${params.minor}`;
      return HttpResponse.json(webPdfsByVersion[key] ?? []);
    }),
  );
}

describe('F25 PageInDesignDocumentPanel & PageDetailDrawer integration', () => {
  it('renders unlinked placeholder when page has no layout_asset_id', () => {
    renderWithProviders(
      <PageInDesignDocumentPanel
        issueId={101}
        brandId={1}
        page={{ ...samplePage, layout_asset_id: null }}
      />,
    );

    expect(screen.getByTestId('indesign-unlinked')).toBeInTheDocument();
  });

  it('shows ready current web PDF with size and downloads via authenticated endpoint', async () => {
    setupBaseHandlers();
    let seenAuth = '';
    let capturedDownload = '';
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const originalAppend = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, 'appendChild').mockImplementation((node) => {
      if (node instanceof HTMLAnchorElement) {
        capturedDownload = node.download;
      }
      return originalAppend(node);
    });

    server.use(
      http.get(`${API_BASE}/layout-documents/55/versions/2/1/pages/10/web-pdf`, ({ request }) => {
        seenAuth = request.headers.get('authorization') ?? '';
        return new HttpResponse(new Uint8Array([37, 80, 68, 70]), {
          status: 200,
          headers: { 'Content-Type': 'application/pdf' },
        });
      }),
    );

    renderWithProviders(<PageInDesignDocumentPanel issueId={101} brandId={1} page={samplePage} />);

    await waitFor(() => {
      expect(screen.getByTestId('indesign-web-pdf-ready')).toBeInTheDocument();
    });
    expect(screen.getByText(/P03_Portada\.indd/)).toBeInTheDocument();
    expect(screen.getByText(/Terminada/)).toBeInTheDocument();
    expect(screen.getByText(/50\.0 KB/)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId('indesign-preview-img-701')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Descargar PDF web' }));
    await waitFor(() => {
      expect(clickSpy).toHaveBeenCalledTimes(1);
    });
    expect(seenAuth).toMatch(/^Bearer /);
    expect(capturedDownload).toBe('page-10-v2.1.pdf');
  });

  it('shows failed web PDF with failure_code, failure_message, and retry guidance', async () => {
    setupBaseHandlers({
      webPdfsByVersion: {
        '2.1': [
          {
            page_id: 10,
            page_number: '3',
            status: 'failed',
            failure_code: 'web_pdf_color_space',
            failure_message: 'CMYK paint found on page 3.',
            size_bytes: null,
          },
        ],
      },
    });

    renderWithProviders(<PageInDesignDocumentPanel issueId={101} brandId={1} page={samplePage} />);

    await waitFor(() => {
      expect(screen.getByTestId('indesign-web-pdf-failed')).toBeInTheDocument();
    });
    expect(screen.getByText(/web_pdf_color_space/)).toBeInTheDocument();
    expect(screen.getByText(/CMYK paint found on page 3\./)).toBeInTheDocument();
  });

  it('shows pending web PDF status and allows manual refresh to ready', async () => {
    let callCount = 0;
    setupBaseHandlers();
    server.use(
      http.get(`${API_BASE}/layout-documents/55/versions/2/1/web-pdfs`, () => {
        callCount += 1;
        if (callCount === 1) {
          return HttpResponse.json([
            {
              page_id: 10,
              page_number: '3',
              status: 'pending',
              failure_code: null,
              failure_message: null,
              size_bytes: null,
            },
          ]);
        }
        return HttpResponse.json([
          {
            page_id: 10,
            page_number: '3',
            status: 'ready',
            failure_code: null,
            failure_message: null,
            size_bytes: 4096,
          },
        ]);
      }),
    );

    renderWithProviders(<PageInDesignDocumentPanel issueId={101} brandId={1} page={samplePage} />);

    await waitFor(() => {
      expect(screen.getByTestId('indesign-web-pdf-pending')).toBeInTheDocument();
    });
    expect(screen.getByText(/Generando PDF web/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Actualizar estado' }));

    await waitFor(() => {
      expect(screen.getByTestId('indesign-web-pdf-ready')).toBeInTheDocument();
    });
  });

  it('guards against non-current PDFs when viewing an older version or leaving output-trigger state (Gap B8)', async () => {
    setupBaseHandlers({
      assetStateId: 89, // PG_Maquetando (is_output_trigger = false)
      webPdfsByVersion: {
        '2.1': [
          {
            page_id: 10,
            page_number: '3',
            status: 'ready',
            failure_code: null,
            failure_message: null,
            size_bytes: 51200,
          },
        ],
        '2.0': [
          {
            page_id: 10,
            page_number: '3',
            status: 'ready',
            failure_code: null,
            failure_message: null,
            size_bytes: 48000,
          },
        ],
      },
    });

    renderWithProviders(
      <PageInDesignDocumentPanel
        issueId={101}
        brandId={1}
        page={{ ...samplePage, state_id: 89 }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('indesign-web-pdf-not-current')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'Descargar PDF web' })).not.toBeInTheDocument();
  });

  it('marks older version PDF as non-current even while document latest state is output-trigger', async () => {
    setupBaseHandlers({
      assetStateId: 90,
      webPdfsByVersion: {
        '2.1': [
          {
            page_id: 10,
            page_number: '3',
            status: 'ready',
            failure_code: null,
            failure_message: null,
            size_bytes: 51200,
          },
        ],
        '2.0': [
          {
            page_id: 10,
            page_number: '3',
            status: 'ready',
            failure_code: null,
            failure_message: null,
            size_bytes: 48000,
          },
        ],
      },
    });

    renderWithProviders(<PageInDesignDocumentPanel issueId={101} brandId={1} page={samplePage} />);

    await waitFor(() => {
      expect(screen.getByTestId('indesign-web-pdf-ready')).toBeInTheDocument();
    });

    const versionSelect = screen.getByRole('combobox', { name: 'Versión a inspeccionar' });
    fireEvent.click(versionSelect);
    const oldOption = await screen.findByText(/v2\.0/);
    fireEvent.click(oldOption);

    await waitFor(() => {
      expect(screen.getByTestId('indesign-web-pdf-not-current')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'Descargar PDF web' })).not.toBeInTheDocument();
  });

  it('degrades gracefully on 403 from GET /assets/{id}/renditions (Gap B6) while still showing web PDF status', async () => {
    setupBaseHandlers({ renditions403: true });

    renderWithProviders(<PageInDesignDocumentPanel issueId={101} brandId={1} page={samplePage} />);

    await waitFor(() => {
      expect(screen.getByTestId('indesign-previews-forbidden')).toBeInTheDocument();
    });
    expect(screen.getByTestId('indesign-web-pdf-ready')).toBeInTheDocument();
  });

  it('integrates the InDesign / PDF web tab into PageDetailDrawer for indesign pages', async () => {
    setupBaseHandlers();
    server.use(
      http.get(`${API_BASE}/issues/101/annotations`, () =>
        HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/annotations`, () =>
        HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
      ),
      http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
        HttpResponse.json({ permissions: ['read', 'edit_geometry'] }),
      ),
    );

    renderWithProviders(
      <PageDetailDrawer
        opened
        onClose={() => {}}
        issueId={101}
        brandId={1}
        page={samplePage}
        templates={[]}
      />,
    );

    const indesignTab = await screen.findByRole('tab', { name: 'InDesign / PDF web' });
    fireEvent.click(indesignTab);

    await waitFor(() => {
      expect(screen.getByTestId('indesign-web-pdf-ready')).toBeInTheDocument();
    });
  });
});
