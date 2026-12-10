import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MaquetacionPage } from '@/features/maquetacion/pages/MaquetacionPage';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import { emitLiveEvent } from '@/shared/api/liveEvents';
import type {
  CanvasRead,
  DocumentPlacement,
  PageDocumentRead,
  PlacementRead,
  ReservationRead,
  StateRead,
  StyleRead,
} from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import '@/shared/i18n';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

const REV_1 = 'a'.repeat(64);
const RES_ID = '55555555-5555-4555-8555-555555555555';

function makeJwt(): string {
  const now = Math.floor(Date.now() / 1000);
  const h = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const p = btoa(
    JSON.stringify({
      sub: '7',
      username: 'diagramador',
      adm: true,
      grp: [],
      iat: now,
      exp: now + 900,
    }),
  );
  return `${h}.${p}.sig`;
}

function renderWithProviders(ui: ReactNode) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MantineProvider theme={theme} cssVariablesResolver={resolver}>
      <Notifications />
      <QueryClientProvider client={qc}>{ui}</QueryClientProvider>
    </MantineProvider>,
  );
}

function makeStyle(id: number, role: string, variant = 'default'): StyleRead {
  return {
    id,
    brand_id: 1,
    role,
    variant,
    source_name: null,
    font_id: 1,
    size_pt: 10,
    leading_pt: 12,
    tracking: 0,
    horizontal_scale: 100,
    alignment: 'left',
    capitalization: 'normal',
    first_line_indent_pt: 0,
    left_indent_pt: 0,
    right_indent_pt: 0,
    space_before_pt: 0,
    space_after_pt: 4,
    hyphenation: true,
    orphans: 2,
    widows: 2,
    color_id: null,
    next_style_id: null,
    bounds: {},
    rules: [],
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
  };
}

function makeState(overrides: Partial<StateRead> & Pick<StateRead, 'id' | 'name' | 'asset_type'>): StateRead {
  return {
    brand_id: 1,
    issue_id: 10,
    code: null,
    color: '#228be6',
    sort_order: overrides.id,
    next_state_id: null,
    is_output_trigger: false,
    create_permanent_version: false,
    remove_intermediate_versions: false,
    auto_send_to_next: false,
    advance_on_first_placement: false,
    relative_deadline_mins: 0,
    created_at: '2026-12-01T10:00:00Z',
    ...overrides,
  };
}

const activeReservation: ReservationRead = {
  page_id: 42,
  reservation_id: RES_ID,
  expires_at: '2026-12-03T18:30:00Z',
};

function makePlacement(overrides: Partial<DocumentPlacement> = {}): DocumentPlacement {
  return {
    id: 701,
    issue_page_id: 42,
    layout_asset_id: 100,
    placed_asset_id: 8,
    ad_booking_id: null,
    placement_type: 'article_frame',
    element_guid: 'el-701',
    element_name: null,
    frame_id: null,
    frame_order: 0,
    layer_name: null,
    pos_left: 20,
    pos_top: 30,
    width: 90,
    height: 70,
    columns_count: 1,
    content_dx: 0,
    content_dy: 0,
    scale_x: 1,
    scale_y: 1,
    char_capacity: 500,
    overset_height: 0,
    overset_chars: 0,
    overset_lines: 0,
    gutter_mm: 4,
    article_field: 'body',
    pinned_major_version: null,
    pinned_minor_version: null,
    style_role: 'body',
    style_variant: null,
    style_overrides: {},
    geometry_snapshot: {},
    updated_at: '2026-12-01T10:00:00Z',
    text_override: null,
    linked_image_placement_id: null,
    smart_role: null,
    placed_asset_name: 'Nota de política',
    placed_asset_type: 'article',
    placed_asset_state_id: 10,
    placed_asset_locked_by_user_id: null,
    placed_asset_locked_by_name: null,
    content_version: null,
    ...overrides,
  };
}

function makeDoc(overrides: Partial<PageDocumentRead> = {}): PageDocumentRead {
  return {
    page_id: 42,
    page_number: '6',
    page_order: 6,
    width: 280,
    height: 380,
    template_id: null,
    revision: REV_1,
    schema_version: 1,
    frames: [],
    exclusions: [],
    chains: [],
    editor: {},
    placements: [],
    z_order: [],
    problems: [],
    ...overrides,
  };
}

function registerBaseHandlers(doc: PageDocumentRead) {
  const sampleCanvas: CanvasRead = {
    page_id: 42,
    width: 280,
    height: 380,
    template_id: null,
    revision: doc.revision,
    web_canvas_state: {
      schema_version: 1,
      frames: doc.frames,
      exclusions: doc.exclusions,
      chains: doc.chains,
      slots: [],
      editor: {},
    },
  };

  server.use(
    http.get(`${API_BASE}/brands/1`, () =>
      HttpResponse.json({
        id: 1,
        name: 'La República',
        code: 'LR',
        grid_config: {
          columns: 6,
          gutter_mm: 4,
          margin_top_mm: 18,
          margin_bottom_mm: 18,
          margin_left_mm: 14,
          margin_right_mm: 14,
        },
        created_at: '2026-12-01T10:00:00Z',
      }),
    ),
    http.get(`${API_BASE}/brands/1/admins`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/colors`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/effective-permissions`, () =>
      HttpResponse.json({
        permissions: ['read', 'edit_geometry', 'change_state_forward', 'change_state_backward'],
      }),
    ),
    http.get(`${API_BASE}/issues/10`, () =>
      HttpResponse.json({
        id: 10,
        channel_id: 1,
        brand_id: 1,
        name: 'Edición Lima',
        issue_date: '2026-11-22',
        publication_date: '2026-11-22',
        is_current: true,
        reading_order_reversed: false,
        created_at: '2026-12-01T10:00:00Z',
      }),
    ),
    http.get(`${API_BASE}/issues/10/flatplan/pages/42`, () =>
      HttpResponse.json({
        id: 42,
        issue_id: 10,
        section_id: 3,
        template_id: null,
        layout_asset_id: null,
        state_id: 1,
        page_number: doc.page_number,
        page_order: doc.page_order,
        is_spread_with_next: false,
        layout_engine: 'web_canvas',
        width: 280,
        height: 380,
        is_color: true,
        web_canvas_state: {},
        preview_storage_key: null,
        output_pdf_storage_key: null,
        metadata: {},
      }),
    ),
    http.get(`${API_BASE}/issues/10/workflow-states`, () =>
      HttpResponse.json([
        makeState({ id: 1, name: 'En diseño', asset_type: 'layout', sort_order: 1 }),
        makeState({ id: 10, name: 'En caja', asset_type: 'article', sort_order: 1 }),
        makeState({ id: 11, name: 'Lista', asset_type: 'image', advance_on_first_placement: true }),
      ]),
    ),
    http.get(`${API_BASE}/issues/10/sections`, () =>
      HttpResponse.json([
        {
          id: 3,
          brand_id: 1,
          issue_id: 10,
          name: 'Política',
          code: 'POL',
          color: '#d92d20',
          created_at: '2026-12-01T10:00:00Z',
        },
      ]),
    ),
    http.get(`${API_BASE}/workflow-states/1/transitions`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/brands/1/paragraph-styles`, () =>
      HttpResponse.json([
        makeStyle(1, 'headline'),
        makeStyle(2, 'subhead'),
        makeStyle(3, 'body'),
        makeStyle(4, 'caption'),
        makeStyle(5, 'byline'),
        makeStyle(6, 'pull_quote'),
      ]),
    ),
    http.get(`${API_BASE}/issue-pages/42/layout/canvas`, () => HttpResponse.json(sampleCanvas)),
    http.get(`${API_BASE}/issue-pages/42/layout/document`, () => HttpResponse.json(doc)),
    http.get(`${API_BASE}/issue-pages/42/layout/canvas/ads`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/issue-pages/42/layout/canvas/linked-assets`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/issue-pages/42/print-outputs`, () => HttpResponse.json([])),
    http.get(`${API_BASE}/annotations`, () => HttpResponse.json({ items: [], total: 0 })),
    http.put(`${API_BASE}/issue-pages/42/layout/canvas/reservation`, () =>
      HttpResponse.json(activeReservation),
    ),
    http.delete(`${API_BASE}/issue-pages/42/layout/canvas/reservation/:resId`, () =>
      new HttpResponse(null, { status: 204 }),
    ),
    http.get(`${API_BASE}/issue-pages/42/layout/content`, () =>
      HttpResponse.json({
        page_id: 42,
        dossiers: { items: [], total: 0, limit: 50, offset: 0 },
        approved_ads: [],
      }),
    ),
    http.get(`${API_BASE}/assets`, () =>
      HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
    ),
    http.get(`${API_BASE}/assets/:assetId/fit`, ({ params }) =>
      HttpResponse.json({
        asset_id: Number(params.assetId),
        word_count: 100,
        char_count: 600,
        line_count: 20,
        char_capacity: 600,
        difference: 0,
        status: 'fits',
        frames: [],
        jumps: [],
      }),
    ),
    http.get(`${API_BASE}/assets/:assetId/renditions`, () => HttpResponse.json([])),
    http.post(`${API_BASE}/compose/preview`, () => new HttpResponse(null, { status: 204 })),
    http.post(`${API_BASE}/compose/fit`, () =>
      HttpResponse.json({
        asset_id: 8,
        source: 'saved',
        elapsed_ms: 8,
        fields: [],
      }),
    ),
    http.get(`${API_BASE}/issue-pages/42/layout/canvas/placements/:placementId/preview`, () =>
      new HttpResponse(null, { status: 204 }),
    ),
  );
}

describe('Fase 5 — Maquetación (API-11, API-8, API-9)', () => {
  beforeAll(() => server.listen());
  afterEach(() => {
    server.resetHandlers();
    sessionStore.clearSession();
    resetApiClientForTests();
  });
  afterAll(() => server.close());

  beforeEach(() => {
    configureApiClient(API_BASE);
    sessionStore.setTokens({
      access_token: makeJwt(),
      refresh_token: 'refresh-tok',
      token_type: 'bearer',
      expires_in: 900,
    });
  });

  it('5.4 (API-11): reads embedded placed_asset_name & lock in Inspector and Links without per-asset GET calls, showing neutral text on null', async () => {
    let assetGetCalls = 0;
    let lockGetCalls = 0;

    const doc = makeDoc({
      placements: [
        makePlacement({
          id: 701,
          placed_asset_id: 8,
          element_name: 'Marco cuerpo',
          placed_asset_name: 'Crónica económica',
          placed_asset_locked_by_user_id: 3,
          placed_asset_locked_by_name: 'Carlos Editor',
        }),
        makePlacement({
          id: 702,
          placed_asset_id: 99,
          element_guid: 'el-702',
          element_name: 'Marco restringido',
          placed_asset_name: null,
          placed_asset_type: null,
          placed_asset_state_id: null,
          placed_asset_locked_by_user_id: null,
          placed_asset_locked_by_name: null,
        }),
      ],
    });

    registerBaseHandlers(doc);
    server.use(
      http.get(`${API_BASE}/assets/:assetId`, () => {
        assetGetCalls += 1;
        return HttpResponse.json({ id: 8, name: 'No debe llamarse' });
      }),
      http.get(`${API_BASE}/assets/:assetId/lock`, () => {
        lockGetCalls += 1;
        return HttpResponse.json({ asset_id: 8, user_id: 3, full_name: 'No debe llamarse' });
      }),
      http.get(`${API_BASE}/issue-pages/42/layout/canvas/linked-assets`, () =>
        HttpResponse.json([
          {
            placement_id: 701,
            asset_id: 8,
            asset_type: 'article',
            major_version: 2,
            minor_version: 1,
            fit: null,
            placed_asset_name: 'Crónica económica',
            placed_asset_type: 'article',
            placed_asset_state_id: 10,
            placed_asset_locked_by_user_id: 3,
            placed_asset_locked_by_name: 'Carlos Editor',
          },
          {
            placement_id: 702,
            asset_id: 99,
            asset_type: 'article',
            major_version: 1,
            minor_version: 0,
            fit: null,
            placed_asset_name: null,
            placed_asset_type: null,
            placed_asset_state_id: null,
            placed_asset_locked_by_user_id: null,
            placed_asset_locked_by_name: null,
          },
        ]),
      ),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} draftDebounceMs={10} />,
    );

    const placement701 = await screen.findByTestId('mq-placement-701');
    fireEvent.click(placement701);

    const assetInfo = await screen.findByTestId('mq-placement-asset-info');
    expect(assetInfo).toHaveTextContent('Crónica económica');
    expect(screen.getByTestId('mq-placement-lock-badge')).toHaveTextContent('Carlos Editor');

    fireEvent.click(screen.getByTestId('mq-placement-702'));
    await waitFor(() =>
      expect(screen.getByTestId('mq-placement-asset-info')).toHaveTextContent('Activo sin acceso'),
    );
    expect(screen.getByTestId('mq-placement-asset-info')).not.toHaveTextContent('Marco restringido');
    expect(screen.getByTestId('mq-placement-asset-info')).not.toHaveTextContent('Activo #99');

    fireEvent.click(screen.getByRole('tab', { name: 'Vínculos' }));
    const link701 = await screen.findByTestId('mq-link-item-701');
    expect(link701).toHaveTextContent('Crónica económica');
    expect(screen.getByTestId('mq-link-lock-701')).toHaveTextContent('Carlos Editor');

    const link702 = screen.getByTestId('mq-link-item-702');
    expect(link702).toHaveTextContent('Activo sin acceso');
    expect(link702).not.toHaveTextContent('Activo #99');

    expect(assetGetCalls).toBe(0);
    expect(lockGetCalls).toBe(0);
  });

  it('5.1 (API-8): places image with smart_image options, reloads document for caption/credit boxes, edits text_override and resets from metadata', async () => {
    const initialDoc = makeDoc();
    let currentDoc = initialDoc;
    let placeBody: Record<string, unknown> | null = null;
    let patchBody: Record<string, unknown> | null = null;
    let resetQueryPart: string | null = null;

    const imageDocPlacement = makePlacement({
      id: 801,
      placed_asset_id: 15,
      placement_type: 'image_frame',
      element_guid: 'img-801',
      article_field: null,
      style_role: null,
      placed_asset_name: 'Foto portada',
      placed_asset_type: 'image',
      placed_asset_state_id: 11,
    });
    const imagePlacement: PlacementRead = imageDocPlacement;

    const captionPlacement = makePlacement({
      id: 802,
      placed_asset_id: 15,
      placement_type: 'article_frame',
      element_guid: 'img-801:caption',
      pos_top: 102,
      height: 10,
      article_field: 'image_caption',
      style_role: 'caption',
      linked_image_placement_id: 801,
      text_override: null,
      placed_asset_name: 'Foto portada',
      placed_asset_type: 'image',
      placed_asset_state_id: 11,
    });

    const creditPlacement = makePlacement({
      id: 803,
      placed_asset_id: 15,
      placement_type: 'article_frame',
      element_guid: 'img-801:credit',
      pos_top: 114,
      height: 5,
      article_field: 'image_credit',
      style_role: 'credit',
      linked_image_placement_id: 801,
      text_override: null,
      placed_asset_name: 'Foto portada',
      placed_asset_type: 'image',
      placed_asset_state_id: 11,
    });

    registerBaseHandlers(initialDoc);
    server.use(
      http.get(`${API_BASE}/issue-pages/42/layout/document`, () => HttpResponse.json(currentDoc)),
      http.get(`${API_BASE}/assets`, () =>
        HttpResponse.json({
          items: [
            {
              id: 15,
              name: 'Foto portada',
              asset_type: 'image',
              state_id: 11,
            },
          ],
          total: 1,
          limit: 50,
          offset: 0,
        }),
      ),
      http.post(`${API_BASE}/issue-pages/42/layout/canvas/placements`, async ({ request }) => {
        placeBody = (await request.json()) as Record<string, unknown>;
        currentDoc = makeDoc({
          placements: [imageDocPlacement, captionPlacement, creditPlacement],
        });
        return HttpResponse.json(imagePlacement, { status: 201 });
      }),
      http.patch(
        `${API_BASE}/issue-pages/42/layout/canvas/placements/802`,
        async ({ request }) => {
          patchBody = (await request.json()) as Record<string, unknown>;
          const updated: DocumentPlacement = {
            ...captionPlacement,
            text_override: (patchBody.text_override as string | null) ?? null,
            updated_at: '2026-12-01T10:05:00Z',
          };
          currentDoc = makeDoc({
            placements: [imageDocPlacement, updated, creditPlacement],
          });
          return HttpResponse.json(updated);
        },
      ),
      http.post(
        `${API_BASE}/issue-pages/42/layout/canvas/placements/802/smart-image/reset`,
        ({ request }) => {
          resetQueryPart = new URL(request.url).searchParams.get('part');
          const restored: DocumentPlacement = {
            ...captionPlacement,
            text_override: null,
            updated_at: '2026-12-01T10:06:00Z',
          };
          currentDoc = makeDoc({
            placements: [imageDocPlacement, restored, creditPlacement],
          });
          return HttpResponse.json(restored);
        },
      ),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} draftDebounceMs={10} />,
    );

    fireEvent.click(await screen.findByRole('tab', { name: 'Contenido' }));
    const captionToggle = await screen.findByTestId('mq-smart-image-caption');
    const creditToggle = screen.getByTestId('mq-smart-image-credit');
    fireEvent.click(captionToggle);
    fireEvent.click(creditToggle);

    fireEvent.click(screen.getByTestId('mq-place-asset-15'));

    await waitFor(() => expect(placeBody).not.toBeNull());
    expect(placeBody).toMatchObject({
      asset_id: 15,
      smart_image: { caption: true, credit: true, position: 'below', gap_mm: 2 },
    });

    await screen.findByTestId('mq-placement-802');
    expect(screen.getByTestId('mq-placement-803')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Inspector' }));
    fireEvent.click(screen.getByTestId('mq-placement-802'));

    const overrideInput = await screen.findByTestId('mq-smart-image-text-override');
    fireEvent.change(overrideInput, { target: { value: 'Epígrafe editado en página' } });
    fireEvent.blur(overrideInput);

    await waitFor(() =>
      expect(patchBody).toMatchObject({ text_override: 'Epígrafe editado en página' }),
    );

    const resetBtn = await screen.findByTestId('mq-smart-image-reset-btn');
    fireEvent.click(resetBtn);

    await waitFor(() => expect(resetQueryPart).toBe('caption'));
  });

  it('5.2 (API-9): creates/deletes/reflows jumps without reservation_id, manages jump_line convert-static, and debounces placement.changed', async () => {
    const bodyPlacement = makePlacement({
      id: 701,
      placed_asset_id: 8,
      placement_type: 'article_frame',
      article_field: 'body',
      placed_asset_name: 'Crónica de salto',
    });
    const jumpLinePlacement = makePlacement({
      id: 705,
      placed_asset_id: 8,
      placement_type: 'article_frame',
      element_guid: 'jump-705',
      article_field: 'jump_line',
      smart_role: 'jump_to',
      text_override: null,
      placed_asset_name: 'Crónica de salto',
    });

    let currentDoc = makeDoc({ placements: [bodyPlacement, jumpLinePlacement] });
    let fitJumps: Array<Record<string, unknown>> = [];
    let createJumpBody: Record<string, unknown> | null = null;
    let deletedJumpId: string | null = null;
    let reflowCalled = 0;
    let convertStaticBody: Record<string, unknown> | null = null;
    let placeJumpLineBody: Record<string, unknown> | null = null;
    let docGetCount = 0;

    registerBaseHandlers(currentDoc);
    server.use(
      http.get(`${API_BASE}/issue-pages/42/layout/document`, () => {
        docGetCount += 1;
        return HttpResponse.json(currentDoc);
      }),
      http.get(`${API_BASE}/issues/10/flatplan`, () =>
        HttpResponse.json({
          issue_id: 10,
          expected_pages: 12,
          page_count: 2,
          pages: [
            { id: 42, issue_id: 10, page_number: '6', page_order: 6 },
            { id: 46, issue_id: 10, page_number: '10', page_order: 10 },
          ],
        }),
      ),
      http.get(`${API_BASE}/issue-pages/46/placements`, () =>
        HttpResponse.json([
          makePlacement({
            id: 901,
            issue_page_id: 46,
            placed_asset_id: 8,
            article_field: 'body',
            placed_asset_name: 'Crónica de salto',
          }),
        ]),
      ),
      http.get(`${API_BASE}/assets/8/fit`, () =>
        HttpResponse.json({
          asset_id: 8,
          word_count: 100,
          char_count: 600,
          line_count: 20,
          char_capacity: 600,
          difference: 0,
          status: 'fits',
          frames: [],
          jumps: fitJumps,
        }),
      ),
      http.post(`${API_BASE}/assets/8/jumps`, async ({ request }) => {
        createJumpBody = (await request.json()) as Record<string, unknown>;
        fitJumps = [
          {
            article_field: 'body',
            jump_ids: [77],
            placement_ids: [701, 901],
            issue_page_ids: [42, 46],
            page_numbers: ['6', '10'],
            overset_lines: 0,
          },
        ];
        return HttpResponse.json(
          {
            id: 77,
            asset_id: 8,
            from_placement_id: 701,
            to_placement_id: 901,
            from_issue_page_id: 42,
            to_issue_page_id: 46,
            from_page_number: '6',
            to_page_number: '10',
          },
          { status: 201 },
        );
      }),
      http.delete(`${API_BASE}/assets/8/jumps/:jumpId`, ({ params }) => {
        deletedJumpId = String(params.jumpId);
        fitJumps = [];
        return new HttpResponse(null, { status: 204 });
      }),
      http.post(`${API_BASE}/assets/8/jumps/reflow`, () => {
        reflowCalled += 1;
        return HttpResponse.json({
          asset_id: 8,
          word_count: 100,
          char_count: 600,
          line_count: 20,
          char_capacity: 600,
          difference: 0,
          status: 'fits',
          frames: [],
          jumps: fitJumps,
        });
      }),
      http.post(`${API_BASE}/issue-pages/42/layout/canvas/placements`, async ({ request }) => {
        placeJumpLineBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(jumpLinePlacement, { status: 201 });
      }),
      http.post(
        `${API_BASE}/issue-pages/42/layout/canvas/placements/705/convert-static`,
        async ({ request }) => {
          convertStaticBody = (await request.json()) as Record<string, unknown>;
          const updated: DocumentPlacement = {
            ...jumpLinePlacement,
            smart_role: null,
            text_override: 'Continúa en pág. 10',
            updated_at: '2026-12-01T10:08:00Z',
          };
          currentDoc = makeDoc({ placements: [bodyPlacement, updated] });
          return HttpResponse.json(updated);
        },
      ),
    );

    renderWithProviders(
      <MaquetacionPage pageId={42} issueId={10} brandId={1} enableLiveEvents={false} draftDebounceMs={10} />,
    );

    // Select jump_line placement first to verify neutral "no jump" notice and convert-static
    fireEvent.click(await screen.findByTestId('mq-placement-705'));
    expect(await screen.findByTestId('mq-jump-line-no-jump')).toHaveTextContent(
      'Sin salto vinculado en esta página',
    );
    expect(screen.queryByTestId('mq-smart-image-reset-btn')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('mq-jump-convert-static-btn'));
    await waitFor(() =>
      expect(convertStaticBody).toMatchObject({ revision: REV_1, reservation_id: RES_ID }),
    );

    // Select body placement and create a jump to page 46 / placement 901
    fireEvent.click(screen.getByTestId('mq-placement-701'));
    fireEvent.click(await screen.findByTestId('mq-open-jump-modal-btn'));

    const modal = await screen.findByTestId('mq-jump-modal');
    expect(modal).toBeInTheDocument();

    const pageSelect = await screen.findByTestId('mq-jump-target-page');
    fireEvent.click(pageSelect);
    const pageOption = await screen.findAllByText('Pág. 10');
    fireEvent.click(pageOption[pageOption.length - 1]);

    const placementSelect = screen.getByTestId('mq-jump-target-placement');
    fireEvent.click(placementSelect);
    const placementOption = await screen.findAllByText(/#901/);
    fireEvent.click(placementOption[placementOption.length - 1]);

    fireEvent.click(screen.getByTestId('mq-jump-submit-btn'));
    await waitFor(() => expect(createJumpBody).not.toBeNull());
    expect(createJumpBody).toEqual({ from_placement_id: 701, to_placement_id: 901 });
    expect(createJumpBody).not.toHaveProperty('reservation_id');

    // Place a jump_to cintillo from Inspector
    fireEvent.click(screen.getByTestId('mq-place-jump-to-btn'));
    await waitFor(() => expect(placeJumpLineBody).not.toBeNull());
    expect(placeJumpLineBody).toMatchObject({
      asset_id: 8,
      article_field: 'jump_line',
      smart_role: 'jump_to',
    });

    // Reflow and unlink jump
    fireEvent.click(await screen.findByTestId('mq-jump-reflow-btn'));
    await waitFor(() => expect(reflowCalled).toBe(1));

    fireEvent.click(await screen.findByTestId('mq-jump-delete-77'));
    await waitFor(() => expect(deletedJumpId).toBe('77'));

    // Burst placement.changed SSE events should debounce into a single reload
    const countBeforeBurst = docGetCount;
    act(() => {
      emitLiveEvent('placement.changed', { issue_page_id: 42, asset_id: 8 });
      emitLiveEvent('placement.changed', { issue_page_id: 42, asset_id: 8 });
      emitLiveEvent('placement.changed', { issue_page_id: 42, asset_id: 8 });
    });
    await waitFor(() => expect(docGetCount).toBeGreaterThan(countBeforeBurst));
    await new Promise((r) => setTimeout(r, 250));
    expect(docGetCount - countBeforeBurst).toBe(1);
  });
});
