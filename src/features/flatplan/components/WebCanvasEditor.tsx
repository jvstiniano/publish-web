import {
  Alert,
  Badge,
  Box,
  Button,
  Grid,
  Group,
  Paper,
  Select,
  Skeleton,
  Stack,
  Text,
  Textarea,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconAlertCircle,
  IconArrowLeft,
  IconCheck,
  IconDeviceFloppy,
  IconLock,
  IconLockOpen,
  IconRefresh,
  IconTemplate,
} from '@tabler/icons-react';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WebCanvasContentSidebar } from '@/features/flatplan/components/WebCanvasContentSidebar';
import { WebCanvasFrameInspector } from '@/features/flatplan/components/WebCanvasFrameInspector';
import {
  CANVAS_RESERVATION_RENEW_MS,
  isCanvasDraftEmpty,
  isReadOnlyChangeStateCode,
  validateCanvasDraftState,
} from '@/features/flatplan/utils/webCanvas';
import type {
  CanvasRead,
  LinkedAssetRead,
  PageRead,
  PlacementRead,
  ReservationRead,
  StateRead,
} from '@/shared/api/generated';
import {
  applyCanvasTemplateMutation,
  listBrandStatesOptions,
  listIssueStatesOptions,
  listPlacementsOptions,
  listTemplatesOptions,
  readAssetOptions,
  readCanvasAdsOptions,
  readCanvasLinkedAssetsOptions,
  readCanvasOptions,
  readCanvasQueryKey,
  releaseCanvasMutation,
  reserveCanvasMutation,
  saveCanvasMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { releaseCanvas, reserveCanvas } from '@/shared/api/generated/sdk.gen';
import { normalizeProblem } from '@/shared/api/problem';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

export interface WebCanvasEditorProps {
  pageId: number;
  issueId: number | null;
  brandId: number | null;
  page?: PageRead | null;
  onBackToFlatplan?: () => void;
}

type ReadOnlyReason = 'reserved_by_other' | 'no_permission' | 'released' | null;

function parseCanvasDraftObject(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function getCanvasFrameTone(placementType: string): { border: string; background: string } {
  if (placementType === 'image_frame') {
    return {
      border: '1.5px solid var(--mantine-color-cielo-filled)',
      background: 'var(--mantine-color-cielo-light)',
    };
  }
  if (placementType === 'ad_slot') {
    return {
      border: '1.5px solid var(--mantine-color-sol-filled)',
      background: 'var(--mantine-color-sol-light)',
    };
  }
  if (placementType === 'graphic_rule') {
    return {
      border: '1.5px solid var(--mp-border-strong)',
      background: 'var(--mp-surface-sunken)',
    };
  }
  return {
    border: '1.5px solid var(--mp-primary)',
    background: 'var(--mantine-color-conecta-light)',
  };
}

/**
 * F25 interactive web canvas editor (`layout_engine = web_canvas`):
 * manages 30-min editing reservation with renewal and unmount release,
 * draft JSON with `revision` optimistic concurrency preserving local edits on `409`,
 * initial `full_page` template application on empty drafts,
 * and linked asset placement/adjustment alongside read-only approved ads.
 */
export function WebCanvasEditor({
  pageId,
  issueId,
  brandId,
  page = null,
  onBackToFlatplan,
}: WebCanvasEditorProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const knownWrongEngine = Boolean(page && page.layout_engine !== 'web_canvas');

  const canvasQuery = useQuery({
    ...readCanvasOptions({ path: { page_id: pageId } }),
    enabled: !knownWrongEngine,
    retry: false,
  });

  const templatesQuery = useQuery({
    ...listTemplatesOptions({
      path: { brand_id: brandId ?? 0 },
      query: { is_active: true, template_type: 'full_page', limit: 100, offset: 0 },
    }),
    enabled: Boolean(brandId) && !knownWrongEngine,
    retry: false,
  });

  const placementsQuery = useQuery({
    ...listPlacementsOptions({ path: { page_id: pageId } }),
    enabled: !knownWrongEngine && Boolean(canvasQuery.data),
    retry: false,
  });

  const linkedAssetsQuery = useQuery({
    ...readCanvasLinkedAssetsOptions({ path: { page_id: pageId } }),
    enabled: !knownWrongEngine && Boolean(canvasQuery.data),
    retry: false,
  });

  const adsQuery = useQuery({
    ...readCanvasAdsOptions({ path: { page_id: pageId } }),
    enabled: !knownWrongEngine && Boolean(canvasQuery.data),
    retry: false,
  });

  const linkedAssets = useMemo(() => linkedAssetsQuery.data ?? [], [linkedAssetsQuery.data]);
  const uniqueLinkedAssetIds = useMemo(
    () => Array.from(new Set(linkedAssets.map((item) => item.asset_id))),
    [linkedAssets],
  );

  const linkedAssetQueries = useQueries({
    queries: uniqueLinkedAssetIds.map((assetId) => ({
      ...readAssetOptions({ path: { asset_id: assetId } }),
      retry: false,
    })),
  });

  const resolvedBrandId = useMemo(() => {
    if (brandId) return brandId;
    for (const q of linkedAssetQueries) {
      if (q.data?.brand_id) return q.data.brand_id;
    }
    return null;
  }, [brandId, linkedAssetQueries]);

  const brandStatesQuery = useQuery({
    ...listBrandStatesOptions({ path: { brand_id: resolvedBrandId ?? 0 } }),
    enabled: Boolean(resolvedBrandId) && !knownWrongEngine,
    retry: false,
  });

  const issueStatesQuery = useQuery({
    ...listIssueStatesOptions({ path: { issue_id: issueId ?? 0 } }),
    enabled: Boolean(issueId) && !knownWrongEngine,
    retry: false,
  });

  const [selectedPlacementId, setSelectedPlacementId] = useState<number | null>(null);

  const [reservation, setReservation] = useState<ReservationRead | null>(null);
  const [readOnlyReason, setReadOnlyReason] = useState<ReadOnlyReason>(null);
  const [reservationError, setReservationError] = useState<unknown>(null);

  const [draftTextOverride, setDraftTextOverride] = useState<string | null>(null);
  const [revisionOverride, setRevisionOverride] = useState<string | null>(null);
  const [draftValidationError, setDraftValidationError] = useState<string | null>(null);
  const [draftActionError, setDraftActionError] = useState<unknown>(null);
  const [revisionConflictPending, setRevisionConflictPending] = useState(false);
  const [reloadedServerCanvas, setReloadedServerCanvas] = useState<CanvasRead | null>(null);

  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [templateActionError, setTemplateActionError] = useState<unknown>(null);

  const reservationRef = useRef<ReservationRead | null>(null);
  const autoReserveAttemptedPageRef = useRef<number | null>(null);

  const applyReservationSuccess = (res: ReservationRead) => {
    reservationRef.current = res;
    setReservation(res);
    setReadOnlyReason(null);
    setReservationError(null);
  };

  const applyReservationError = (err: unknown) => {
    const problem = normalizeProblem(err);
    reservationRef.current = null;
    setReservation(null);
    if (problem.status === 409) {
      setReadOnlyReason('reserved_by_other');
      setReservationError(null);
    } else if (problem.status === 403) {
      setReadOnlyReason('no_permission');
      setReservationError(null);
    } else {
      setReservationError(err);
    }
  };

  const reserveMut = useMutation({
    ...reserveCanvasMutation(),
    onSuccess: (res) => {
      applyReservationSuccess(res);
      notifications.show({ color: 'globo', message: t('webCanvas.reservation.acquiredToast') });
    },
    onError: (err) => {
      applyReservationError(err);
    },
  });

  const renewMut = useMutation({
    ...reserveCanvasMutation(),
    onSuccess: (res) => {
      applyReservationSuccess(res);
    },
    onError: (err) => {
      applyReservationError(err);
    },
  });

  const releaseMut = useMutation({
    ...releaseCanvasMutation(),
    onSuccess: () => {
      reservationRef.current = null;
      setReservation(null);
      setReadOnlyReason('released');
      setReservationError(null);
      notifications.show({ color: 'globo', message: t('webCanvas.reservation.releasedToast') });
    },
    onError: (err) => {
      setReservationError(err);
    },
  });

  const canvasLoaded = Boolean(canvasQuery.data);

  // Automatically acquire editing reservation once when canvas loads
  useEffect(() => {
    if (!canvasLoaded || knownWrongEngine) return;
    if (autoReserveAttemptedPageRef.current === pageId) return;
    autoReserveAttemptedPageRef.current = pageId;

    let cancelled = false;
    void reserveCanvas({ path: { page_id: pageId }, throwOnError: false }).then((result) => {
      if (cancelled) return;
      if ('data' in result && result.data) {
        reservationRef.current = result.data;
        setReservation(result.data);
        setReadOnlyReason(null);
        setReservationError(null);
        return;
      }
      const status = result.response?.status ?? 500;
      const problem = normalizeProblem(
        'error' in result ? result.error : undefined,
        status,
      );
      reservationRef.current = null;
      setReservation(null);
      if (problem.status === 409) {
        setReadOnlyReason('reserved_by_other');
        setReservationError(null);
      } else if (problem.status === 403) {
        setReadOnlyReason('no_permission');
        setReservationError(null);
      } else {
        setReservationError(problem);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [canvasLoaded, knownWrongEngine, pageId]);

  // Periodically renew active reservation
  useEffect(() => {
    if (!reservation) return;
    const intervalId = window.setInterval(() => {
      void reserveCanvas({ path: { page_id: pageId }, throwOnError: false }).then((result) => {
        if ('data' in result && result.data) {
          reservationRef.current = result.data;
          setReservation(result.data);
          setReadOnlyReason(null);
        }
      });
    }, CANVAS_RESERVATION_RENEW_MS);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [pageId, reservation]);

  // Best-effort release when closing/unmounting the editor
  useEffect(() => {
    return () => {
      const active = reservationRef.current;
      if (!active) return;
      reservationRef.current = null;
      void releaseCanvas({
        path: { page_id: pageId, reservation_id: active.reservation_id },
        throwOnError: false,
      });
    };
  }, [pageId]);

  const saveCanvasMut = useMutation({
    ...saveCanvasMutation(),
    onSuccess: (saved) => {
      queryClient.setQueryData(readCanvasQueryKey({ path: { page_id: pageId } }), saved);
      setDraftTextOverride(null);
      setRevisionOverride(null);
      setDraftValidationError(null);
      setDraftActionError(null);
      setRevisionConflictPending(false);
      setReloadedServerCanvas(null);
      notifications.show({ color: 'globo', message: t('webCanvas.draft.savedToast') });
    },
    onError: (err) => {
      const problem = normalizeProblem(err);
      if (problem.status === 409) {
        setRevisionConflictPending(true);
        setDraftActionError(null);
      } else {
        setDraftActionError(err);
      }
    },
  });

  const applyTemplateMut = useMutation({
    ...applyCanvasTemplateMutation(),
    onSuccess: (updated) => {
      queryClient.setQueryData(readCanvasQueryKey({ path: { page_id: pageId } }), updated);
      setDraftTextOverride(null);
      setRevisionOverride(null);
      setDraftValidationError(null);
      setTemplateActionError(null);
      setRevisionConflictPending(false);
      setReloadedServerCanvas(null);
      notifications.show({ color: 'globo', message: t('webCanvas.template.appliedToast') });
    },
    onError: (err) => {
      setTemplateActionError(err);
    },
  });

  const serverCanvas = canvasQuery.data ?? null;
  const effectiveRevision = revisionOverride ?? serverCanvas?.revision ?? '';
  const serverDraftText = useMemo(
    () => JSON.stringify(serverCanvas?.web_canvas_state ?? {}, null, 2),
    [serverCanvas?.web_canvas_state],
  );
  const effectiveDraftText = draftTextOverride ?? serverDraftText;
  const isDirty = draftTextOverride !== null;

  const parsedDraftObject = useMemo(
    () => parseCanvasDraftObject(effectiveDraftText),
    [effectiveDraftText],
  );
  const draftIsEmpty = useMemo(
    () => parsedDraftObject !== null && isCanvasDraftEmpty(parsedDraftObject),
    [parsedDraftObject],
  );

  const compatibleTemplates = useMemo(() => {
    const items = templatesQuery.data?.items ?? [];
    return items.filter(
      (tpl) =>
        tpl.is_active &&
        tpl.template_type === 'full_page' &&
        (tpl.engine_type === 'web_canvas' || tpl.engine_type === 'hybrid') &&
        (tpl.section_id === null || !page || tpl.section_id === page.section_id),
    );
  }, [page, templatesQuery.data?.items]);

  const canEditCanvas = Boolean(reservation) && !readOnlyReason;

  const placements = useMemo(() => placementsQuery.data ?? [], [placementsQuery.data]);
  const ads = useMemo(() => adsQuery.data ?? [], [adsQuery.data]);

  const linkedByPlacementId = useMemo(
    () => new Map<number, LinkedAssetRead>(linkedAssets.map((item) => [item.placement_id, item])),
    [linkedAssets],
  );

  const stateById = useMemo(() => {
    const map = new Map<number, StateRead>();
    for (const st of brandStatesQuery.data ?? []) {
      map.set(st.id, st);
    }
    for (const st of issueStatesQuery.data ?? []) {
      map.set(st.id, st);
    }
    return map;
  }, [brandStatesQuery.data, issueStatesQuery.data]);

  const linkedAssetStateByAssetId = useMemo(() => {
    const map = new Map<number, StateRead | null>();
    uniqueLinkedAssetIds.forEach((assetId, idx) => {
      const detail = linkedAssetQueries[idx]?.data;
      map.set(assetId, detail ? (stateById.get(detail.state_id) ?? null) : null);
    });
    return map;
  }, [linkedAssetQueries, stateById, uniqueLinkedAssetIds]);

  const selectedPlacement: PlacementRead | null = useMemo(
    () => placements.find((p) => p.id === selectedPlacementId) ?? null,
    [placements, selectedPlacementId],
  );

  const selectedPlacementChangeCode = useMemo(() => {
    if (!selectedPlacement?.placed_asset_id) return null;
    const st = linkedAssetStateByAssetId.get(selectedPlacement.placed_asset_id) ?? null;
    return st?.code && isReadOnlyChangeStateCode(st.code) ? st.code : null;
  }, [linkedAssetStateByAssetId, selectedPlacement]);

  const handleSaveDraft = () => {
    if (!reservation) return;
    setDraftActionError(null);
    if (!parsedDraftObject) {
      setDraftValidationError(t('webCanvas.draft.invalidJsonError'));
      return;
    }
    const validation = validateCanvasDraftState(parsedDraftObject);
    if (!validation.ok) {
      setDraftValidationError(
        validation.reason === 'nul_char'
          ? t('webCanvas.draft.nulCharError')
          : t('webCanvas.draft.tooLargeError'),
      );
      return;
    }
    setDraftValidationError(null);
    saveCanvasMut.mutate({
      path: { page_id: pageId },
      body: {
        revision: effectiveRevision,
        reservation_id: reservation.reservation_id,
        web_canvas_state: parsedDraftObject as Record<string, never>,
      },
    });
  };

  const handleReloadServerForConflict = async () => {
    const res = await canvasQuery.refetch();
    if (res.data) {
      setReloadedServerCanvas(res.data);
    }
  };

  const handleKeepLocalOnNewRevision = () => {
    if (!reloadedServerCanvas) return;
    setRevisionOverride(reloadedServerCanvas.revision);
    setReloadedServerCanvas(null);
    setRevisionConflictPending(false);
  };

  const handleDiscardLocalUseServer = () => {
    if (reloadedServerCanvas) {
      queryClient.setQueryData(
        readCanvasQueryKey({ path: { page_id: pageId } }),
        reloadedServerCanvas,
      );
    }
    setDraftTextOverride(null);
    setRevisionOverride(null);
    setReloadedServerCanvas(null);
    setRevisionConflictPending(false);
    setDraftValidationError(null);
  };

  const handleApplyTemplate = () => {
    if (!reservation || !selectedTemplateId || !draftIsEmpty) return;
    setTemplateActionError(null);
    applyTemplateMut.mutate({
      path: { page_id: pageId },
      body: {
        revision: effectiveRevision,
        reservation_id: reservation.reservation_id,
        template_id: Number(selectedTemplateId),
      },
    });
  };

  const canvasProblem = canvasQuery.isError ? normalizeProblem(canvasQuery.error) : null;
  if (knownWrongEngine || canvasProblem?.status === 409) {
    return (
      <Stack gap="md" data-testid="web-canvas-wrong-engine">
        <Alert color="alerta" variant="light" icon={<IconAlertCircle size={18} />} role="alert">
          <Stack gap={4}>
            <Text size="sm" fw={600}>
              {t('webCanvas.wrongEngineTitle')}
            </Text>
            <Text size="xs">
              {t('webCanvas.wrongEngineHint', {
                engine: page?.layout_engine ?? 'unknown',
              })}
            </Text>
          </Stack>
        </Alert>
        {onBackToFlatplan ? (
          <Group>
            <Button
              size="xs"
              variant="default"
              leftSection={<IconArrowLeft size={14} />}
              onClick={onBackToFlatplan}
            >
              {t('webCanvas.backToFlatplan')}
            </Button>
          </Group>
        ) : null}
      </Stack>
    );
  }

  if (canvasQuery.isLoading) {
    return (
      <Stack gap="md">
        <Skeleton height={44} />
        <Skeleton height={360} />
      </Stack>
    );
  }

  if (canvasQuery.isError || !serverCanvas) {
    return <ProblemAlert error={canvasQuery.error} />;
  }

  const pageWidth = serverCanvas.width > 0 ? serverCanvas.width : 280;
  const pageHeight = serverCanvas.height > 0 ? serverCanvas.height : 390;

  return (
    <Stack gap="md" data-testid="web-canvas-editor">
      {/* Toolbar: Reservation & Meta */}
      <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Group justify="space-between" align="center" wrap="wrap" gap="sm">
          <Group gap="xs" wrap="wrap">
            {onBackToFlatplan ? (
              <Button
                size="xs"
                variant="subtle"
                leftSection={<IconArrowLeft size={14} />}
                onClick={onBackToFlatplan}
              >
                {t('webCanvas.backToFlatplan')}
              </Button>
            ) : null}
            <Badge size="sm" variant="light" className="mp-tabular">
              {t('webCanvas.dimensionsMeta', { width: pageWidth, height: pageHeight })}
            </Badge>
            <Badge size="sm" variant="outline" className="mp-mono">
              {t('webCanvas.draft.revisionLabel', { rev: effectiveRevision.slice(0, 12) })}
            </Badge>
            {isDirty ? (
              <Badge size="sm" color="sol" variant="light">
                {t('webCanvas.draft.dirtyBadge')}
              </Badge>
            ) : null}
          </Group>

          <Group gap="xs" wrap="wrap">
            {reservation ? (
              <>
                <Badge
                  size="sm"
                  color="globo"
                  variant="light"
                  leftSection={<IconCheck size={12} />}
                  data-testid="web-canvas-reservation-active"
                >
                  {t('webCanvas.reservation.activeBadge')}
                </Badge>
                <Text size="xs" c="dimmed" className="mp-tabular">
                  {t('webCanvas.reservation.expiresAt', {
                    date: new Date(reservation.expires_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    }),
                  })}
                </Text>
                <Button
                  size="xs"
                  variant="default"
                  leftSection={<IconRefresh size={14} />}
                  loading={renewMut.isPending}
                  onClick={() => renewMut.mutate({ path: { page_id: pageId } })}
                >
                  {t('webCanvas.reservation.renewNow')}
                </Button>
                <Button
                  size="xs"
                  variant="light"
                  color="sol"
                  leftSection={<IconLockOpen size={14} />}
                  loading={releaseMut.isPending}
                  onClick={() =>
                    releaseMut.mutate({
                      path: { page_id: pageId, reservation_id: reservation.reservation_id },
                    })
                  }
                >
                  {t('webCanvas.reservation.release')}
                </Button>
              </>
            ) : (
              <Button
                size="xs"
                variant="light"
                leftSection={<IconLock size={14} />}
                loading={reserveMut.isPending}
                disabled={readOnlyReason === 'no_permission'}
                onClick={() => reserveMut.mutate({ path: { page_id: pageId } })}
              >
                {t('webCanvas.reservation.acquireRetry')}
              </Button>
            )}
          </Group>
        </Group>
      </Paper>

      {reservationError ? <ProblemAlert error={reservationError} /> : null}

      {readOnlyReason === 'reserved_by_other' || readOnlyReason === 'no_permission' ? (
        <Alert
          color="sol"
          variant="light"
          icon={<IconLock size={16} />}
          role="alert"
          data-testid="web-canvas-readonly-banner"
        >
          {readOnlyReason === 'reserved_by_other'
            ? t('webCanvas.reservation.readOnlyOther')
            : t('webCanvas.reservation.readOnlyNoPerm')}
        </Alert>
      ) : null}

      {revisionConflictPending ? (
        <Alert
          color="alerta"
          variant="light"
          icon={<IconAlertCircle size={18} />}
          role="alert"
          data-testid="web-canvas-revision-conflict"
        >
          <Stack gap="xs">
            <Text size="xs" fw={600}>
              {t('webCanvas.draft.conflictTitle')}
            </Text>
            <Text size="xs">{t('webCanvas.draft.conflictBody')}</Text>
            <Group gap="xs" wrap="wrap">
              <Button
                size="xs"
                variant="default"
                leftSection={<IconRefresh size={14} />}
                loading={canvasQuery.isFetching}
                onClick={() => void handleReloadServerForConflict()}
              >
                {t('webCanvas.draft.reloadServer')}
              </Button>
              {reloadedServerCanvas ? (
                <>
                  <Button size="xs" variant="filled" onClick={handleKeepLocalOnNewRevision}>
                    {t('webCanvas.draft.keepLocalOverNewRevision')}
                  </Button>
                  <Button
                    size="xs"
                    variant="subtle"
                    color="peligro"
                    onClick={handleDiscardLocalUseServer}
                  >
                    {t('webCanvas.draft.discardLocalUseServer')}
                  </Button>
                </>
              ) : null}
            </Group>
          </Stack>
        </Alert>
      ) : null}

      <Grid gap="md" align="flex-start">
        {/* Left/Main: Proportional mm Canvas Surface & Frame Inspector */}
        <Grid.Col span={{ base: 12, md: 6 }}>
          <Stack gap="md">
            <Paper
              p="sm"
              withBorder
              style={{
                borderColor: 'var(--mp-border)',
                background: 'var(--mp-surface-sunken)',
              }}
            >
              <Stack gap="xs">
                <Text size="xs" fw={600} className="mp-tabular">
                  {t('webCanvas.surface.title', { width: pageWidth, height: pageHeight })}
                </Text>
                <Box
                  pos="relative"
                  data-testid="web-canvas-surface"
                  style={{
                    width: '100%',
                    aspectRatio: `${pageWidth} / ${pageHeight}`,
                    background: 'var(--mp-paper)',
                    color: 'var(--mp-paper-ink)',
                    border: '1px solid var(--mp-border-strong)',
                    overflow: 'hidden',
                  }}
                >
                  {placements.length === 0 && ads.length === 0 ? (
                    <Box p="xs">
                      <Text size="xs" c="dimmed">
                        {t('webCanvas.surface.emptySurface')}
                      </Text>
                    </Box>
                  ) : null}

                  {placements.map((p) => {
                    const tone = getCanvasFrameTone(p.placement_type);
                    const isSelected = p.id === selectedPlacementId;
                    const linked = linkedByPlacementId.get(p.id);
                    const linkedState = p.placed_asset_id
                      ? (linkedAssetStateByAssetId.get(p.placed_asset_id) ?? null)
                      : null;
                    const changeCode =
                      linkedState?.code && isReadOnlyChangeStateCode(linkedState.code)
                        ? linkedState.code
                        : null;
                    const oversetChars = linked?.fit?.overset_chars ?? p.overset_chars;

                    return (
                      <Box
                        key={p.id}
                        component="button"
                        type="button"
                        data-testid={`canvas-frame-${p.id}`}
                        onClick={() => setSelectedPlacementId(p.id)}
                        style={{
                          position: 'absolute',
                          left: `${(p.pos_left / pageWidth) * 100}%`,
                          top: `${(p.pos_top / pageHeight) * 100}%`,
                          width: `${Math.min(100, (p.width / pageWidth) * 100)}%`,
                          height: `${Math.min(100, (p.height / pageHeight) * 100)}%`,
                          border: isSelected ? '2px solid var(--mp-primary)' : tone.border,
                          background: tone.background,
                          color: 'var(--mp-paper-ink)',
                          padding: '2px',
                          cursor: 'pointer',
                          textAlign: 'left',
                          overflow: 'hidden',
                        }}
                      >
                        <Text size="10px" fw={700} truncate="end">
                          {t('webCanvas.surface.frameLabel', {
                            id: p.id,
                            type: p.placement_type,
                          })}
                        </Text>
                        <Text size="9px" className="mp-tabular">
                          {p.width}×{p.height}
                        </Text>
                        {oversetChars > 0 ? (
                          <Text size="9px" fw={600} c="alerta">
                            {t('webCanvas.surface.oversetBadge', { chars: oversetChars })}
                          </Text>
                        ) : null}
                        {changeCode ? (
                          <Text size="9px" fw={600}>
                            {t('webCanvas.surface.readOnlyChangeBadge', { code: changeCode })}
                          </Text>
                        ) : null}
                      </Box>
                    );
                  })}

                  {ads.map((ad) => (
                    <Box
                      key={`ad-${ad.booking_id}`}
                      data-testid={`canvas-ad-box-${ad.booking_id}`}
                      style={{
                        position: 'absolute',
                        left: `${(ad.pos_left / pageWidth) * 100}%`,
                        top: `${(ad.pos_top / pageHeight) * 100}%`,
                        width: `${Math.min(100, (ad.width / pageWidth) * 100)}%`,
                        height: `${Math.min(100, (ad.height / pageHeight) * 100)}%`,
                        border: '1.5px dashed var(--mantine-color-sol-filled)',
                        background: 'var(--mantine-color-sol-light)',
                        color: 'var(--mp-paper-ink)',
                        padding: '2px',
                        pointerEvents: 'none',
                        overflow: 'hidden',
                      }}
                    >
                      <Text size="10px" fw={700} truncate="end">
                        {t('webCanvas.surface.adBadge', { id: ad.booking_id })}
                      </Text>
                    </Box>
                  ))}
                </Box>
              </Stack>
            </Paper>

            <WebCanvasFrameInspector
              pageId={pageId}
              revision={effectiveRevision}
              reservationId={reservation?.reservation_id ?? null}
              canEditCanvas={canEditCanvas}
              placement={selectedPlacement}
              changeStateCode={selectedPlacementChangeCode}
            />
          </Stack>
        </Grid.Col>

        {/* Right: Template, Draft JSON, Linked Content & Ads */}
        <Grid.Col span={{ base: 12, md: 6 }}>
          <Stack gap="md">
            <WebCanvasContentSidebar
              pageId={pageId}
              revision={effectiveRevision}
              reservationId={reservation?.reservation_id ?? null}
              canEditCanvas={canEditCanvas}
              linkedAssets={linkedAssets}
              ads={ads}
              linkedAssetStateByAssetId={linkedAssetStateByAssetId}
              selectedPlacementId={selectedPlacementId}
              onSelectPlacement={setSelectedPlacementId}
            />
            {/* Initial Template Panel */}
            <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
              <Stack gap="xs">
                <Text size="sm" fw={600}>
                  {t('webCanvas.template.title')}
                </Text>

                {templateActionError ? <ProblemAlert error={templateActionError} /> : null}

                {!draftIsEmpty ? (
                  <Text size="xs" c="dimmed">
                    {t('webCanvas.template.nonEmptyHint')}
                  </Text>
                ) : null}

                <Select
                  size="xs"
                  label={t('webCanvas.template.selectLabel')}
                  placeholder={t('webCanvas.template.placeholder')}
                  disabled={!canEditCanvas || !draftIsEmpty}
                  value={selectedTemplateId}
                  onChange={setSelectedTemplateId}
                  data={compatibleTemplates.map((tpl) => ({
                    value: String(tpl.id),
                    label: tpl.name,
                  }))}
                />

                {brandId && !templatesQuery.isLoading && compatibleTemplates.length === 0 ? (
                  <Text size="xs" c="dimmed">
                    {t('webCanvas.template.noCompatibleTemplates')}
                  </Text>
                ) : null}

                <Group justify="flex-end">
                  <Button
                    size="xs"
                    variant="light"
                    leftSection={<IconTemplate size={14} />}
                    loading={applyTemplateMut.isPending}
                    disabled={!canEditCanvas || !selectedTemplateId || !draftIsEmpty}
                    onClick={handleApplyTemplate}
                  >
                    {t('webCanvas.template.applyAction')}
                  </Button>
                </Group>
              </Stack>
            </Paper>

            {/* Draft JSON Panel */}
            <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
              <Stack gap="xs">
                <Text size="sm" fw={600}>
                  {t('webCanvas.draft.title')}
                </Text>

                {draftActionError ? <ProblemAlert error={draftActionError} /> : null}

                <Textarea
                  label={t('webCanvas.draft.jsonLabel')}
                  description={t('webCanvas.draft.jsonHint')}
                  rows={8}
                  readOnly={!canEditCanvas}
                  classNames={{ input: 'mp-mono' }}
                  value={effectiveDraftText}
                  onChange={(e) => {
                    setDraftTextOverride(e.currentTarget.value);
                    setDraftValidationError(null);
                  }}
                  error={draftValidationError}
                />

                <Group justify="flex-end">
                  <Button
                    size="xs"
                    leftSection={<IconDeviceFloppy size={14} />}
                    loading={saveCanvasMut.isPending}
                    disabled={!canEditCanvas}
                    onClick={handleSaveDraft}
                  >
                    {t('webCanvas.draft.saveAction')}
                  </Button>
                </Group>
              </Stack>
            </Paper>
          </Stack>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
