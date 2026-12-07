import { MantineProvider } from '@mantine/core';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MaquetacionCanvas } from '@/features/maquetacion/components/MaquetacionCanvas';
import { parseBrandGrid } from '@/features/maquetacion/utils/canvasGeometry';
import { formatFolioPreview } from '@/features/maquetacion/utils/documentState';
import type { ColorRead, FolioConfig, PageDocumentRead } from '@/shared/api/generated';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import '@/shared/i18n';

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
