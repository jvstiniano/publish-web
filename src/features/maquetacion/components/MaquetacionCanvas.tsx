import { useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { PX_PER_MM, type MaquetacionTool } from '@/features/maquetacion/constants';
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
  CanvasAdRead,
  CanvasFrame,
  DocumentPlacement,
  Exclusion,
  PageDocumentRead,
} from '@/shared/api/generated';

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
  slots?: CanvasSlotView[];
  ads?: CanvasAdRead[];
  selected: SelectedCanvasTarget;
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
  /** Active chain-linking source placement ID (MQ2). */
  linkingFromPlacementId?: number | null;
  onSelect: (target: SelectedCanvasTarget) => void;
  onMovePlacementCommit?: (placement: DocumentPlacement, nextRect: RectMm) => void;
  onMoveFrameCommit?: (frame: CanvasFrame, nextRect: RectMm) => void;
  onMoveExclusionCommit?: (exclusion: Exclusion, nextRect: RectMm) => void;
  onCreateAtPoint?: (tool: 'rule' | 'box' | 'folio' | 'exclusion', xMm: number, yMm: number) => void;
  onDoubleClickPlacement?: (placement: DocumentPlacement) => void;
  onChainPortClick?: (placement: DocumentPlacement) => void;
  onDropAssetOnCanvas?: (assetId: number, xMm: number, yMm: number, slotId?: string) => void;
  onDirectSelectDragCommit?: (
    placement: DocumentPlacement,
    dxMm: number,
    dyMm: number,
  ) => void;
}

interface DragSession {
  mode: 'move' | 'resize' | 'direct_pan';
  targetKind: 'placement' | 'frame' | 'exclusion';
  targetKey: string;
  startClientX: number;
  startClientY: number;
  initialRect: RectMm;
  currentRect: RectMm;
  placement?: DocumentPlacement;
  frame?: CanvasFrame;
  exclusion?: Exclusion;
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
  slots = [],
  ads = [],
  selected,
  canEdit,
  placementPreviewUrls = {},
  placementPreviewErrors = {},
  oversetPlacementIds,
  folioPreviewText,
  folioParity = 'even',
  linkingFromPlacementId = null,
  onSelect,
  onMovePlacementCommit,
  onMoveFrameCommit,
  onMoveExclusionCommit,
  onCreateAtPoint,
  onDoubleClickPlacement,
  onChainPortClick,
  onDropAssetOnCanvas,
  onDirectSelectDragCommit,
}: MaquetacionCanvasProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<DragSession | null>(null);
  const [activeGuides, setActiveGuides] = useState<SmartGuide[]>([]);

  const pxScale = PX_PER_MM * zoom;
  const pageWidthPx = Math.round(pageWidthMm * pxScale);
  const pageHeightPx = Math.round(pageHeightMm * pxScale);

  const effectiveDoc = useMemo<PageDocumentRead | null>(() => {
    if (!pageDoc) return null;
    if (!framesOverride) return pageDoc;
    return { ...pageDoc, frames: framesOverride };
  }, [framesOverride, pageDoc]);

  const zItems = useMemo(() => buildZOrderedItems(effectiveDoc), [effectiveDoc]);
  const columns = useMemo(() => computeColumnRects(grid, pageWidthMm), [grid, pageWidthMm]);
  const exclusions = exclusionsOverride ?? pageDoc?.exclusions ?? [];

  const chainedIds = useMemo(() => {
    const set = new Set<number>();
    for (const chain of pageDoc?.chains ?? []) {
      for (const id of chain) set.add(id);
    }
    return set;
  }, [pageDoc?.chains]);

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
    mode: 'move' | 'resize' | 'direct_pan',
    targetKind: 'placement' | 'frame' | 'exclusion',
    targetKey: string,
    initialRect: RectMm,
    payload: { placement?: DocumentPlacement; frame?: CanvasFrame; exclusion?: Exclusion },
  ) => {
    if (!canEdit) return;
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDrag({
      mode,
      targetKind,
      targetKey,
      startClientX: event.clientX,
      startClientY: event.clientY,
      initialRect,
      currentRect: initialRect,
      ...payload,
    });
  };

  const handleStagePointerMove = (event: PointerEvent<HTMLDivElement>) => {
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
    if (!drag) return;
    const finished = drag;
    setDrag(null);
    setActiveGuides([]);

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

  const handleStageClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target !== stageRef.current) return;
    if (
      canEdit &&
      onCreateAtPoint &&
      (activeTool === 'rule' ||
        activeTool === 'box' ||
        activeTool === 'folio' ||
        activeTool === 'exclusion')
    ) {
      const bounds = stageRef.current.getBoundingClientRect();
      const xMm = roundMm(Math.max(0, (event.clientX - bounds.left) / pxScale));
      const yMm = roundMm(Math.max(0, (event.clientY - bounds.top) / pxScale));
      onCreateAtPoint(activeTool, xMm, yMm);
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
      }}
      onClick={handleStageClick}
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
        const bounds = stageRef.current.getBoundingClientRect();
        const xMm = roundMm(Math.max(0, (e.clientX - bounds.left) / pxScale));
        const yMm = roundMm(Math.max(0, (e.clientY - bounds.top) / pxScale));
        onDropAssetOnCanvas(rawAssetId, xMm, yMm);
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
            onDropAssetOnCanvas(rawAssetId, slot.left, slot.top, slot.id);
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
            isDraggingThis && drag.mode !== 'direct_pan'
              ? drag.currentRect
              : { left: p.pos_left, top: p.pos_top, width: p.width, height: p.height };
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
                  alt={p.element_name ?? `Caja ${p.id}`}
                  draggable={false}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: isImage ? 'cover' : 'contain',
                    objectPosition: 'top left',
                    transform: isImage
                      ? `translate(${(p.content_dx ?? 0) * pxScale}px, ${(p.content_dy ?? 0) * pxScale}px) scale(${p.scale_x ?? 1}, ${p.scale_y ?? 1})`
                      : undefined,
                    transformOrigin: 'top left',
                    pointerEvents: 'none',
                  }}
                />
              ) : (
                <div style={{ padding: 4, fontSize: 10, color: 'var(--mp-text-muted)', lineHeight: 1.25 }}>
                  <strong>{p.element_name ?? `#${p.placed_asset_id ?? p.id}`}</strong>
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
        const isSelected = selected?.kind === 'frame' && selected.id === f.id;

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
              width: `${Math.max(rect.width * pxScale, 2)}px`,
              height: `${Math.max(rect.height * pxScale, f.type === 'rule' ? 2 : 6)}px`,
              zIndex: 10 + idx,
              cursor: canEdit ? 'move' : 'pointer',
            }}
            onClick={(e) => {
              e.stopPropagation();
              onSelect({ kind: 'frame', id: f.id });
            }}
            onPointerDown={(e) => {
              onSelect({ kind: 'frame', id: f.id });
              if (activeTool === 'select') {
                startDrag(e, 'move', 'frame', targetKey, rect, { frame: f });
              }
            }}
          >
            {f.type === 'folio' && (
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
