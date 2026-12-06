import type { CanvasSlotView } from '@/features/maquetacion/components/MaquetacionCanvas';
import type { BrandGridSpec, RectMm } from '@/features/maquetacion/utils/canvasGeometry';
import { computeColumnRects, roundMm } from '@/features/maquetacion/utils/canvasGeometry';
import type {
  CanvasFrame,
  CanvasRead,
  Exclusion,
  JsonValue,
  PageDocumentRead,
} from '@/shared/api/generated';

export interface CanvasDocumentV1 {
  schema_version: 1;
  frames: CanvasFrame[];
  exclusions: Exclusion[];
  chains: number[][];
  slots: CanvasSlotView[];
  editor: Record<string, JsonValue>;
}

function parseSlotsFromState(state: Record<string, JsonValue> | undefined): CanvasSlotView[] {
  const raw = state?.slots;
  if (!Array.isArray(raw)) return [];
  const slots: CanvasSlotView[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.id !== 'string') continue;
    const left = typeof obj.left === 'number' ? obj.left : 0;
    const top = typeof obj.top === 'number' ? obj.top : 0;
    const width = typeof obj.width === 'number' ? obj.width : 60;
    const height = typeof obj.height === 'number' ? obj.height : 40;
    const role = typeof obj.role === 'string' ? obj.role : undefined;
    slots.push({ id: obj.id, left, top, width, height, role });
  }
  return slots;
}

/** Builds the canonical v1 document model from `CanvasRead` + `PageDocumentRead`. */
export function parseCanvasDocument(
  canvas: CanvasRead | null | undefined,
  doc: PageDocumentRead | null | undefined,
): CanvasDocumentV1 {
  const state = (canvas?.web_canvas_state ?? {}) as Record<string, JsonValue>;
  return {
    schema_version: 1,
    frames: doc?.frames ?? (Array.isArray(state.frames) ? (state.frames as unknown as CanvasFrame[]) : []),
    exclusions:
      doc?.exclusions ??
      (Array.isArray(state.exclusions) ? (state.exclusions as unknown as Exclusion[]) : []),
    chains:
      doc?.chains ??
      (Array.isArray(state.chains) ? (state.chains as unknown as number[][]) : []),
    slots: parseSlotsFromState(state),
    editor:
      doc?.editor ??
      (typeof state.editor === 'object' && state.editor !== null && !Array.isArray(state.editor)
        ? (state.editor as Record<string, JsonValue>)
        : {}),
  };
}

/** Serializes the v1 document for `PUT /issue-pages/{id}/layout/canvas` (references only, §4.3). */
export function buildCanvasSaveState(doc: CanvasDocumentV1): Record<string, JsonValue> {
  const payload: Record<string, JsonValue> = {
    schema_version: 1,
    frames: doc.frames as unknown as JsonValue,
    exclusions: doc.exclusions as unknown as JsonValue,
    chains: doc.chains as unknown as JsonValue,
    editor: doc.editor as unknown as JsonValue,
  };
  if (doc.slots.length > 0) {
    payload.slots = doc.slots as unknown as JsonValue;
  }
  return payload;
}

export function isCanvasDraftEmptyForTemplate(canvas: CanvasRead | null | undefined): boolean {
  if (!canvas?.web_canvas_state) return true;
  const keys = Object.keys(canvas.web_canvas_state);
  if (keys.length === 0) return true;
  const frames = canvas.web_canvas_state.frames;
  const exclusions = canvas.web_canvas_state.exclusions;
  const chains = canvas.web_canvas_state.chains;
  const slots = canvas.web_canvas_state.slots;
  const hasFrames = Array.isArray(frames) && frames.length > 0;
  const hasExclusions = Array.isArray(exclusions) && exclusions.length > 0;
  const hasChains = Array.isArray(chains) && chains.length > 0;
  const hasSlots = Array.isArray(slots) && slots.length > 0;
  return !hasFrames && !hasExclusions && !hasChains && !hasSlots;
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createDefaultFrame(
  tool: 'rule' | 'box' | 'folio',
  xMm: number,
  yMm: number,
  nextZ: number,
  pageWidthMm: number,
): CanvasFrame {
  if (tool === 'rule') {
    return {
      id: makeId('rule'),
      type: 'rule',
      left: roundMm(xMm),
      top: roundMm(yMm),
      width: 60,
      height: 0.5,
      z: nextZ,
      properties: { stroke_mm: 0.5 },
    };
  }
  if (tool === 'folio') {
    return {
      id: makeId('folio'),
      type: 'folio',
      left: 12,
      top: roundMm(yMm),
      width: Math.max(40, roundMm(pageWidthMm - 24)),
      height: 8,
      z: nextZ,
      properties: {},
    };
  }
  return {
    id: makeId('box'),
    type: 'box',
    left: roundMm(xMm),
    top: roundMm(yMm),
    width: 60,
    height: 40,
    z: nextZ,
    excludes_text: false,
    properties: {},
  };
}

export function createFrameFromRect(
  tool: 'rule' | 'box',
  rect: RectMm,
  nextZ: number,
): CanvasFrame {
  if (tool === 'rule') {
    const isHorizontal = rect.width >= rect.height;
    return {
      id: makeId('rule'),
      type: 'rule',
      left: roundMm(rect.left),
      top: roundMm(rect.top),
      width: isHorizontal ? Math.max(4, roundMm(rect.width)) : 0.5,
      height: isHorizontal ? 0.5 : Math.max(4, roundMm(rect.height)),
      z: nextZ,
      properties: { stroke_mm: 0.5 },
    };
  }
  return {
    id: makeId('box'),
    type: 'box',
    left: roundMm(rect.left),
    top: roundMm(rect.top),
    width: Math.max(4, roundMm(rect.width)),
    height: Math.max(4, roundMm(rect.height)),
    z: nextZ,
    excludes_text: false,
    properties: {},
  };
}

function rectsOverlap(a: RectMm, b: RectMm, paddingMm = 1): boolean {
  return (
    a.left < b.left + b.width + paddingMm &&
    a.left + a.width + paddingMm > b.left &&
    a.top < b.top + b.height + paddingMm &&
    a.top + a.height + paddingMm > b.top
  );
}

/**
 * Finds the first grid-aligned position on the page that does not overlap existing items.
 * Falls back to a gentle cascade offset when the page is full.
 */
export function findFreePlacementPosition(
  existingRects: RectMm[],
  widthMm: number,
  heightMm: number,
  pageWidthMm: number,
  pageHeightMm: number,
  grid: BrandGridSpec,
): { left: number; top: number } {
  const columns = computeColumnRects(grid, pageWidthMm);
  const maxLeft = Math.max(grid.marginLeftMm, pageWidthMm - grid.marginRightMm - widthMm);
  const maxTop = Math.max(grid.marginTopMm, pageHeightMm - grid.marginBottomMm - heightMm);
  const candidateXs = Array.from(
    new Set(columns.map((c) => roundMm(Math.min(c.left, maxLeft)))),
  );
  if (candidateXs.length === 0) candidateXs.push(roundMm(grid.marginLeftMm));

  const stepY = Math.max(10, Math.round(grid.baselineMm * 4));
  for (let y = grid.marginTopMm; y <= maxTop + 0.5; y += stepY) {
    const top = roundMm(Math.min(y, maxTop));
    for (const left of candidateXs) {
      const candidate: RectMm = { left, top, width: widthMm, height: heightMm };
      if (!existingRects.some((r) => rectsOverlap(candidate, r))) {
        return { left, top };
      }
    }
  }

  const cascade = (existingRects.length % 5) * 10;
  return {
    left: roundMm(Math.min(grid.marginLeftMm + cascade, maxLeft)),
    top: roundMm(Math.min(grid.marginTopMm + cascade, maxTop)),
  };
}

export function createDefaultExclusion(xMm: number, yMm: number): Exclusion {
  return {
    id: makeId('excl'),
    left: roundMm(xMm),
    top: roundMm(yMm),
    width: 40,
    height: 30,
  };
}

/**
 * Links two placements belonging to the same article in `chains` (§4.4).
 * Prevents self-links and duplicate entries.
 */
export function linkPlacementsInChains(
  chains: number[][],
  fromId: number,
  toId: number,
): number[][] {
  if (fromId === toId) return chains;

  const cloned = chains.map((c) => [...c]);
  const fromChainIdx = cloned.findIndex((c) => c.includes(fromId));
  const toChainIdx = cloned.findIndex((c) => c.includes(toId));

  // Already in the same chain -> ignore to avoid cycles
  if (fromChainIdx !== -1 && fromChainIdx === toChainIdx) {
    return chains;
  }

  if (fromChainIdx !== -1 && toChainIdx !== -1) {
    // Merge toChain onto end of fromChain
    cloned[fromChainIdx] = [...cloned[fromChainIdx], ...cloned[toChainIdx]];
    cloned.splice(toChainIdx, 1);
    return cloned;
  }

  if (fromChainIdx !== -1) {
    cloned[fromChainIdx].push(toId);
    return cloned;
  }

  if (toChainIdx !== -1) {
    cloned[toChainIdx].unshift(fromId);
    return cloned;
  }

  cloned.push([fromId, toId]);
  return cloned;
}

export function removePlacementFromChains(chains: number[][], placementId: number): number[][] {
  return chains
    .map((c) => c.filter((id) => id !== placementId))
    .filter((c) => c.length >= 2);
}

/**
 * Formats the folio preview string mirrored by page parity per MQ-D3:
 * - Even page (left-aligned): `12 | Jueves, 3 de diciembre de 2026 | La República`
 * - Odd page (right-aligned): `La República | Jueves, 3 de diciembre de 2026 | 12`
 */
export function formatFolioPreview(
  pageNumber: string,
  pageOrder: number,
  issueDateIso: string | null | undefined,
  brandName: string | null | undefined,
): { text: string; parity: 'even' | 'odd' } {
  const parity: 'even' | 'odd' = pageOrder % 2 === 0 ? 'even' : 'odd';

  let formattedDate = '';
  if (issueDateIso) {
    const parsed = new Date(`${issueDateIso.slice(0, 10)}T12:00:00Z`);
    if (!Number.isNaN(parsed.getTime())) {
      const raw = new Intl.DateTimeFormat('es-ES', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(parsed);
      formattedDate = raw.charAt(0).toUpperCase() + raw.slice(1);
    }
  }

  const parts = [pageNumber, formattedDate, brandName ?? ''].filter((p) => p.trim().length > 0);
  if (parity === 'odd') {
    parts.reverse();
  }
  return {
    text: parts.join(' | '),
    parity,
  };
}
