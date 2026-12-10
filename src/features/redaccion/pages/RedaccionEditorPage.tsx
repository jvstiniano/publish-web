import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Divider,
  Group,
  Kbd,
  Modal,
  Paper,
  Skeleton,
  Stack,
  Tabs,
  Text,
  Title,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconArticle,
  IconCheck,
  IconCopy,
  IconDeviceFloppy,
  IconEye,
  IconEyeOff,
  IconGitCompare,
  IconHistory,
  IconKeyboard,
  IconLayout,
  IconLock,
  IconLockOpen,
  IconMessage,
  IconRefresh,
  IconShieldOff,
  IconTypography,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { buildMaquetacionPath } from '@/features/maquetacion/constants';
import { CambiosPanel } from '@/features/redaccion/components/CambiosPanel';
import { FieldTipTapEditor } from '@/features/redaccion/components/FieldTipTapEditor';
import { FitBar } from '@/features/redaccion/components/FitBar';
import { HistorialPanel } from '@/features/redaccion/components/HistorialPanel';
import { MaquetaView } from '@/features/redaccion/components/MaquetaView';
import { NotasPanel } from '@/features/redaccion/components/NotasPanel';
import { SendToMenu } from '@/features/redaccion/components/SendToMenu';
import { ARTICLE_FIELDS, type ArticleField } from '@/features/redaccion/constants';
import { extractTrackChanges } from '@/features/redaccion/extensions/trackChanges';
import '@/features/redaccion/redaccion.css';
import { useArticlePlacements } from '@/features/redaccion/hooks/useArticlePlacements';
import { useBrandTypography } from '@/features/redaccion/hooks/useBrandTypography';
import {
  DEFAULT_FIT_DEBOUNCE_MS,
  useComposeFit,
} from '@/features/redaccion/hooks/useComposeFit';
import {
  DEFAULT_PREVIEW_DEBOUNCE_MS,
  useMaquetaPreview,
} from '@/features/redaccion/hooks/useMaquetaPreview';
import {
  DEFAULT_HEARTBEAT_INTERVAL_MS,
  useRedaccionCheckout,
} from '@/features/redaccion/hooks/useRedaccionCheckout';
import { useRedaccionTabLock } from '@/features/redaccion/hooks/useRedaccionTabLock';
import {
  areContentBlocksEqual,
  normalizeArticleContentBlocks,
  serializeArticleBlocksToClipboardText,
  type ArticleContentBlocks,
  type TipTapDoc,
} from '@/features/redaccion/utils/contentBlocks';
import {
  clearLocalDraft,
  isDraftNewerThanAsset,
  loadLocalDraft,
  saveLocalDraft,
  type LocalArticleDraft,
} from '@/features/redaccion/utils/draftStorage';
import type { AssetDetail } from '@/shared/api/generated';
import {
  listAnnotationsQueryKey,
  listBrandStatesOptions,
  listTransitionsQueryKey,
  listVersionsQueryKey,
  readAssetFitQueryKey,
  readAssetOptions,
  readAssetQueryKey,
  readAssetUsageOptions,
  readAssetUsageQueryKey,
  readCatalogOptions,
  reflowJumpsMutation,
  updateAssetMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { subscribeLiveEvents, useLiveEvents } from '@/shared/api/liveEvents';
import { useSession } from '@/shared/auth/sessionStore';
import { usePermissions } from '@/shared/permissions/usePermissions';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { formatDisplayDateTime } from '@/shared/utils/dateTime';

export const DEFAULT_AUTOSAVE_INTERVAL_MS = 2 * 60_000;

const CORE_STYLE_ROLES = [
  'headline',
  'subhead',
  'body',
  'caption',
  'byline',
  'pull_quote',
] as const;

const CORE_STYLE_ROLE_LABELS: Record<(typeof CORE_STYLE_ROLES)[number], string> = {
  headline: 'Titular (headline)',
  subhead: 'Subtítulo (subhead)',
  body: 'Cuerpo (body)',
  caption: 'Pie de foto (caption)',
  byline: 'Firma (byline)',
  pull_quote: 'Destacado (pull_quote)',
};

function isArticleFieldValue(value: string | null | undefined): value is ArticleField {
  return typeof value === 'string' && (ARTICLE_FIELDS as readonly string[]).includes(value);
}

function formatTimeHHMM(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export type RedaccionView = 'articulo' | 'maqueta';
export type RedaccionSidePanel = 'cambios' | 'notas' | 'historial' | null;

export interface RedaccionEditorPageProps {
  assetId: number;
  onBackToInbox?: () => void;
  /** Override 5-minute heartbeat interval (for tests). */
  heartbeatIntervalMs?: number;
  /** Override 2-minute IndexedDB autosave interval (for tests). */
  autosaveIntervalMs?: number;
  /** Override 400 ms POST /compose/fit debounce (for tests). */
  fitDebounceMs?: number;
  /** Override 1.5 s POST /compose/preview debounce (for tests). */
  previewDebounceMs?: number;
  /** Open a dedicated SSE stream when mounted outside AppShellLayout (e.g. full-screen route). */
  enableLiveEvents?: boolean;
}

export function RedaccionEditorPage({
  assetId,
  onBackToInbox,
  heartbeatIntervalMs = DEFAULT_HEARTBEAT_INTERVAL_MS,
  autosaveIntervalMs = DEFAULT_AUTOSAVE_INTERVAL_MS,
  fitDebounceMs = DEFAULT_FIT_DEBOUNCE_MS,
  previewDebounceMs = DEFAULT_PREVIEW_DEBOUNCE_MS,
  enableLiveEvents = false,
}: RedaccionEditorPageProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { claims } = useSession();
  const currentUserId = claims?.sub ? Number(claims.sub) : null;

  const assetQuery = useQuery({
    ...readAssetOptions({ path: { asset_id: assetId } }),
    enabled: Number.isFinite(assetId) && assetId > 0,
  });

  const asset = assetQuery.data ?? null;

  const { has } = usePermissions({
    brandId: asset?.brand_id ?? null,
    issueId: asset?.issue_id ?? null,
  });
  const canEdit = has('edit');
  const canChangeForward = has('change_state_forward');
  const canChangeBackward = has('change_state_backward');

  const statesQuery = useQuery({
    ...listBrandStatesOptions({
      path: { brand_id: asset?.brand_id ?? 0 },
      query: { asset_type: 'article' },
    }),
    enabled: Boolean(asset?.brand_id),
  });

  const stateName = useMemo(() => {
    if (!asset) return null;
    return statesQuery.data?.find((st) => st.id === asset.state_id)?.name ?? `#${asset.state_id}`;
  }, [asset, statesQuery.data]);

  const tabLock = useRedaccionTabLock(assetId);
  const checkout = useRedaccionCheckout({
    asset,
    canEdit,
    isEditingTab: tabLock.isEditingTab,
    isBlockedByOtherTab: tabLock.isBlockedByOtherTab,
    onClaimTab: tabLock.claimEditingTab,
    onReleaseTab: tabLock.releaseEditingTab,
    heartbeatIntervalMs,
  });
  const isSystemOrBrandAdmin = Boolean(claims?.adm || checkout.canAbortOtherLock);

  const serverBlocks = useMemo<ArticleContentBlocks | null>(() => {
    if (!asset) return null;
    return normalizeArticleContentBlocks(asset.content_blocks, asset.plain_content);
  }, [asset]);

  const [draftState, setDraftState] = useState<{
    assetId: number;
    blocks: ArticleContentBlocks;
  } | null>(null);
  const [lastAutosavedSnapshot, setLastAutosavedSnapshot] = useState<{
    assetId: number;
    serialized: string;
    savedAt: string;
  } | null>(null);
  const [recoverableDraft, setRecoverableDraft] = useState<LocalArticleDraft | null>(null);
  const [saveError, setSaveError] = useState<unknown>(null);
  const [abortModalOpened, setAbortModalOpened] = useState(false);
  const [activeView, setActiveView] = useState<RedaccionView>('articulo');
  const [selectedPageId, setSelectedPageId] = useState<number | null>(null);
  const [showTrackChanges, setShowTrackChanges] = useState(false);
  const [activeSidePanel, setActiveSidePanel] = useState<RedaccionSidePanel>(null);
  const [shortcutsModalOpened, setShortcutsModalOpened] = useState(false);
  const [fitRefreshToken, setFitRefreshToken] = useState(0);
  const [geometryChangedAssetId, setGeometryChangedAssetId] = useState<number | null>(null);
  const [jumpReflowError, setJumpReflowError] = useState<unknown>(null);
  const placementSseTimerRef = useRef<number | null>(null);
  const geometryChangedNotice = geometryChangedAssetId === assetId;

  useLiveEvents({
    brandId: asset?.brand_id ?? null,
    issueId: asset?.issue_id ?? null,
    enabled: Boolean(enableLiveEvents && asset),
  });

  const localBlocks = useMemo<ArticleContentBlocks | null>(() => {
    if (draftState && draftState.assetId === assetId) {
      return draftState.blocks;
    }
    return serverBlocks;
  }, [assetId, draftState, serverBlocks]);

  const isArticleLoaded = Boolean(asset && asset.asset_type === 'article');

  const articlePlacements = useArticlePlacements(asset?.id, isArticleLoaded);
  const activePageId = useMemo(() => {
    if (
      selectedPageId !== null &&
      articlePlacements.pages.some((p) => p.issuePageId === selectedPageId)
    ) {
      return selectedPageId;
    }
    return articlePlacements.pages[0]?.issuePageId ?? null;
  }, [articlePlacements.pages, selectedPageId]);

  const selectedPageFrames = useMemo(
    () => articlePlacements.frames.filter((f) => f.issue_page_id === activePageId),
    [activePageId, articlePlacements.frames],
  );
  const selectedPagePlacements = useMemo(
    () => articlePlacements.placements.filter((p) => p.issue_page_id === activePageId),
    [activePageId, articlePlacements.placements],
  );

  const placedPagesInfo = useMemo(
    () =>
      articlePlacements.pages.map((page) => ({
        ...page,
        fields: Array.from(
          new Set(
            articlePlacements.placements
              .filter((p) => p.issue_page_id === page.issuePageId)
              .map((p) => p.article_field)
              .filter((f): f is string => Boolean(f)),
          ),
        ),
        href: buildMaquetacionPath(page.issuePageId, asset?.issue_id, asset?.brand_id),
      })),
    [articlePlacements.pages, articlePlacements.placements, asset?.brand_id, asset?.issue_id],
  );

  const assetUsageQuery = useQuery({
    ...readAssetUsageOptions({ path: { asset_id: asset?.id ?? 0 } }),
    enabled: Boolean(isArticleLoaded && asset?.id),
    retry: false,
  });

  const usagePagesInfo = useMemo(() => {
    if (assetUsageQuery.data) {
      return assetUsageQuery.data.pages.map((page) => ({
        issuePageId: page.issue_page_id,
        pageNumber: page.page_number,
        fields: Array.from(
          new Set(
            page.placements
              .map((p) => p.article_field)
              .filter((f): f is string => Boolean(f)),
          ),
        ),
        href: buildMaquetacionPath(page.issue_page_id, page.issue_id, asset?.brand_id),
      }));
    }
    return placedPagesInfo;
  }, [asset?.brand_id, assetUsageQuery.data, placedPagesInfo]);

  const usageDossiers = assetUsageQuery.data?.dossiers ?? [];

  const typography = useBrandTypography(asset?.brand_id, articlePlacements.placements);
  const brandCatalogQuery = useQuery({
    ...readCatalogOptions({ path: { brand_id: asset?.brand_id ?? 0 } }),
    enabled: Boolean(asset?.brand_id && asset.brand_id > 0),
    staleTime: Infinity,
    gcTime: Infinity,
  });

  const missingCoreStyleRoles = useMemo(() => {
    if (!brandCatalogQuery.data) return [];
    const configuredRoles = new Set(
      brandCatalogQuery.data.paragraph_styles.map((style) => style.role.trim().toLowerCase()),
    );
    return CORE_STYLE_ROLES.filter((role) => !configuredRoles.has(role));
  }, [brandCatalogQuery.data]);

  const composeFitState = useComposeFit({
    assetId: asset?.id,
    contentBlocks: localBlocks,
    enabled: isArticleLoaded,
    debounceMs: fitDebounceMs,
    refreshToken: fitRefreshToken,
  });

  const { reloadPlacements } = articlePlacements;
  const handlePlacementNotFound = useCallback(() => {
    void reloadPlacements();
  }, [reloadPlacements]);

  const maquetaPreview = useMaquetaPreview({
    active: isArticleLoaded && activeView === 'maqueta',
    assetId: asset?.id,
    pageId: activePageId,
    pageFrames: selectedPageFrames,
    pagePlacements: selectedPagePlacements,
    contentBlocks: localBlocks,
    debounceMs: previewDebounceMs,
    onPlacementNotFound: handlePlacementNotFound,
  });

  const handleRefreshGeometry = useCallback(async () => {
    setGeometryChangedAssetId(null);
    await reloadPlacements();
    setFitRefreshToken((n) => n + 1);
    maquetaPreview.refreshPagePreview();
  }, [maquetaPreview, reloadPlacements]);

  const isDirty = useMemo(() => {
    if (!localBlocks || !serverBlocks) return false;
    return !areContentBlocksEqual(localBlocks, serverBlocks);
  }, [localBlocks, serverBlocks]);

  const activeAutosavedAt =
    lastAutosavedSnapshot && lastAutosavedSnapshot.assetId === assetId
      ? lastAutosavedSnapshot.savedAt
      : null;

  const isAutosaveUpToDate = useMemo(() => {
    if (!localBlocks || !lastAutosavedSnapshot || lastAutosavedSnapshot.assetId !== assetId) {
      return false;
    }
    return JSON.stringify(localBlocks) === lastAutosavedSnapshot.serialized;
  }, [assetId, lastAutosavedSnapshot, localBlocks]);

  const localBlocksRef = useRef(localBlocks);
  const isDirtyRef = useRef(isDirty);
  const lastAutosavedSerializedRef = useRef<string | null>(null);

  useEffect(() => {
    localBlocksRef.current = localBlocks;
    isDirtyRef.current = isDirty;
    lastAutosavedSerializedRef.current =
      lastAutosavedSnapshot && lastAutosavedSnapshot.assetId === assetId
        ? lastAutosavedSnapshot.serialized
        : null;
  }, [assetId, isDirty, lastAutosavedSnapshot, localBlocks]);

  useEffect(() => {
    if (asset?.name) {
      document.title = `${asset.name} · ${t('redaccion.title')} | ${t('app.name')}`;
      return;
    }
    document.title = `${t('redaccion.title')} | ${t('app.name')}`;
  }, [asset?.name, t]);

  // Check IndexedDB for a newer local draft on open (§4.4)
  useEffect(() => {
    if (!asset || currentUserId === null) {
      return undefined;
    }
    let cancelled = false;
    void loadLocalDraft(asset.id, currentUserId).then((stored) => {
      if (cancelled) return;
      if (stored && isDraftNewerThanAsset(stored, asset.updated_at)) {
        setRecoverableDraft(stored);
      } else {
        setRecoverableDraft(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [asset, currentUserId]);

  const updateMut = useMutation({
    ...updateAssetMutation(),
  });

  const handleSave = useCallback(async (): Promise<boolean> => {
    if (!asset || !localBlocksRef.current) {
      return false;
    }
    if (!isDirtyRef.current) {
      setSaveError(null);
      return true;
    }

    try {
      setSaveError(null);
      const updated = await updateMut.mutateAsync({
        path: { asset_id: asset.id },
        body: {
          content_blocks: localBlocksRef.current as unknown as Record<string, unknown>,
        },
      });
      const normalizedSaved = normalizeArticleContentBlocks(
        updated.content_blocks,
        updated.plain_content,
      );
      setDraftState({ assetId: asset.id, blocks: normalizedSaved });
      setLastAutosavedSnapshot(null);
      setRecoverableDraft(null);
      if (currentUserId !== null) {
        await clearLocalDraft(asset.id, currentUserId);
      }
      await queryClient.invalidateQueries({
        queryKey: readAssetQueryKey({ path: { asset_id: asset.id } }),
      });
      await queryClient.invalidateQueries({
        queryKey: listAnnotationsQueryKey({ query: { asset_id: asset.id } }),
      });
      await queryClient.invalidateQueries({
        queryKey: listVersionsQueryKey({ path: { asset_id: asset.id } }),
      });
      return true;
    } catch (err) {
      // Never discard local text on save failure (§4.4)
      setSaveError(err);
      return false;
    }
  }, [asset, currentUserId, queryClient, updateMut]);

  const handleCheckin = useCallback(async () => {
    if (!asset) return;
    if (isDirtyRef.current) {
      const saved = await handleSave();
      if (!saved) {
        return;
      }
    }
    const checkedIn = await checkout.checkinNow();
    if (checkedIn && currentUserId !== null) {
      await clearLocalDraft(asset.id, currentUserId);
      setLastAutosavedSnapshot(null);
      setRecoverableDraft(null);
    }
  }, [asset, checkout, currentUserId, handleSave]);

  const handleFieldChange = useCallback(
    (field: ArticleField, nextDoc: TipTapDoc) => {
      setDraftState((prev) => {
        const base =
          prev && prev.assetId === assetId
            ? prev.blocks
            : serverBlocks ?? normalizeArticleContentBlocks(null);
        return {
          assetId,
          blocks: {
            ...base,
            [field]: nextDoc,
          },
        };
      });
    },
    [assetId, serverBlocks],
  );

  const handleImplicitCheckout = useCallback(async (): Promise<boolean> => {
    const lock = await checkout.checkoutNow();
    return Boolean(lock);
  }, [checkout]);

  const handleRecoverDraft = useCallback(() => {
    if (!recoverableDraft) return;
    setDraftState({
      assetId,
      blocks: normalizeArticleContentBlocks(
        recoverableDraft.contentBlocks as unknown as Record<string, unknown>,
      ),
    });
    setLastAutosavedSnapshot({
      assetId,
      serialized: JSON.stringify(recoverableDraft.contentBlocks),
      savedAt: recoverableDraft.savedAt,
    });
    setRecoverableDraft(null);
  }, [assetId, recoverableDraft]);

  const handleDiscardDraft = useCallback(async () => {
    setRecoverableDraft(null);
    if (currentUserId !== null) {
      await clearLocalDraft(assetId, currentUserId);
    }
  }, [assetId, currentUserId]);

  const handleCopyLocalText = useCallback(async () => {
    if (!localBlocksRef.current) return;
    const text = serializeArticleBlocksToClipboardText(localBlocksRef.current);
    try {
      await navigator.clipboard.writeText(text);
      notifications.show({
        color: 'globo',
        message: t('redaccion.editor.copiedLocalText'),
      });
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  }, [t]);

  // 2-minute IndexedDB autosave only when dirty since last save or autosave (R-D1, §4.4)
  useEffect(() => {
    if (!asset || currentUserId === null || autosaveIntervalMs <= 0) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      if (!isDirtyRef.current || !localBlocksRef.current) {
        return;
      }
      const serialized = JSON.stringify(localBlocksRef.current);
      if (serialized === lastAutosavedSerializedRef.current) {
        return;
      }
      void saveLocalDraft({
        assetId: asset.id,
        userId: currentUserId,
        contentBlocks: localBlocksRef.current,
        baseUpdatedAt: asset.updated_at,
      }).then((saved) => {
        if (saved) {
          setLastAutosavedSnapshot({
            assetId: asset.id,
            serialized,
            savedAt: saved.savedAt,
          });
        }
      });
    }, autosaveIntervalMs);

    return () => {
      window.clearInterval(timer);
    };
  }, [asset, autosaveIntervalMs, currentUserId]);

  // §4.12 Live events reaction for the active article
  useEffect(() => {
    if (!asset || asset.asset_type !== 'article') {
      return undefined;
    }

    const extractEventAssetId = (data: unknown): number | null => {
      if (!data || typeof data !== 'object') return null;
      const record = data as Record<string, unknown>;
      const raw = record.asset_id ?? record.id;
      return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
    };

    const extractLockUserId = (data: unknown): number | null | undefined => {
      if (!data || typeof data !== 'object') return undefined;
      const record = data as Record<string, unknown>;
      if ('user_id' in record) {
        return typeof record.user_id === 'number' ? record.user_id : null;
      }
      if ('lock' in record) {
        const lock = record.lock as Record<string, unknown> | null;
        return lock && typeof lock.user_id === 'number' ? lock.user_id : null;
      }
      return undefined;
    };

    return subscribeLiveEvents(({ event, data }) => {
      const eventAssetId = extractEventAssetId(data);
      const targetsThisAsset = eventAssetId === null || eventAssetId === asset.id;

      if (event === 'asset.content_changed' && targetsThisAsset) {
        // Ignore own writes while holding checkout; reload in read-only (§4.12)
        if (!checkout.canType) {
          setDraftState(null);
          void queryClient.invalidateQueries({
            queryKey: readAssetQueryKey({ path: { asset_id: asset.id } }),
          });
        }
        return;
      }

      if (event === 'asset.lock_changed' && targetsThisAsset) {
        const nextLockUserId = extractLockUserId(data);
        if (
          checkout.canType &&
          nextLockUserId !== undefined &&
          nextLockUserId !== currentUserId
        ) {
          // Lost checkout externally → switch to read-only preserving local text (§4.12)
          checkout.markLockLostExternally();
        }
        void queryClient.invalidateQueries({
          queryKey: readAssetQueryKey({ path: { asset_id: asset.id } }),
        });
        return;
      }

      if (event === 'asset.state_changed' && targetsThisAsset) {
        void queryClient.invalidateQueries({
          queryKey: readAssetQueryKey({ path: { asset_id: asset.id } }),
        });
        void queryClient.invalidateQueries({
          queryKey: listTransitionsQueryKey({ path: { state_id: asset.state_id } }),
        });
        return;
      }

      if (event === 'placement.changed' || event === 'page.changed') {
        if (event === 'placement.changed' && articlePlacements.pages.length > 0) {
          const payload = (data ?? {}) as Record<string, unknown>;
          const eventPageId =
            typeof payload.page_id === 'number'
              ? payload.page_id
              : typeof payload.issue_page_id === 'number'
                ? payload.issue_page_id
                : null;
          const eventAssetId =
            typeof payload.asset_id === 'number' ? payload.asset_id : null;
          const matchesPage =
            eventPageId === null ||
            articlePlacements.pages.some((p) => p.issuePageId === eventPageId);
          const matchesAsset = eventAssetId === null || eventAssetId === asset.id;
          if (matchesPage && matchesAsset) {
            setGeometryChangedAssetId(asset.id);
            if (activeView === 'maqueta') {
              return;
            }
          }
        }
        if (placementSseTimerRef.current !== null) {
          window.clearTimeout(placementSseTimerRef.current);
        }
        placementSseTimerRef.current = window.setTimeout(() => {
          placementSseTimerRef.current = null;
          void articlePlacements.reloadPlacements();
          void queryClient.invalidateQueries({
            queryKey: readAssetUsageQueryKey({ path: { asset_id: asset.id } }),
          });
          setFitRefreshToken((n) => n + 1);
          if (activeView === 'maqueta') {
            maquetaPreview.refreshPagePreview();
          }
        }, 150);
        return;
      }

      if (event === 'ready') {
        void queryClient.invalidateQueries({
          queryKey: readAssetQueryKey({ path: { asset_id: asset.id } }),
        });
        void queryClient.invalidateQueries({
          queryKey: readAssetFitQueryKey({ path: { asset_id: asset.id } }),
        });
        void queryClient.invalidateQueries({
          queryKey: listTransitionsQueryKey({ path: { state_id: asset.state_id } }),
        });
        setFitRefreshToken((n) => n + 1);
        if (activeView === 'maqueta') {
          maquetaPreview.refreshPagePreview();
        }
      }
    });
  }, [
    activeView,
    articlePlacements,
    asset,
    checkout,
    currentUserId,
    maquetaPreview,
    queryClient,
  ]);

  useEffect(() => {
    return () => {
      if (placementSseTimerRef.current !== null) {
        window.clearTimeout(placementSseTimerRef.current);
      }
    };
  }, []);

  const reflowJumpsMut = useMutation({
    ...reflowJumpsMutation(),
    onSuccess: async () => {
      setJumpReflowError(null);
      await articlePlacements.reloadPlacements();
      setFitRefreshToken((n) => n + 1);
      maquetaPreview.refreshPagePreview();
    },
    onError: (err) => setJumpReflowError(err),
  });

  // §7 Keyboard shortcuts (never uses Ctrl+Alt / AltGr or browser-reserved combos)
  useEffect(() => {
    const focusAdjacentField = (direction: 1 | -1) => {
      const activeEl = document.activeElement;
      const currentSection = activeEl?.closest?.('[data-testid^="redaccion-field-"]');
      const currentTestId = currentSection?.getAttribute('data-testid') ?? '';
      const currentField = currentTestId.replace('redaccion-field-', '') as ArticleField;
      const currentIndex = ARTICLE_FIELDS.indexOf(currentField);
      const nextIndex =
        currentIndex === -1
          ? direction === 1
            ? 0
            : ARTICLE_FIELDS.length - 1
          : (currentIndex + direction + ARTICLE_FIELDS.length) % ARTICLE_FIELDS.length;
      const targetField = ARTICLE_FIELDS[nextIndex];
      const targetEl = document.querySelector<HTMLElement>(
        `[data-testid="redaccion-field-${targetField}"] [role="textbox"]`,
      );
      targetEl?.focus();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      // Never intercept Ctrl+Alt (AltGr on Spanish Windows keyboards, §7)
      if (event.ctrlKey && event.altKey) {
        return;
      }

      const key = event.key.toLowerCase();

      // Ctrl+S / Cmd+S → Save
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && key === 's') {
        event.preventDefault();
        if (checkout.canType) {
          void handleSave();
        }
        return;
      }

      // Ctrl+Shift+E → Show / hide track changes
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && key === 'e') {
        event.preventDefault();
        setShowTrackChanges((prev) => !prev);
        return;
      }

      // Alt+1 / Alt+2 → Artículo / Maqueta views
      if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        if (key === '1' || event.code === 'Digit1') {
          event.preventDefault();
          setActiveView('articulo');
          return;
        }
        if (key === '2' || event.code === 'Digit2') {
          event.preventDefault();
          setActiveView('maqueta');
          return;
        }
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setActiveView('articulo');
          focusAdjacentField(1);
          return;
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          setActiveView('articulo');
          focusAdjacentField(-1);
          return;
        }
      }

      // Alt+Shift+R (Reservar), Alt+Shift+D (Devolver), Alt+Shift+N (Nueva nota)
      if (event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey) {
        if (key === 'r') {
          event.preventDefault();
          if (!checkout.canType && canEdit && !checkout.lockedByOther) {
            void checkout.checkoutNow();
          }
          return;
        }
        if (key === 'd') {
          event.preventDefault();
          if (checkout.canType) {
            void handleCheckin();
          }
          return;
        }
        if (key === 'n') {
          event.preventDefault();
          setActiveSidePanel('notas');
          window.requestAnimationFrame(() => {
            document.querySelector<HTMLElement>('[data-testid="redaccion-nota-input"]')?.focus();
          });
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canEdit, checkout, handleCheckin, handleSave]);

  // Warn before closing tab with active checkout or unsaved edits (§4.2.4)
  useEffect(() => {
    if (!checkout.canType && !isDirty) {
      return undefined;
    }
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [checkout.canType, isDirty]);

  const trackChanges = useMemo(() => extractTrackChanges(localBlocks), [localBlocks]);

  const totalParagraphs = useMemo(() => {
    if (!localBlocks) return 0;
    let count = 0;
    for (const field of ARTICLE_FIELDS) {
      count += localBlocks[field]?.content?.length ?? 0;
    }
    return count;
  }, [localBlocks]);

  const handleJumpToField = useCallback((field: ArticleField) => {
    setActiveView('articulo');
    setShowTrackChanges(true);
    window.requestAnimationFrame(() => {
      const el = document.querySelector(`[data-testid="redaccion-field-${field}"]`);
      if (el && typeof (el as HTMLElement).scrollIntoView === 'function') {
        (el as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  }, []);

  const handleVersionRestored = useCallback(
    (restoredAsset: AssetDetail) => {
      const normalized = normalizeArticleContentBlocks(
        restoredAsset.content_blocks,
        restoredAsset.plain_content,
      );
      setDraftState({ assetId: restoredAsset.id, blocks: normalized });
      setLastAutosavedSnapshot(null);
      setRecoverableDraft(null);
      if (currentUserId !== null) {
        void clearLocalDraft(restoredAsset.id, currentUserId);
      }
      notifications.show({
        color: 'globo',
        message: t('redaccion.historial.restoredNotice', {
          major: restoredAsset.major_version,
          minor: restoredAsset.minor_version,
        }),
      });
    },
    [currentUserId, t],
  );

  const handleStateChanged = useCallback(
    (updatedAsset: AssetDetail) => {
      const normalized = normalizeArticleContentBlocks(
        updatedAsset.content_blocks,
        updatedAsset.plain_content,
      );
      setDraftState({ assetId: updatedAsset.id, blocks: normalized });
      setLastAutosavedSnapshot(null);
      setRecoverableDraft(null);
      if (currentUserId !== null) {
        void clearLocalDraft(updatedAsset.id, currentUserId);
      }
      void queryClient.invalidateQueries({
        queryKey: readAssetQueryKey({ path: { asset_id: updatedAsset.id } }),
      });
      void queryClient.invalidateQueries({
        queryKey: listVersionsQueryKey({ path: { asset_id: updatedAsset.id } }),
      });
      void queryClient.invalidateQueries({
        queryKey: listTransitionsQueryKey({ path: { state_id: updatedAsset.state_id } }),
      });
      const nextStateName =
        statesQuery.data?.find((st) => st.id === updatedAsset.state_id)?.name ??
        `#${updatedAsset.state_id}`;
      notifications.show({
        color: 'globo',
        message: t('redaccion.sendTo.successNotice', { state: nextStateName }),
      });
    },
    [currentUserId, queryClient, statesQuery.data, t],
  );

  const canImplicitCheckout = Boolean(
    asset &&
      asset.asset_type === 'article' &&
      canEdit &&
      !checkout.activeLock &&
      !checkout.lockedByOther &&
      !tabLock.isBlockedByOtherTab &&
      !checkout.lockLostOnHeartbeat,
  );

  const renderSaveIndicator = () => {
    if (saveError) {
      return (
        <Group gap={6} data-testid="redaccion-save-status">
          <Badge size="sm" variant="light" color="alerta" leftSection={<IconAlertTriangle size={12} />}>
            {t('redaccion.editor.statusSaveError')}
          </Badge>
          <Button
            size="compact-xs"
            variant="light"
            color="alerta"
            leftSection={<IconRefresh size={12} />}
            loading={updateMut.isPending}
            onClick={() => void handleSave()}
          >
            {t('redaccion.editor.retrySave')}
          </Button>
        </Group>
      );
    }

    if (isDirty && activeAutosavedAt && isAutosaveUpToDate) {
      return (
        <Badge size="sm" variant="light" color="sol" data-testid="redaccion-save-status">
          {t('redaccion.editor.statusDraftSaved', { time: formatTimeHHMM(activeAutosavedAt) })}
        </Badge>
      );
    }

    if (isDirty) {
      return (
        <Badge size="sm" variant="light" color="sol" data-testid="redaccion-save-status">
          {t('redaccion.editor.statusUnsaved')}
        </Badge>
      );
    }

    return (
      <Badge
        size="sm"
        variant="light"
        color="globo"
        leftSection={<IconCheck size={12} />}
        data-testid="redaccion-save-status"
      >
        {t('redaccion.editor.statusSaved')}
      </Badge>
    );
  };

  return (
    <Box
      style={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: '100vh',
        backgroundColor: 'var(--mp-bg)',
      }}
    >
      <Box className="mp-aurora-bar" />

      <Box
        component="header"
        px="md"
        py="xs"
        style={{
          backgroundColor: 'var(--mp-surface)',
          borderBottom: '1px solid var(--mp-border)',
        }}
      >
        <Group justify="space-between" align="center" wrap="wrap" gap="sm">
          <Group gap="sm" wrap="wrap">
            {onBackToInbox ? (
              <Button
                variant="subtle"
                size="xs"
                leftSection={<IconArrowLeft size={14} />}
                onClick={onBackToInbox}
              >
                {t('redaccion.backToInbox')}
              </Button>
            ) : null}

            <Divider orientation="vertical" />

            <Stack gap={0}>
              <Title order={1} size="h4" className="mp-editorial-heading">
                {asset?.name ?? `#${assetId}`}
              </Title>
              {asset ? (
                <Group gap="xs">
                  <Text size="xs" c="dimmed" className="mp-mono">
                    {asset.slugline || asset.public_uid}
                  </Text>
                  <Badge size="xs" variant="outline" className="mp-tabular">
                    {t('assets.versionBadge', {
                      major: asset.major_version,
                      minor: asset.minor_version,
                    })}
                  </Badge>
                  {stateName ? (
                    <Badge size="xs" variant="light" color="conecta">
                      {stateName}
                    </Badge>
                  ) : null}
                </Group>
              ) : null}
            </Stack>
          </Group>

          {asset ? (
            <Group gap="xs" wrap="wrap" data-testid="redaccion-lock-status">
              <Box role="status" aria-live="polite">
                {renderSaveIndicator()}
              </Box>

              <Tooltip label={t('redaccion.shortcuts.buttonLabel')}>
                <ActionIcon
                  size="sm"
                  variant="subtle"
                  aria-label={t('redaccion.shortcuts.buttonLabel')}
                  onClick={() => setShortcutsModalOpened(true)}
                  data-testid="redaccion-shortcuts-btn"
                >
                  <IconKeyboard size={15} />
                </ActionIcon>
              </Tooltip>

              {asset.asset_type === 'article' ? (
                <SendToMenu
                  asset={asset}
                  states={statesQuery.data ?? []}
                  canChangeForward={canChangeForward}
                  canChangeBackward={canChangeBackward}
                  onSaveBeforeTransition={handleSave}
                  onStateChanged={handleStateChanged}
                />
              ) : null}

              {!checkout.canType ? (
                <Badge size="sm" variant="light" color="gray">
                  {t('redaccion.editor.readOnlyBadge')}
                </Badge>
              ) : null}

              {tabLock.isBlockedByOtherTab ? (
                <Button
                  size="xs"
                  variant="light"
                  color="sol"
                  onClick={() => {
                    if (checkout.lockedByMeOnServer) {
                      tabLock.claimEditingTab();
                    } else {
                      void checkout.checkoutNow();
                    }
                  }}
                >
                  {t('redaccion.editor.takeOverTabAction')}
                </Button>
              ) : checkout.canType ? (
                <Group gap="xs">
                  <Button
                    size="xs"
                    variant="filled"
                    color="conecta"
                    leftSection={<IconDeviceFloppy size={14} />}
                    loading={updateMut.isPending}
                    disabled={!isDirty}
                    onClick={() => void handleSave()}
                  >
                    {t('redaccion.editor.saveAction')}
                  </Button>
                  <Button
                    size="xs"
                    variant="light"
                    color="conecta"
                    leftSection={<IconLockOpen size={14} />}
                    loading={checkout.isBusy || updateMut.isPending}
                    onClick={() => void handleCheckin()}
                  >
                    {t('redaccion.editor.checkinAction')}
                  </Button>
                </Group>
              ) : !checkout.activeLock && !checkout.lockedByOther ? (
                <Tooltip label={t('redaccion.editor.noEditPermission')} disabled={canEdit}>
                  <span>
                    <Button
                      size="xs"
                      variant="light"
                      color="conecta"
                      leftSection={<IconLockOpen size={14} />}
                      disabled={!canEdit}
                      loading={checkout.isBusy}
                      onClick={() => void checkout.checkoutNow()}
                    >
                      {t('redaccion.editor.reserveAction')}
                    </Button>
                  </span>
                </Tooltip>
              ) : checkout.lockedByMeOtherSession ? (
                <Group gap="xs">
                  <Badge size="sm" variant="light" color="sol">
                    {t('redaccion.editor.lockedByMeOtherSession')}
                  </Badge>
                  <Button
                    size="xs"
                    variant="light"
                    color="sol"
                    leftSection={<IconLock size={14} />}
                    disabled={!canEdit}
                    loading={checkout.isBusy}
                    onClick={() => {
                      tabLock.claimEditingTab();
                    }}
                  >
                    {t('redaccion.editor.continueHereAction')}
                  </Button>
                </Group>
              ) : checkout.lockedByOther ? (
                <Group gap="xs">
                  <Badge
                    size="sm"
                    variant="light"
                    color="alerta"
                    leftSection={<IconLock size={12} />}
                  >
                    {t('redaccion.editor.lockedByOther', {
                      name: checkout.lockedByName ?? '?',
                    })}
                  </Badge>
                  {checkout.lockedExpiresAt ? (
                    <Text size="xs" c="dimmed" className="mp-tabular">
                      {t('redaccion.editor.lockExpiresAt', {
                        time: formatDisplayDateTime(checkout.lockedExpiresAt),
                      })}
                    </Text>
                  ) : null}
                  {checkout.canAbortOtherLock ? (
                    <Button
                      size="xs"
                      variant="light"
                      color="alerta"
                      leftSection={<IconShieldOff size={14} />}
                      loading={checkout.isBusy}
                      onClick={() => setAbortModalOpened(true)}
                    >
                      {t('redaccion.editor.abortCheckoutAction')}
                    </Button>
                  ) : null}
                </Group>
              ) : null}
            </Group>
          ) : null}
        </Group>
      </Box>

      {isArticleLoaded ? (
        <FitBar
          fit={composeFitState.fit}
          isCalculating={composeFitState.isCalculating}
          isEngineUnavailable={composeFitState.isEngineUnavailable}
          error={composeFitState.error}
          localCounts={composeFitState.localCounts}
        />
      ) : null}

      <Box
        component="main"
        px="md"
        py="lg"
        style={{
          flex: 1,
          width: '100%',
          maxWidth: activeSidePanel ? 1280 : activeView === 'maqueta' ? 1040 : 880,
          marginInline: 'auto',
        }}
      >
        <Stack gap="md">
          {isArticleLoaded &&
          !brandCatalogQuery.isPending &&
          !brandCatalogQuery.isError &&
          missingCoreStyleRoles.length > 0 ? (
            <Alert
              color="sol"
              variant="light"
              icon={<IconTypography size={16} />}
              title={t(
                'redaccion.editor.missingStylesTitle',
                'Marca sin estilos tipográficos completos',
              )}
              data-testid="redaccion-missing-styles-alert"
            >
              <Text size="sm">
                {t(
                  'redaccion.editor.missingStylesBody',
                  'Faltan estilos de párrafo configurados para los roles: {{roles}}. Configúralos en Estructura editorial o solicítalos a un administrador de marca para visualizar la composición tipográfica real.',
                  {
                    roles: missingCoreStyleRoles
                      .map((role) => CORE_STYLE_ROLE_LABELS[role])
                      .join(', '),
                  },
                )}
              </Text>
            </Alert>
          ) : null}

          {tabLock.isBlockedByOtherTab ? (
            <Alert color="sol" variant="light" data-testid="redaccion-other-tab-alert">
              <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                <Text size="sm">{t('redaccion.editor.blockedByOtherTab')}</Text>
                <Button
                  size="xs"
                  variant="light"
                  color="sol"
                  onClick={() => {
                    if (checkout.lockedByMeOnServer) {
                      tabLock.claimEditingTab();
                    } else {
                      void checkout.checkoutNow();
                    }
                  }}
                >
                  {t('redaccion.editor.takeOverTabAction')}
                </Button>
              </Group>
            </Alert>
          ) : null}

          {checkout.lockLostOnHeartbeat ? (
            <Alert
              color="alerta"
              variant="light"
              title={t('redaccion.editor.lockLostTitle')}
              data-testid="redaccion-lock-lost-alert"
            >
              <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                <Text size="sm">{t('redaccion.editor.lockLostBody')}</Text>
                <Button
                  size="xs"
                  variant="light"
                  color="alerta"
                  leftSection={<IconCopy size={14} />}
                  onClick={() => void handleCopyLocalText()}
                >
                  {t('redaccion.editor.copyLocalText')}
                </Button>
              </Group>
            </Alert>
          ) : null}

          {checkout.conflictError && !checkout.lockLostOnHeartbeat ? (
            <ProblemAlert
              error={checkout.conflictError}
              title={t('redaccion.editor.checkoutConflictTitle')}
            />
          ) : null}

          {saveError ? (
            <ProblemAlert
              error={saveError}
              title={t('redaccion.editor.statusSaveError')}
              onRetry={() => void handleSave()}
            />
          ) : null}

          {recoverableDraft ? (
            <Alert
              color="sol"
              variant="light"
              title={t('redaccion.editor.recoverDraftTitle', {
                time: formatDisplayDateTime(recoverableDraft.savedAt),
              })}
              data-testid="redaccion-recover-draft-alert"
            >
              <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                <Text size="sm">{t('redaccion.editor.recoverDraftBody')}</Text>
                <Group gap="xs">
                  <Button size="xs" variant="filled" color="conecta" onClick={handleRecoverDraft}>
                    {t('redaccion.editor.recoverDraftAction')}
                  </Button>
                  <Button
                    size="xs"
                    variant="default"
                    onClick={() => void handleDiscardDraft()}
                  >
                    {t('redaccion.editor.discardDraftAction')}
                  </Button>
                </Group>
              </Group>
            </Alert>
          ) : null}

          {assetQuery.isPending ? (
            <Stack gap="md">
              <Skeleton height={48} />
              <Skeleton height={160} />
              <Skeleton height={240} />
            </Stack>
          ) : assetQuery.isError ? (
            <ProblemAlert
              error={assetQuery.error}
              onRetry={() => void assetQuery.refetch()}
            />
          ) : !asset ? null : asset.asset_type !== 'article' ? (
            <Alert color="sol" variant="light">
              {t('redaccion.editor.notAnArticle')}
            </Alert>
          ) : localBlocks ? (
            <>
              {usagePagesInfo.length > 0 || usageDossiers.length > 0 ? (
                <Paper px="sm" py={6} mb="sm" withBorder data-testid="redaccion-placed-pages">
                  <Group gap="xs" align="center" wrap="wrap">
                    {usagePagesInfo.length > 0 && (
                      <>
                        <Text size="xs" fw={600} c="dimmed">
                          {t('redaccion.maqueta.placedPagesTitle')}:
                        </Text>
                        {usagePagesInfo.map((page) => (
                          <Group key={page.issuePageId} gap={4} wrap="nowrap">
                            <Anchor
                              component="a"
                              size="xs"
                              fw={600}
                              href={page.href}
                              aria-label={t('redaccion.maqueta.openPageInMaquetacion', {
                                page: page.pageNumber,
                              })}
                              data-testid={`redaccion-placed-page-link-${page.issuePageId}`}
                            >
                              {t('redaccion.maqueta.pageLabel', { number: page.pageNumber })}
                            </Anchor>
                            {page.fields.map((field) => (
                              <Badge
                                key={`${page.issuePageId}-${field}`}
                                size="xs"
                                variant="light"
                                color="gray"
                              >
                                {isArticleFieldValue(field)
                                  ? t(`redaccion.editor.fields.${field}`)
                                  : field}
                              </Badge>
                            ))}
                          </Group>
                        ))}
                      </>
                    )}
                    {usageDossiers.length > 0 && (
                      <Group gap={4} wrap="wrap" data-testid="redaccion-usage-dossiers">
                        <Text size="xs" fw={600} c="dimmed">
                          Dossiers:
                        </Text>
                        {usageDossiers.map((dossier) => (
                          <Badge key={dossier.id} size="xs" variant="light" color="cielo">
                            {dossier.name}
                          </Badge>
                        ))}
                      </Group>
                    )}
                  </Group>
                </Paper>
              ) : null}
              <Tabs
              value={activeView}
              onChange={(val) => {
                if (val === 'articulo' || val === 'maqueta') {
                  setActiveView(val);
                }
              }}
              keepMounted={false}
            >
              <Group justify="space-between" align="center" mb="sm" wrap="wrap" gap="xs">
                <Tabs.List>
                  <Tabs.Tab value="articulo" leftSection={<IconArticle size={14} />}>
                    {t('redaccion.views.articulo')}
                  </Tabs.Tab>
                  <Tabs.Tab value="maqueta" leftSection={<IconLayout size={14} />}>
                    {t('redaccion.views.maqueta')}
                  </Tabs.Tab>
                </Tabs.List>

                <Group gap="xs" wrap="wrap">
                  {activeView === 'articulo' && typography.hasApproximateTypography ? (
                    <Badge
                      size="xs"
                      variant="light"
                      color="sol"
                      leftSection={<IconTypography size={12} />}
                      data-testid="redaccion-approximate-typography"
                    >
                      {t('redaccion.editor.approximateTypography')}
                    </Badge>
                  ) : null}

                  {activeView === 'articulo' ? (
                    <Button
                      size="compact-xs"
                      variant={showTrackChanges ? 'filled' : 'subtle'}
                      color="conecta"
                      aria-pressed={showTrackChanges}
                      leftSection={showTrackChanges ? <IconEyeOff size={13} /> : <IconEye size={13} />}
                      onClick={() => setShowTrackChanges((prev) => !prev)}
                      data-testid="redaccion-toggle-changes"
                    >
                      {showTrackChanges
                        ? t('redaccion.cambios.hideAction')
                        : t('redaccion.cambios.showAction')}
                    </Button>
                  ) : null}

                  <Button
                    size="compact-xs"
                    variant={activeSidePanel === 'cambios' ? 'filled' : 'light'}
                    color="conecta"
                    aria-pressed={activeSidePanel === 'cambios'}
                    leftSection={<IconGitCompare size={13} />}
                    onClick={() =>
                      setActiveSidePanel((prev) => (prev === 'cambios' ? null : 'cambios'))
                    }
                    data-testid="redaccion-panel-btn-cambios"
                  >
                    {t('redaccion.cambios.panelTitle')}
                    {trackChanges.length > 0 ? ` (${trackChanges.length})` : ''}
                  </Button>

                  <Button
                    size="compact-xs"
                    variant={activeSidePanel === 'notas' ? 'filled' : 'light'}
                    color="conecta"
                    aria-pressed={activeSidePanel === 'notas'}
                    leftSection={<IconMessage size={13} />}
                    onClick={() =>
                      setActiveSidePanel((prev) => (prev === 'notas' ? null : 'notas'))
                    }
                    data-testid="redaccion-panel-btn-notas"
                  >
                    {t('redaccion.notas.panelTitle')}
                  </Button>

                  <Button
                    size="compact-xs"
                    variant={activeSidePanel === 'historial' ? 'filled' : 'light'}
                    color="conecta"
                    aria-pressed={activeSidePanel === 'historial'}
                    leftSection={<IconHistory size={13} />}
                    onClick={() =>
                      setActiveSidePanel((prev) => (prev === 'historial' ? null : 'historial'))
                    }
                    data-testid="redaccion-panel-btn-historial"
                  >
                    {t('redaccion.historial.panelTitle')}
                  </Button>
                </Group>
              </Group>

              <Group align="flex-start" gap="md" wrap="nowrap">
                <Box style={{ flex: 1, minWidth: 0 }}>
                  <Tabs.Panel value="articulo">
                    <Paper
                      p="xl"
                      withBorder
                      className="mp-redaccion-editor"
                      data-show-changes={showTrackChanges ? 'true' : 'false'}
                      style={{
                        backgroundColor: 'var(--mp-paper)',
                        color: 'var(--mp-paper-ink)',
                        borderColor: 'var(--mp-border)',
                      }}
                    >
                      <Stack gap="lg">
                        {ARTICLE_FIELDS.map((field) => (
                          <FieldTipTapEditor
                            key={field}
                            field={field}
                            label={t(`redaccion.editor.fields.${field}`)}
                            value={localBlocks[field]}
                            editable={checkout.canType}
                            canImplicitCheckout={canImplicitCheckout}
                            typography={typography.fieldTypography[field]}
                            onChange={handleFieldChange}
                            onImplicitCheckout={handleImplicitCheckout}
                          />
                        ))}
                      </Stack>
                    </Paper>
                  </Tabs.Panel>

                  <Tabs.Panel value="maqueta">
                    {jumpReflowError ? (
                      <Box mb="xs">
                        <ProblemAlert error={jumpReflowError} />
                      </Box>
                    ) : null}
                    <MaquetaView
                      pages={articlePlacements.pages}
                      selectedPageId={activePageId}
                      onSelectPage={setSelectedPageId}
                      pagePlacements={selectedPagePlacements}
                      pageImageUrl={maquetaPreview.pageImageUrl}
                      pageDimensions={maquetaPreview.pageDimensions}
                      framePreviews={maquetaPreview.framePreviews}
                      isPageLoading={maquetaPreview.isPageLoading}
                      isFramesLoading={maquetaPreview.isFramesLoading}
                      isEngineUnavailable={maquetaPreview.isEngineUnavailable}
                      geometryChanged={geometryChangedNotice}
                      jumps={articlePlacements.jumps}
                      isReflowingJumps={reflowJumpsMut.isPending}
                      onReflowJumps={
                        asset
                          ? () => {
                              reflowJumpsMut.mutate({ path: { asset_id: asset.id } });
                            }
                          : undefined
                      }
                      onRefresh={maquetaPreview.refreshPagePreview}
                      onRefreshGeometry={() => void handleRefreshGeometry()}
                    />
                  </Tabs.Panel>
                </Box>

                {activeSidePanel ? (
                  <Paper
                    p="md"
                    withBorder
                    data-testid="redaccion-side-panel"
                    style={{
                      width: 340,
                      flexShrink: 0,
                      backgroundColor: 'var(--mp-surface)',
                      borderColor: 'var(--mp-border)',
                    }}
                  >
                    <Group justify="space-between" align="center" mb="sm">
                      <Text size="sm" fw={700}>
                        {activeSidePanel === 'cambios'
                          ? t('redaccion.cambios.panelTitle')
                          : activeSidePanel === 'notas'
                            ? t('redaccion.notas.panelTitle')
                            : t('redaccion.historial.panelTitle')}
                      </Text>
                      <Button
                        size="compact-xs"
                        variant="subtle"
                        onClick={() => setActiveSidePanel(null)}
                      >
                        ×
                      </Button>
                    </Group>

                    {activeSidePanel === 'cambios' ? (
                      <CambiosPanel
                        changes={trackChanges}
                        currentUserId={currentUserId}
                        onJumpToField={handleJumpToField}
                      />
                    ) : activeSidePanel === 'notas' ? (
                      <NotasPanel
                        assetId={asset.id}
                        currentUserId={currentUserId}
                        isAdmin={isSystemOrBrandAdmin}
                        totalParagraphs={totalParagraphs}
                      />
                    ) : (
                      <HistorialPanel
                        assetId={asset.id}
                        canRestore={checkout.canType}
                        onVersionRestored={handleVersionRestored}
                      />
                    )}
                  </Paper>
                ) : null}
              </Group>
            </Tabs>
            </>
          ) : null}
        </Stack>
      </Box>

      <Modal
        opened={shortcutsModalOpened}
        onClose={() => setShortcutsModalOpened(false)}
        title={t('redaccion.shortcuts.modalTitle')}
        centered
      >
        <Stack gap="xs" data-testid="redaccion-shortcuts-modal">
          {[
            ['Ctrl + S', t('redaccion.shortcuts.save')],
            ['Alt + Shift + R', t('redaccion.shortcuts.reserve')],
            ['Alt + Shift + D', t('redaccion.shortcuts.checkin')],
            ['Alt + 1', t('redaccion.shortcuts.viewArticulo')],
            ['Alt + 2', t('redaccion.shortcuts.viewMaqueta')],
            ['Ctrl + Shift + E', t('redaccion.shortcuts.toggleChanges')],
            ['Alt + Shift + N', t('redaccion.shortcuts.newNote')],
            ['Alt + Shift + 2', t('redaccion.shortcuts.subhead')],
            ['Alt + ↓ / Alt + ↑', t('redaccion.shortcuts.nextPrevField')],
          ].map(([combo, desc]) => (
            <Group key={combo} justify="space-between" gap="md">
              <Text size="xs">{desc}</Text>
              <Kbd size="xs">{combo}</Kbd>
            </Group>
          ))}
        </Stack>
      </Modal>

      <Modal
        opened={abortModalOpened}
        onClose={() => setAbortModalOpened(false)}
        title={t('redaccion.editor.abortCheckoutConfirmTitle')}
        centered
      >
        <Stack gap="md">
          <Text size="sm">
            {t('redaccion.editor.abortCheckoutConfirmBody', {
              name: checkout.lockedByName ?? '?',
            })}
          </Text>
          <Group justify="flex-end" gap="xs">
            <Button variant="default" size="xs" onClick={() => setAbortModalOpened(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              color="alerta"
              size="xs"
              loading={checkout.isBusy}
              onClick={() => {
                void checkout.abortCheckoutNow().then((ok) => {
                  if (ok) {
                    setAbortModalOpened(false);
                  }
                });
              }}
            >
              {t('redaccion.editor.abortCheckoutAction')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Box>
  );
}

export default RedaccionEditorPage;
