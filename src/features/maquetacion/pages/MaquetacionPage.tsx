import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Menu,
  Modal,
  SegmentedControl,
  Select,
  Stack,
  Tabs,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconArrowLeft,
  IconGridDots,
  IconLink,
  IconLock,
  IconLockOpen,
  IconMagnet,
  IconMaximize,
  IconSend,
  IconZoomIn,
  IconZoomOut,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { EditorialContext } from '@/app/context/editorialContextStore';
import { AnnotationsPanel } from '@/features/annotations/components/AnnotationsPanel';
import {
  MaquetacionCanvas,
  type SelectedCanvasTarget,
} from '@/features/maquetacion/components/MaquetacionCanvas';
import {
  MaquetacionContentPanel,
  type PlaceAssetRequest,
  type SmartImagePlacementConfig,
} from '@/features/maquetacion/components/MaquetacionContentPanel';
import { MaquetacionInspectorPanel } from '@/features/maquetacion/components/MaquetacionInspectorPanel';
import { MaquetacionLinksPanel } from '@/features/maquetacion/components/MaquetacionLinksPanel';
import { MaquetacionOutputPanel } from '@/features/maquetacion/components/MaquetacionOutputPanel';
import { MaquetacionPreflightPanel } from '@/features/maquetacion/components/MaquetacionPreflightPanel';
import { MaquetacionTemplatesPanel } from '@/features/maquetacion/components/MaquetacionTemplatesPanel';
import { MaquetacionToolbar } from '@/features/maquetacion/components/MaquetacionToolbar';
import {
  ARTICLE_FIELD_LABELS,
  ARTICLE_FIELD_OPTIONS,
  clampZoom,
  getBoxElementLabel,
  MAQUETACION_DRAFT_DEBOUNCE_MS,
  resolveDefaultStyleRole,
  resolveDefaultStyleVariant,
  ZOOM_STEP,
  type MaquetacionPanelTab,
  type MaquetacionTool,
} from '@/features/maquetacion/constants';
import { useMaquetacionPreviewsAndFit } from '@/features/maquetacion/hooks/useMaquetacionPreviewsAndFit';
import { useMaquetacionReservation } from '@/features/maquetacion/hooks/useMaquetacionReservation';
import { useMaquetacionTabLock } from '@/features/maquetacion/hooks/useMaquetacionTabLock';
import { useMaquetacionUndoRedo } from '@/features/maquetacion/hooks/useMaquetacionUndoRedo';
import {
  computeFitZoom,
  parseBrandGrid,
  type RectMm,
} from '@/features/maquetacion/utils/canvasGeometry';
import {
  buildCanvasSaveState,
  createDefaultExclusion,
  createDefaultFrame,
  createFrameFromRect,
  findFreePlacementPosition,
  formatFolioPreview,
  isCanvasDraftEmptyForTemplate,
  linkPlacementsInChains,
  parseCanvasDocument,
  type CanvasDocumentV1,
} from '@/features/maquetacion/utils/documentState';
import '@/features/maquetacion/maquetacion.css';
import type { AnnotationRead, CanvasFrame, DocumentPlacement, Exclusion } from '@/shared/api/generated';
import {
  createAnnotationMutation,
  listAnnotationsOptions,
  listAssetsOptions,
  listBrandSectionsOptions,
  listBrandStatesOptions,
  listColorsOptions,
  listIssueSectionsOptions,
  listIssueStatesOptions,
  listPlacementsOptions,
  listStylesOptions,
  listTransitionsOptions,
  readAssetFitOptions,
  readBrandOptions,
  readCanvasAdsOptions,
  readCanvasOptions,
  readFlatplanOptions,
  readIssueOptions,
  readPageDocumentOptions,
  readPageOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import {
  applyCanvasTemplate,
  changePageState,
  convertJumpLineToStatic,
  createAsset,
  createJump,
  deleteCanvasPlacement,
  deleteJump,
  placeCanvasAsset,
  readCanvas,
  reflowJumps,
  resetSmartImageText,
  saveCanvas,
  updateCanvasPlacement,
} from '@/shared/api/generated/sdk.gen';
import { subscribeLiveEvents, useLiveEvents } from '@/shared/api/liveEvents';
import { normalizeProblem } from '@/shared/api/problem';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { useIsBrandAdmin, usePermissions } from '@/shared/permissions/usePermissions';

const CORE_STYLE_ROLES = ['headline', 'subhead', 'body', 'caption', 'byline', 'pull_quote'] as const;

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
  /** Override 1 s document save debounce (ms) for tests. */
  draftDebounceMs?: number;
  /** Override 5 s print output polling interval (ms) for tests. */
  printPollIntervalMs?: number;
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
  draftDebounceMs = MAQUETACION_DRAFT_DEBOUNCE_MS,
  printPollIntervalMs,
}: MaquetacionPageProps) {
  const queryClient = useQueryClient();
  const sharedCtx = useContext(EditorialContext);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const placementSseTimerRef = useRef<number | null>(null);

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

  const brandColorsQuery = useQuery({
    ...listColorsOptions({ path: { brand_id: effectiveBrandId ?? 0 } }),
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

  const issueStatesQuery = useQuery({
    ...listIssueStatesOptions({ path: { issue_id: effectiveIssueId ?? 0 } }),
    enabled: Boolean(effectiveIssueId),
    retry: false,
  });

  const brandStatesQuery = useQuery({
    ...listBrandStatesOptions({ path: { brand_id: effectiveBrandId ?? 0 } }),
    enabled: Boolean(effectiveBrandId) && !effectiveIssueId,
    retry: false,
  });

  const allWorkflowStates = useMemo(
    () => issueStatesQuery.data ?? brandStatesQuery.data ?? [],
    [brandStatesQuery.data, issueStatesQuery.data],
  );

  const layoutStates = useMemo(
    () => allWorkflowStates.filter((s) => s.asset_type === 'layout'),
    [allWorkflowStates],
  );

  const brandStylesQuery = useQuery({
    ...listStylesOptions({ path: { brand_id: effectiveBrandId ?? 0 } }),
    enabled: Boolean(effectiveBrandId),
    retry: false,
  });

  const pageAnnotationsQuery = useQuery({
    ...listAnnotationsOptions({ query: { issue_page_id: pageId, limit: 100 } }),
    enabled: pageId > 0,
    retry: false,
  });

  const stickyNotes = useMemo(
    () =>
      (pageAnnotationsQuery.data?.items ?? []).filter(
        (note) => note.annotation_type === 'sticky_note' && !note.is_resolved,
      ),
    [pageAnnotationsQuery.data?.items],
  );

  const issueSectionsQuery = useQuery({
    ...listIssueSectionsOptions({ path: { issue_id: effectiveIssueId ?? 0 } }),
    enabled: Boolean(effectiveIssueId),
    retry: false,
  });

  const brandSectionsQuery = useQuery({
    ...listBrandSectionsOptions({ path: { brand_id: effectiveBrandId ?? 0 } }),
    enabled: Boolean(effectiveBrandId) && !effectiveIssueId,
    retry: false,
  });

  const availableSections = useMemo(
    () => issueSectionsQuery.data ?? brandSectionsQuery.data ?? [],
    [brandSectionsQuery.data, issueSectionsQuery.data],
  );

  const availableStyleRoles = useMemo(() => {
    const styles = brandStylesQuery.data;
    if (!styles || styles.length === 0) return undefined;
    return Array.from(new Set(styles.map((s) => s.role)));
  }, [brandStylesQuery.data]);

  const missingCoreStyleRoles = useMemo(() => {
    if (!brandStylesQuery.isSuccess) return [];
    const present = new Set((brandStylesQuery.data ?? []).map((s) => s.role));
    return CORE_STYLE_ROLES.filter((role) => !present.has(role));
  }, [brandStylesQuery.data, brandStylesQuery.isSuccess]);

  const currentPageStateId = pageQuery.data?.state_id ?? null;

  const pageTransitionsQuery = useQuery({
    ...listTransitionsOptions({ path: { state_id: currentPageStateId ?? 0 } }),
    enabled: currentPageStateId != null && currentPageStateId > 0,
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
  const canChangeForward =
    isBrandAdmin || (permissions === undefined ? false : hasPermission('change_state_forward'));
  const canChangeBackward =
    isBrandAdmin || (permissions === undefined ? false : hasPermission('change_state_backward'));
  const canChangePageState = canChangeForward || canChangeBackward;

  const allowedPageTransitions = useMemo(() => {
    const raw = pageTransitionsQuery.data ?? [];
    return raw.filter((tr) =>
      tr.direction === 'backward' ? canChangeBackward : canChangeForward,
    );
  }, [canChangeBackward, canChangeForward, pageTransitionsQuery.data]);

  const allowedTargetStateIds = useMemo(
    () => new Set(allowedPageTransitions.map((tr) => tr.to_state_id)),
    [allowedPageTransitions],
  );

  const hasAllowedForwardTransition = useMemo(
    () => allowedPageTransitions.some((tr) => tr.direction !== 'backward'),
    [allowedPageTransitions],
  );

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

  const canInteractEdit = reservation.canTriggerImplicitReserve;

  const undoRedo = useMaquetacionUndoRedo();

  const [activeTool, setActiveTool] = useState<MaquetacionTool>('select');
  const [activePanel, setActivePanel] = useState<MaquetacionPanelTab>('inspector');
  const [zoom, setZoom] = useState<number>(1);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [snapToGrid, setSnapToGrid] = useState<boolean>(true);
  const [showChains, setShowChains] = useState<boolean>(false);
  const [selected, setSelected] = useState<SelectedCanvasTarget>(null);
  const [selectedBoxIds, setSelectedBoxIds] = useState<string[]>([]);
  const [createArticleModalOpen, setCreateArticleModalOpen] = useState<boolean>(false);
  const [boxArticleMode, setBoxArticleMode] = useState<'new' | 'existing'>('new');
  const [selectedExistingArticleId, setSelectedExistingArticleId] = useState<string | null>(null);
  const [newArticleTitle, setNewArticleTitle] = useState<string>('');
  const [newArticleSlugline, setNewArticleSlugline] = useState<string>('');
  const [newArticleSectionId, setNewArticleSectionId] = useState<string | null>(null);
  const [boxFieldsById, setBoxFieldsById] = useState<Record<string, string>>({});
  const [isCreatingFromBoxes, setIsCreatingFromBoxes] = useState<boolean>(false);
  const [linkingFromPlacementId, setLinkingFromPlacementId] = useState<number | null>(null);
  const [liveStatusMessage, setLiveStatusMessage] = useState<string>('');
  const [unsavedLocalChanges, setUnsavedLocalChanges] = useState<string | null>(null);
  const [conflictNotice, setConflictNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isSavingDoc, setIsSavingDoc] = useState<boolean>(false);
  const [isApplyingTemplate, setIsApplyingTemplate] = useState<boolean>(false);
  const [isPlacingAsset, setIsPlacingAsset] = useState<boolean>(false);
  const [isSendingState, setIsSendingState] = useState<boolean>(false);
  const [updatedAssetIds, setUpdatedAssetIds] = useState<Set<number>>(() => new Set());
  const [pendingNotePoint, setPendingNotePoint] = useState<{ xMm: number; yMm: number } | null>(null);
  const [pendingNoteMessage, setPendingNoteMessage] = useState<string>('');
  const [selectedNoteId, setSelectedNoteId] = useState<number | null>(null);
  const [jumpModalSourcePlacement, setJumpModalSourcePlacement] =
    useState<DocumentPlacement | null>(null);
  const [jumpTargetPageId, setJumpTargetPageId] = useState<string | null>(null);
  const [jumpTargetPlacementId, setJumpTargetPlacementId] = useState<string | null>(null);
  const [isJumpMutating, setIsJumpMutating] = useState(false);

  const createNoteMutation = useMutation({
    ...createAnnotationMutation(),
    onSuccess: async () => {
      await invalidateQueryById(queryClient, 'listAnnotations');
      setPendingNotePoint(null);
      setPendingNoteMessage('');
      setActiveTool('select');
      setLiveStatusMessage('Nota adhesiva creada en la página');
      notifications.show({
        title: 'Nota añadida',
        message: 'La nota adhesiva se guardó en la página.',
        color: 'globo',
      });
    },
    onError: (err) => {
      const problem = normalizeProblem(err);
      setActionError(problem.detail ?? problem.title);
    },
  });

  const existingArticlesQuery = useQuery({
    ...listAssetsOptions({
      query: {
        brand_id: effectiveBrandId ?? undefined,
        issue_id: effectiveIssueId ?? undefined,
        asset_type: 'article',
        limit: 100,
      },
    }),
    enabled: createArticleModalOpen && boxArticleMode === 'existing',
    retry: false,
  });

  // Local editable v1 document synced from server
  const serverDoc = useMemo(
    () => parseCanvasDocument(canvasQuery.data, docQuery.data),
    [canvasQuery.data, docQuery.data],
  );
  const serverRevision = `${canvasQuery.data?.revision ?? ''}:${docQuery.data?.revision ?? ''}`;
  const [localDocEntry, setLocalDocEntry] = useState<{
    revision: string;
    doc: CanvasDocumentV1;
  } | null>(null);
  const localDoc = localDocEntry?.revision === serverRevision ? localDocEntry.doc : null;
  const setLocalDoc = useCallback(
    (next: CanvasDocumentV1 | null) => {
      setLocalDocEntry(next ? { revision: serverRevision, doc: next } : null);
    },
    [serverRevision],
  );
  const effectiveDocState = localDoc ?? serverDoc;

  const revisionRef = useRef<string>('');
  useEffect(() => {
    const rev = canvasQuery.data?.revision ?? docQuery.data?.revision ?? '';
    if (rev) {
      revisionRef.current = rev;
    }
  }, [canvasQuery.data?.revision, docQuery.data?.revision]);

  const reloadPageQueries = useCallback(async () => {
    await Promise.all([
      invalidateQueryById(queryClient, 'readCanvas'),
      invalidateQueryById(queryClient, 'readPageDocument'),
      invalidateQueryById(queryClient, 'readCanvasLinkedAssets'),
      invalidateQueryById(queryClient, 'readCanvasAds'),
    ]);
  }, [queryClient]);

  const handleConcurrencyConflict = useCallback(
    (fromUndo = false) => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (fromUndo) {
        undoRedo.clear();
      }
      setLocalDoc(null);
      setConflictNotice('La página cambió en otra sesión');
      setLiveStatusMessage('Conflicto de edición: la página cambió en otra sesión.');
      void reloadPageQueries();
    },
    [reloadPageQueries, undoRedo],
  );

  // Flush document v1 to PUT /issue-pages/{id}/layout/canvas (§4.3)
  const persistDocument = useCallback(
    async (docToSave: CanvasDocumentV1, fromUndo = false) => {
      const activeRes = await reservation.ensureReservation();
      if (!activeRes) return;
      const rev = revisionRef.current;
      if (!rev) return;

      setIsSavingDoc(true);
      setActionError(null);
      setConflictNotice(null);
      try {
        const result = await saveCanvas({
          path: { page_id: pageId },
          body: {
            revision: rev,
            reservation_id: activeRes.reservation_id,
            web_canvas_state: buildCanvasSaveState(docToSave),
          },
          throwOnError: false,
        });

        if ('error' in result && result.error !== undefined) {
          const problem = normalizeProblem(result.error, result.response?.status ?? 500);
          if (problem.status === 409) {
            handleConcurrencyConflict(fromUndo);
            return;
          }
          setActionError(problem.detail ?? problem.title);
          return;
        }

        if (result.data?.revision) {
          revisionRef.current = result.data.revision;
        }
        setUnsavedLocalChanges(null);
        setLiveStatusMessage('Documento guardado');
        await reloadPageQueries();
      } catch (err) {
        const problem = normalizeProblem(err);
        if (problem.status === 409) {
          handleConcurrencyConflict(fromUndo);
        } else {
          setActionError(problem.detail ?? problem.title);
        }
      } finally {
        setIsSavingDoc(false);
      }
    },
    [handleConcurrencyConflict, pageId, reloadPageQueries, reservation],
  );

  const scheduleDocumentSave = useCallback(
    (nextDoc: CanvasDocumentV1, pushUndoFrom?: CanvasDocumentV1) => {
      if (pushUndoFrom) {
        undoRedo.push({ kind: 'document', before: pushUndoFrom, after: nextDoc });
      }
      setLocalDoc(nextDoc);
      setUnsavedLocalChanges(JSON.stringify(buildCanvasSaveState(nextDoc)));

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void persistDocument(nextDoc, false);
      }, draftDebounceMs);
    },
    [draftDebounceMs, persistDocument, undoRedo],
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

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

  const hasAutoFitRef = useRef(false);
  useEffect(() => {
    if (hasAutoFitRef.current || !docQuery.data) return undefined;
    const el = viewportRef.current;
    if (!el || el.clientWidth <= 0 || el.clientHeight <= 0) return undefined;
    const frameId = window.requestAnimationFrame(() => {
      if (hasAutoFitRef.current) return;
      hasAutoFitRef.current = true;
      const next = computeFitZoom(el.clientWidth, el.clientHeight, pageWidthMm, pageHeightMm);
      setZoom(next);
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [docQuery.data, pageHeightMm, pageWidthMm]);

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

  // Placement PATCH helper (§4.3)
  const persistPlacementPatch = useCallback(
    async (
      placement: DocumentPlacement,
      patch: {
        pos_left?: number;
        pos_top?: number;
        width?: number;
        height?: number;
        columns_count?: number;
        gutter_mm?: number | null;
        article_field?: string | null;
        style_role?: string | null;
        style_variant?: string | null;
        content_dx?: number;
        content_dy?: number;
        scale_x?: number;
        scale_y?: number;
        pinned_major_version?: number | null;
        pinned_minor_version?: number | null;
        text_override?: string | null;
      },
      fromUndo = false,
    ): Promise<boolean> => {
      const activeRes = await reservation.ensureReservation();
      if (!activeRes) return false;
      const rev = revisionRef.current;
      if (!rev) return false;

      setActionError(null);
      setConflictNotice(null);
      try {
        const result = await updateCanvasPlacement({
          path: { page_id: pageId, placement_id: placement.id },
          body: {
            revision: rev,
            reservation_id: activeRes.reservation_id,
            updated_at: placement.updated_at,
            ...patch,
          },
          throwOnError: false,
        });

        if ('error' in result && result.error !== undefined) {
          const problem = normalizeProblem(result.error, result.response?.status ?? 500);
          if (problem.status === 409) {
            handleConcurrencyConflict(fromUndo);
            return false;
          }
          setActionError(problem.detail ?? problem.title);
          return false;
        }

        await reloadPageQueries();
        return true;
      } catch (err) {
        const problem = normalizeProblem(err);
        if (problem.status === 409) {
          handleConcurrencyConflict(fromUndo);
        } else {
          setActionError(problem.detail ?? problem.title);
        }
        return false;
      }
    },
    [handleConcurrencyConflict, pageId, reloadPageQueries, reservation],
  );

  // Move/resize placement commit (pushes to Undo stack per MQ-D2)
  const handleMovePlacementCommit = useCallback(
    async (placement: DocumentPlacement, nextRect: RectMm) => {
      const beforeRect: RectMm = {
        left: placement.pos_left,
        top: placement.pos_top,
        width: placement.width,
        height: placement.height,
      };
      setUnsavedLocalChanges(JSON.stringify({ placement_id: placement.id, ...nextRect }));
      const ok = await persistPlacementPatch(placement, {
        pos_left: nextRect.left,
        pos_top: nextRect.top,
        width: nextRect.width,
        height: nextRect.height,
      });
      if (ok) {
        undoRedo.push({
          kind: 'placement_geometry',
          placementId: placement.id,
          before: beforeRect,
          after: nextRect,
        });
        setUnsavedLocalChanges(null);
        setLiveStatusMessage(
          `Caja #${placement.id} movida a (${nextRect.left} mm, ${nextRect.top} mm)`,
        );
      }
    },
    [persistPlacementPatch, undoRedo],
  );

  // Delete placement using MB1 endpoint (not undoable per MQ-D2)
  const handleDeletePlacement = useCallback(
    async (placement: DocumentPlacement) => {
      const activeRes = await reservation.ensureReservation();
      if (!activeRes) return;
      const rev = revisionRef.current;
      if (!rev) return;

      setActionError(null);
      setConflictNotice(null);
      try {
        const result = await deleteCanvasPlacement({
          path: { page_id: pageId, placement_id: placement.id },
          body: {
            revision: rev,
            reservation_id: activeRes.reservation_id,
          },
          throwOnError: false,
        });

        if ('error' in result && result.error !== undefined) {
          const problem = normalizeProblem(result.error, result.response?.status ?? 500);
          if (problem.status === 409) {
            handleConcurrencyConflict(false);
            return;
          }
          setActionError(problem.detail ?? problem.title);
          return;
        }

        setSelected(null);
        setLiveStatusMessage(`Caja #${placement.id} quitada de la página`);
        await reloadPageQueries();
      } catch (err) {
        const problem = normalizeProblem(err);
        if (problem.status === 409) {
          handleConcurrencyConflict(false);
        } else {
          setActionError(problem.detail ?? problem.title);
        }
      }
    },
    [handleConcurrencyConflict, pageId, reloadPageQueries, reservation],
  );

  // Apply template (§3, MQ2)
  const handleApplyTemplate = useCallback(
    async (templateId: number) => {
      const activeRes = await reservation.ensureReservation();
      if (!activeRes) return;
      const rev = revisionRef.current;
      if (!rev) return;

      setIsApplyingTemplate(true);
      setActionError(null);
      setConflictNotice(null);
      try {
        const result = await applyCanvasTemplate({
          path: { page_id: pageId },
          body: {
            revision: rev,
            reservation_id: activeRes.reservation_id,
            template_id: templateId,
          },
          throwOnError: false,
        });

        if ('error' in result && result.error !== undefined) {
          const problem = normalizeProblem(result.error, result.response?.status ?? 500);
          if (problem.status === 409) {
            handleConcurrencyConflict(false);
            return;
          }
          setActionError(problem.detail ?? problem.title);
          return;
        }

        if (result.data?.revision) {
          revisionRef.current = result.data.revision;
        }
        setLiveStatusMessage('Plantilla aplicada a la página');
        await reloadPageQueries();
      } catch (err) {
        const problem = normalizeProblem(err);
        if (problem.status === 409) {
          handleConcurrencyConflict(false);
        } else {
          setActionError(problem.detail ?? problem.title);
        }
      } finally {
        setIsApplyingTemplate(false);
      }
    },
    [handleConcurrencyConflict, pageId, reloadPageQueries, reservation],
  );

  // Place asset on canvas or into template slot (§4.4)
  const handlePlaceAsset = useCallback(
    async (req: PlaceAssetRequest) => {
      const activeRes = await reservation.ensureReservation();
      if (!activeRes) return;
      const rev = revisionRef.current;
      if (!rev) return;

      setIsPlacingAsset(true);
      setActionError(null);
      setConflictNotice(null);
      try {
        const elementGuid =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `el-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

        const effectiveStyleRole =
          req.assetType !== 'image'
            ? req.articleField
              ? resolveDefaultStyleRole(req.articleField, availableStyleRoles)
              : (req.styleRole ?? resolveDefaultStyleRole(req.articleField, availableStyleRoles))
            : req.styleRole;
        const effectiveStyleVariant =
          req.assetType !== 'image'
            ? resolveDefaultStyleVariant(brandStylesQuery.data, effectiveStyleRole)
            : undefined;

        const targetWidth = req.widthMm ?? 90;
        const targetHeight = req.heightMm ?? 70;
        let targetLeft = req.leftMm;
        let targetTop = req.topMm;

        if (!req.slotId && (targetLeft == null || targetTop == null)) {
          const existingRects: RectMm[] = [
            ...(docQuery.data?.placements ?? []).map((p) => ({
              left: p.pos_left,
              top: p.pos_top,
              width: p.width,
              height: p.height,
            })),
            ...effectiveDocState.frames.map((f) => ({
              left: f.left,
              top: f.top,
              width: f.width,
              height: f.height,
            })),
            ...(adsQuery.data ?? []).map((ad) => ({
              left: ad.pos_left,
              top: ad.pos_top,
              width: ad.width,
              height: ad.height,
            })),
          ];
          const freePos = findFreePlacementPosition(
            existingRects,
            targetWidth,
            targetHeight,
            pageWidthMm,
            pageHeightMm,
            brandGrid,
          );
          targetLeft = targetLeft ?? freePos.left;
          targetTop = targetTop ?? freePos.top;
        }

        const result = await placeCanvasAsset({
          path: { page_id: pageId },
          body: {
            revision: rev,
            reservation_id: activeRes.reservation_id,
            asset_id: req.assetId,
            element_guid: elementGuid,
            ...(req.slotId
              ? { slot_id: req.slotId }
              : {
                  pos_left: targetLeft ?? 16,
                  pos_top: targetTop ?? 24,
                  width: targetWidth,
                  height: targetHeight,
                }),
            ...(req.articleField ? { article_field: req.articleField } : {}),
            ...(effectiveStyleRole ? { style_role: effectiveStyleRole } : {}),
            ...(effectiveStyleVariant ? { style_variant: effectiveStyleVariant } : {}),
            ...(req.smartImage && (req.smartImage.caption || req.smartImage.credit)
              ? {
                  smart_image: {
                    caption: req.smartImage.caption,
                    credit: req.smartImage.credit,
                    position: req.smartImage.position ?? 'below',
                    gap_mm: req.smartImage.gap_mm ?? 2,
                  },
                }
              : {}),
          },
          throwOnError: false,
        });

        if ('error' in result && result.error !== undefined) {
          const problem = normalizeProblem(result.error, result.response?.status ?? 500);
          // Surface 409 / 403 verbatim (§4.4, §5)
          setActionError(problem.detail ?? problem.title);
          if (problem.status === 409) {
            await reloadPageQueries();
          }
          return;
        }

        setLiveStatusMessage(`Activo #${req.assetId} colocado en la página`);
        await reloadPageQueries();
      } catch (err) {
        const problem = normalizeProblem(err);
        setActionError(problem.detail ?? problem.title);
      } finally {
        setIsPlacingAsset(false);
      }
    },
    [
      adsQuery.data,
      brandGrid,
      docQuery.data,
      effectiveDocState.frames,
      pageHeightMm,
      pageId,
      pageWidthMm,
      reloadPageQueries,
      reservation,
    ],
  );

  const handleUpdateLink = useCallback(
    async (placement: DocumentPlacement) => {
      const ok = await persistPlacementPatch(placement, {
        pinned_major_version: null,
        pinned_minor_version: null,
      });
      if (ok) {
        setLiveStatusMessage(`Vínculo de caja #${placement.id} actualizado a la versión vigente`);
      }
    },
    [persistPlacementPatch],
  );

  const previewsAndFit = useMaquetacionPreviewsAndFit(
    docQuery.data?.placements ?? [],
    effectiveDocState.chains,
    !isWrongEngine && Boolean(docQuery.data),
  );

  const handleSendToState = useCallback(
    async (targetStateId: number | null) => {
      setIsSendingState(true);
      setActionError(null);
      try {
        const res = await changePageState({
          path: { page_id: pageId },
          body: targetStateId != null ? { state_id: targetStateId } : {},
          throwOnError: false,
        });
        if ('error' in res && res.error !== undefined) {
          const problem = normalizeProblem(res.error, res.response?.status ?? 500);
          setActionError(problem.detail ?? problem.title);
          return;
        }
        setLiveStatusMessage('Estado de página actualizado');
        await Promise.all([
          invalidateQueryById(queryClient, 'readPage'),
          invalidateQueryById(queryClient, 'listPrintOutputs'),
        ]);
        setActivePanel('output');
      } catch (err) {
        const problem = normalizeProblem(err);
        setActionError(problem.detail ?? problem.title);
      } finally {
        setIsSendingState(false);
      }
    },
    [pageId, queryClient],
  );

  // Create frame (rule/box/folio) or exclusion on canvas click
  const handleCreateAtPoint = useCallback(
    async (tool: 'rule' | 'box' | 'folio' | 'exclusion', xMm: number, yMm: number) => {
      const activeRes = await reservation.ensureReservation();
      if (!activeRes) return;

      const before = effectiveDocState;
      if (tool === 'exclusion') {
        const excl = createDefaultExclusion(xMm, yMm);
        const next: CanvasDocumentV1 = {
          ...before,
          exclusions: [...before.exclusions, excl],
        };
        scheduleDocumentSave(next, before);
        setSelected({ kind: 'exclusion', id: excl.id });
        setActiveTool('select');
        setLiveStatusMessage('Exclusión de texto añadida');
        return;
      }

      const nextZ =
        Math.max(
          0,
          ...before.frames.map((f) => f.z ?? 0),
          ...(docQuery.data?.z_order.map((z) => z.z) ?? []),
        ) + 1;
      const frame = createDefaultFrame(tool, xMm, yMm, nextZ, pageWidthMm);
      const next: CanvasDocumentV1 = {
        ...before,
        frames: [...before.frames, frame],
      };
      scheduleDocumentSave(next, before);
      setSelected({ kind: 'frame', id: frame.id });
      setActiveTool('select');
      setLiveStatusMessage(`Marco ${tool} añadido`);
    },
    [docQuery.data?.z_order, effectiveDocState, pageWidthMm, reservation, scheduleDocumentSave],
  );

  const handleCreateRect = useCallback(
    async (tool: 'rule' | 'box', rect: RectMm) => {
      const activeRes = await reservation.ensureReservation();
      if (!activeRes) return;

      const before = effectiveDocState;
      const nextZ =
        Math.max(
          0,
          ...before.frames.map((f) => f.z ?? 0),
          ...(docQuery.data?.z_order.map((z) => z.z) ?? []),
        ) + 1;
      const frame = createFrameFromRect(tool, rect, nextZ);
      const next: CanvasDocumentV1 = {
        ...before,
        frames: [...before.frames, frame],
      };
      scheduleDocumentSave(next, before);
      setSelected({ kind: 'frame', id: frame.id });
      setSelectedBoxIds(frame.type === 'box' ? [frame.id] : []);
      setActiveTool('select');
      setLiveStatusMessage(`Marco ${tool} añadido (${frame.width}×${frame.height} mm)`);
    },
    [docQuery.data?.z_order, effectiveDocState, reservation, scheduleDocumentSave],
  );

  const handleSelectTarget = useCallback(
    (target: SelectedCanvasTarget) => {
      setSelected(target);
      if (target == null || target.kind !== 'frame') {
        setSelectedBoxIds([]);
        return;
      }
      const targetFrame = effectiveDocState.frames.find((f) => f.id === target.id);
      if (!targetFrame || targetFrame.type !== 'box') {
        setSelectedBoxIds([]);
      }
    },
    [effectiveDocState.frames],
  );

  const handleToggleSelectBox = useCallback((frameId: string, additive: boolean) => {
    if (!additive) {
      setSelectedBoxIds([frameId]);
      return;
    }
    setSelectedBoxIds((prev) =>
      prev.includes(frameId) ? prev.filter((id) => id !== frameId) : [...prev, frameId],
    );
  }, []);

  const selectedBoxFrames = useMemo(
    () =>
      selectedBoxIds
        .map((id) => effectiveDocState.frames.find((f) => f.id === id && f.type === 'box'))
        .filter((f): f is CanvasFrame => Boolean(f)),
    [effectiveDocState.frames, selectedBoxIds],
  );

  const plannedImageFrames = useMemo(
    () =>
      effectiveDocState.frames.filter(
        (f) => f.type === 'box' && getBoxElementLabel(f) === 'image',
      ),
    [effectiveDocState.frames],
  );

  const handleOpenCreateArticleModal = useCallback(() => {
    setBoxArticleMode('new');
    setSelectedExistingArticleId(null);
    setNewArticleTitle('');
    setNewArticleSlugline('');
    setNewArticleSectionId(
      pageQuery.data?.section_id != null ? String(pageQuery.data.section_id) : null,
    );
    const initialFields: Record<string, string> = {};
    for (const box of selectedBoxFrames) {
      const label = getBoxElementLabel(box);
      initialFields[box.id] = label ?? 'body';
    }
    setBoxFieldsById(initialFields);
    setCreateArticleModalOpen(true);
  }, [pageQuery.data, selectedBoxFrames]);

  const placeArticleInBoxes = useCallback(
    async (
      assetId: number,
      items: Array<{ box: CanvasFrame; field: string }>,
      activeReservationId?: string,
    ): Promise<number[]> => {
      if (items.length === 0) return [];
      const activeResId =
        activeReservationId ?? (await reservation.ensureReservation())?.reservation_id;
      if (!activeResId) return [];

      const createdByField = new Map<string, number[]>();
      const createdPlacementIds: number[] = [];

      for (const { box, field } of items) {
        const latestCanvas = await readCanvas({ path: { page_id: pageId }, throwOnError: false });
        if (latestCanvas.data?.revision) {
          revisionRef.current = latestCanvas.data.revision;
        }
        const rev = revisionRef.current;
        if (!rev) break;

        const styleRole = resolveDefaultStyleRole(field, availableStyleRoles);
        const styleVariant = resolveDefaultStyleVariant(brandStylesQuery.data, styleRole);
        const elementGuid =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `el-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

        const placedRes = await placeCanvasAsset({
          path: { page_id: pageId },
          body: {
            revision: rev,
            reservation_id: activeResId,
            asset_id: assetId,
            element_guid: elementGuid,
            pos_left: box.left,
            pos_top: box.top,
            width: box.width,
            height: box.height,
            article_field: field,
            style_role: styleRole,
            ...(styleVariant ? { style_variant: styleVariant } : {}),
          },
          throwOnError: false,
        });

        if ('error' in placedRes && placedRes.error !== undefined) {
          const problem = normalizeProblem(placedRes.error, placedRes.response?.status ?? 500);
          setActionError(problem.detail ?? problem.title);
          return [];
        }

        if (placedRes.data?.id) {
          createdPlacementIds.push(placedRes.data.id);
          const group = createdByField.get(field) ?? [];
          group.push(placedRes.data.id);
          createdByField.set(field, group);
        }
      }

      const latestAfterPlace = await readCanvas({ path: { page_id: pageId }, throwOnError: false });
      if (latestAfterPlace.data?.revision) {
        revisionRef.current = latestAfterPlace.data.revision;
      }

      const newChains = Array.from(createdByField.values()).filter((ids) => ids.length >= 2);
      const placedBoxSet = new Set(items.map((item) => item.box.id));
      const before = effectiveDocState;
      const nextDoc: CanvasDocumentV1 = {
        ...before,
        frames: before.frames.filter((f) => !placedBoxSet.has(f.id)),
        chains: newChains.length > 0 ? [...before.chains, ...newChains] : before.chains,
      };
      await persistDocument(nextDoc, true);
      await reloadPageQueries();

      return createdPlacementIds;
    },
    [
      availableStyleRoles,
      brandStylesQuery.data,
      effectiveDocState,
      pageId,
      persistDocument,
      reloadPageQueries,
      reservation,
    ],
  );

  const eligibleTextBoxItems = useMemo(
    () =>
      selectedBoxFrames
        .map((box) => ({
          box,
          field: boxFieldsById[box.id] ?? getBoxElementLabel(box) ?? 'body',
        }))
        .filter((item) => item.field !== 'image'),
    [boxFieldsById, selectedBoxFrames],
  );

  const hasExcludedImageBoxes = useMemo(
    () =>
      selectedBoxFrames.some(
        (box) => (boxFieldsById[box.id] ?? getBoxElementLabel(box)) === 'image',
      ),
    [boxFieldsById, selectedBoxFrames],
  );

  const handleCreateArticleFromBoxes = useCallback(async () => {
    if (eligibleTextBoxItems.length === 0) return;
    if (boxArticleMode === 'new' && (!effectiveBrandId || !newArticleTitle.trim())) return;
    if (boxArticleMode === 'existing' && !selectedExistingArticleId) return;

    const activeRes = await reservation.ensureReservation();
    if (!activeRes) return;

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    setIsCreatingFromBoxes(true);
    setActionError(null);
    setConflictNotice(null);
    try {
      let targetAssetId: number;
      let targetAssetName: string;

      if (boxArticleMode === 'new') {
        const createdRes = await createAsset({
          body: {
            brand_id: effectiveBrandId!,
            issue_id: effectiveIssueId ?? undefined,
            section_id: newArticleSectionId ? Number(newArticleSectionId) : undefined,
            asset_type: 'article',
            name: newArticleTitle.trim(),
            slugline: newArticleSlugline.trim() || undefined,
          },
          throwOnError: false,
        });

        if ('error' in createdRes && createdRes.error !== undefined) {
          const problem = normalizeProblem(createdRes.error, createdRes.response?.status ?? 500);
          setActionError(problem.detail ?? problem.title);
          return;
        }

        const createdAsset = createdRes.data;
        if (!createdAsset) return;
        targetAssetId = createdAsset.id;
        targetAssetName = createdAsset.name;
      } else {
        targetAssetId = Number(selectedExistingArticleId);
        const existingAsset = existingArticlesQuery.data?.items?.find(
          (a) => a.id === targetAssetId,
        );
        targetAssetName = existingAsset?.name ?? `Artículo #${targetAssetId}`;
      }

      const createdPlacementIds = await placeArticleInBoxes(
        targetAssetId,
        eligibleTextBoxItems,
        activeRes.reservation_id,
      );
      if (createdPlacementIds.length === 0) return;

      if (boxArticleMode === 'new') {
        await invalidateQueryById(queryClient, 'listAssets');
      }

      setCreateArticleModalOpen(false);
      setSelectedBoxIds((prev) =>
        prev.filter((id) => !eligibleTextBoxItems.some((item) => item.box.id === id)),
      );
      setSelected({ kind: 'placement', id: createdPlacementIds[0] });
      setLiveStatusMessage(
        `Artículo "${targetAssetName}" colocado en ${eligibleTextBoxItems.length} recuadros`,
      );
      notifications.show({
        title:
          boxArticleMode === 'new'
            ? 'Artículo creado desde cajas'
            : 'Artículo colocado en cajas',
        message: `"${targetAssetName}" ubicado en ${createdPlacementIds.length} caja(s).`,
        color: 'conecta',
      });
    } catch (err) {
      const problem = normalizeProblem(err);
      setActionError(problem.detail ?? problem.title);
    } finally {
      setIsCreatingFromBoxes(false);
    }
  }, [
    boxArticleMode,
    effectiveBrandId,
    effectiveIssueId,
    eligibleTextBoxItems,
    existingArticlesQuery.data?.items,
    newArticleSectionId,
    newArticleSlugline,
    newArticleTitle,
    placeArticleInBoxes,
    queryClient,
    reservation,
    selectedExistingArticleId,
  ]);

  const handleConvertBoxToArticle = useCallback(
    async (assetId: number, box: CanvasFrame) => {
      const label = getBoxElementLabel(box);
      if (label === 'image') {
        notifications.show({
          title: 'Recuadro reservado para foto',
          message: 'Cambia el rol del marco o suelta una imagen.',
          color: 'sol',
        });
        return;
      }
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      setIsPlacingAsset(true);
      setActionError(null);
      setConflictNotice(null);
      try {
        const field = label ?? 'body';
        const createdIds = await placeArticleInBoxes(assetId, [{ box, field }]);
        if (createdIds.length > 0) {
          setSelectedBoxIds((prev) => prev.filter((id) => id !== box.id));
          setSelected({ kind: 'placement', id: createdIds[0] });
          setLiveStatusMessage(`Artículo #${assetId} colocado en recuadro`);
        }
      } catch (err) {
        const problem = normalizeProblem(err);
        setActionError(problem.detail ?? problem.title);
      } finally {
        setIsPlacingAsset(false);
      }
    },
    [placeArticleInBoxes],
  );

  const handleConvertBoxToImage = useCallback(
    async (assetId: number, box: CanvasFrame, smartImage?: SmartImagePlacementConfig) => {
      const activeRes = await reservation.ensureReservation();
      if (!activeRes) return;
      const rev = revisionRef.current;
      if (!rev) return;

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      setIsPlacingAsset(true);
      setActionError(null);
      setConflictNotice(null);
      try {
        const elementGuid =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `el-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

        const placedRes = await placeCanvasAsset({
          path: { page_id: pageId },
          body: {
            revision: rev,
            reservation_id: activeRes.reservation_id,
            asset_id: assetId,
            element_guid: elementGuid,
            pos_left: box.left,
            pos_top: box.top,
            width: box.width,
            height: box.height,
            ...(smartImage && (smartImage.caption || smartImage.credit)
              ? {
                  smart_image: {
                    caption: smartImage.caption,
                    credit: smartImage.credit,
                    position: smartImage.position ?? 'below',
                    gap_mm: smartImage.gap_mm ?? 2,
                  },
                }
              : {}),
          },
          throwOnError: false,
        });

        if ('error' in placedRes && placedRes.error !== undefined) {
          const problem = normalizeProblem(placedRes.error, placedRes.response?.status ?? 500);
          setActionError(problem.detail ?? problem.title);
          if (problem.status === 409) {
            await reloadPageQueries();
          }
          return;
        }

        const latestCanvas = await readCanvas({ path: { page_id: pageId }, throwOnError: false });
        if (latestCanvas.data?.revision) {
          revisionRef.current = latestCanvas.data.revision;
        }

        const before = effectiveDocState;
        const nextDoc: CanvasDocumentV1 = {
          ...before,
          frames: before.frames.filter((f) => f.id !== box.id),
        };
        await persistDocument(nextDoc, true);
        await reloadPageQueries();

        setSelectedBoxIds((prev) => prev.filter((id) => id !== box.id));
        if (placedRes.data?.id) {
          setSelected({ kind: 'placement', id: placedRes.data.id });
        } else {
          setSelected(null);
        }
        setLiveStatusMessage(`Imagen #${assetId} colocada en recuadro`);
      } catch (err) {
        const problem = normalizeProblem(err);
        setActionError(problem.detail ?? problem.title);
      } finally {
        setIsPlacingAsset(false);
      }
    },
    [effectiveDocState, pageId, persistDocument, reloadPageQueries, reservation],
  );

  const handleResetSmartImageText = useCallback(
    async (placement: DocumentPlacement) => {
      const activeRes = await reservation.ensureReservation();
      if (!activeRes) return;
      const rev = revisionRef.current;
      if (!rev) return;

      const part = placement.article_field === 'image_credit' ? 'credit' : 'caption';
      setActionError(null);
      setConflictNotice(null);
      try {
        const result = await resetSmartImageText({
          path: { page_id: pageId, placement_id: placement.id },
          query: { part },
          body: {
            revision: rev,
            reservation_id: activeRes.reservation_id,
          },
          throwOnError: false,
        });

        if ('error' in result && result.error !== undefined) {
          const problem = normalizeProblem(result.error, result.response?.status ?? 500);
          if (problem.status === 409) {
            handleConcurrencyConflict(false);
            return;
          }
          setActionError(problem.detail ?? problem.title);
          return;
        }

        await reloadPageQueries();
        setLiveStatusMessage('Texto restaurado desde metadatos de la imagen');
      } catch (err) {
        const problem = normalizeProblem(err);
        if (problem.status === 409) {
          handleConcurrencyConflict(false);
        } else {
          setActionError(problem.detail ?? problem.title);
        }
      }
    },
    [handleConcurrencyConflict, pageId, reloadPageQueries, reservation],
  );

  // Frame update / move / delete
  const handleUpdateFrame = useCallback(
    (updated: CanvasFrame) => {
      const before = effectiveDocState;
      const next: CanvasDocumentV1 = {
        ...before,
        frames: before.frames.map((f) => (f.id === updated.id ? updated : f)),
      };
      scheduleDocumentSave(next, before);
    },
    [effectiveDocState, scheduleDocumentSave],
  );

  const handleDeleteFrame = useCallback(
    (frameId: string) => {
      const before = effectiveDocState;
      const next: CanvasDocumentV1 = {
        ...before,
        frames: before.frames.filter((f) => f.id !== frameId),
      };
      scheduleDocumentSave(next, before);
      setSelected(null);
      setLiveStatusMessage('Marco eliminado');
    },
    [effectiveDocState, scheduleDocumentSave],
  );

  // Exclusion update / move / delete
  const handleUpdateExclusion = useCallback(
    (updated: Exclusion) => {
      const before = effectiveDocState;
      const next: CanvasDocumentV1 = {
        ...before,
        exclusions: before.exclusions.map((e) => (e.id === updated.id ? updated : e)),
      };
      scheduleDocumentSave(next, before);
    },
    [effectiveDocState, scheduleDocumentSave],
  );

  const handleDeleteExclusion = useCallback(
    (exclusionId: string) => {
      const before = effectiveDocState;
      const next: CanvasDocumentV1 = {
        ...before,
        exclusions: before.exclusions.filter((e) => e.id !== exclusionId),
      };
      scheduleDocumentSave(next, before);
      setSelected(null);
      setLiveStatusMessage('Exclusión eliminada');
    },
    [effectiveDocState, scheduleDocumentSave],
  );

  // Text chain linking (§4.4)
  const handleChainPortClick = useCallback(
    (target: DocumentPlacement) => {
      if (!linkingFromPlacementId) {
        setLinkingFromPlacementId(target.id);
        setLiveStatusMessage(
          `Enlazando desde caja #${target.id}: haz clic en otra caja del mismo artículo.`,
        );
        return;
      }

      if (linkingFromPlacementId === target.id) {
        setLinkingFromPlacementId(null);
        return;
      }

      const source = docQuery.data?.placements.find((p) => p.id === linkingFromPlacementId);
      if (!source || !source.placed_asset_id || source.placed_asset_id !== target.placed_asset_id) {
        setActionError('Solo se pueden enlazar cajas que pertenezcan al mismo artículo.');
        setLinkingFromPlacementId(null);
        return;
      }

      const before = effectiveDocState;
      const nextChains = linkPlacementsInChains(before.chains, source.id, target.id);
      const next: CanvasDocumentV1 = { ...before, chains: nextChains };
      setLinkingFromPlacementId(null);
      scheduleDocumentSave(next, before);
      setLiveStatusMessage(`Cajas #${source.id} y #${target.id} enlazadas`);
      notifications.show({
        title: 'Cajas enlazadas',
        message: `Caja #${source.id} enlazada con Caja #${target.id}.`,
        color: 'conecta',
      });
    },
    [docQuery.data?.placements, effectiveDocState, linkingFromPlacementId, scheduleDocumentSave],
  );

  // Undo / Redo execution (MQ-D2)
  const handleUndo = useCallback(async () => {
    const entry = undoRedo.popUndo();
    if (!entry) return;
    if (entry.kind === 'document') {
      setLocalDoc(entry.before);
      await persistDocument(entry.before, true);
      setLiveStatusMessage('Cambio deshecho');
      return;
    }
    const placement = docQuery.data?.placements.find((p) => p.id === entry.placementId);
    if (!placement) return;
    await persistPlacementPatch(
      placement,
      {
        pos_left: entry.before.left,
        pos_top: entry.before.top,
        width: entry.before.width,
        height: entry.before.height,
      },
      true,
    );
    setLiveStatusMessage('Geometría deshecha');
  }, [docQuery.data?.placements, persistDocument, persistPlacementPatch, undoRedo]);

  const handleRedo = useCallback(async () => {
    const entry = undoRedo.popRedo();
    if (!entry) return;
    if (entry.kind === 'document') {
      setLocalDoc(entry.after);
      await persistDocument(entry.after, true);
      setLiveStatusMessage('Cambio rehecho');
      return;
    }
    const placement = docQuery.data?.placements.find((p) => p.id === entry.placementId);
    if (!placement) return;
    await persistPlacementPatch(
      placement,
      {
        pos_left: entry.after.left,
        pos_top: entry.after.top,
        width: entry.after.width,
        height: entry.after.height,
      },
      true,
    );
    setLiveStatusMessage('Geometría rehecha');
  }, [docQuery.data?.placements, persistDocument, persistPlacementPatch, undoRedo]);

  // Live SSE event reactions (§4.8)
  useEffect(() => {
    const unsubscribe = subscribeLiveEvents(({ event, data }) => {
      if (event === 'page.changed') {
        if (!reservation.hasActiveReservation) {
          void reloadPageQueries();
        }
        return;
      }

      if (event === 'placement.changed') {
        if (placementSseTimerRef.current !== null) {
          window.clearTimeout(placementSseTimerRef.current);
        }
        placementSseTimerRef.current = window.setTimeout(() => {
          placementSseTimerRef.current = null;
          void Promise.all([
            invalidateQueryById(queryClient, 'readPageDocument'),
            invalidateQueryById(queryClient, 'readCanvasLinkedAssets'),
            invalidateQueryById(queryClient, 'readCanvas'),
            invalidateQueryById(queryClient, 'readAssetFit'),
          ]);
        }, 150);
        return;
      }

      if (event === 'asset.lock_changed') {
        const payload = (data ?? {}) as Record<string, unknown>;
        const changedAssetId =
          typeof payload.asset_id === 'number'
            ? payload.asset_id
            : typeof payload.id === 'number'
              ? payload.id
              : null;
        const placedIds = new Set(
          (docQuery.data?.placements ?? [])
            .map((p) => p.placed_asset_id)
            .filter((id): id is number => typeof id === 'number'),
        );
        if (changedAssetId === null || placedIds.has(changedAssetId)) {
          void Promise.all([
            invalidateQueryById(queryClient, 'readPageDocument'),
            invalidateQueryById(queryClient, 'readCanvasLinkedAssets'),
          ]);
        }
        return;
      }

      if (event === 'asset.content_changed') {
        const payload = (data ?? {}) as Record<string, unknown>;
        const changedAssetId =
          typeof payload.asset_id === 'number'
            ? payload.asset_id
            : typeof payload.id === 'number'
              ? payload.id
              : null;
        const placedIds = new Set(
          (docQuery.data?.placements ?? [])
            .map((p) => p.placed_asset_id)
            .filter((id): id is number => typeof id === 'number'),
        );
        if (changedAssetId != null && placedIds.has(changedAssetId)) {
          previewsAndFit.refreshAsset(changedAssetId);
          setUpdatedAssetIds((prev) => {
            if (prev.has(changedAssetId)) return prev;
            const next = new Set(prev);
            next.add(changedAssetId);
            return next;
          });
          void invalidateQueryById(queryClient, 'readCanvasLinkedAssets');
        }
        return;
      }

      if (event === 'print_output.stale') {
        void invalidateQueryById(queryClient, 'listPrintOutputs');
      }
    });
    return unsubscribe;
  }, [
    docQuery.data?.placements,
    previewsAndFit,
    queryClient,
    reloadPageQueries,
    reservation.hasActiveReservation,
  ]);

  useEffect(() => {
    return () => {
      if (placementSseTimerRef.current !== null) {
        window.clearTimeout(placementSseTimerRef.current);
      }
    };
  }, []);

  // Keyboard shortcuts: InDesign tools, Ctrl+D, Arrows (1/5 mm), Delete, Zoom, Undo/Redo (§7)
  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;

      if (mod) {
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
        } else if (event.key.toLowerCase() === 'd') {
          event.preventDefault();
          setActivePanel('content');
          setLiveStatusMessage('Panel Contenido abierto');
        } else if (event.key.toLowerCase() === 'z' && !event.shiftKey) {
          event.preventDefault();
          void handleUndo();
        } else if (event.key.toLowerCase() === 'z' && event.shiftKey) {
          event.preventDefault();
          void handleRedo();
        }
        return;
      }

      if (isEditableTarget(event.target)) return;

      const lower = event.key.toLowerCase();
      if (lower === 'v') {
        setActiveTool('select');
        setLiveStatusMessage('Herramienta Selección');
        return;
      }
      if (lower === 'a') {
        setActiveTool('direct_select');
        setLiveStatusMessage('Herramienta Selección directa');
        return;
      }
      if (lower === 't') {
        setActiveTool('text');
        setLiveStatusMessage('Herramienta Texto');
        return;
      }
      if (lower === 'n') {
        setActiveTool('note');
        setLiveStatusMessage('Herramienta Nota adhesiva');
        return;
      }
      if (event.key === '\\' && canInteractEdit) {
        setActiveTool('rule');
        setLiveStatusMessage('Herramienta Filete');
        return;
      }
      if (lower === 'f' && canInteractEdit) {
        setActiveTool('box');
        setLiveStatusMessage('Herramienta Recuadro');
        return;
      }
      if (event.key === 'Escape') {
        setLinkingFromPlacementId(null);
        setSelected(null);
        return;
      }

      if (!canInteractEdit || !selected) return;

      // Delete / Backspace removes selected placement, frame, or exclusion (§7)
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        if (selected.kind === 'placement') {
          const p = docQuery.data?.placements.find((item) => item.id === selected.id);
          if (p && p.placement_type !== 'ad_slot' && !p.ad_booking_id) {
            void handleDeletePlacement(p);
          }
        } else if (selected.kind === 'frame') {
          handleDeleteFrame(selected.id);
        } else if (selected.kind === 'exclusion') {
          handleDeleteExclusion(selected.id);
        }
        return;
      }

      // Arrow keys: nudge 1 mm, Shift+Arrow: nudge 5 mm (§7)
      if (
        event.key === 'ArrowLeft' ||
        event.key === 'ArrowRight' ||
        event.key === 'ArrowUp' ||
        event.key === 'ArrowDown'
      ) {
        event.preventDefault();
        const step = event.shiftKey ? 5 : 1;
        const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
        const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;

        if (selected.kind === 'placement') {
          const p = docQuery.data?.placements.find((item) => item.id === selected.id);
          if (p && p.placement_type !== 'ad_slot' && !p.ad_booking_id) {
            void handleMovePlacementCommit(p, {
              left: Math.round((p.pos_left + dx) * 100) / 100,
              top: Math.round((p.pos_top + dy) * 100) / 100,
              width: p.width,
              height: p.height,
            });
          }
        } else if (selected.kind === 'frame') {
          const f = effectiveDocState.frames.find((item) => item.id === selected.id);
          if (f) {
            handleUpdateFrame({
              ...f,
              left: Math.round((f.left + dx) * 100) / 100,
              top: Math.round((f.top + dy) * 100) / 100,
            });
          }
        } else if (selected.kind === 'exclusion') {
          const excl = effectiveDocState.exclusions.find((item) => item.id === selected.id);
          if (excl) {
            handleUpdateExclusion({
              ...excl,
              left: Math.round((excl.left + dx) * 100) / 100,
              top: Math.round((excl.top + dy) * 100) / 100,
            });
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    canInteractEdit,
    docQuery.data?.placements,
    effectiveDocState.exclusions,
    effectiveDocState.frames,
    handleDeleteExclusion,
    handleDeleteFrame,
    handleDeletePlacement,
    handleFitZoom,
    handleMovePlacementCommit,
    handleRedo,
    handleUndo,
    handleUpdateExclusion,
    handleUpdateFrame,
    handleZoomIn,
    handleZoomOut,
    handleZoomReset,
    selected,
  ]);

  const selectedPlacement = useMemo(() => {
    if (selected?.kind !== 'placement') return null;
    return docQuery.data?.placements.find((p) => p.id === selected.id) ?? null;
  }, [docQuery.data?.placements, selected]);

  const selectedArticleFitQuery = useQuery({
    ...readAssetFitOptions({ path: { asset_id: selectedPlacement?.placed_asset_id ?? 0 } }),
    enabled: Boolean(
      selectedPlacement?.placement_type === 'article_frame' && selectedPlacement?.placed_asset_id,
    ),
    retry: false,
  });

  const flatplanQuery = useQuery({
    ...readFlatplanOptions({ path: { issue_id: effectiveIssueId ?? 0 } }),
    enabled: Boolean(jumpModalSourcePlacement && effectiveIssueId),
    retry: false,
  });

  const targetPagePlacementsQuery = useQuery({
    ...listPlacementsOptions({ path: { page_id: Number(jumpTargetPageId ?? 0) } }),
    enabled: Boolean(jumpModalSourcePlacement && jumpTargetPageId),
    retry: false,
  });

  const jumpTargetPagesOptions = useMemo(() => {
    const pages = flatplanQuery.data?.pages ?? [];
    return pages
      .filter((p) => p.id !== pageId)
      .map((p) => ({
        value: String(p.id),
        label: `Pág. ${p.page_number}`,
      }));
  }, [flatplanQuery.data?.pages, pageId]);

  const jumpTargetPlacementOptions = useMemo(() => {
    if (!jumpModalSourcePlacement?.placed_asset_id) return [];
    const list = targetPagePlacementsQuery.data ?? [];
    return list
      .filter(
        (p) =>
          p.placed_asset_id === jumpModalSourcePlacement.placed_asset_id &&
          p.placement_type === 'article_frame' &&
          p.article_field !== 'jump_line' &&
          p.article_field !== 'image_caption' &&
          p.article_field !== 'image_credit' &&
          p.id !== jumpModalSourcePlacement.id,
      )
      .map((p) => ({
        value: String(p.id),
        label: `#${p.id} · ${ARTICLE_FIELD_LABELS[p.article_field ?? ''] ?? p.article_field ?? 'Artículo'}`,
      }));
  }, [jumpModalSourcePlacement, targetPagePlacementsQuery.data]);

  const handleCreateJump = useCallback(async () => {
    if (!jumpModalSourcePlacement?.placed_asset_id || !jumpTargetPlacementId) return;
    setIsJumpMutating(true);
    setActionError(null);
    try {
      const res = await createJump({
        path: { asset_id: jumpModalSourcePlacement.placed_asset_id },
        body: {
          from_placement_id: jumpModalSourcePlacement.id,
          to_placement_id: Number(jumpTargetPlacementId),
        },
        throwOnError: false,
      });
      if ('error' in res && res.error !== undefined) {
        const problem = normalizeProblem(res.error, res.response?.status ?? 500);
        setActionError(problem.detail ?? problem.title);
        return;
      }
      setJumpModalSourcePlacement(null);
      setJumpTargetPageId(null);
      setJumpTargetPlacementId(null);
      await Promise.all([
        invalidateQueryById(queryClient, 'readAssetFit'),
        reloadPageQueries(),
      ]);
      setLiveStatusMessage('Salto entre páginas creado');
    } catch (err) {
      const problem = normalizeProblem(err);
      setActionError(problem.detail ?? problem.title);
    } finally {
      setIsJumpMutating(false);
    }
  }, [jumpModalSourcePlacement, jumpTargetPlacementId, queryClient, reloadPageQueries]);

  const handleDeleteJump = useCallback(
    async (assetId: number, jumpId: number) => {
      setActionError(null);
      try {
        const res = await deleteJump({
          path: { asset_id: assetId, jump_id: jumpId },
          throwOnError: false,
        });
        if ('error' in res && res.error !== undefined) {
          const problem = normalizeProblem(res.error, res.response?.status ?? 500);
          setActionError(problem.detail ?? problem.title);
          return;
        }
        await Promise.all([
          invalidateQueryById(queryClient, 'readAssetFit'),
          reloadPageQueries(),
        ]);
        setLiveStatusMessage(`Salto #${jumpId} desvinculado`);
      } catch (err) {
        const problem = normalizeProblem(err);
        setActionError(problem.detail ?? problem.title);
      }
    },
    [queryClient, reloadPageQueries],
  );

  const handleReflowJumps = useCallback(
    async (assetId: number) => {
      setActionError(null);
      try {
        const res = await reflowJumps({
          path: { asset_id: assetId },
          throwOnError: false,
        });
        if ('error' in res && res.error !== undefined) {
          const problem = normalizeProblem(res.error, res.response?.status ?? 500);
          setActionError(problem.detail ?? problem.title);
          return;
        }
        await Promise.all([
          invalidateQueryById(queryClient, 'readAssetFit'),
          reloadPageQueries(),
        ]);
        setLiveStatusMessage('Saltos redistribuidos');
      } catch (err) {
        const problem = normalizeProblem(err);
        setActionError(problem.detail ?? problem.title);
      }
    },
    [queryClient, reloadPageQueries],
  );

  const handlePlaceJumpLine = useCallback(
    async (sourcePlacement: DocumentPlacement, smartRole: 'jump_to' | 'jump_from') => {
      if (!sourcePlacement.placed_asset_id) return;
      const activeRes = await reservation.ensureReservation();
      if (!activeRes) return;
      const rev = revisionRef.current;
      if (!rev) return;

      setActionError(null);
      try {
        const elementGuid =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `jump-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const topMm =
          smartRole === 'jump_to'
            ? Math.min(Math.max(0, pageHeightMm - 10), sourcePlacement.pos_top + sourcePlacement.height + 2)
            : Math.max(0, sourcePlacement.pos_top - 12);

        const res = await placeCanvasAsset({
          path: { page_id: pageId },
          body: {
            revision: rev,
            reservation_id: activeRes.reservation_id,
            asset_id: sourcePlacement.placed_asset_id,
            element_guid: elementGuid,
            pos_left: sourcePlacement.pos_left,
            pos_top: topMm,
            width: Math.min(60, Math.max(20, sourcePlacement.width)),
            height: 10,
            article_field: 'jump_line',
            smart_role: smartRole,
          },
          throwOnError: false,
        });
        if ('error' in res && res.error !== undefined) {
          const problem = normalizeProblem(res.error, res.response?.status ?? 500);
          if (problem.status === 409) {
            handleConcurrencyConflict(false);
            return;
          }
          setActionError(problem.detail ?? problem.title);
          return;
        }
        await reloadPageQueries();
        setLiveStatusMessage(
          smartRole === 'jump_to' ? 'Cintillo «Continúa en…» insertado' : 'Cintillo «Viene de…» insertado',
        );
      } catch (err) {
        const problem = normalizeProblem(err);
        setActionError(problem.detail ?? problem.title);
      }
    },
    [handleConcurrencyConflict, pageHeightMm, pageId, reloadPageQueries, reservation],
  );

  const handleConvertJumpLineToStatic = useCallback(
    async (placement: DocumentPlacement) => {
      const activeRes = await reservation.ensureReservation();
      if (!activeRes) return;
      const rev = revisionRef.current;
      if (!rev) return;

      setActionError(null);
      try {
        const res = await convertJumpLineToStatic({
          path: { page_id: pageId, placement_id: placement.id },
          body: {
            revision: rev,
            reservation_id: activeRes.reservation_id,
          },
          throwOnError: false,
        });
        if ('error' in res && res.error !== undefined) {
          const problem = normalizeProblem(res.error, res.response?.status ?? 500);
          if (problem.status === 409) {
            handleConcurrencyConflict(false);
            return;
          }
          setActionError(problem.detail ?? problem.title);
          return;
        }
        await reloadPageQueries();
        setLiveStatusMessage('Cintillo convertido a texto estático');
      } catch (err) {
        const problem = normalizeProblem(err);
        if (problem.status === 409) {
          handleConcurrencyConflict(false);
        } else {
          setActionError(problem.detail ?? problem.title);
        }
      }
    },
    [handleConcurrencyConflict, pageId, reloadPageQueries, reservation],
  );

  const selectedFrame = useMemo(() => {
    if (selected?.kind !== 'frame') return null;
    return effectiveDocState.frames.find((f) => f.id === selected.id) ?? null;
  }, [effectiveDocState.frames, selected]);

  const selectedExclusion = useMemo(() => {
    if (selected?.kind !== 'exclusion') return null;
    return effectiveDocState.exclusions.find((e) => e.id === selected.id) ?? null;
  }, [effectiveDocState.exclusions, selected]);

  const pageNumberLabel =
    docQuery.data?.page_number ?? pageQuery.data?.page_number ?? String(pageId);
  const pageOrder = docQuery.data?.page_order ?? pageQuery.data?.page_order ?? pageId;

  useEffect(() => {
    const prev = document.title;
    document.title = `Maquetación · Pág. ${pageNumberLabel} | MyPublish`;
    return () => {
      document.title = prev;
    };
  }, [pageNumberLabel]);

  const currentSection = useMemo(() => {
    const secId = pageQuery.data?.section_id;
    if (secId == null) return null;
    return availableSections.find((s) => s.id === secId) ?? null;
  }, [availableSections, pageQuery.data?.section_id]);

  const folioPreview = useMemo(
    () =>
      formatFolioPreview(
        pageNumberLabel,
        pageOrder,
        issueQuery.data?.publication_date,
        brandQuery.data?.name,
        {
          folioConfig: brandQuery.data?.folio_config,
          sectionName: currentSection?.name,
          sectionColor: currentSection?.color,
          issueName: issueQuery.data?.name,
          brandColors: brandColorsQuery.data ?? [],
        },
      ),
    [
      brandColorsQuery.data,
      brandQuery.data?.folio_config,
      brandQuery.data?.name,
      currentSection?.color,
      currentSection?.name,
      issueQuery.data?.name,
      issueQuery.data?.publication_date,
      pageNumberLabel,
      pageOrder,
    ],
  );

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

  const isDraftEmpty = isCanvasDraftEmptyForTemplate(canvasQuery.data);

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
          {isSavingDoc && (
            <Badge size="xs" variant="light" color="cielo" data-testid="mq-saving-badge">
              Guardando…
            </Badge>
          )}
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
                Devolver
              </Button>
            </>
          ) : reservation.status === 'reserved_by_other' && reservation.holderInfo ? (
            <Badge
              color="alerta"
              variant="filled"
              leftSection={<IconLock size={12} />}
              data-testid="mq-reserved-by-other"
            >
              Reservada por{' '}
              {reservation.holderInfo.holderName ?? `usuario #${reservation.holderInfo.holderId ?? '?'}`}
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

        {/* Undo/Redo, Zoom & Grid controls */}
        <Group gap={4} wrap="nowrap">
          <Tooltip label="Deshacer (Ctrl+Z)">
            <ActionIcon
              size="sm"
              variant="subtle"
              aria-label="Deshacer"
              disabled={!undoRedo.canUndo || !canInteractEdit}
              onClick={() => void handleUndo()}
              data-testid="mq-undo-btn"
            >
              <IconArrowBackUp size={16} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Rehacer (Ctrl+Mayús+Z)">
            <ActionIcon
              size="sm"
              variant="subtle"
              aria-label="Rehacer"
              disabled={!undoRedo.canRedo || !canInteractEdit}
              onClick={() => void handleRedo()}
              data-testid="mq-redo-btn"
            >
              <IconArrowForwardUp size={16} />
            </ActionIcon>
          </Tooltip>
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
          <Tooltip label="Mostrar cadenas de texto">
            <ActionIcon
              size="sm"
              variant={showChains ? 'light' : 'subtle'}
              aria-label="Mostrar cadenas de texto"
              aria-pressed={showChains}
              onClick={() => setShowChains((v) => !v)}
              data-testid="mq-toggle-chains-btn"
            >
              <IconLink size={16} />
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
          {canInteractEdit && selectedBoxFrames.length > 0 && (
            <Button
              size="xs"
              variant="light"
              color="conecta"
              onClick={handleOpenCreateArticleModal}
              data-testid="mq-create-article-from-boxes-btn"
            >
              {selectedBoxFrames.length > 1
                ? `Crear artículo desde cajas (${selectedBoxFrames.length})`
                : 'Crear artículo desde cajas'}
            </Button>
          )}
          {canChangePageState && (
            <Menu position="bottom-end" withinPortal>
              <Menu.Target>
                <Button
                  size="xs"
                  variant="light"
                  color="conecta"
                  leftSection={<IconSend size={14} />}
                  loading={isSendingState}
                  data-testid="mq-send-to-btn"
                >
                  Enviar a…
                </Button>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item
                  disabled={
                    currentPageStateId != null
                      ? !pageTransitionsQuery.isSuccess || !hasAllowedForwardTransition
                      : !canChangeForward
                  }
                  onClick={() => void handleSendToState(null)}
                  data-testid="mq-send-next-state"
                >
                  Siguiente estado
                </Menu.Item>
                {layoutStates.length > 0 && <Menu.Divider />}
                {layoutStates.map((st) => {
                  const isCurrent = st.id === currentPageStateId;
                  const isDirectAllowed =
                    currentPageStateId != null
                      ? pageTransitionsQuery.isSuccess && allowedTargetStateIds.has(st.id)
                      : true;
                  const isDisabled = isCurrent || !isDirectAllowed;
                  const needsIntermediate =
                    !isCurrent && currentPageStateId != null && pageTransitionsQuery.isSuccess && !isDirectAllowed;

                  return (
                    <Menu.Item
                      key={st.id}
                      disabled={isDisabled}
                      onClick={() => void handleSendToState(st.id)}
                      data-testid={`mq-send-state-${st.id}`}
                    >
                      {st.name}
                      {st.is_output_trigger ? ' (Salida)' : ''}
                      {needsIntermediate ? ' · Requiere estado intermedio' : ''}
                    </Menu.Item>
                  );
                })}
              </Menu.Dropdown>
            </Menu>
          )}
        </Group>
      </header>

      {/* Concurrency conflict notice (§4.3) */}
      {conflictNotice && (
        <Alert
          color="alerta"
          radius={0}
          withCloseButton
          onClose={() => setConflictNotice(null)}
          data-testid="mq-conflict-alert"
        >
          {conflictNotice}
        </Alert>
      )}

      {/* Action error banner (§5) */}
      {actionError && (
        <Alert
          color="alerta"
          radius={0}
          withCloseButton
          onClose={() => setActionError(null)}
          data-testid="mq-error-alert"
        >
          {actionError}
        </Alert>
      )}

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
              <Button size="xs" variant="light" onClick={() => void reloadPageQueries()}>
                Recargar página
              </Button>
            </Group>
          </Stack>
        </Alert>
      )}

      {/* Missing core typographic styles notice (Fase 1 · S4) */}
      {missingCoreStyleRoles.length > 0 && (
        <Alert
          color="sol"
          variant="light"
          radius={0}
          title="Marca sin estilos tipográficos completos"
          data-testid="mq-missing-styles-alert"
        >
          <Text size="xs">
            Faltan estilos de párrafo para los roles principales ({missingCoreStyleRoles.join(', ')})
            en <strong>Estructura editorial</strong>. Solicita a un administrador de la marca que
            configure los estilos para habilitar la vista previa tipográfica completa.
          </Text>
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
            framesOverride={effectiveDocState.frames}
            exclusionsOverride={effectiveDocState.exclusions}
            chainsOverride={effectiveDocState.chains}
            showAllChains={showChains}
            slots={effectiveDocState.slots}
            ads={adsQuery.data ?? []}
            selected={selected}
            selectedBoxIds={selectedBoxIds}
            canEdit={canInteractEdit}
            placementPreviewUrls={previewsAndFit.previewUrls}
            placementPreviewErrors={previewsAndFit.previewErrors}
            oversetPlacementIds={previewsAndFit.oversetPlacementIds}
            folioPreviewText={folioPreview.text}
            folioParity={folioPreview.parity}
            folioPreview={folioPreview}
            brandColors={brandColorsQuery.data ?? []}
            linkingFromPlacementId={linkingFromPlacementId}
            stickyNotes={stickyNotes}
            selectedNoteId={selectedNoteId}
            onPlaceNoteAtPoint={(xMm, yMm) => {
              setPendingNotePoint({ xMm, yMm });
              setPendingNoteMessage('');
            }}
            onSelectNote={(note: AnnotationRead) => {
              setSelectedNoteId(note.id);
              setActivePanel('notes');
            }}
            onSelect={handleSelectTarget}
            onToggleSelectBox={handleToggleSelectBox}
            onDropImageOnBox={(assetId, frame, smartImage) =>
              void handleConvertBoxToImage(assetId, frame, smartImage)
            }
            onDropArticleOnBox={(assetId, frame) => void handleConvertBoxToArticle(assetId, frame)}
            onMovePlacementCommit={(p, rect) => void handleMovePlacementCommit(p, rect)}
            onDirectSelectDragCommit={(p, dxMm, dyMm) =>
              void persistPlacementPatch(p, {
                content_dx: Math.round(((p.content_dx ?? 0) + dxMm) * 100) / 100,
                content_dy: Math.round(((p.content_dy ?? 0) + dyMm) * 100) / 100,
              })
            }
            onDirectSelectScaleCommit={(p, scaleX, scaleY) =>
              void persistPlacementPatch(p, {
                scale_x: scaleX,
                scale_y: scaleY,
              })
            }
            onDropAssetOnCanvas={(assetId, xMm, yMm, slotId, assetType, smartImage) =>
              void handlePlaceAsset({
                assetId,
                assetType,
                leftMm: xMm,
                topMm: yMm,
                slotId: slotId ?? null,
                smartImage,
              })
            }
            onMoveFrameCommit={(frame, rect) =>
              handleUpdateFrame({
                ...frame,
                left: rect.left,
                top: rect.top,
                width: rect.width,
                height: rect.height,
              })
            }
            onMoveExclusionCommit={(excl, rect) =>
              handleUpdateExclusion({
                ...excl,
                left: rect.left,
                top: rect.top,
                width: rect.width,
                height: rect.height,
              })
            }
            onCreateAtPoint={(tool, xMm, yMm) => void handleCreateAtPoint(tool, xMm, yMm)}
            onCreateRect={(tool, rect) => void handleCreateRect(tool, rect)}
            onChainPortClick={handleChainPortClick}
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
              <Tabs.Tab value="notes" fz="xs" data-testid="mq-tab-notes">
                {stickyNotes.length > 0 ? `Notas (${stickyNotes.length})` : 'Notas'}
              </Tabs.Tab>
            </Tabs.List>
          </Tabs>

          <div className="mq-panel-body">
            {activePanel === 'inspector' && (
              <MaquetacionInspectorPanel
                canEdit={canInteractEdit}
                brandGrid={brandGrid}
                brandColors={brandColorsQuery.data ?? []}
                selectedPlacement={selectedPlacement}
                selectedPlacementAssetName={selectedPlacement?.placed_asset_name ?? null}
                selectedFrame={selectedFrame}
                selectedExclusion={selectedExclusion}
                chains={effectiveDocState.chains}
                assetJumps={selectedArticleFitQuery.data?.jumps ?? []}
                currentPageId={pageId}
                styleRoles={availableStyleRoles}
                brandStyles={brandStylesQuery.data ?? []}
                onUpdatePlacementGeometry={(p, rect) => void handleMovePlacementCommit(p, rect)}
                onUpdatePlacementProps={(p, patch) => void persistPlacementPatch(p, patch)}
                onResetSmartImageText={(p) => void handleResetSmartImageText(p)}
                onOpenJumpModal={(p) => {
                  setJumpModalSourcePlacement(p);
                  setJumpTargetPageId(null);
                  setJumpTargetPlacementId(null);
                }}
                onDeleteJump={(assetId, jumpId) => void handleDeleteJump(assetId, jumpId)}
                onReflowJumps={(assetId) => void handleReflowJumps(assetId)}
                onPlaceJumpLine={(p, role) => void handlePlaceJumpLine(p, role)}
                onConvertJumpLineToStatic={(p) => void handleConvertJumpLineToStatic(p)}
                onDeletePlacement={(p) => void handleDeletePlacement(p)}
                onUpdateFrame={handleUpdateFrame}
                onDeleteFrame={handleDeleteFrame}
                onUpdateExclusion={handleUpdateExclusion}
                onDeleteExclusion={handleDeleteExclusion}
                onOpenInRedaccion={onOpenInRedaccion}
                onStartLinkChain={(p) => {
                  setLinkingFromPlacementId(p.id);
                  setLiveStatusMessage(
                    `Enlazando desde caja #${p.id}: selecciona otra caja del mismo artículo.`,
                  );
                }}
                onQuickImageFit={(p, mode) => {
                  if (mode === 'reset') {
                    void persistPlacementPatch(p, {
                      content_dx: 0,
                      content_dy: 0,
                      scale_x: 1,
                      scale_y: 1,
                    });
                    return;
                  }
                  if (mode === 'fill') {
                    void persistPlacementPatch(p, {
                      content_dx: 0,
                      content_dy: 0,
                      scale_x: 1,
                      scale_y: 1,
                    });
                    return;
                  }
                  // mode === 'fit': compute uniform scale to fit entire image inside frame
                  const imgEl = document.querySelector<HTMLImageElement>(
                    `[data-testid="mq-placement-${p.id}"] img`,
                  );
                  let fitScale = 0.9;
                  if (imgEl && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0 && p.width > 0 && p.height > 0) {
                    const imgRatio = imgEl.naturalWidth / imgEl.naturalHeight;
                    const boxRatio = p.width / p.height;
                    const coverRatio = Math.max(imgRatio / boxRatio, boxRatio / imgRatio);
                    fitScale = Math.max(0.1, Math.round((1 / coverRatio) * 100) / 100);
                  }
                  void persistPlacementPatch(p, {
                    content_dx: 0,
                    content_dy: 0,
                    scale_x: fitScale,
                    scale_y: fitScale,
                  });
                }}
              />
            )}

            {activePanel === 'templates' && (
              <MaquetacionTemplatesPanel
                brandId={effectiveBrandId}
                canEdit={canInteractEdit}
                isDraftEmpty={isDraftEmpty}
                isApplying={isApplyingTemplate}
                appliedTemplateId={canvasQuery.data?.template_id ?? null}
                onApplyTemplate={(tplId) => void handleApplyTemplate(tplId)}
              />
            )}

            {activePanel === 'content' && (
              <MaquetacionContentPanel
                pageId={pageId}
                issueId={effectiveIssueId}
                canEdit={canInteractEdit}
                slots={effectiveDocState.slots}
                workflowStates={allWorkflowStates}
                selectedBoxFrame={selectedBoxFrames.length === 1 ? selectedBoxFrames[0] : null}
                isPlacing={isPlacingAsset}
                onPlaceAsset={(req) => void handlePlaceAsset(req)}
                onPlaceImageInBox={(assetId, frame, smartImage) =>
                  void handleConvertBoxToImage(assetId, frame, smartImage)
                }
                onPlaceArticleInBox={(assetId, frame) => void handleConvertBoxToArticle(assetId, frame)}
              />
            )}

            {activePanel === 'links' && (
              <MaquetacionLinksPanel
                pageId={pageId}
                placements={docQuery.data?.placements ?? []}
                fitByAssetId={previewsAndFit.fitByAssetId}
                canEdit={canInteractEdit}
                updatedAssetIds={updatedAssetIds}
                onUpdateLink={(p) => void handleUpdateLink(p)}
                onSelectPlacement={(placementId) =>
                  setSelected({ kind: 'placement', id: placementId })
                }
                onOpenInRedaccion={onOpenInRedaccion}
                onRefreshAssetPreview={(assetId) => {
                  previewsAndFit.refreshAsset(assetId);
                  void invalidateQueryById(queryClient, 'readCanvasLinkedAssets');
                  setUpdatedAssetIds((prev) => {
                    if (!prev.has(assetId)) return prev;
                    const next = new Set(prev);
                    next.delete(assetId);
                    return next;
                  });
                }}
              />
            )}

            {activePanel === 'preflight' && (
              <MaquetacionPreflightPanel
                problems={docQuery.data?.problems ?? []}
                overflows={previewsAndFit.overflowSummaries}
                plannedImageFrames={plannedImageFrames}
                onSelectPlacement={(placementId) =>
                  setSelected({ kind: 'placement', id: placementId })
                }
                onSelectFrame={(frameId) => {
                  handleSelectTarget({ kind: 'frame', id: frameId });
                  setSelectedBoxIds([frameId]);
                }}
              />
            )}

            {activePanel === 'output' && (
              <MaquetacionOutputPanel
                pageId={pageId}
                pageNumber={pageNumberLabel}
                canRetry={canEditGeometry}
                pollIntervalMs={printPollIntervalMs}
              />
            )}

            {activePanel === 'notes' && (
              <div data-testid="mq-notes-panel">
                <AnnotationsPanel
                  issuePageId={pageId}
                  pageWidthMm={pageWidthMm}
                  pageHeightMm={pageHeightMm}
                  brandId={effectiveBrandId}
                />
              </div>
            )}
          </div>
        </aside>
      </div>

      <Modal
        opened={createArticleModalOpen}
        onClose={() => {
          if (!isCreatingFromBoxes) setCreateArticleModalOpen(false);
        }}
        title={
          boxArticleMode === 'new'
            ? 'Crear artículo desde cajas'
            : 'Colocar artículo existente en cajas'
        }
        size="md"
      >
        <Stack gap="sm">
          <SegmentedControl
            size="xs"
            value={boxArticleMode}
            onChange={(val) => setBoxArticleMode((val as 'new' | 'existing') ?? 'new')}
            data={[
              { value: 'new', label: 'Nuevo artículo' },
              { value: 'existing', label: 'Artículo existente' },
            ]}
            data-testid="mq-box-article-mode"
          />

          {boxArticleMode === 'new' ? (
            <>
              <TextInput
                label="Título"
                placeholder="Ej. Crónica central"
                required
                value={newArticleTitle}
                onChange={(e) => setNewArticleTitle(e.currentTarget.value)}
                data-testid="mq-create-article-title"
              />
              <TextInput
                label="Slugline"
                placeholder="cronica-central"
                value={newArticleSlugline}
                onChange={(e) => setNewArticleSlugline(e.currentTarget.value)}
                data-testid="mq-create-article-slugline"
              />
              <Select
                label="Sección"
                clearable
                placeholder="Sin sección"
                value={newArticleSectionId}
                onChange={setNewArticleSectionId}
                comboboxProps={{ withinPortal: false }}
                data={availableSections.map((s) => ({ value: String(s.id), label: s.name }))}
                data-testid="mq-create-article-section"
              />
            </>
          ) : (
            <Select
              label="Artículo de la edición"
              searchable
              placeholder="Busca un artículo…"
              value={selectedExistingArticleId}
              onChange={setSelectedExistingArticleId}
              comboboxProps={{ withinPortal: false }}
              data={(existingArticlesQuery.data?.items ?? []).map((a) => ({
                value: String(a.id),
                label: a.name,
              }))}
              data-testid="mq-existing-article-select"
            />
          )}

          {hasExcludedImageBoxes && (
            <Alert color="sol" variant="light" data-testid="mq-create-article-image-excluded">
              <Text size="xs">
                Las cajas marcadas como Foto se excluyen de la creación de artículo
              </Text>
            </Alert>
          )}

          <Stack gap="xs">
            <Text size="xs" fw={600} c="dimmed">
              Cajas seleccionadas ({selectedBoxFrames.length})
            </Text>
            {selectedBoxFrames.map((box, index) => {
              const currentField = boxFieldsById[box.id] ?? getBoxElementLabel(box) ?? 'body';
              const isImageBox = currentField === 'image';
              return (
                <Group
                  key={box.id}
                  justify="space-between"
                  align="center"
                  gap="xs"
                  wrap="nowrap"
                >
                  <Text size="xs" style={{ minWidth: 0 }} truncate>
                    #{index + 1} · {Math.round(box.width)}×{Math.round(box.height)} mm
                  </Text>
                  {isImageBox ? (
                    <Badge size="xs" color="sol" variant="light">
                      Foto — excluida
                    </Badge>
                  ) : (
                    <Select
                      size="xs"
                      aria-label={`Campo para caja ${index + 1}`}
                      value={currentField}
                      data={ARTICLE_FIELD_OPTIONS}
                      comboboxProps={{ withinPortal: false }}
                      onChange={(val) =>
                        setBoxFieldsById((prev) => ({
                          ...prev,
                          [box.id]: val ?? 'body',
                        }))
                      }
                      data-testid={`mq-box-field-select-${box.id}`}
                      style={{ width: 150 }}
                    />
                  )}
                </Group>
              );
            })}
          </Stack>

          <Group justify="flex-end" gap="xs" mt="xs">
            <Button
              variant="subtle"
              disabled={isCreatingFromBoxes}
              onClick={() => setCreateArticleModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              color="conecta"
              loading={isCreatingFromBoxes}
              disabled={
                eligibleTextBoxItems.length === 0 ||
                (boxArticleMode === 'new'
                  ? !newArticleTitle.trim()
                  : !selectedExistingArticleId)
              }
              onClick={() => void handleCreateArticleFromBoxes()}
              data-testid="mq-create-article-submit"
            >
              {boxArticleMode === 'new'
                ? `Crear y ubicar (${eligibleTextBoxItems.length})`
                : `Colocar en cajas (${eligibleTextBoxItems.length})`}
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal
        opened={pendingNotePoint !== null}
        onClose={() => {
          if (!createNoteMutation.isPending) {
            setPendingNotePoint(null);
            setPendingNoteMessage('');
          }
        }}
        title="Nueva nota adhesiva"
        size="sm"
        data-testid="mq-sticky-note-modal"
      >
        <Stack gap="sm">
          {pendingNotePoint && (
            <Text size="xs" c="dimmed">
              Posición en página: X {pendingNotePoint.xMm} mm · Y {pendingNotePoint.yMm} mm
            </Text>
          )}
          <Textarea
            label="Nota"
            placeholder="Ej. Recortar foto a 2 columnas"
            required
            minRows={3}
            value={pendingNoteMessage}
            onChange={(e) => setPendingNoteMessage(e.currentTarget.value)}
            data-testid="mq-sticky-note-message"
          />
          <Group justify="flex-end" gap="xs">
            <Button
              variant="subtle"
              disabled={createNoteMutation.isPending}
              onClick={() => {
                setPendingNotePoint(null);
                setPendingNoteMessage('');
              }}
            >
              Cancelar
            </Button>
            <Button
              color="conecta"
              loading={createNoteMutation.isPending}
              disabled={!pendingNoteMessage.trim() || !pendingNotePoint}
              onClick={() => {
                if (!pendingNotePoint || !pendingNoteMessage.trim()) return;
                createNoteMutation.mutate({
                  body: {
                    issue_page_id: pageId,
                    annotation_type: 'sticky_note',
                    severity: 'info',
                    message: pendingNoteMessage.trim(),
                    anchor_x: pendingNotePoint.xMm,
                    anchor_y: pendingNotePoint.yMm,
                  },
                });
              }}
              data-testid="mq-sticky-note-submit"
            >
              Guardar nota
            </Button>
          </Group>
        </Stack>
      </Modal>

      {/* Live region outside toolbar for screen-reader feedback */}
      <p role="status" className="mq-sr-only" data-testid="mq-live-status">
        {liveStatusMessage}
      </p>
      <Modal
        opened={jumpModalSourcePlacement !== null}
        onClose={() => {
          if (!isJumpMutating) {
            setJumpModalSourcePlacement(null);
            setJumpTargetPageId(null);
            setJumpTargetPlacementId(null);
          }
        }}
        title="Continuar en otra página"
        size="sm"
        data-testid="mq-jump-modal"
      >
        <Stack gap="sm">
          <Select
            label="Página destino"
            placeholder="Elige una página…"
            comboboxProps={{ withinPortal: false }}
            value={jumpTargetPageId}
            onChange={(val) => {
              setJumpTargetPageId(val);
              setJumpTargetPlacementId(null);
            }}
            data={jumpTargetPagesOptions}
            data-testid="mq-jump-target-page"
          />
          <Select
            label="Caja destino del mismo artículo"
            placeholder={
              jumpTargetPageId ? 'Elige una caja destino…' : 'Selecciona primero la página'
            }
            disabled={!jumpTargetPageId}
            comboboxProps={{ withinPortal: false }}
            value={jumpTargetPlacementId}
            onChange={setJumpTargetPlacementId}
            data={jumpTargetPlacementOptions}
            data-testid="mq-jump-target-placement"
          />
          <Group justify="flex-end" gap="xs">
            <Button
              variant="subtle"
              disabled={isJumpMutating}
              onClick={() => {
                setJumpModalSourcePlacement(null);
                setJumpTargetPageId(null);
                setJumpTargetPlacementId(null);
              }}
            >
              Cancelar
            </Button>
            <Button
              color="conecta"
              loading={isJumpMutating}
              disabled={!jumpTargetPlacementId}
              onClick={() => void handleCreateJump()}
              data-testid="mq-jump-submit-btn"
            >
              Crear salto
            </Button>
          </Group>
        </Stack>
      </Modal>
    </div>
  );
}
