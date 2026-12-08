import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MaquetacionCanvas } from '@/features/maquetacion/components/MaquetacionCanvas';
import { MaquetacionInspectorPanel } from '@/features/maquetacion/components/MaquetacionInspectorPanel';
import { MaquetacionOutputPanel } from '@/features/maquetacion/components/MaquetacionOutputPanel';
import { parseBrandGrid } from '@/features/maquetacion/utils/canvasGeometry';
import { formatFolioPreview } from '@/features/maquetacion/utils/documentState';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import type {
  CanvasFrame,
  ColorRead,
  FolioConfig,
  PageDocumentRead,
  PrintOutputRead,
} from '@/shared/api/generated';
import { sessionStore } from '@/shared/auth/sessionStore';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import '@/shared/i18n';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

beforeAll(() => {
  server.listen();
  configureApiClient(API_BASE);
});

afterEach(() => {
  server.resetHandlers();
  sessionStore.clearSession();
  resetApiClientForTests();
});

afterAll(() => server.close());

beforeEach(() => {
  const now = Math.floor(Date.now() / 1000);
  const h = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const p = btoa(
    JSON.stringify({ sub: '7', username: 'diagramador', adm: true, grp: [], iat: now, exp: now + 900 }),
  );
  sessionStore.setTokens({
    access_token: `${h}.${p}.sig`,
    refresh_token: 'refresh-tok',
    token_type: 'bearer',
    expires_in: 900,
  });
});

function renderQueryApp(ui: ReactNode) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MantineProvider theme={theme} cssVariablesResolver={resolver}>
      <QueryClientProvider client={qc}>{ui}</QueryClientProvider>
    </MantineProvider>,
  );
}

const brandColors: ColorRead[] = [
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
  {
    id: 15,
    brand_id: 1,
    name: 'Azul Destacado',
    c: 100,
    m: 40,
    y: 0,
    k: 0,
    created_at: '2026-11-14T10:00:00Z',
    updated_at: '2026-11-14T10:00:00Z',
  },
];

const folioConfig: FolioConfig = {
  enabled: true,
  height_mm: 14,
  paragraph_style_role: 'folio',
  rule_below: { weight_pt: 0.75, color_id: 12 },
  odd: {
    left: [{ type: 'section_color_band', width_mm: 12 }, { type: 'section_name' }],
    center: [{ type: 'static_text', value: 'www.larepublica.pe' }],
    right: [
      { type: 'brand_name' },
      { type: 'date', pattern: "EEEE, d 'de' MMMM 'del' yyyy", locale: 'es-PE' },
      { type: 'page_number' },
    ],
  },
  even: 'mirror',
};

describe('Fase 3.1 — formatFolioPreview & 3-slot canvas rendering', () => {
  it('evaluates odd slots, section color band, rule_below, and mirrors even pages', () => {
    const odd = formatFolioPreview('11', 11, '2026-11-22', 'La República', {
      folioConfig,
      sectionName: 'País | Política',
      sectionColor: '#c92a2a',
      issueName: 'Edición 11',
      brandColors,
    });

    expect(odd.parity).toBe('odd');
    expect(odd.enabled).toBe(true);
    expect(odd.left).toEqual([
      { kind: 'section_band', widthMm: 12, color: '#c92a2a' },
      { kind: 'text', text: 'País | Política' },
    ]);
    expect(odd.center).toEqual([{ kind: 'text', text: 'www.larepublica.pe' }]);
    expect(odd.right).toEqual([
      { kind: 'text', text: 'La República' },
      { kind: 'text', text: 'Domingo, 22 de noviembre del 2026' },
      { kind: 'text', text: '11' },
    ]);
    expect(odd.ruleBelow).toEqual({
      weightPt: 0.75,
      colorCss: 'rgb(255, 13, 25)',
    });

    const even = formatFolioPreview('6', 6, '2026-11-22', 'La República', {
      folioConfig,
      sectionName: 'País | Política',
      sectionColor: '#c92a2a',
      brandColors,
    });

    expect(even.parity).toBe('even');
    expect(even.left).toEqual([
      { kind: 'text', text: '6' },
      { kind: 'text', text: 'Domingo, 22 de noviembre del 2026' },
      { kind: 'text', text: 'La República' },
    ]);
    expect(even.center).toEqual([{ kind: 'text', text: 'www.larepublica.pe' }]);
    expect(even.right).toEqual([
      { kind: 'text', text: 'País | Política' },
      { kind: 'section_band', widthMm: 12, color: '#c92a2a' },
    ]);
  });

  it('renders 3-slot folio with section band and rule_below in MaquetacionCanvas', () => {
    const folio = formatFolioPreview('11', 11, '2026-11-22', 'La República', {
      folioConfig,
      sectionName: 'País | Política',
      sectionColor: '#c92a2a',
      brandColors,
    });

    const folioFrame = {
      id: 'folio-1',
      type: 'folio' as const,
      left: 15,
      top: 8,
      width: 250,
      height: 14,
      z: 1,
      excludes_text: false,
      properties: {},
    };

    const doc: PageDocumentRead = {
      page_id: 62,
      page_number: '11',
      page_order: 11,
      width: 280,
      height: 380,
      template_id: null,
      revision: 'a'.repeat(64),
      schema_version: 1,
      frames: [folioFrame],
      exclusions: [],
      chains: [],
      editor: {},
      placements: [],
      z_order: [{ kind: 'frame', id: 'folio-1', z: 1 }],
      problems: [],
    };

    render(
      <MantineProvider theme={theme} cssVariablesResolver={resolver}>
        <MaquetacionCanvas
          pageWidthMm={280}
          pageHeightMm={380}
          zoom={1}
          grid={parseBrandGrid({}, 280, 380)}
          showGrid={false}
          snapToGrid={false}
          smartGuidesEnabled={false}
          activeTool="select"
          document={doc}
          slots={[]}
          ads={[]}
          selected={null}
          canEdit={false}
          folioPreview={folio}
          folioPreviewText={folio.text}
          folioParity={folio.parity}
          brandColors={brandColors}
          onSelect={vi.fn()}
        />
      </MantineProvider>,
    );

    const folioEl = screen.getByTestId('mq-folio-preview-folio-1');
    expect(folioEl).toHaveTextContent('País | Política');
    expect(folioEl).toHaveTextContent('www.larepublica.pe');
    expect(folioEl).toHaveTextContent('La República');
    expect(screen.getByTestId('mq-folio-section-band-folio-1')).toBeInTheDocument();
  });
});

describe('Fase 3.2 — Estilo gráfico de filetes y recuadros (API-2)', () => {
  it('exposes stroke controls for rule frames (without fill) and updates frame.properties', async () => {
    const ruleFrame: CanvasFrame = {
      id: 'rule-1',
      type: 'rule',
      left: 15,
      top: 40,
      width: 120,
      height: 1,
      z: 1,
      excludes_text: false,
      properties: {},
    };
    const onUpdateFrame = vi.fn();

    render(
      <MantineProvider theme={theme} cssVariablesResolver={resolver}>
        <MaquetacionInspectorPanel
          canEdit
          brandGrid={parseBrandGrid({}, 280, 380)}
          brandColors={brandColors}
          selectedPlacement={null}
          selectedFrame={ruleFrame}
          selectedExclusion={null}
          chains={[]}
          onUpdatePlacementGeometry={vi.fn()}
          onUpdatePlacementProps={vi.fn()}
          onDeletePlacement={vi.fn()}
          onUpdateFrame={onUpdateFrame}
          onDeleteFrame={vi.fn()}
          onUpdateExclusion={vi.fn()}
          onDeleteExclusion={vi.fn()}
        />
      </MantineProvider>,
    );

    const weightInput = screen.getByTestId('mq-frame-stroke-weight');
    expect(screen.queryByTestId('mq-frame-fill-color')).not.toBeInTheDocument();

    fireEvent.change(weightInput, { target: { value: '2' } });
    fireEvent.blur(weightInput);

    expect(onUpdateFrame).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'rule-1',
        properties: expect.objectContaining({ stroke_weight_pt: 2 }),
      }),
    );

    const strokeColor = screen.getByTestId('mq-frame-stroke-color');
    fireEvent.click(strokeColor);
    fireEvent.click(await screen.findByText('Rojo País'));

    expect(onUpdateFrame).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: 'rule-1',
        properties: expect.objectContaining({ stroke_color_id: 12 }),
      }),
    );
  });

  it('exposes stroke, fill color, and tint % controls for box frames', async () => {
    const boxFrame: CanvasFrame = {
      id: 'box-1',
      type: 'box',
      left: 15,
      top: 50,
      width: 90,
      height: 60,
      z: 1,
      excludes_text: false,
      properties: { fill_color_id: 15, fill_tint_pct: 100 },
    };
    const onUpdateFrame = vi.fn();

    render(
      <MantineProvider theme={theme} cssVariablesResolver={resolver}>
        <MaquetacionInspectorPanel
          canEdit
          brandGrid={parseBrandGrid({}, 280, 380)}
          brandColors={brandColors}
          selectedPlacement={null}
          selectedFrame={boxFrame}
          selectedExclusion={null}
          chains={[]}
          onUpdatePlacementGeometry={vi.fn()}
          onUpdatePlacementProps={vi.fn()}
          onDeletePlacement={vi.fn()}
          onUpdateFrame={onUpdateFrame}
          onDeleteFrame={vi.fn()}
          onUpdateExclusion={vi.fn()}
          onDeleteExclusion={vi.fn()}
        />
      </MantineProvider>,
    );

    const fillSelect = screen.getByTestId('mq-frame-fill-color');
    fireEvent.click(fillSelect);
    const fillOptions = await screen.findAllByText('Rojo País');
    fireEvent.click(fillOptions[fillOptions.length - 1]);

    expect(onUpdateFrame).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'box-1',
        properties: expect.objectContaining({ fill_color_id: 12 }),
      }),
    );

    const tintInput = screen.getByTestId('mq-frame-fill-tint');
    fireEvent.change(tintInput, { target: { value: '20' } });
    fireEvent.blur(tintInput);

    expect(onUpdateFrame).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: 'box-1',
        properties: expect.objectContaining({ fill_tint_pct: 20 }),
      }),
    );
  });

  it('renders rule stroke color/thickness and box border/fill tint on MaquetacionCanvas', () => {
    const ruleFrame: CanvasFrame = {
      id: 'rule-styled',
      type: 'rule',
      left: 15,
      top: 40,
      width: 120,
      height: 1,
      z: 1,
      excludes_text: false,
      properties: { stroke_weight_pt: 2, stroke_color_id: 12 },
    };
    const boxFrame: CanvasFrame = {
      id: 'box-styled',
      type: 'box',
      left: 15,
      top: 60,
      width: 90,
      height: 50,
      z: 2,
      excludes_text: false,
      properties: {
        stroke_weight_pt: 1.5,
        stroke_color_id: 12,
        fill_color_id: 15,
        fill_tint_pct: 20,
      },
    };

    const doc: PageDocumentRead = {
      page_id: 62,
      page_number: '6',
      page_order: 6,
      width: 280,
      height: 380,
      template_id: null,
      revision: 'a'.repeat(64),
      schema_version: 1,
      frames: [ruleFrame, boxFrame],
      exclusions: [],
      chains: [],
      editor: {},
      placements: [],
      z_order: [
        { kind: 'frame', id: 'rule-styled', z: 1 },
        { kind: 'frame', id: 'box-styled', z: 2 },
      ],
      problems: [],
    };

    render(
      <MantineProvider theme={theme} cssVariablesResolver={resolver}>
        <MaquetacionCanvas
          pageWidthMm={280}
          pageHeightMm={380}
          zoom={1}
          grid={parseBrandGrid({}, 280, 380)}
          showGrid={false}
          snapToGrid={false}
          smartGuidesEnabled={false}
          activeTool="select"
          document={doc}
          ads={[]}
          selected={null}
          canEdit={false}
          brandColors={brandColors}
          onSelect={vi.fn()}
        />
      </MantineProvider>,
    );

    const ruleEl = screen.getByTestId('mq-frame-rule-styled');
    expect(ruleEl.style.backgroundColor).toBe('rgb(255, 13, 25)');

    const boxEl = screen.getByTestId('mq-frame-box-styled');
    expect(boxEl.style.backgroundColor).toBe('rgb(204, 235, 255)');
    expect(boxEl.style.borderColor).toBe('rgb(255, 13, 25)');
  });
});

describe('Fase 3.3 — Cola de salida con timeout y diagnóstico (API-3)', () => {
  it('renders worker_timeout alert with failure_detail and inline Reintentar button', async () => {
    let retryCalled = false;
    server.use(
      http.get(`${API_BASE}/issue-pages/42/layout/print-outputs`, () =>
        HttpResponse.json<PrintOutputRead[]>([
          {
            id: 9005,
            output_number: 1,
            page_number: '6',
            state_id: 66,
            status: 'failed',
            available: false,
            stale: false,
            report: null,
            separations: [],
            failure_code: 'worker_timeout',
            failure_detail: 'El worker de impresión no respondió en 120 s.',
            created_at: '2026-12-06T18:00:00Z',
            completed_at: '2026-12-06T18:02:00Z',
          },
        ]),
      ),
      http.post(`${API_BASE}/issue-pages/42/layout/print-outputs/retry`, () => {
        retryCalled = true;
        return HttpResponse.json({ id: 9006 }, { status: 202 });
      }),
    );

    renderQueryApp(<MaquetacionOutputPanel pageId={42} pageNumber="6" canRetry />);

    const failureAlert = await screen.findByTestId('mq-output-failure-9005');
    expect(failureAlert).toHaveTextContent(/Tiempo de espera agotado/i);
    expect(failureAlert).toHaveTextContent('El worker de impresión no respondió en 120 s.');

    const inlineRetry = screen.getByTestId('mq-retry-output-item-9005');
    fireEvent.click(inlineRetry);

    await waitFor(() => {
      expect(retryCalled).toBe(true);
    });
  });

  it('shows placed article name and article_field label in MaquetacionInspectorPanel', () => {
    const placement = {
      id: 13,
      issue_page_id: 42,
      layout_asset_id: 100,
      placed_asset_id: 901,
      ad_booking_id: null,
      placement_type: 'article_frame',
      element_guid: 'el-13',
      element_name: null,
      frame_id: null,
      frame_order: 0,
      layer_name: null,
      pos_left: 15,
      pos_top: 20,
      width: 90,
      height: 70,
      columns_count: 2,
      content_dx: 0,
      content_dy: 0,
      scale_x: 1,
      scale_y: 1,
      char_capacity: 500,
      overset_height: 0,
      overset_chars: 0,
      overset_lines: 0,
      gutter_mm: 4,
      article_field: 'headline',
      style_role: 'headline',
      style_variant: null,
      style_overrides: null,
      pinned_major_version: null,
      pinned_minor_version: null,
      content_version: null,
    } as unknown as import('@/shared/api/generated').DocumentPlacement;

    render(
      <MantineProvider theme={theme} cssVariablesResolver={resolver}>
        <MaquetacionInspectorPanel
          canEdit
          brandGrid={parseBrandGrid({}, 280, 380)}
          brandColors={brandColors}
          selectedPlacement={placement}
          selectedPlacementAssetName="Crónica central"
          selectedFrame={null}
          selectedExclusion={null}
          chains={[]}
          onUpdatePlacementGeometry={vi.fn()}
          onUpdatePlacementProps={vi.fn()}
          onDeletePlacement={vi.fn()}
          onUpdateFrame={vi.fn()}
          onDeleteFrame={vi.fn()}
          onUpdateExclusion={vi.fn()}
          onDeleteExclusion={vi.fn()}
        />
      </MantineProvider>,
    );

    expect(screen.getByTestId('mq-placement-asset-info')).toHaveTextContent('Crónica central');
    expect(screen.getByTestId('mq-placement-article-field')).toHaveTextContent('Título');
  });
});
