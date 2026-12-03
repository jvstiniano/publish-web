import type { CanvasFrame, DocumentPlacement, PageDocumentRead } from '@/shared/api/generated';
import { clampZoom, PX_PER_MM } from '@/features/maquetacion/constants';

export interface BrandGridSpec {
  columns: number;
  gutterMm: number;
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  baselineMm: number;
}

export interface RectMm {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ColumnRect {
  index: number;
  left: number;
  width: number;
  right: number;
}

export interface SmartGuide {
  orientation: 'vertical' | 'horizontal';
  positionMm: number;
  source: 'grid' | 'box';
}

export interface SnapResult {
  rect: RectMm;
  guides: SmartGuide[];
}

export type ZRenderItem =
  | { kind: 'placement'; id: string; z: number; placement: DocumentPlacement }
  | { kind: 'frame'; id: string; z: number; frame: CanvasFrame };

function readPositiveNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value;
  }
  return fallback;
}

function readNonNegativeNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return value;
  }
  return fallback;
}

/**
 * Extracts brand grid parameters (margins, columns, gutter, baseline in mm)
 * from `BrandRead.grid_config`, falling back to sensible print defaults.
 */
export function parseBrandGrid(
  gridConfig: Record<string, unknown> | null | undefined,
  pageWidthMm = 280,
  pageHeightMm = 380,
): BrandGridSpec {
  const cfg = gridConfig ?? {};
  const margins =
    typeof cfg.margins === 'object' && cfg.margins !== null
      ? (cfg.margins as Record<string, unknown>)
      : {};

  const columns = Math.max(
    1,
    Math.round(readPositiveNumber(cfg.columns ?? cfg.columns_count, 6)),
  );
  const gutterMm = readNonNegativeNumber(cfg.gutter_mm ?? cfg.gutter, 4);
  const baselineMm = readPositiveNumber(cfg.baseline_mm ?? cfg.baseline ?? cfg.leading_mm, 4);

  const defaultMarginX = Math.min(12, Math.max(4, pageWidthMm * 0.04));
  const defaultMarginY = Math.min(15, Math.max(4, pageHeightMm * 0.04));

  const marginTopMm = readNonNegativeNumber(
    cfg.margin_top_mm ?? cfg.margin_top ?? margins.top,
    defaultMarginY,
  );
  const marginBottomMm = readNonNegativeNumber(
    cfg.margin_bottom_mm ?? cfg.margin_bottom ?? margins.bottom,
    defaultMarginY,
  );
  const marginLeftMm = readNonNegativeNumber(
    cfg.margin_left_mm ?? cfg.margin_left ?? cfg.margin_inside_mm ?? margins.left ?? margins.inside,
    defaultMarginX,
  );
  const marginRightMm = readNonNegativeNumber(
    cfg.margin_right_mm ??
      cfg.margin_right ??
      cfg.margin_outside_mm ??
      margins.right ??
      margins.outside,
    defaultMarginX,
  );

  return {
    columns,
    gutterMm,
    marginTopMm,
    marginBottomMm,
    marginLeftMm,
    marginRightMm,
    baselineMm,
  };
}

/** Computes each column's left, width, and right coordinates in mm. */
export function computeColumnRects(grid: BrandGridSpec, pageWidthMm: number): ColumnRect[] {
  const usableWidth = Math.max(
    1,
    pageWidthMm - grid.marginLeftMm - grid.marginRightMm - grid.gutterMm * (grid.columns - 1),
  );
  const colWidth = usableWidth / grid.columns;
  const cols: ColumnRect[] = [];
  for (let i = 0; i < grid.columns; i += 1) {
    const left = roundMm(grid.marginLeftMm + i * (colWidth + grid.gutterMm));
    const right = roundMm(left + colWidth);
    cols.push({
      index: i,
      left,
      width: roundMm(colWidth),
      right,
    });
  }
  return cols;
}

export function roundMm(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Snaps a moving rectangle (in mm) to the brand grid (columns, margins, baseline)
 * and to other boxes' edges & centers, returning the snapped rect and active smart guides.
 */
export function snapRectToGridAndGuides(
  rect: RectMm,
  grid: BrandGridSpec,
  pageWidthMm: number,
  pageHeightMm: number,
  otherRects: RectMm[],
  options: { snapToGrid: boolean; smartGuides: boolean; thresholdMm?: number },
): SnapResult {
  const threshold = options.thresholdMm ?? 2;
  const guides: SmartGuide[] = [];

  let left = rect.left;
  let top = rect.top;
  const width = rect.width;
  const height = rect.height;

  const verticalTargets: Array<{ pos: number; source: 'grid' | 'box' }> = [];
  const horizontalTargets: Array<{ pos: number; source: 'grid' | 'box' }> = [];

  if (options.snapToGrid) {
    const cols = computeColumnRects(grid, pageWidthMm);
    for (const col of cols) {
      verticalTargets.push({ pos: col.left, source: 'grid' });
      verticalTargets.push({ pos: col.right, source: 'grid' });
    }
    horizontalTargets.push({ pos: grid.marginTopMm, source: 'grid' });
    horizontalTargets.push({ pos: roundMm(pageHeightMm - grid.marginBottomMm), source: 'grid' });
  }

  if (options.smartGuides) {
    for (const other of otherRects) {
      verticalTargets.push({ pos: other.left, source: 'box' });
      verticalTargets.push({ pos: roundMm(other.left + other.width / 2), source: 'box' });
      verticalTargets.push({ pos: roundMm(other.left + other.width), source: 'box' });

      horizontalTargets.push({ pos: other.top, source: 'box' });
      horizontalTargets.push({ pos: roundMm(other.top + other.height / 2), source: 'box' });
      horizontalTargets.push({ pos: roundMm(other.top + other.height), source: 'box' });
    }
  }

  // Best horizontal (X) snap among left edge, center, right edge
  let bestDx = threshold + 1;
  let bestXGuide: SmartGuide | null = null;
  let snappedLeft = left;

  const xCandidates = [
    { value: left, apply: (t: number) => t },
    { value: left + width / 2, apply: (t: number) => t - width / 2 },
    { value: left + width, apply: (t: number) => t - width },
  ];

  for (const target of verticalTargets) {
    for (const cand of xCandidates) {
      const dist = Math.abs(cand.value - target.pos);
      if (dist <= threshold && dist < bestDx) {
        bestDx = dist;
        snappedLeft = cand.apply(target.pos);
        bestXGuide = { orientation: 'vertical', positionMm: target.pos, source: target.source };
      }
    }
  }
  left = roundMm(snappedLeft);
  if (bestXGuide) {
    guides.push(bestXGuide);
  }

  // Best vertical (Y) snap among top edge, center, bottom edge
  let bestDy = threshold + 1;
  let bestYGuide: SmartGuide | null = null;
  let snappedTop = top;

  const yCandidates = [
    { value: top, apply: (t: number) => t },
    { value: top + height / 2, apply: (t: number) => t - height / 2 },
    { value: top + height, apply: (t: number) => t - height },
  ];

  for (const target of horizontalTargets) {
    for (const cand of yCandidates) {
      const dist = Math.abs(cand.value - target.pos);
      if (dist <= threshold && dist < bestDy) {
        bestDy = dist;
        snappedTop = cand.apply(target.pos);
        bestYGuide = { orientation: 'horizontal', positionMm: target.pos, source: target.source };
      }
    }
  }

  // Baseline snap when no strong guide matched and grid snap is on
  if (!bestYGuide && options.snapToGrid && grid.baselineMm > 0) {
    const relativeTop = top - grid.marginTopMm;
    const nearestStep = Math.round(relativeTop / grid.baselineMm) * grid.baselineMm;
    const baselineTarget = roundMm(grid.marginTopMm + nearestStep);
    if (Math.abs(top - baselineTarget) <= Math.min(threshold, grid.baselineMm / 2)) {
      snappedTop = baselineTarget;
    }
  }

  top = roundMm(snappedTop);
  if (bestYGuide) {
    guides.push(bestYGuide);
  }

  return {
    rect: { left, top, width: roundMm(width), height: roundMm(height) },
    guides,
  };
}

/**
 * Resolves `PageDocumentRead.z_order` into an ordered list of renderable items
 * (placements and canvas frames), appending any items omitted from `z_order`.
 */
export function buildZOrderedItems(doc: PageDocumentRead | null | undefined): ZRenderItem[] {
  if (!doc) return [];

  const placementById = new Map<string, DocumentPlacement>();
  for (const p of doc.placements ?? []) {
    placementById.set(String(p.id), p);
  }

  const frameById = new Map<string, CanvasFrame>();
  for (const f of doc.frames ?? []) {
    frameById.set(f.id, f);
  }

  const seenPlacements = new Set<string>();
  const seenFrames = new Set<string>();
  const result: ZRenderItem[] = [];

  const sortedZ = [...(doc.z_order ?? [])].sort((a, b) => a.z - b.z);
  for (const entry of sortedZ) {
    if (entry.kind === 'placement') {
      const p = placementById.get(entry.id);
      if (p && !seenPlacements.has(entry.id)) {
        seenPlacements.add(entry.id);
        result.push({ kind: 'placement', id: entry.id, z: entry.z, placement: p });
      }
    } else if (entry.kind === 'frame') {
      const f = frameById.get(entry.id);
      if (f && !seenFrames.has(entry.id)) {
        seenFrames.add(entry.id);
        result.push({ kind: 'frame', id: entry.id, z: entry.z, frame: f });
      }
    }
  }

  let fallbackZ = result.length > 0 ? result[result.length - 1].z + 1 : 0;
  for (const [id, p] of placementById) {
    if (!seenPlacements.has(id)) {
      result.push({ kind: 'placement', id, z: fallbackZ++, placement: p });
    }
  }
  for (const [id, f] of frameById) {
    if (!seenFrames.has(id)) {
      result.push({ kind: 'frame', id, z: f.z ?? fallbackZ++, frame: f });
    }
  }

  return result;
}

/** Computes the zoom factor to fit the page inside the available viewport (Ctrl+0). */
export function computeFitZoom(
  viewportWidthPx: number,
  viewportHeightPx: number,
  pageWidthMm: number,
  pageHeightMm: number,
  paddingPx = 48,
): number {
  const availW = Math.max(100, viewportWidthPx - paddingPx * 2);
  const availH = Math.max(100, viewportHeightPx - paddingPx * 2);
  const pageW = Math.max(1, pageWidthMm * PX_PER_MM);
  const pageH = Math.max(1, pageHeightMm * PX_PER_MM);
  return clampZoom(Math.min(availW / pageW, availH / pageH));
}
