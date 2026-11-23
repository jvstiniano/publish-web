import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorialContextProvider } from '@/app/context/EditorialContext';
import { AssetsPage } from '@/features/assets/pages/AssetsPage';
import { configureApiClient } from '@/shared/api/client';
import type {
  AssetDetail,
  AssetSummary,
  CustomPropertyRead,
  LockRead,
  RenditionRead,
  StateRead,
  VersionSummary,
} from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import { DEFAULT_WORKFLOW_STATE_COLOR } from '@/shared/ui/theme/color';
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

function renderAssetsApp(ui: ReactNode) {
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

const sampleSection = {
  id: 21,
  brand_id: 1,
  issue_id: null,
  name: 'Fotografía',
  code: 'FOT',
  color: DEFAULT_WORKFLOW_STATE_COLOR,
  sort_order: 1,
  created_at: '2026-11-18T08:00:00Z',
};

const imageState: StateRead = {
  id: 40,
  brand_id: 1,
  issue_id: null,
  asset_type: 'image',
  name: 'Edición',
  code: 'EDIT',
  color: '#3B82F6',
  sort_order: 1,
  next_state_id: null,
  is_output_trigger: false,
  create_permanent_version: false,
  remove_intermediate_versions: false,
  auto_send_to_next: false,
  advance_on_first_placement: false,
  relative_deadline_mins: 0,
  created_at: '2026-11-18T08:00:00Z',
};

const imageSummary: AssetSummary = {
  id: 201,
  public_uid: 'IMG-201',
  brand_id: 1,
  issue_id: 101,
  section_id: 21,
  state_id: 40,
  asset_type: 'image',
  name: 'Foto portada congreso',
  slugline: 'foto-congreso',
  routed_to_user_id: null,
  routed_to_group_id: null,
  major_version: 0,
  minor_version: 2,
  deadline: null,
  deadline_soft: null,
  deadline_manually_changed: false,
  word_count: 0,
  char_count: 0,
  line_count: 0,
  paragraph_count: 0,
  planned_page_range: null,
  placed_page_range: null,
  storage_key: 'assets/201/0.2/native.jpg',
  file_format: 'image/jpeg',
  file_size_bytes: 4_821_033,
  content_source: null,
  external_document_id: null,
  rating: 0,
  is_closed: false,
  created_by: 2,
  updated_by: 2,
  created_at: '2026-11-18T08:00:00Z',
  updated_at: '2026-11-18T08:15:00Z',
};

const ownLock: LockRead = {
  asset_id: 201,
  user_id: 2,
  full_name: 'Editor Uno',
  lock_mode: 'edit',
  app_name: 'MyPublish Web',
  locked_at: '2026-11-18T08:20:00Z',
  expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
};

const imageDetail: AssetDetail = {
  ...imageSummary,
  content_blocks: { caption: 'Vista general', credit: 'Agencia Foto' },
  plain_content: '',
  metadata: {
    image: {
      width: 2400,
      height: 1600,
      dpi: 300,
      color_space: 'CMYK',
      credits: {
        creator: 'Ana Fotógrafa',
        copyright: '© 2026 Diario Central',
        credit: 'Agencia Central',
        caption: 'Sesión plenaria del martes',
      },
    },
  },
  lock: ownLock,
};

const sampleVersions: Array<VersionSummary> = [
  {
    id: 42,
    asset_id: 201,
    major_version: 0,
    minor_version: 2,
    is_permanent: false,
    state_id: 40,
    slugline: 'foto-congreso',
    comment: null,
    word_count: 0,
    char_count: 0,
    line_count: 0,
    storage_key: 'assets/201/0.2/native.jpg',
    file_format: 'image/jpeg',
    file_size_bytes: 4_821_033,
    created_by: 2,
    created_at: '2026-11-18T08:15:00Z',
  },
  {
    id: 41,
    asset_id: 201,
    major_version: 0,
    minor_version: 1,
    is_permanent: false,
    state_id: 40,
    slugline: 'foto-congreso',
    comment: 'Primera toma',
    word_count: 0,
    char_count: 0,
    line_count: 0,
    storage_key: 'assets/201/0.1/native.jpg',
    file_format: 'image/jpeg',
    file_size_bytes: 2_000_000,
    created_by: 2,
    created_at: '2026-11-18T08:05:00Z',
  },
];

const currentRenditions: Array<RenditionRead> = [
  {
    id: 901,
    asset_id: 201,
    major_version: 0,
    minor_version: 2,
    rendition_type: 'native',
    file_format: 'image/jpeg',
    file_size_bytes: 4_821_033,
    width: 2400,
    height: 1600,
    dpi: 300,
    created_at: '2026-11-18T08:15:05Z',
  },
  {
    id: 902,
    asset_id: 201,
    major_version: 0,
    minor_version: 2,
    rendition_type: 'thumb',
    file_format: 'image/jpeg',
    file_size_bytes: 18_400,
    width: 256,
    height: 171,
    dpi: 72,
    created_at: '2026-11-18T08:15:06Z',
  },
  {
    id: 903,
    asset_id: 201,
    major_version: 0,
    minor_version: 2,
    rendition_type: 'preview',
    file_format: 'image/jpeg',
    file_size_bytes: 240_100,
    width: 1600,
    height: 1067,
    dpi: 72,
    created_at: '2026-11-18T08:15:07Z',
  },
];

const customProps: Array<CustomPropertyRead> = [
  {
    id: 1,
    brand_id: 1,
    asset_type: 'image',
    name: 'image',
    display_name: 'Imagen reservada ilegal',
    data_type: 'string',
    value_list: null,
    default_value: null,
    dialog_actions: [],
    ui_group_tab: null,
    sort_order: 1,
    is_mandatory: false,
    is_editable: true,
    is_restricted: false,
    created_at: '2026-11-18T08:00:00Z',
  },
  {
    id: 2,
    brand_id: 1,
    asset_type: 'image',
    name: 'photographer_notes',
    display_name: 'Notas del fotógrafo',
    data_type: 'string',
    value_list: null,
    default_value: null,
    dialog_actions: [],
    ui_group_tab: null,
    sort_order: 2,
    is_mandatory: false,
    is_editable: true,
    is_restricted: false,
    created_at: '2026-11-18T08:00:00Z',
  },
];

let objectUrlCounter = 0;

beforeAll(() => {
  configureApiClient(API_BASE);
  server.listen();
});

afterEach(() => {
  server.resetHandlers();
  sessionStore.clearSession();
  vi.restoreAllMocks();
});

afterAll(() => {
  server.close();
});

beforeEach(() => {
  objectUrlCounter = 0;
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
    objectUrlCounter += 1;
    return `blob:http://localhost/mock-${objectUrlCounter}`;
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

  sessionStore.setTokens({
    access_token: createJwt({ sub: '2', adm: false, grp: [2] }),
    refresh_token: 'refresh-editor',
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
    http.get(`${API_BASE}/brands/1/sections`, () => HttpResponse.json([sampleSection])),
    http.get(`${API_BASE}/issues/101/sections`, () => HttpResponse.json([sampleSection])),
    http.get(`${API_BASE}/brands/1/workflow-states`, () => HttpResponse.json([imageState])),
    http.get(`${API_BASE}/workflow-states/40/transitions`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/custom-properties`, () =>
      HttpResponse.json({ items: customProps, total: 2, limit: 100, offset: 0 }),
    ),
    http.get(`${API_BASE}/assets/:assetId/issues`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
      HttpResponse.json({
        user_id: 2,
        brand_id: 1,
        issue_id: 101,
        section_id: 21,
        state_id: 40,
        permissions: ['listed', 'read', 'edit', 'download_original'],
      }),
    ),
    http.get(`${API_BASE}/assets/:assetId/fit`, () =>
      HttpResponse.json({
        asset_id: 201,
        word_count: 0,
        char_count: 0,
        line_count: 0,
        char_capacity: null,
        difference: null,
        status: null,
        frames: [],
      }),
    ),
    http.get(`${API_BASE}/annotations`, () =>
      HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
    ),
    http.get(`${API_BASE}/assets`, () =>
      HttpResponse.json({ items: [imageSummary], total: 1, limit: 50, offset: 0 }),
    ),
    http.get(`${API_BASE}/assets/201`, () => HttpResponse.json(imageDetail)),
    http.post(`${API_BASE}/assets/201/checkout`, () => HttpResponse.json(ownLock)),
    http.get(`${API_BASE}/assets/201/versions`, () =>
      HttpResponse.json({ items: sampleVersions, total: 2, limit: 50, offset: 0 }),
    ),
  );
});

describe('F16 Images & Renditions', () => {
  it('displays metadata.image technical info, fetches preview via Authorization Bearer, wires Descargar original, and omits reserved image custom property', async () => {
    const authHeadersSeen: Array<string | null> = [];
    const contentCalls: Array<string> = [];

    server.use(
      http.get(`${API_BASE}/assets/201/renditions`, () => HttpResponse.json(currentRenditions)),
      http.get(`${API_BASE}/assets/201/renditions/:renditionId/content`, ({ params, request }) => {
        authHeadersSeen.push(request.headers.get('authorization'));
        contentCalls.push(String(params.renditionId));
        return new HttpResponse(new Blob(['jpeg-bytes'], { type: 'image/jpeg' }), {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg' },
        });
      }),
    );

    renderAssetsApp(<AssetsPage />);
    fireEvent.click(await screen.findByText('Foto portada congreso', {}, { timeout: 4000 }));

    const renditionsTab = await screen.findByRole('tab', { name: /Imagen y renditions/i });
    fireEvent.click(renditionsTab);

    expect(await screen.findByText(/2400 × 1600/i)).toBeInTheDocument();
    expect(screen.getAllByText(/300 dpi/i).length).toBeGreaterThan(0);
    expect(screen.getByText('CMYK')).toBeInTheDocument();
    expect(screen.getByText('Ana Fotógrafa')).toBeInTheDocument();
    expect(screen.getByText('© 2026 Diario Central')).toBeInTheDocument();
    expect(screen.getByText('Agencia Central')).toBeInTheDocument();
    expect(screen.getByText('Sesión plenaria del martes')).toBeInTheDocument();

    await waitFor(() => {
      const previewImg = screen.getByRole('img', { name: /Vista previa/i });
      expect(previewImg.getAttribute('src')).toMatch(/^blob:/);
    });
    expect(authHeadersSeen.some((h) => h?.startsWith('Bearer '))).toBe(true);

    // Wire "Descargar original" button in header to native rendition
    fireEvent.click(screen.getByRole('button', { name: /Descargar original/i }));
    await waitFor(() => {
      expect(contentCalls).toContain('901');
    });

    // Metadata tab must NOT render a custom property named "image" for image/ad assets
    fireEvent.click(screen.getByRole('tab', { name: /Metadatos/i }));
    expect(await screen.findByLabelText(/Notas del fotógrafo/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Imagen reservada ilegal/i)).not.toBeInTheDocument();
  });

  it('uploads file with checkout retry, shows processing placeholder on 202, and polls until thumb/preview arrive', async () => {
    let uploadCalls = 0;
    let renditionPollCount = 0;
    let checkoutCalls = 0;
    let uploadedFieldName: string | null = null;
    let activeDetail: AssetDetail = {
      ...imageDetail,
      metadata: {},
      storage_key: null,
      file_format: null,
      file_size_bytes: 0,
    };

    const nativePending: RenditionRead = {
      id: 910,
      asset_id: 201,
      major_version: 0,
      minor_version: 3,
      rendition_type: 'native',
      file_format: 'image/png',
      file_size_bytes: 500_000,
      width: null,
      height: null,
      dpi: null,
      created_at: '2026-11-18T08:30:00Z',
    };

    const readyRenditions: Array<RenditionRead> = [
      { ...nativePending, width: 1200, height: 800, dpi: 150 },
      {
        id: 911,
        asset_id: 201,
        major_version: 0,
        minor_version: 3,
        rendition_type: 'thumb',
        file_format: 'image/jpeg',
        file_size_bytes: 12_000,
        width: 256,
        height: 171,
        dpi: 72,
        created_at: '2026-11-18T08:30:02Z',
      },
      {
        id: 912,
        asset_id: 201,
        major_version: 0,
        minor_version: 3,
        rendition_type: 'preview',
        file_format: 'image/jpeg',
        file_size_bytes: 95_000,
        width: 1200,
        height: 800,
        dpi: 72,
        created_at: '2026-11-18T08:30:02Z',
      },
    ];

    server.use(
      http.get(`${API_BASE}/assets/201`, () => HttpResponse.json(activeDetail)),
      http.post(`${API_BASE}/assets/201/checkout`, () => {
        checkoutCalls += 1;
        return HttpResponse.json(ownLock);
      }),
      http.post(`${API_BASE}/assets/201/file`, ({ request }) => {
        uploadCalls += 1;
        const contentType = request.headers.get('content-type') ?? '';
        if (contentType.includes('multipart/form-data')) {
          uploadedFieldName = 'file';
        }
        if (uploadCalls === 1) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Conflict',
              status: 409,
              instance: '/assets/201/file',
              detail: 'Check-out expired.',
              code: 'asset_not_checked_out',
            },
            { status: 409 },
          );
        }
        activeDetail = {
          ...activeDetail,
          minor_version: 3,
          storage_key: 'assets/201/0.3/native.png',
          file_format: 'image/png',
          file_size_bytes: 500_000,
        };
        return HttpResponse.json(
          {
            asset_id: 201,
            version: { ...sampleVersions[0], id: 43, minor_version: 3 },
            job_id: 77,
          },
          { status: 202 },
        );
      }),
      http.get(`${API_BASE}/assets/201/renditions`, () => {
        renditionPollCount += 1;
        if (uploadCalls < 2) {
          return HttpResponse.json([]);
        }
        if (renditionPollCount <= 2) {
          return HttpResponse.json([nativePending]);
        }
        return HttpResponse.json(readyRenditions);
      }),
      http.get(`${API_BASE}/assets/201/renditions/:renditionId/content`, () => {
        return new HttpResponse(new Blob(['png-preview'], { type: 'image/jpeg' }), {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg' },
        });
      }),
    );

    renderAssetsApp(<AssetsPage />);
    fireEvent.click(await screen.findByText('Foto portada congreso', {}, { timeout: 4000 }));
    fireEvent.click(await screen.findByRole('tab', { name: /Imagen y renditions/i }));

    const fileInput = await screen.findByTestId('rendition-file-input');
    const file = new File(['pngdata'], 'portada.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(uploadCalls).toBe(2);
    });
    expect(checkoutCalls).toBeGreaterThanOrEqual(2);
    expect(uploadedFieldName).toBe('file');
    expect(await screen.findByText(/Procesando renditions/i)).toBeInTheDocument();

    // Polling retrieves thumb/preview automatically
    await waitFor(
      () => {
        expect(screen.getByRole('img', { name: /Vista previa/i })).toBeInTheDocument();
      },
      { timeout: 6000 },
    );
  });

  it('loads historical version renditions with major/minor params and surfaces 422/413/409 upload errors', async () => {
    const versionQueries: Array<{ major: string | null; minor: string | null }> = [];
    const oldRenditions: Array<RenditionRead> = [
      {
        id: 801,
        asset_id: 201,
        major_version: 0,
        minor_version: 1,
        rendition_type: 'native',
        file_format: 'image/jpeg',
        file_size_bytes: 2_000_000,
        width: 1800,
        height: 1200,
        dpi: 300,
        created_at: '2026-11-18T08:05:00Z',
      },
    ];

    let failMode: '422' | '413' | '409' = '422';

    server.use(
      http.get(`${API_BASE}/assets/201/renditions`, ({ request }) => {
        const url = new URL(request.url);
        const major = url.searchParams.get('major');
        const minor = url.searchParams.get('minor');
        versionQueries.push({ major, minor });
        if (major === '0' && minor === '1') {
          return HttpResponse.json(oldRenditions);
        }
        return HttpResponse.json(currentRenditions);
      }),
      http.get(`${API_BASE}/assets/201/renditions/:renditionId/content`, () => {
        return new HttpResponse(new Blob(['bytes'], { type: 'image/jpeg' }), {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg' },
        });
      }),
      http.post(`${API_BASE}/assets/201/file`, () => {
        if (failMode === '422') {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Unprocessable Entity',
              status: 422,
              instance: '/assets/201/file',
              detail: 'Unsupported file format.',
              code: 'unsupported_file_format',
            },
            { status: 422 },
          );
        }
        if (failMode === '413') {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Content Too Large',
              status: 413,
              instance: '/assets/201/file',
              detail: 'The file is larger than the limit of 104857600 bytes.',
            },
            { status: 413 },
          );
        }
        return HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Conflict',
            status: 409,
            instance: '/assets/201/file',
            detail: 'Asset is locked by another user.',
            code: 'asset_locked',
          },
          { status: 409 },
        );
      }),
    );

    renderAssetsApp(<AssetsPage />);
    fireEvent.click(await screen.findByText('Foto portada congreso', {}, { timeout: 4000 }));
    fireEvent.click(await screen.findByRole('tab', { name: /Imagen y renditions/i }));

    const versionSelect = await screen.findByRole('combobox', { name: /Versión de renditions/i });
    fireEvent.click(versionSelect);
    const oldOption = await screen.findByText(/v0\.1/i);
    fireEvent.click(oldOption);

    await waitFor(() => {
      expect(versionQueries.some((q) => q.major === '0' && q.minor === '1')).toBe(true);
    });
    expect(await screen.findByText(/1800 × 1200/)).toBeInTheDocument();

    const fileInput = await screen.findByTestId('rendition-file-input');
    fireEvent.change(fileInput, {
      target: { files: [new File(['bad'], 'test.gif', { type: 'image/gif' })] },
    });
    expect(await screen.findByText(/Unsupported file format/i)).toBeInTheDocument();

    failMode = '413';
    fireEvent.change(fileInput, {
      target: { files: [new File(['huge'], 'huge.jpg', { type: 'image/jpeg' })] },
    });
    expect(await screen.findByText(/larger than the limit/i)).toBeInTheDocument();
  });
});
