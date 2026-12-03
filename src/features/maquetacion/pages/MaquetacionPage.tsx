import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  NumberInput,
  Stack,
  Tabs,
  Text,
  Tooltip,
} from '@mantine/core';
import {
  IconArrowLeft,
  IconGridDots,
  IconLock,
  IconLockOpen,
  IconMagnet,
  IconMaximize,
  IconZoomIn,
  IconZoomOut,
} from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { EditorialContext } from '@/app/context/editorialContextStore';
import {
  MaquetacionCanvas,
  type SelectedCanvasTarget,
} from '@/features/maquetacion/components/MaquetacionCanvas';
import { MaquetacionToolbar } from '@/features/maquetacion/components/MaquetacionToolbar';
import {
  clampZoom,
  ZOOM_STEP,
  type MaquetacionPanelTab,
  type MaquetacionTool,
} from '@/features/maquetacion/constants';
import { useMaquetacionReservation } from '@/features/maquetacion/hooks/useMaquetacionReservation';
import { useMaquetacionTabLock } from '@/features/maquetacion/hooks/useMaquetacionTabLock';
import {
  computeFitZoom,
  parseBrandGrid,
  type RectMm,
} from '@/features/maquetacion/utils/canvasGeometry';
import '@/features/maquetacion/maquetacion.css';
import type { DocumentPlacement } from '@/shared/api/generated';
import {
  readBrandOptions,
  readCanvasAdsOptions,
  readCanvasOptions,
  readIssueOptions,
  readPageDocumentOptions,
  readPageOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { useLiveEvents } from '@/shared/api/liveEvents';
import { normalizeProblem } from '@/shared/api/problem';
import { useIsBrandAdmin, usePermissions } from '@/shared/permissions/usePermissions';

export interface MaquetacionPageProps {
  pageId: number;
  issueId?: number | null;
  brandId?: number | null;
  onBackToFlatplan?: () => void;
  onOpenInRedaccion?: (assetId: number) => void;
  /** Disable SSE in unit tests unless explicitly enabled. */
  enableLiveEvents?: boolean;
  /** Override reservation renewal interval (ms) for tests. */
  renewIntervalMs?: number;
}

/**
 * Full-screen Maquetación workspace (InDesign role) for `layout_engine = web_canvas` pages.
 */
export function MaquetacionPage({
  pageId,
  issueId = null,
  brandId = null,
  onBackToFlatplan,
  onOpenInRedaccion,
  enableLiveEvents = true,
  renewIntervalMs,
}: MaquetacionPageProps) {
  const queryClient = useQueryClient();
  const sharedCtx = useContext(EditorialContext);
  const viewportRef = useRef<HTMLDivElement | null>(null);

  const effectiveIssueId = issueId ?? sharedCtx?.issueId ?? null;

  const issueQuery = useQuery({
    ...readIssueOptions({ path: { issue_id: effectiveIssueId ?? 0 } }),
    enabled: Boolean(effectiveIssueId),
    retry: false,
  });

  const effectiveBrandId = brandId ?? sharedCtx?.brandId ?? issueQuery.data?.brand_id ?? null;

  const brandQuery = useQuery({
    ...readBrandOptions({ path: { brand_id: effectiveBrandId ?? 0 } }),
    enabled: Boolean(effectiveBrandId),
    retry: false,
  });

  const pageQuery = useQuery({
    ...readPageOptions({
      path: { issue_id: effectiveIssueId ?? 0, page_id: pageId },
    }),
    enabled: Boolean(effectiveIssueId),
    retry: false,
  });

  const canvasQuery = useQuery({
    ...readCanvasOptions({ path: { page_id: pageId } }),
    retry: false,
  });

  const docQuery = useQuery({
    ...readPageDocumentOptions({ path: { page_id: pageId } }),
    retry: false,
  });

  const adsQuery = useQuery({
    ...readCanvasAdsOptions({ path: { page_id: pageId } }),
    retry: false,
  });

  // Live SSE connection (full-screen route is outside AppShellLayout)
  useLiveEvents({
    brandId: effectiveBrandId,
    issueId: effectiveIssueId,
    enabled: enableLiveEvents,
  });

  const isBrandAdmin = useIsBrandAdmin(effectiveBrandId);
  const { permissions, has: hasPermission } = usePermissions({
    brandId: effectiveBrandId,
    issueId: effectiveIssueId,
    sectionId: pageQuery.data?.section_id ?? null,
    stateId: pageQuery.data?.state_id ?? null,
  });

  const canEditGeometry =
    isBrandAdmin || (permissions === undefined ? true : hasPermission('edit_geometry'));

  // Single editor tab per page via BroadcastChannel (§4.1.4)
  const tabLock = useMaquetacionTabLock(pageId);

  // Reservation lifecycle: read-only on open, implicit on first edit, 10 min renewal (§4.1)
  const reservation = useMaquetacionReservation({
    pageId,
    canEditGeometry,
    isBlockedByOtherTab: tabLock.isBlockedByOtherTab,
    onClaimTab: tabLock.claimEditingTab,
    onReleaseTab: tabLock.releaseEditingTab,
    renewIntervalMs,
  });

  const [activeTool, setActiveTool] = useState<MaquetacionTool>('select');
  const [activePanel, setActivePanel] = useState<MaquetacionPanelTab>('inspector');
  const [zoom, setZoom] = useState<number>(1);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [snapToGrid, setSnapToGrid] = useState<boolean>(true);
  const [selected, setSelected] = useState<SelectedCanvasTarget>(null);
  const [liveStatusMessage, setLiveStatusMessage] = useState<string>('');
  const [unsavedLocalChanges, setUnsavedLocalChanges] = useState<string | null>(null);

  const pageWidthMm = canvasQuery.data?.width ?? docQuery.data?.width ?? pageQuery.data?.width ?? 280;
  const pageHeightMm =
    canvasQuery.data?.height ?? docQuery.data?.height ?? pageQuery.data?.height ?? 380;

  const brandGrid = useMemo(
    () => parseBrandGrid(brandQuery.data?.grid_config, pageWidthMm, pageHeightMm),
    [brandQuery.data?.grid_config, pageHeightMm, pageWidthMm],
  );

  // Detect 409 wrong layout engine on open (§4.1.1)
  const openProblem = useMemo(() => {
    const err = canvasQuery.error ?? docQuery.error;
    if (!err) return null;
    return normalizeProblem(err);
  }, [canvasQuery.error, docQuery.error]);

  const isWrongEngine =
    openProblem?.status === 409 ||
    (pageQuery.data != null && pageQuery.data.layout_engine !== 'web_canvas');

  const handleFitZoom = useCallback(() => {
    const el = viewportRef.current;
    const vw = el?.clientWidth || 900;
    const vh = el?.clientHeight || 700;
    const next = computeFitZoom(vw, vh, pageWidthMm, pageHeightMm);
    setZoom(next);
    setLiveStatusMessage(`Zoom ajustado a ${Math.round(next * 100)} %`);
  }, [pageHeightMm, pageWidthMm]);

  const handleZoomIn = useCallback(() => {
    setZoom((z) => {
      const next = clampZoom(z + ZOOM_STEP);
      setLiveStatusMessage(`Zoom ${Math.round(next * 100)} %`);
      return next;
    });
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoom((z) => {
      const next = clampZoom(z - ZOOM_STEP);
      setLiveStatusMessage(`Zoom ${Math.round(next * 100)} %`);
      return next;
    });
  }, []);

  const handleZoomReset = useCallback(() => {
    setZoom(1);
    setLiveStatusMessage('Zoom 100 %');
  }, []);

  // Zoom keyboard shortcuts: Ctrl+, Ctrl-, Ctrl+0, Ctrl+1 (§4.2)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        handleZoomIn();
      } else if (event.key === '-') {
        event.preventDefault();
        handleZoomOut();
      } else if (event.key === '0') {
        event.preventDefault();
        handleFitZoom();
      } else if (event.key === '1') {
        event.preventDefault();
        handleZoomReset();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleFitZoom, handleZoomIn, handleZoomOut, handleZoomReset]);

  // Implicit reservation on first edit (§4.1.3)
  const handleMovePlacementCommit = useCallback(
    async (placement: DocumentPlacement, nextRect: RectMm) => {
      const activeRes = await reservation.ensureReservation();
      if (!activeRes) return;
      setUnsavedLocalChanges(
        JSON.stringify({
          placement_id: placement.id,
          pos_left: nextRect.left,
          pos_top: nextRect.top,
          width: nextRect.width,
          height: nextRect.height,
        }),
      );
      setLiveStatusMessage(
        `Caja #${placement.id} movida a (${nextRect.left} mm, ${nextRect.top} mm)`,
      );
    },
    [reservation],
  );

  const selectedPlacement = useMemo(() => {
    if (selected?.kind !== 'placement') return null;
    return docQuery.data?.placements.find((p) => p.id === selected.id) ?? null;
  }, [docQuery.data?.placements, selected]);

  const pageNumberLabel =
    docQuery.data?.page_number ?? pageQuery.data?.page_number ?? String(pageId);

  const isLoading = canvasQuery.isLoading || docQuery.isLoading;

  if (isLoading) {
    return (
      <Center mih="100vh" data-testid="maquetacion-loading">
        <Loader color="conecta" />
      </Center>
    );
  }

  if (isWrongEngine) {
    return (
      <Center mih="100vh" p="lg" data-testid="maquetacion-wrong-engine">
        <Stack maw={480} gap="md">
          <Alert color="alerta" title="Página no compatible con Maquetación">
            {openProblem?.detail ??
              'Esta página no usa el motor web_canvas. Ábrela desde el panel del planillo.'}
          </Alert>
          {onBackToFlatplan && (
            <Button
              variant="light"
              leftSection={<IconArrowLeft size={16} />}
              onClick={onBackToFlatplan}
            >
              Volver al Planillo
            </Button>
          )}
        </Stack>
      </Center>
    );
  }

  const canInteractEdit = reservation.canTriggerImplicitReserve;

  return (
    <div className="mq-shell" data-testid="maquetacion-page">
      {/* Top bar */}
      <header className="mq-topbar">
        <Group gap="xs" wrap="nowrap">
          {onBackToFlatplan && (
            <Button
              size="xs"
              variant="subtle"
              leftSection={<IconArrowLeft size={14} />}
              onClick={onBackToFlatplan}
              data-testid="mq-back-flatplan"
            >
              Planillo
            </Button>
          )}
          <Text fw={700} size="sm" data-testid="mq-page-title">
            Maquetación · Página {pageNumberLabel}
          </Text>
          <Badge size="xs" variant="light" color="gray">
            {pageWidthMm}×{pageHeightMm} mm
          </Badge>
        </Group>

        {/* Reservation bar (§4.1.2) */}
        <Group gap="xs" wrap="nowrap" data-testid="mq-reservation-bar">
          {tabLock.isBlockedByOtherTab ? (
            <>
              <Badge color="alerta" variant="light" data-testid="mq-other-tab-badge">
                Abierta en otra pestaña (solo lectura)
              </Badge>
              <Button
                size="xs"
                variant="light"
                onClick={() => {
                  tabLock.claimEditingTab();
                  void reservation.reserve();
                }}
                data-testid="mq-claim-tab-btn"
              >
                Tomar control aquí
              </Button>
            </>
          ) : reservation.status === 'owned' && reservation.reservation ? (
            <>
              <Badge
                color="globo"
                variant="light"
                leftSection={<IconLock size={12} />}
                data-testid="mq-reservation-owned"
              >
                Reservada · vence {new Date(reservation.reservation.expires_at).toLocaleTimeString()}
              </Badge>
              <Button
                size="xs"
                variant="subtle"
                leftSection={<IconLockOpen size={14} />}
                onClick={() => void reservation.release()}
                data-testid="mq-release-btn"
              >
                Liberar
              </Button>
            </>
          ) : reservation.status === 'reserved_by_other' && reservation.holderInfo ? (
            <Badge
              color="alerta"
              variant="filled"
              leftSection={<IconLock size={12} />}
              data-testid="mq-reserved-by-other"
            >
              Reservada por {reservation.holderInfo.holderName ?? `usuario #${reservation.holderInfo.holderId ?? '?'}`}
              {reservation.holderInfo.expiresAt
                ? ` hasta ${new Date(reservation.holderInfo.expiresAt).toLocaleTimeString()}`
                : ''}
            </Badge>
          ) : reservation.status === 'lost_on_renewal' ? (
            <Badge color="alerta" variant="filled" data-testid="mq-reservation-lost">
              Reserva perdida (solo lectura)
            </Badge>
          ) : (
            <>
              <Badge color="gray" variant="light" data-testid="mq-readonly-badge">
                Solo lectura
              </Badge>
              {canEditGeometry && (
                <Button
                  size="xs"
                  variant="filled"
                  color="conecta"
                  loading={reservation.status === 'reserving'}
                  leftSection={<IconLock size={14} />}
                  onClick={() => void reservation.reserve()}
                  data-testid="mq-reserve-btn"
                >
                  Reservar
                </Button>
              )}
            </>
          )}
        </Group>

        {/* Zoom & Grid controls */}
        <Group gap={4} wrap="nowrap">
          <Tooltip label="Mostrar u ocultar retícula">
            <ActionIcon
              size="sm"
              variant={showGrid ? 'light' : 'subtle'}
              aria-label="Retícula de marca"
              aria-pressed={showGrid}
              onClick={() => setShowGrid((v) => !v)}
              data-testid="mq-toggle-grid"
            >
              <IconGridDots size={16} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Imán a la retícula">
            <ActionIcon
              size="sm"
              variant={snapToGrid ? 'light' : 'subtle'}
              aria-label="Imán a la retícula"
              aria-pressed={snapToGrid}
              onClick={() => setSnapToGrid((v) => !v)}
              data-testid="mq-toggle-snap"
            >
              <IconMagnet size={16} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Alejar (Ctrl -)">
            <ActionIcon
              size="sm"
              variant="subtle"
              aria-label="Alejar"
              onClick={handleZoomOut}
              data-testid="mq-zoom-out"
            >
              <IconZoomOut size={16} />
            </ActionIcon>
          </Tooltip>
          <Button
            size="compact-xs"
            variant="subtle"
            onClick={handleZoomReset}
            data-testid="mq-zoom-reset"
          >
            {Math.round(zoom * 100)}%
          </Button>
          <Tooltip label="Acercar (Ctrl +)">
            <ActionIcon
              size="sm"
              variant="subtle"
              aria-label="Acercar"
              onClick={handleZoomIn}
              data-testid="mq-zoom-in"
            >
              <IconZoomIn size={16} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Ajustar página (Ctrl 0)">
            <ActionIcon
              size="sm"
              variant="subtle"
              aria-label="Ajustar página"
              onClick={handleFitZoom}
              data-testid="mq-zoom-fit"
            >
              <IconMaximize size={16} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </header>

      {/* Renewal failure banner preserving unsaved changes (§4.1.3) */}
      {reservation.status === 'lost_on_renewal' && (
        <Alert
          color="alerta"
          radius={0}
          title="Se perdió la reserva al renovar"
          data-testid="mq-renewal-lost-alert"
        >
          <Stack gap="xs">
            <Text size="xs">
              {reservation.holderInfo?.detail ??
                'El lienzo pasó a solo lectura. Tus cambios locales no guardados se conservan abajo para copiarlos.'}
            </Text>
            {unsavedLocalChanges && (
              <Text size="xs" ff="monospace" data-testid="mq-preserved-changes">
                {unsavedLocalChanges}
              </Text>
            )}
            <Group gap="xs">
              <Button
                size="xs"
                variant="light"
                onClick={() => {
                  void queryClient.invalidateQueries();
                }}
              >
                Recargar página
              </Button>
            </Group>
          </Stack>
        </Alert>
      )}

      {/* Main 3-column workspace */}
      <div className="mq-workspace">
        <MaquetacionToolbar
          activeTool={activeTool}
          onSelectTool={(tool) => {
            setActiveTool(tool);
            setLiveStatusMessage(`Herramienta activa: ${tool}`);
          }}
          canDraw={canInteractEdit}
        />

        <main ref={viewportRef} className="mq-viewport" aria-label="Lienzo de página">
          <MaquetacionCanvas
            pageWidthMm={pageWidthMm}
            pageHeightMm={pageHeightMm}
            zoom={zoom}
            grid={brandGrid}
            showGrid={showGrid}
            snapToGrid={snapToGrid}
            smartGuidesEnabled
            activeTool={activeTool}
            document={docQuery.data ?? null}
            ads={adsQuery.data ?? []}
            selected={selected}
            canEdit={canInteractEdit}
            onSelect={setSelected}
            onMovePlacementCommit={(p, rect) => void handleMovePlacementCommit(p, rect)}
            onDoubleClickPlacement={(p) => {
              if (activeTool === 'text' && p.placed_asset_id && onOpenInRedaccion) {
                onOpenInRedaccion(p.placed_asset_id);
              }
            }}
          />
        </main>

        {/* Right dockable panel */}
        <aside className="mq-panel-dock" aria-label="Paneles de maquetación">
          <Tabs
            value={activePanel}
            onChange={(val) => setActivePanel((val as MaquetacionPanelTab) ?? 'inspector')}
          >
            <Tabs.List>
              <Tabs.Tab value="inspector" fz="xs">
                Inspector
              </Tabs.Tab>
              <Tabs.Tab value="templates" fz="xs">
                Plantillas
              </Tabs.Tab>
              <Tabs.Tab value="content" fz="xs">
                Contenido
              </Tabs.Tab>
              <Tabs.Tab value="links" fz="xs">
                Vínculos
              </Tabs.Tab>
              <Tabs.Tab value="preflight" fz="xs">
                Comprobación
              </Tabs.Tab>
              <Tabs.Tab value="output" fz="xs">
                Salida
              </Tabs.Tab>
            </Tabs.List>
          </Tabs>

          <div className="mq-panel-body">
            {activePanel === 'inspector' && (
              <Stack gap="xs">
                <Text fw={600} size="sm">
                  Propiedades (mm)
                </Text>
                {selectedPlacement ? (
                  <Stack gap="xs" data-testid="mq-placement-inspector">
                    <Text size="xs" c="dimmed">
                      Caja #{selectedPlacement.id} · {selectedPlacement.placement_type}
                    </Text>
                    <Group grow gap="xs">
                      <NumberInput
                        label="X (mm)"
                        size="xs"
                        value={selectedPlacement.pos_left}
                        readOnly={!canInteractEdit}
                        onChange={(val) => {
                          if (typeof val === 'number') {
                            void handleMovePlacementCommit(selectedPlacement, {
                              left: val,
                              top: selectedPlacement.pos_top,
                              width: selectedPlacement.width,
                              height: selectedPlacement.height,
                            });
                          }
                        }}
                      />
                      <NumberInput
                        label="Y (mm)"
                        size="xs"
                        value={selectedPlacement.pos_top}
                        readOnly={!canInteractEdit}
                        onChange={(val) => {
                          if (typeof val === 'number') {
                            void handleMovePlacementCommit(selectedPlacement, {
                              left: selectedPlacement.pos_left,
                              top: val,
                              width: selectedPlacement.width,
                              height: selectedPlacement.height,
                            });
                          }
                        }}
                      />
                    </Group>
                    <Group grow gap="xs">
                      <NumberInput
                        label="Ancho (mm)"
                        size="xs"
                        value={selectedPlacement.width}
                        readOnly={!canInteractEdit}
                      />
                      <NumberInput
                        label="Alto (mm)"
                        size="xs"
                        value={selectedPlacement.height}
                        readOnly={!canInteractEdit}
                      />
                    </Group>
                    {selectedPlacement.placed_asset_id && onOpenInRedaccion && (
                      <Button
                        size="xs"
                        variant="light"
                        onClick={() => onOpenInRedaccion(selectedPlacement.placed_asset_id!)}
                        data-testid="mq-open-redaccion-btn"
                      >
                        Abrir en Redacción
                      </Button>
                    )}
                  </Stack>
                ) : (
                  <Text size="xs" c="dimmed">
                    Selecciona una caja en el lienzo para ver su geometría en mm. Retícula:{' '}
                    {brandGrid.columns} columnas, medianil {brandGrid.gutterMm} mm.
                  </Text>
                )}
              </Stack>
            )}

            {activePanel !== 'inspector' && (
              <Text size="xs" c="dimmed">
                Panel {activePanel} disponible en la siguiente etapa.
              </Text>
            )}
          </div>
        </aside>
      </div>

      {/* Live region outside toolbar for screen-reader feedback (modern-web-guidance: toolbar) */}
      <p role="status" className="mq-sr-only" data-testid="mq-live-status">
        {liveStatusMessage}
      </p>
    </div>
  );
}
