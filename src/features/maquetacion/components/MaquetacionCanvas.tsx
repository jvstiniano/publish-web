import { IconPin } from '@tabler/icons-react';
import { useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import type { SmartImagePlacementConfig } from '@/features/maquetacion/components/MaquetacionContentPanel';
import {
  ELEMENT_LABEL_LABELS,
  PX_PER_MM,
  getBoxElementLabel,
  type MaquetacionTool,
} from '@/features/maquetacion/constants';
import {
  buildZOrderedItems,
  computeColumnRects,
  roundMm,
  snapRectToGridAndGuides,
  type BrandGridSpec,
  type RectMm,
  type SmartGuide,
} from '@/features/maquetacion/utils/canvasGeometry';
import type {
  AnnotationRead,
  CanvasAdRead,
  CanvasFrame,
  ColorRead,
  DocumentPlacement,
  Exclusion,
  PageDocumentRead,
} from '@/shared/api/generated';
import { cmykToCssRgb, cmykWithTintToCssRgb } from '@/shared/utils/cmyk';
import type { FolioPreviewResult, FolioPreviewSlotItem } from '@/shared/utils/folio';

export type SelectedCanvasTarget =
  | { kind: 'placement'; id: number }
  | { kind: 'frame'; id: string }
  | { kind: 'exclusion'; id: string }
  | null;

export interface CanvasSlotView {
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
  role?: string;
}

export interface MaquetacionCanvasProps {
  pageWidthMm: number;
  pageHeightMm: number;
  zoom: number;
  grid: BrandGridSpec;
  showGrid: boolean;
  snapToGrid: boolean;
  smartGuidesEnabled: boolean;
  activeTool: MaquetacionTool;
  document: PageDocumentRead | null;
  framesOverride?: CanvasFrame[];
  exclusionsOverride?: Exclusion[];
  chainsOverride?: number[][];
  showAllChains?: boolean;
  slots?: CanvasSlotView[];
  ads?: CanvasAdRead[];
  selected: SelectedCanvasTarget;
  selectedBoxIds?: string[];
  canEdit: boolean;
  /** Preview image URLs keyed by placement ID (article PNG or image rendition). */
  placementPreviewUrls?: Record<number, string>;
  /** Preview error messages keyed by placement ID when typographic composition fails. */
  placementPreviewErrors?: Record<number, string>;
  /** Placement IDs that should display the red `+` overset badge (§4.5). */
  oversetPlacementIds?: Set<number>;
  /** Formatted folio preview string per MQ-D3. */
  folioPreviewText?: string;
  folioParity?: 'even' | 'odd';
  /** Structured 3-slot folio preview from BrandRead.folio_config (API-1). */
  folioPreview?: FolioPreviewResult | null;
  /** Brand CMYK color catalog for folio rules and frame stroke/fill rendering. */
  brandColors?: ColorRead[];
  /** Active chain-linking source placement ID (MQ2). */
  linkingFromPlacementId?: number | null;
  /** Unresolved non-printable sticky notes anchored on the page. */
  stickyNotes?: AnnotationRead[];
  selectedNoteId?: number | null;
  onPlaceNoteAtPoint?: (xMm: number, yMm: number) => void;
  onSelectNote?: (note: AnnotationRead) => void;
  onSelect: (target: SelectedCanvasTarget) => void;
  onToggleSelectBox?: (frameId: string, additive: boolean) => void;
  onDropImageOnBox?: (
    assetId: number,
    frame: CanvasFrame,
    smartImage?: SmartImagePlacementConfig,
  ) => void;
  onDropArticleOnBox?: (assetId: number, frame: CanvasFrame) => void;
  onMovePlacementCommit?: (placement: DocumentPlacement, nextRect: RectMm) => void;
  onMoveFrameCommit?: (frame: CanvasFrame, nextRect: RectMm) => void;
  onMoveExclusionCommit?: (exclusion: Exclusion, nextRect: RectMm) => void;
  onCreateAtPoint?: (tool: 'rule' | 'box' | 'folio' | 'exclusion', xMm: number, yMm: number) => void;
  onCreateRect?: (tool: 'rule' | 'box', rect: RectMm) => void;
  onDoubleClickPlacement?: (placement: DocumentPlacement) => void;
  onChainPortClick?: (placement: DocumentPlacement) => void;
  onDropAssetOnCanvas?: (
    assetId: number,
    xMm: number,
    yMm: number,
    slotId?: string,
    assetType?: string,
    smartImage?: SmartImagePlacementConfig,
  ) => void;
  onDirectSelectDragCommit?: (
    placement: DocumentPlacement,
    dxMm: number,
    dyMm: number,
  ) => void;
  onDirectSelectScaleCommit?: (
    placement: DocumentPlacement,
    scaleX: number,
    scaleY: number,
  ) => void;
}

interface DragSession {
  mode: 'move' | 'resize' | 'direct_pan' | 'direct_scale';
  targetKind: 'placement' | 'frame' | 'exclusion';
  targetKey: string;
  startClientX: number;
  startClientY: number;
  initialRect: RectMm;
  currentRect: RectMm;
  initialScaleX?: number;
  initialScaleY?: number;
  currentScaleX?: number;
  currentScaleY?: number;
  placement?: DocumentPlacement;
  frame?: CanvasFrame;
  exclusion?: Exclusion;
}

interface DrawSession {
  tool: 'rule' | 'box';
  startXMm: number;
  startYMm: number;
  currentXMm: number;
  currentYMm: number;
}

function renderFolioSlotItems(
  items: FolioPreviewSlotItem[],
  frameId: string,
  pxScale: number,
) {
  let sawText = false;
  return items.map((item, idx) => {
    if (item.kind === 'section_band') {
      return (
        <span
          key={`band-${idx}`}
          data-testid={`mq-folio-section-band-${frameId}`}
          style={{
            display: 'inline-block',
            width: `${Math.max(4, item.widthMm * pxScale)}px`,
            height: '75%',
            minHeight: 8,
            backgroundColor: item.color,
            flexShrink: 0,
          }}
        />
      );
    }
    const prefix = sawText ? ' · ' : '';
    sawText = true;
    return (
      <span
        key={`txt-${idx}`}
        style={{
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {prefix}
        {item.text}
      </span>
    );
  });
}

export function MaquetacionCanvas({
  pageWidthMm,
  pageHeightMm,
  zoom,
  grid,
  showGrid,
  snapToGrid,
  smartGuidesEnabled,
  activeTool,
  document: pageDoc,
  framesOverride,
  exclusionsOverride,
  chainsOverride,
  showAllChains = false,
  slots = [],
  ads = [],
  selected,
  selectedBoxIds = [],
  canEdit,
  placementPreviewUrls = {},
  placementPreviewErrors = {},
  oversetPlacementIds,
  folioPreviewText,
  folioParity = 'even',
  folioPreview = null,
  brandColors = [],
  linkingFromPlacementId = null,
  stickyNotes = [],
  selectedNoteId = null,
  onPlaceNoteAtPoint,
  onSelectNote,
  onSelect,
  onToggleSelectBox,
  onDropImageOnBox,
  onDropArticleOnBox,
  onMovePlacementCommit,
  onMoveFrameCommit,
  onMoveExclusionCommit,
  onCreateAtPoint,
  onCreateRect,
  onDoubleClickPlacement,
  onChainPortClick,
  onDropAssetOnCanvas,
  onDirectSelectDragCommit,
  onDirectSelectScaleCommit,
}: MaquetacionCanvasProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const suppressNextStageClickRef = useRef(false);
  const [drag, setDrag] = useState<DragSession | null>(null);
  const [drawSession, setDrawSession] = useState<DrawSession | null>(null);
  const [activeGuides, setActiveGuides] = useState<SmartGuide[]>([]);

  const pxScale = PX_PER_MM * zoom;
  const pageWidthPx = Math.round(pageWidthMm * pxScale);
  const pageHeightPx = Math.round(pageHeightMm * pxScale);
  const brandColorMap = useMemo(
    () => new Map(brandColors.map((color) => [color.id, color])),
    [brandColors],
  );

  const effectiveDoc = useMemo<PageDocumentRead | null>(() => {
    if (!pageDoc) return null;
    if (!framesOverride) return pageDoc;
    return { ...pageDoc, frames: framesOverride };
  }, [framesOverride, pageDoc]);

  const zItems = useMemo(() => buildZOrderedItems(effectiveDoc), [effectiveDoc]);
  const columns = useMemo(() => computeColumnRects(grid, pageWidthMm), [grid, pageWidthMm]);
  const exclusions = exclusionsOverride ?? pageDoc?.exclusions ?? [];
  const effectiveChains = useMemo(
    () => chainsOverride ?? pageDoc?.chains ?? [],
    [chainsOverride, pageDoc?.chains],
  );

  const chainedIds = useMemo(() => {
    const set = new Set<number>();
    for (const chain of effectiveChains) {
      for (const id of chain) set.add(id);
    }
    return set;
  }, [effectiveChains]);

  const visibleChainSegments = useMemo(() => {
    const placementsById = new Map((pageDoc?.placements ?? []).map((p) => [p.id, p]));
    const segments: Array<{
      fromId: number;
      toId: number;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    }> = [];
    for (const chain of effectiveChains) {
      if (chain.length < 2) continue;
      const shouldShow =
        showAllChains ||
        (selected?.kind === 'placement' && chain.includes(selected.id));
      if (!shouldShow) continue;
      for (let i = 0; i < chain.length - 1; i += 1) {
        const fromId = chain[i];
        const toId = chain[i + 1];
        const from = placementsById.get(fromId);
        const to = placementsById.get(toId);
        if (!from || !to) continue;
        segments.push({
          fromId,
          toId,
          x1: roundMm(from.pos_left + from.width),
          y1: roundMm(from.pos_top + from.height * 0.85),
          x2: roundMm(to.pos_left),
          y2: roundMm(to.pos_top + to.height * 0.15),
        });
      }
    }
    return segments;
  }, [effectiveChains, pageDoc?.placements, selected, showAllChains]);

  const allRects = useMemo(() => {
    const list: Array<{ key: string; rect: RectMm }> = [];
    for (const item of zItems) {
      if (item.kind === 'placement') {
        list.push({
          key: `placement:${item.placement.id}`,
          rect: {
            left: item.placement.pos_left,
            top: item.placement.pos_top,
            width: item.placement.width,
            height: item.placement.height,
          },
        });
      } else {
        list.push({
          key: `frame:${item.frame.id}`,
          rect: {
            left: item.frame.left,
            top: item.frame.top,
            width: item.frame.width,
            height: item.frame.height,
          },
        });
      }
    }
    return list;
  }, [zItems]);

  const startDrag = (
    event: PointerEvent<HTMLElement>,
    mode: 'move' | 'resize' | 'direct_pan' | 'direct_scale',
    targetKind: 'placement' | 'frame' | 'exclusion',
    targetKey: string,
    initialRect: RectMm,
    payload: { placement?: DocumentPlacement; frame?: CanvasFrame; exclusion?: Exclusion },
  ) => {
    if (!canEdit) return;
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const scaleX = payload.placement?.scale_x ?? 1;
    const scaleY = payload.placement?.scale_y ?? 1;
    setDrag({
      mode,
      targetKind,
      targetKey,
      startClientX: event.clientX,
      startClientY: event.clientY,
      initialRect,
      currentRect: initialRect,
      initialScaleX: scaleX,
      initialScaleY: scaleY,
      currentScaleX: scaleX,
      currentScaleY: scaleY,
      ...payload,
    });
  };

  const handleStagePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.target !== stageRef.current) return;
    if (event.button !== 0) return;
    if (!canEdit || (activeTool !== 'rule' && activeTool !== 'box')) return;
    const bounds = stageRef.current.getBoundingClientRect();
    const xMm = roundMm(Math.max(0, (event.clientX - bounds.left) / pxScale));
    const yMm = roundMm(Math.max(0, (event.clientY - bounds.top) / pxScale));
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDrawSession({
      tool: activeTool,
      startXMm: xMm,
      startYMm: yMm,
      currentXMm: xMm,
      currentYMm: yMm,
    });
  };

  const handleStagePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (drawSession && stageRef.current) {
      const bounds = stageRef.current.getBoundingClientRect();
      const xMm = roundMm(Math.max(0, (event.clientX - bounds.left) / pxScale));
      const yMm = roundMm(Math.max(0, (event.clientY - bounds.top) / pxScale));
      setDrawSession({
        ...drawSession,
        currentXMm: xMm,
        currentYMm: yMm,
      });
      return;
    }

    if (!drag) return;
    const dxMm = (event.clientX - drag.startClientX) / pxScale;
    const dyMm = (event.clientY - drag.startClientY) / pxScale;

    if (drag.mode === 'direct_pan') {
      setDrag({
        ...drag,
        currentRect: {
          ...drag.initialRect,
          left: roundMm(drag.initialRect.left + dxMm),
          top: roundMm(drag.initialRect.top + dyMm),
        },
      });
      return;
    }

    if (drag.mode === 'direct_scale') {
      const baseScaleX = drag.initialScaleX ?? 1;
      const baseScaleY = drag.initialScaleY ?? 1;
      const factorX = Math.max(0.1, (drag.initialRect.width + dxMm) / Math.max(1, drag.initialRect.width));
      const rawFactorY = Math.max(
        0.1,
        (drag.initialRect.height + dyMm) / Math.max(1, drag.initialRect.height),
      );
      const factorY = event.shiftKey ? factorX : rawFactorY;
      setDrag({
        ...drag,
        currentScaleX: Math.max(0.1, Math.round(baseScaleX * factorX * 100) / 100),
        currentScaleY: Math.max(0.1, Math.round(baseScaleY * factorY * 100) / 100),
      });
      return;
    }

    if (drag.mode === 'move') {
      const rawRect: RectMm = {
        left: roundMm(drag.initialRect.left + dxMm),
        top: roundMm(drag.initialRect.top + dyMm),
        width: drag.initialRect.width,
        height: drag.initialRect.height,
      };
      const otherRects = allRects
        .filter((entry) => entry.key !== drag.targetKey)
        .map((entry) => entry.rect);
      const snapped = snapRectToGridAndGuides(
        rawRect,
        grid,
        pageWidthMm,
        pageHeightMm,
        otherRects,
        { snapToGrid, smartGuides: smartGuidesEnabled },
      );
      setActiveGuides(snapped.guides);
      setDrag({ ...drag, currentRect: snapped.rect });
      return;
    }

    // resize
    const nextWidth = Math.max(4, roundMm(drag.initialRect.width + dxMm));
    const nextHeight = Math.max(1, roundMm(drag.initialRect.height + dyMm));
    setDrag({
      ...drag,
      currentRect: {
        ...drag.initialRect,
        width: nextWidth,
        height: nextHeight,
      },
    });
  };

  const finishDrag = () => {
    if (drawSession) {
      const finishedDraw = drawSession;
      setDrawSession(null);
      const dx = Math.abs(finishedDraw.currentXMm - finishedDraw.startXMm);
      const dy = Math.abs(finishedDraw.currentYMm - finishedDraw.startYMm);
      if (Math.max(dx, dy) >= 3 && onCreateRect) {
        suppressNextStageClickRef.current = true;
        const left = roundMm(Math.min(finishedDraw.startXMm, finishedDraw.currentXMm));
        const top = roundMm(Math.min(finishedDraw.startYMm, finishedDraw.currentYMm));
        if (finishedDraw.tool === 'rule') {
          const isHorizontal = dx >= dy;
          onCreateRect('rule', {
            left,
            top: isHorizontal ? roundMm(finishedDraw.startYMm) : top,
            width: isHorizontal ? Math.max(4, roundMm(dx)) : 0.5,
            height: isHorizontal ? 0.5 : Math.max(4, roundMm(dy)),
          });
        } else {
          onCreateRect('box', {
            left,
            top,
            width: Math.max(4, roundMm(dx)),
            height: Math.max(4, roundMm(dy)),
          });
        }
      }
      return;
    }

    if (!drag) return;
    const finished = drag;
    setDrag(null);
    setActiveGuides([]);

    if (finished.mode === 'direct_scale' && finished.placement && onDirectSelectScaleCommit) {
      const nextScaleX = finished.currentScaleX ?? finished.initialScaleX ?? 1;
      const nextScaleY = finished.currentScaleY ?? finished.initialScaleY ?? 1;
      if (nextScaleX !== finished.initialScaleX || nextScaleY !== finished.initialScaleY) {
        onDirectSelectScaleCommit(finished.placement, nextScaleX, nextScaleY);
      }
      return;
    }

    const moved =
      finished.currentRect.left !== finished.initialRect.left ||
      finished.currentRect.top !== finished.initialRect.top ||
      finished.currentRect.width !== finished.initialRect.width ||
      finished.currentRect.height !== finished.initialRect.height;

    if (!moved) return;

    if (finished.mode === 'direct_pan' && finished.placement && onDirectSelectDragCommit) {
      const dxMm = roundMm(finished.currentRect.left - finished.initialRect.left);
      const dyMm = roundMm(finished.currentRect.top - finished.initialRect.top);
      onDirectSelectDragCommit(finished.placement, dxMm, dyMm);
      return;
    }

    if (finished.targetKind === 'placement' && finished.placement && onMovePlacementCommit) {
      onMovePlacementCommit(finished.placement, finished.currentRect);
    } else if (finished.targetKind === 'frame' && finished.frame && onMoveFrameCommit) {
      onMoveFrameCommit(finished.frame, finished.currentRect);
    } else if (finished.targetKind === 'exclusion' && finished.exclusion && onMoveExclusionCommit) {
      onMoveExclusionCommit(finished.exclusion, finished.currentRect);
    }
  };

  const clientToMm = (clientX: number, clientY: number): { xMm: number; yMm: number } | null => {
    if (!stageRef.current) return null;
    const bounds = stageRef.current.getBoundingClientRect();
    return {
      xMm: roundMm(Math.max(0, (clientX - bounds.left) / pxScale)),
      yMm: roundMm(Math.max(0, (clientY - bounds.top) / pxScale)),
    };
  };

  const handleStageClick = (event: MouseEvent<HTMLDivElement>) => {
    if (suppressNextStageClickRef.current) {
      suppressNextStageClickRef.current = false;
      return;
    }
    if (event.target !== stageRef.current) return;
    if (
      canEdit &&
      onCreateAtPoint &&
      (activeTool === 'rule' ||
        activeTool === 'box' ||
        activeTool === 'folio' ||
        activeTool === 'exclusion')
    ) {
      const pt = clientToMm(event.clientX, event.clientY);
      if (!pt) return;
      onCreateAtPoint(activeTool, pt.xMm, pt.yMm);
      return;
    }
    onSelect(null);
  };

  return (
    <div
      id="maquetacion-canvas"
      ref={stageRef}
      className="mq-page-stage"
      data-testid="maquetacion-page-stage"
      data-width-mm={String(pageWidthMm)}
      data-height-mm={String(pageHeightMm)}
      data-zoom={String(zoom)}
      style={{
        width: `${pageWidthPx}px`,
        height: `${pageHeightPx}px`,
        cursor: activeTool === 'note' ? 'crosshair' : undefined,
      }}
      onClickCapture={(e) => {
        if (activeTool !== 'note' || !onPlaceNoteAtPoint) return;
        const targetEl = e.target as HTMLElement | null;
        if (targetEl?.closest('[data-testid="mq-sticky-notes-layer"]')) return;
        const pt = clientToMm(e.clientX, e.clientY);
        if (!pt) return;
        e.stopPropagation();
        e.preventDefault();
        onPlaceNoteAtPoint(pt.xMm, pt.yMm);
      }}
      onClick={handleStageClick}
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onDragOver={(e) => {
        if (!canEdit) return;
        e.preventDefault();
      }}
      onDrop={(e) => {
        if (!canEdit || !onDropAssetOnCanvas || !stageRef.current) return;
        e.preventDefault();
        const rawAssetId = Number(e.dataTransfer.getData('application/x-mypublish-asset-id'));
        if (!Number.isFinite(rawAssetId) || rawAssetId <= 0) return;
        const assetType = e.dataTransfer.getData('application/x-mypublish-asset-type') || undefined;
        let smartImage: SmartImagePlacementConfig | undefined;
        const rawSmart = e.dataTransfer.getData('application/x-mypublish-smart-image');
        if (rawSmart) {
          try {
            smartImage = JSON.parse(rawSmart) as SmartImagePlacementConfig;
          } catch {
            smartImage = undefined;
          }
        }
        const bounds = stageRef.current.getBoundingClientRect();
        const xMm = roundMm(Math.max(0, (e.clientX - bounds.left) / pxScale));
        const yMm = roundMm(Math.max(0, (e.clientY - bounds.top) / pxScale));
        onDropAssetOnCanvas(rawAssetId, xMm, yMm, undefined, assetType, smartImage);
      }}
    >
      {/* Template slots (empty placeholders) */}
      {slots.map((slot) => (
        <div
          key={`slot-${slot.id}`}
          className="mq-item mq-item--slot"
          data-testid={`mq-slot-${slot.id}`}
          style={{
            left: `${slot.left * pxScale}px`,
            top: `${slot.top * pxScale}px`,
            width: `${slot.width * pxScale}px`,
            height: `${slot.height * pxScale}px`,
            zIndex: 1,
          }}
          onDragOver={(e) => {
            if (!canEdit) return;
            e.preventDefault();
            e.stopPropagation();
          }}
          onDrop={(e) => {
            if (!canEdit || !onDropAssetOnCanvas) return;
            e.preventDefault();
            e.stopPropagation();
            const rawAssetId = Number(e.dataTransfer.getData('application/x-mypublish-asset-id'));
            if (!Number.isFinite(rawAssetId) || rawAssetId <= 0) return;
            const assetType =
              e.dataTransfer.getData('application/x-mypublish-asset-type') || undefined;
            onDropAssetOnCanvas(rawAssetId, slot.left, slot.top, slot.id, assetType);
          }}
        >
          <span style={{ fontSize: 10, padding: 2, color: 'var(--mp-info)', display: 'block' }}>
            Hueco: {slot.role ?? slot.id}
          </span>
        </div>
      ))}

      {/* Approved read-only ads (§4.2) */}
      {ads.map((ad) => (
        <div
          key={`ad-${ad.booking_id}`}
          className="mq-item mq-item--ad"
          data-testid={`mq-ad-${ad.booking_id}`}
          style={{
            left: `${ad.pos_left * pxScale}px`,
            top: `${ad.pos_top * pxScale}px`,
            width: `${ad.width * pxScale}px`,
            height: `${ad.height * pxScale}px`,
            zIndex: 2,
          }}
        >
          <span style={{ fontSize: 10, padding: 4, color: 'var(--mp-text-muted)', display: 'block' }}>
            Aviso #{ad.booking_id} ({ad.file_format}) — solo lectura
          </span>
        </div>
      ))}

      {/* Z-ordered placements and canvas frames */}
      {zItems.map((item, idx) => {
        if (item.kind === 'placement') {
          const p = item.placement;
          const targetKey = `placement:${p.id}`;
          const isDraggingThis = drag?.targetKey === targetKey;
          const rect: RectMm =
            isDraggingThis && drag.mode !== 'direct_pan' && drag.mode !== 'direct_scale'
              ? drag.currentRect
              : { left: p.pos_left, top: p.pos_top, width: p.width, height: p.height };
          const liveContentDx =
            isDraggingThis && drag.mode === 'direct_pan'
              ? roundMm((p.content_dx ?? 0) + (drag.currentRect.left - drag.initialRect.left))
              : (p.content_dx ?? 0);
          const liveContentDy =
            isDraggingThis && drag.mode === 'direct_pan'
              ? roundMm((p.content_dy ?? 0) + (drag.currentRect.top - drag.initialRect.top))
              : (p.content_dy ?? 0);
          const liveScaleX =
            isDraggingThis && drag.mode === 'direct_scale'
              ? (drag.currentScaleX ?? p.scale_x ?? 1)
              : (p.scale_x ?? 1);
          const liveScaleY =
            isDraggingThis && drag.mode === 'direct_scale'
              ? (drag.currentScaleY ?? p.scale_y ?? 1)
              : (p.scale_y ?? 1);
          const isSelected = selected?.kind === 'placement' && selected.id === p.id;
          const isAd = p.placement_type === 'ad_slot' || Boolean(p.ad_booking_id);
          const previewUrl = placementPreviewUrls[p.id];
          const previewError = placementPreviewErrors[p.id];
          const hasOverset =
            Boolean(oversetPlacementIds?.has(p.id)) ||
            (p.overset_lines ?? 0) > 0 ||
            (p.overset_chars ?? 0) > 0;
          const isArticle = p.placement_type === 'article_frame';
          const isImage = p.placement_type === 'image_frame';
          const isLinked = chainedIds.has(p.id);
          const isLinkSource = linkingFromPlacementId === p.id;

          return (
            <div
              key={targetKey}
              className={`mq-item${isSelected ? ' mq-item--selected' : ''}${isAd ? ' mq-item--ad' : ''}`}
              data-testid={`mq-placement-${p.id}`}
              data-z-index={String(item.z)}
              data-render-order={String(idx)}
              style={{
                left: `${rect.left * pxScale}px`,
                top: `${rect.top * pxScale}px`,
                width: `${rect.width * pxScale}px`,
                height: `${rect.height * pxScale}px`,
                zIndex: 10 + idx,
                cursor: isAd
                  ? 'default'
                  : activeTool === 'text' && isArticle
                    ? 'text'
                    : activeTool === 'direct_select' && isImage
                      ? 'grab'
                      : canEdit
                        ? 'move'
                        : 'pointer',
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (linkingFromPlacementId && isArticle && onChainPortClick) {
                  onChainPortClick(p);
                  return;
                }
                onSelect({ kind: 'placement', id: p.id });
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (onDoubleClickPlacement) {
                  onDoubleClickPlacement(p);
                }
              }}
              onPointerDown={(e) => {
                if (isAd || activeTool === 'text') return;
                onSelect({ kind: 'placement', id: p.id });
                if (activeTool === 'direct_select' && isImage) {
                  startDrag(e, 'direct_pan', 'placement', targetKey, rect, { placement: p });
                } else if (activeTool === 'select') {
                  startDrag(e, 'move', 'placement', targetKey, rect, { placement: p });
                }
              }}
            >
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={
                    p.placed_asset_name ??
                    (p.placed_asset_id != null
                      ? 'Activo sin acceso'
                      : (p.element_name ?? `Caja ${p.id}`))
                  }
                  draggable={false}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: isImage ? 'cover' : 'contain',
                    objectPosition: 'top left',
                    transform: isImage
                      ? `translate(${liveContentDx * pxScale}px, ${liveContentDy * pxScale}px) scale(${liveScaleX}, ${liveScaleY})`
                      : undefined,
                    transformOrigin: 'top left',
                    pointerEvents: 'none',
                  }}
                />
              ) : (
                <div style={{ padding: 4, fontSize: 10, color: 'var(--mp-text-muted)', lineHeight: 1.25 }}>
                  <strong>
                    {p.placed_asset_name ??
                      (p.placed_asset_id != null
                        ? 'Activo sin acceso'
                        : (p.element_name ?? `#${p.id}`))}
                  </strong>
                  <div>
                    {p.placement_type} · {roundMm(rect.width)}×{roundMm(rect.height)} mm
                  </div>
                  {p.article_field && <div>Campo: {p.article_field}</div>}
                  {p.style_role && <div>Estilo: {p.style_role}</div>}
                  {isArticle && previewError && (
                    <div
                      data-testid={`mq-placement-preview-error-${p.id}`}
                      style={{
                        marginTop: 4,
                        padding: '2px 4px',
                        borderRadius: 3,
                        backgroundColor: 'rgba(230, 119, 0, 0.14)',
                        color: 'var(--mp-warning, #b45309)',
                        fontWeight: 600,
                      }}
                    >
                      {previewError}
                    </div>
                  )}
                </div>
              )}

              {hasOverset && (
                <span
                  className="mq-overset-badge"
                  data-testid={`mq-overset-${p.id}`}
                  title="Texto desbordado"
                  aria-label="Texto desbordado"
                >
                  +
                </span>
              )}

              {isArticle && canEdit && onChainPortClick && (
                <button
                  type="button"
                  className={`mq-chain-port${isLinked || isLinkSource ? ' mq-chain-port--linked' : ''}`}
                  data-testid={`mq-chain-port-${p.id}`}
                  aria-label={`Enlazar caja ${p.id}`}
                  title={
                    isLinkSource
                      ? 'Haz clic en otra caja del mismo artículo para enlazar'
                      : 'Puerto de enlace de texto'
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    onChainPortClick(p);
                  }}
                />
              )}

              {isSelected && canEdit && !isAd && activeTool === 'select' && (
                <div
                  className="mq-resize-handle"
                  data-testid={`mq-resize-placement-${p.id}`}
                  onPointerDown={(e) =>
                    startDrag(e, 'resize', 'placement', targetKey, rect, { placement: p })
                  }
                />
              )}

              {isSelected && canEdit && !isAd && activeTool === 'direct_select' && isImage && (
                <div
                  className="mq-resize-handle"
                  data-testid={`mq-direct-scale-handle-${p.id}`}
                  title="Escalar imagen (Mayús mantiene proporción)"
                  onPointerDown={(e) =>
                    startDrag(e, 'direct_scale', 'placement', targetKey, rect, { placement: p })
                  }
                />
              )}
            </div>
          );
        }

        // Canvas frame (rule, box, folio, pull_quote)
        const f = item.frame;
        const targetKey = `frame:${f.id}`;
        const isDraggingThis = drag?.targetKey === targetKey;
        const rect: RectMm = isDraggingThis
          ? drag.currentRect
          : { left: f.left, top: f.top, width: f.width, height: f.height };
        const boxOrderIndex =
          f.type === 'box' && selectedBoxIds.length > 0 ? selectedBoxIds.indexOf(f.id) : -1;
        const isSelected =
          (selected?.kind === 'frame' && selected.id === f.id) || boxOrderIndex >= 0;

        const frameProps = (f.properties ?? {}) as Record<string, unknown>;
        const elementLabel = f.type === 'box' ? getBoxElementLabel(f) : null;
        const hasStrokeWeight = typeof frameProps.stroke_weight_pt === 'number';
        const strokeWeightPt = hasStrokeWeight
          ? Math.max(0, frameProps.stroke_weight_pt as number)
          : 0.5;
        const strokeColor =
          typeof frameProps.stroke_color_id === 'number'
            ? brandColorMap.get(frameProps.stroke_color_id)
            : undefined;
        const strokeColorCss = strokeColor
          ? cmykToCssRgb(strokeColor.c, strokeColor.m, strokeColor.y, strokeColor.k)
          : undefined;
        const fillColor =
          f.type === 'box' && typeof frameProps.fill_color_id === 'number'
            ? brandColorMap.get(frameProps.fill_color_id)
            : undefined;
        const fillTintPct =
          typeof frameProps.fill_tint_pct === 'number' ? frameProps.fill_tint_pct : 100;
        const fillColorCss = fillColor
          ? cmykWithTintToCssRgb(fillColor.c, fillColor.m, fillColor.y, fillColor.k, fillTintPct)
          : undefined;
        const strokePx =
          strokeWeightPt > 0 ? Math.max(1, strokeWeightPt * (25.4 / 72) * pxScale) : 0;

        const isVerticalRule = f.type === 'rule' && rect.height > rect.width;
        const frameWidthPx =
          isVerticalRule && hasStrokeWeight
            ? Math.max(rect.width * pxScale, strokePx)
            : Math.max(rect.width * pxScale, 2);
        const frameHeightPx =
          f.type === 'rule' && !isVerticalRule && hasStrokeWeight
            ? Math.max(rect.height * pxScale, strokePx)
            : Math.max(rect.height * pxScale, f.type === 'rule' ? 2 : 6);

        return (
          <div
            key={targetKey}
            className={`mq-item mq-item--${f.type}${isSelected ? ' mq-item--selected' : ''}`}
            data-testid={`mq-frame-${f.id}`}
            data-frame-type={f.type}
            data-z-index={String(item.z)}
            data-render-order={String(idx)}
            style={{
              left: `${rect.left * pxScale}px`,
              top: `${rect.top * pxScale}px`,
              width: `${frameWidthPx}px`,
              height: `${frameHeightPx}px`,
              zIndex: 10 + idx,
              cursor: canEdit ? 'move' : 'pointer',
              backgroundColor:
                f.type === 'rule' ? strokeColorCss : f.type === 'box' ? fillColorCss : undefined,
              border:
                f.type === 'box' && (hasStrokeWeight || strokeColorCss)
                  ? strokePx > 0
                    ? `${strokePx}px solid ${strokeColorCss ?? 'var(--mp-paper-ink)'}`
                    : 'none'
                  : undefined,
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (f.type === 'box' && onToggleSelectBox) {
                onToggleSelectBox(f.id, e.shiftKey);
              }
              onSelect({ kind: 'frame', id: f.id });
            }}
            onPointerDown={(e) => {
              if (f.type === 'box' && e.shiftKey) {
                e.stopPropagation();
                return;
              }
              onSelect({ kind: 'frame', id: f.id });
              if (activeTool === 'select') {
                startDrag(e, 'move', 'frame', targetKey, rect, { frame: f });
              }
            }}
            onDragOver={
              f.type === 'box'
                ? (e) => {
                    if (!canEdit) return;
                    e.preventDefault();
                    e.stopPropagation();
                  }
                : undefined
            }
            onDrop={
              f.type === 'box'
                ? (e) => {
                    if (!canEdit) return;
                    const rawAssetId = Number(
                      e.dataTransfer.getData('application/x-mypublish-asset-id'),
                    );
                    const assetType = e.dataTransfer.getData('application/x-mypublish-asset-type');
                    if (!Number.isFinite(rawAssetId) || rawAssetId <= 0) return;
                    if (assetType === 'image' && onDropImageOnBox) {
                      e.preventDefault();
                      e.stopPropagation();
                      let smartImage: SmartImagePlacementConfig | undefined;
                      const rawSmart = e.dataTransfer.getData('application/x-mypublish-smart-image');
                      if (rawSmart) {
                        try {
                          smartImage = JSON.parse(rawSmart) as SmartImagePlacementConfig;
                        } catch {
                          smartImage = undefined;
                        }
                      }
                      onDropImageOnBox(rawAssetId, f, smartImage);
                    } else if (
                      assetType === 'article' &&
                      onDropArticleOnBox &&
                      getBoxElementLabel(f) !== 'image'
                    ) {
                      e.preventDefault();
                      e.stopPropagation();
                      onDropArticleOnBox(rawAssetId, f);
                    }
                  }
                : undefined
            }
          >
            {f.type === 'box' && selectedBoxIds.length > 1 && boxOrderIndex >= 0 && (
              <span
                data-testid={`mq-box-order-${f.id}`}
                style={{
                  position: 'absolute',
                  top: 2,
                  left: 2,
                  fontSize: 10,
                  fontWeight: 700,
                  padding: '0 4px',
                  borderRadius: 3,
                  backgroundColor: 'var(--mp-info, var(--mantine-color-conecta-6))',
                  color: 'var(--mp-surface, white)',
                  lineHeight: '16px',
                }}
              >
                {boxOrderIndex + 1}
              </span>
            )}
            {f.type === 'folio' &&
              (folioPreview ? (
                <div
                  data-testid={`mq-folio-preview-${f.id}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    height: '100%',
                    padding: '0 4px',
                    fontSize: Math.max(9, Math.round(3 * pxScale)),
                    color: 'var(--mp-paper-ink)',
                    opacity: folioPreview.enabled ? 1 : 0.45,
                    borderBottom: folioPreview.ruleBelow
                      ? `${Math.max(1, folioPreview.ruleBelow.weightPt * (25.4 / 72) * pxScale)}px solid ${
                          folioPreview.ruleBelow.colorCss ?? 'var(--mp-paper-ink)'
                        }`
                      : undefined,
                  }}
                >
                  {folioPreview.enabled ? (
                    <>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          minWidth: 0,
                          flex: 1,
                        }}
                      >
                        {renderFolioSlotItems(folioPreview.left, f.id, pxScale)}
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 4,
                          minWidth: 0,
                          flex: 1,
                        }}
                      >
                        {renderFolioSlotItems(folioPreview.center, f.id, pxScale)}
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'flex-end',
                          gap: 4,
                          minWidth: 0,
                          flex: 1,
                        }}
                      >
                        {renderFolioSlotItems(folioPreview.right, f.id, pxScale)}
                      </div>
                    </>
                  ) : (
                    <span style={{ fontStyle: 'italic' }}>Folio deshabilitado</span>
                  )}
                </div>
              ) : (
                <div
                  data-testid={`mq-folio-preview-${f.id}`}
                  style={{
                    fontSize: Math.max(9, Math.round(3 * pxScale)),
                    padding: '0 4px',
                    textAlign: folioParity === 'even' ? 'left' : 'right',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    color: 'var(--mp-paper-ink)',
                  }}
                >
                  {folioPreviewText ?? 'Folio'}
                </div>
              ))}
            {f.type === 'box' && elementLabel === 'image' && (
              <>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    pointerEvents: 'none',
                  }}
                >
                  <line
                    x1="0"
                    y1="0"
                    x2="100"
                    y2="100"
                    stroke="var(--mp-border-strong, #868e96)"
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                  />
                  <line
                    x1="100"
                    y1="0"
                    x2="0"
                    y2="100"
                    stroke="var(--mp-border-strong, #868e96)"
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                <span
                  data-testid={`mq-frame-planned-image-${f.id}`}
                  style={{
                    position: 'absolute',
                    top: 4,
                    right: 4,
                    fontSize: 10,
                    fontWeight: 600,
                    padding: '1px 5px',
                    borderRadius: 3,
                    backgroundColor: 'rgba(255, 255, 255, 0.9)',
                    color: 'var(--mp-paper-ink, #1f2937)',
                    border: '1px solid var(--mp-border, #cbd5e1)',
                    pointerEvents: 'none',
                  }}
                >
                  Foto pendiente
                </span>
              </>
            )}
            {f.type === 'box' && elementLabel && elementLabel !== 'image' && (
              <span
                data-testid={`mq-frame-label-${f.id}`}
                style={{
                  position: 'absolute',
                  top: 4,
                  right: 4,
                  fontSize: 10,
                  fontWeight: 600,
                  padding: '1px 5px',
                  borderRadius: 3,
                  backgroundColor: 'var(--mp-surface-subtle, rgba(241, 245, 249, 0.95))',
                  color: 'var(--mp-paper-ink, #1f2937)',
                  border: '1px solid var(--mp-border, #cbd5e1)',
                  pointerEvents: 'none',
                }}
              >
                {ELEMENT_LABEL_LABELS[elementLabel] ?? elementLabel}
              </span>
            )}
            {f.type === 'box' && f.excludes_text && (
              <span style={{ fontSize: 9, color: 'var(--mp-warning)', padding: 2, display: 'block' }}>
                Ciñe texto
              </span>
            )}
            {isSelected && canEdit && activeTool === 'select' && (
              <div
                className="mq-resize-handle"
                data-testid={`mq-resize-frame-${f.id}`}
                onPointerDown={(e) =>
                  startDrag(e, 'resize', 'frame', targetKey, rect, { frame: f })
                }
              />
            )}
          </div>
        );
      })}

      {/* Explicit text exclusions */}
      {exclusions.map((excl) => {
        const targetKey = `exclusion:${excl.id}`;
        const isDraggingThis = drag?.targetKey === targetKey;
        const rect: RectMm = isDraggingThis
          ? drag.currentRect
          : { left: excl.left, top: excl.top, width: excl.width, height: excl.height };
        const isSelected = selected?.kind === 'exclusion' && selected.id === excl.id;

        return (
          <div
            key={targetKey}
            className={`mq-item mq-item--exclusion${isSelected ? ' mq-item--selected' : ''}`}
            data-testid={`mq-exclusion-${excl.id}`}
            style={{
              left: `${rect.left * pxScale}px`,
              top: `${rect.top * pxScale}px`,
              width: `${rect.width * pxScale}px`,
              height: `${rect.height * pxScale}px`,
              zIndex: 8000,
              cursor: canEdit ? 'move' : 'pointer',
            }}
            onClick={(e) => {
              e.stopPropagation();
              onSelect({ kind: 'exclusion', id: excl.id });
            }}
            onPointerDown={(e) => {
              onSelect({ kind: 'exclusion', id: excl.id });
              if (activeTool === 'select') {
                startDrag(e, 'move', 'exclusion', targetKey, rect, { exclusion: excl });
              }
            }}
          >
            <span style={{ fontSize: 9, color: 'var(--mp-warning)', padding: 2, display: 'block' }}>
              Exclusión
            </span>
          </div>
        );
      })}

      {/* Brand grid overlay */}
      {showGrid && (
        <svg
          className="mq-grid-layer"
          data-testid="maquetacion-grid-overlay"
          width={pageWidthPx}
          height={pageHeightPx}
          viewBox={`0 0 ${pageWidthMm} ${pageHeightMm}`}
          aria-hidden="true"
        >
          {/* Page margins */}
          <rect
            x={grid.marginLeftMm}
            y={grid.marginTopMm}
            width={Math.max(0, pageWidthMm - grid.marginLeftMm - grid.marginRightMm)}
            height={Math.max(0, pageHeightMm - grid.marginTopMm - grid.marginBottomMm)}
            fill="none"
            stroke="rgba(230, 73, 128, 0.45)"
            strokeWidth={0.4}
          />
          {/* Columns */}
          {columns.map((col) => (
            <rect
              key={col.index}
              x={col.left}
              y={grid.marginTopMm}
              width={col.width}
              height={Math.max(0, pageHeightMm - grid.marginTopMm - grid.marginBottomMm)}
              fill="rgba(34, 139, 230, 0.045)"
              stroke="rgba(34, 139, 230, 0.35)"
              strokeWidth={0.25}
            />
          ))}
        </svg>
      )}

      {/* Visible text chains overlay */}
      {visibleChainSegments.length > 0 && (
        <svg
          className="mq-chains-layer"
          data-testid="mq-chains-overlay"
          width={pageWidthPx}
          height={pageHeightPx}
          viewBox={`0 0 ${pageWidthMm} ${pageHeightMm}`}
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 7500,
          }}
          aria-hidden="true"
        >
          <defs>
            <marker
              id="mq-chain-arrow"
              markerWidth="6"
              markerHeight="6"
              refX="5"
              refY="3"
              orient="auto"
            >
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--mp-info, var(--mantine-color-conecta-6))" />
            </marker>
          </defs>
          {visibleChainSegments.map((seg) => {
            const midX = roundMm((seg.x1 + seg.x2) / 2);
            const pathD = `M ${seg.x1} ${seg.y1} C ${midX} ${seg.y1}, ${midX} ${seg.y2}, ${seg.x2} ${seg.y2}`;
            return (
              <path
                key={`${seg.fromId}-${seg.toId}`}
                data-testid={`mq-chain-link-${seg.fromId}-${seg.toId}`}
                d={pathD}
                fill="none"
                stroke="var(--mp-info, var(--mantine-color-conecta-6))"
                strokeWidth={0.8}
                strokeDasharray="2 1.5"
                markerEnd="url(#mq-chain-arrow)"
              />
            );
          })}
        </svg>
      )}

      {/* Drag-to-draw rubber-band preview */}
      {drawSession && (
        <div
          data-testid="mq-draw-preview"
          style={{
            position: 'absolute',
            left: `${Math.min(drawSession.startXMm, drawSession.currentXMm) * pxScale}px`,
            top: `${Math.min(drawSession.startYMm, drawSession.currentYMm) * pxScale}px`,
            width: `${Math.max(4, Math.abs(drawSession.currentXMm - drawSession.startXMm) * pxScale)}px`,
            height: `${Math.max(
              drawSession.tool === 'rule' ? 2 : 4,
              Math.abs(drawSession.currentYMm - drawSession.startYMm) * pxScale,
            )}px`,
            border: '1.5px dashed var(--mp-info, var(--mantine-color-conecta-6))',
            backgroundColor: 'rgba(34, 139, 230, 0.08)',
            pointerEvents: 'none',
            zIndex: 8500,
          }}
        />
      )}

      {/* Non-printable sticky notes overlay */}
      {stickyNotes.length > 0 && (
        <div
          data-testid="mq-sticky-notes-layer"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 8200,
          }}
        >
          {stickyNotes.map((note) => {
            const isSelectedNote = selectedNoteId === note.id;
            return (
              <button
                key={`note-pin-${note.id}`}
                type="button"
                data-testid={`mq-sticky-note-pin-${note.id}`}
                aria-label={`Nota: ${note.message.slice(0, 60)}`}
                title={note.message}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectNote?.(note);
                }}
                style={{
                  position: 'absolute',
                  left: `${note.anchor_x * pxScale}px`,
                  top: `${note.anchor_y * pxScale}px`,
                  transform: 'translate(-50%, -100%)',
                  minWidth: 24,
                  minHeight: 24,
                  padding: '2px 5px',
                  borderRadius: 999,
                  border: isSelectedNote
                    ? '2px solid var(--mp-info, #228be6)'
                    : '1px solid var(--mantine-color-yellow-7, #f08c00)',
                  backgroundColor: 'var(--mantine-color-yellow-2, #fff3bf)',
                  color: 'var(--mp-paper-ink)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  pointerEvents: 'auto',
                  boxShadow: '0 1px 3px rgba(0, 0, 0, 0.2)',
                }}
              >
                <IconPin size={14} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      )}

      {/* Smart alignment guides */}
      {activeGuides.map((guide, index) => (
        <div
          key={`${guide.orientation}-${guide.positionMm}-${index}`}
          className={`mq-guide-line mq-guide-line--${guide.source}`}
          data-testid="maquetacion-smart-guide"
          style={
            guide.orientation === 'vertical'
              ? {
                  left: `${guide.positionMm * pxScale}px`,
                  top: 0,
                  width: '1px',
                  height: '100%',
                }
              : {
                  top: `${guide.positionMm * pxScale}px`,
                  left: 0,
                  height: '1px',
                  width: '100%',
                }
          }
        />
      ))}
    </div>
  );
}
