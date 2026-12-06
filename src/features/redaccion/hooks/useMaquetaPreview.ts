import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ArticleContentBlocks } from '@/features/redaccion/utils/contentBlocks';
import {
  previewFrame,
  previewPage,
  type FitFrame,
  type PlacementRead,
} from '@/shared/api/generated';
import { readCanvasOptions } from '@/shared/api/generated/@tanstack/react-query.gen';

export const DEFAULT_PREVIEW_DEBOUNCE_MS = 1500;
export const DEFAULT_PREVIEW_PPI = 150;

export interface FramePreviewEntry {
  placementId: number;
  articleField: string | null;
  blobUrl: string | null;
  errorReason: string | null;
  isLoading: boolean;
}

interface PagePreviewCacheEntry {
  etag: string | null;
  blobUrl: string;
}

export interface UseMaquetaPreviewOptions {
  active: boolean;
  assetId: number | null | undefined;
  pageId: number | null;
  pageFrames: FitFrame[];
  pagePlacements: PlacementRead[];
  contentBlocks: ArticleContentBlocks | null;
  ppi?: number;
  debounceMs?: number;
  onPlacementNotFound?: () => void;
}

export interface UseMaquetaPreviewResult {
  pageImageUrl: string | null;
  isPageLoading: boolean;
  pageDimensions: { width: number; height: number } | null;
  framePreviews: FramePreviewEntry[];
  isFramesLoading: boolean;
  isEngineUnavailable: boolean;
  reloadCounter: number;
  refreshPagePreview: () => void;
}

function extractProblemDetail(error: unknown): string | null {
  if (typeof error === 'string' && error.trim()) {
    return error.trim();
  }
  if (!error || typeof error !== 'object') return null;
  const record = error as Record<string, unknown>;
  if (typeof record.detail === 'string' && record.detail.trim()) {
    return record.detail.trim();
  }
  if (Array.isArray(record.detail) && record.detail.length > 0) {
    const first = record.detail[0];
    if (
      first &&
      typeof first === 'object' &&
      typeof (first as Record<string, unknown>).msg === 'string' &&
      String((first as Record<string, unknown>).msg).trim()
    ) {
      return String((first as Record<string, unknown>).msg).trim();
    }
  }
  if (typeof record.title === 'string' && record.title.trim()) {
    return record.title.trim();
  }
  return null;
}

function buildFrameErrorReason(status: number | undefined, error: unknown): string {
  const detail = extractProblemDetail(error);
  if (detail) {
    return detail;
  }
  if (status === 422) {
    return 'Falta un estilo tipográfico configurado para componer este cuadro.';
  }
  if (status === 503) {
    return 'Motor de composición no disponible.';
  }
  return 'No se pudo componer la vista previa de este cuadro.';
}

/**
 * Manages Maqueta view previews (§4.6, §5):
 * - Fetches the saved full-page context PNG (`GET /issue-pages/{id}/preview`) with `ETag` / `If-None-Match`.
 * - Fetches live draft frame PNGs (`POST /compose/preview`) immediately on entering Maqueta view
 *   and with a 1.5 s debounce on subsequent draft changes.
 * - Handles `503` (composer unavailable), `404` (reload placements), and `422` (per-frame reason).
 */
export function useMaquetaPreview({
  active,
  assetId,
  pageId,
  pageFrames,
  pagePlacements,
  contentBlocks,
  ppi = DEFAULT_PREVIEW_PPI,
  debounceMs = DEFAULT_PREVIEW_DEBOUNCE_MS,
  onPlacementNotFound,
}: UseMaquetaPreviewOptions): UseMaquetaPreviewResult {
  const [pageImageUrl, setPageImageUrl] = useState<string | null>(null);
  const [isPageLoading, setIsPageLoading] = useState(false);
  const [framePreviews, setFramePreviews] = useState<FramePreviewEntry[]>([]);
  const [isFramesLoading, setIsFramesLoading] = useState(false);
  const [isEngineUnavailable, setIsEngineUnavailable] = useState(false);
  const [reloadCounter, setReloadCounter] = useState(0);

  const pageCacheRef = useRef<Map<number, PagePreviewCacheEntry>>(new Map());
  const frameBlobUrlsRef = useRef<string[]>([]);
  const frameSeqRef = useRef(0);
  const lastFetchedPageKeyRef = useRef<string | null>(null);
  const onPlacementNotFoundRef = useRef(onPlacementNotFound);
  const blocksRef = useRef(contentBlocks);

  useEffect(() => {
    onPlacementNotFoundRef.current = onPlacementNotFound;
  }, [onPlacementNotFound]);

  useEffect(() => {
    blocksRef.current = contentBlocks;
  }, [contentBlocks]);

  // Revoke all created object URLs on unmount
  useEffect(() => {
    const pageCache = pageCacheRef.current;
    return () => {
      for (const entry of pageCache.values()) {
        URL.revokeObjectURL(entry.blobUrl);
      }
      pageCache.clear();
      for (const url of frameBlobUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      frameBlobUrlsRef.current = [];
    };
  }, []);

  // Read canvas width/height so frame overlays can be positioned accurately over the page PNG
  const canvasQuery = useQuery({
    ...readCanvasOptions({ path: { page_id: pageId ?? 0 } }),
    enabled: Boolean(active && pageId && pageId > 0),
    retry: false,
  });

  const pageDimensions = useMemo(() => {
    if (!canvasQuery.data || canvasQuery.data.width <= 0 || canvasQuery.data.height <= 0) {
      return null;
    }
    return {
      width: canvasQuery.data.width,
      height: canvasQuery.data.height,
    };
  }, [canvasQuery.data]);

  // Target placements on the selected page (prefer full PlacementRead; fallback to FitFrame IDs)
  const targetFrames = useMemo(() => {
    if (pagePlacements.length > 0) {
      return pagePlacements.map((p) => ({
        placementId: p.id,
        articleField: p.article_field,
      }));
    }
    return pageFrames.map((f) => ({
      placementId: f.id,
      articleField: null as string | null,
    }));
  }, [pageFrames, pagePlacements]);

  const targetFramesRef = useRef(targetFrames);
  useEffect(() => {
    targetFramesRef.current = targetFrames;
  }, [targetFrames]);

  const targetFrameIdsKey = useMemo(
    () => targetFrames.map((f) => f.placementId).join(','),
    [targetFrames],
  );

  const serializedBlocks = useMemo(
    () => (contentBlocks ? JSON.stringify(contentBlocks) : null),
    [contentBlocks],
  );

  // 1. Fetch full-page context PNG with ETag / If-None-Match (§4.6)
  useEffect(() => {
    if (!active || !pageId) {
      return undefined;
    }

    const controller = new AbortController();
    const cached = pageCacheRef.current.get(pageId);
    if (cached) {
      setPageImageUrl(cached.blobUrl);
    } else {
      setPageImageUrl(null);
    }
    setIsPageLoading(true);

    void previewPage({
      path: { page_id: pageId },
      query: { ppi },
      headers: cached?.etag ? { 'If-None-Match': cached.etag } : undefined,
      parseAs: 'blob',
      signal: controller.signal,
    })
      .then((result) => {
        if (controller.signal.aborted) return;

        const status = result.response?.status;
        if (status === 304 && cached) {
          setPageImageUrl(cached.blobUrl);
          setIsEngineUnavailable(false);
          setIsPageLoading(false);
          return;
        }
        if (status === 503) {
          setIsEngineUnavailable(true);
          setIsPageLoading(false);
          return;
        }
        if (result.error || !(result.data instanceof Blob)) {
          // 403 / 409 / 404 on page preview: keep frame previews working without background page
          setPageImageUrl(null);
          setIsPageLoading(false);
          return;
        }

        const nextUrl = URL.createObjectURL(result.data);
        const nextEtag = result.response?.headers.get('etag') ?? null;
        if (cached && cached.blobUrl !== nextUrl) {
          URL.revokeObjectURL(cached.blobUrl);
        }
        pageCacheRef.current.set(pageId, { etag: nextEtag, blobUrl: nextUrl });
        setPageImageUrl(nextUrl);
        setIsEngineUnavailable(false);
        setIsPageLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setIsPageLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [active, pageId, ppi, reloadCounter]);

  // 2. Fetch live draft frame PNGs immediately on entering Maqueta / changing page / refreshing, then 1.5s debounce (§4.6)
  useEffect(() => {
    if (!active || !assetId || !pageId || !targetFrameIdsKey || !serializedBlocks) {
      if (!active) {
        lastFetchedPageKeyRef.current = null;
      }
      return undefined;
    }

    const pageActivationKey = `${assetId}:${pageId}:${targetFrameIdsKey}:${reloadCounter}`;
    const isInitialLoadForPage = lastFetchedPageKeyRef.current !== pageActivationKey;
    const delay = isInitialLoadForPage ? 0 : debounceMs;
    const seq = ++frameSeqRef.current;

    const controller = new AbortController();

    const timer = window.setTimeout(() => {
      const currentTargetFrames = targetFramesRef.current;
      if (currentTargetFrames.length === 0) {
        return;
      }
      lastFetchedPageKeyRef.current = pageActivationKey;
      setIsFramesLoading(true);

      void Promise.all(
        currentTargetFrames.map(async (frame) => {
          try {
            const result = await previewFrame({
              body: {
                asset_id: assetId,
                placement_id: frame.placementId,
                content_blocks: (blocksRef.current ?? {}) as unknown as Record<string, unknown>,
                ppi,
              },
              parseAs: 'blob',
              signal: controller.signal,
            });

            if (controller.signal.aborted || seq !== frameSeqRef.current) {
              return null;
            }

            const status = result.response?.status;
            if (status === 503) {
              return { kind: 'unavailable' as const, frame };
            }
            if (status === 404) {
              return { kind: 'not_found' as const, frame };
            }
            if (result.error || !(result.data instanceof Blob)) {
              return {
                kind: 'error' as const,
                frame,
                reason: buildFrameErrorReason(status, result.error),
              };
            }

            return {
              kind: 'ok' as const,
              frame,
              blobUrl: URL.createObjectURL(result.data),
            };
          } catch (err: unknown) {
            if (controller.signal.aborted || seq !== frameSeqRef.current) {
              return null;
            }
            if (err instanceof DOMException && err.name === 'AbortError') {
              return null;
            }
            return {
              kind: 'error' as const,
              frame,
              reason: buildFrameErrorReason(undefined, err),
            };
          }
        }),
      ).then((outcomes) => {
        if (controller.signal.aborted || seq !== frameSeqRef.current) {
          // Clean up any blob URLs created before abort
          for (const outcome of outcomes) {
            if (outcome?.kind === 'ok') {
              URL.revokeObjectURL(outcome.blobUrl);
            }
          }
          return;
        }

        const validOutcomes = outcomes.filter((o): o is NonNullable<typeof o> => o !== null);
        const any503 = validOutcomes.some((o) => o.kind === 'unavailable');
        const any404 = validOutcomes.some((o) => o.kind === 'not_found');

        if (any503) {
          for (const outcome of validOutcomes) {
            if (outcome.kind === 'ok') URL.revokeObjectURL(outcome.blobUrl);
          }
          setIsEngineUnavailable(true);
          setIsFramesLoading(false);
          return;
        }

        if (any404) {
          for (const outcome of validOutcomes) {
            if (outcome.kind === 'ok') URL.revokeObjectURL(outcome.blobUrl);
          }
          setIsFramesLoading(false);
          onPlacementNotFoundRef.current?.();
          return;
        }

        const nextUrls: string[] = [];
        const nextEntries: FramePreviewEntry[] = validOutcomes.map((outcome) => {
          if (outcome.kind === 'ok') {
            nextUrls.push(outcome.blobUrl);
            return {
              placementId: outcome.frame.placementId,
              articleField: outcome.frame.articleField,
              blobUrl: outcome.blobUrl,
              errorReason: null,
              isLoading: false,
            };
          }
          return {
            placementId: outcome.frame.placementId,
            articleField: outcome.frame.articleField,
            blobUrl: null,
            errorReason: outcome.kind === 'error' ? outcome.reason : null,
            isLoading: false,
          };
        });

        // Revoke previous frame blob URLs now that we have replacements
        for (const oldUrl of frameBlobUrlsRef.current) {
          URL.revokeObjectURL(oldUrl);
        }
        frameBlobUrlsRef.current = nextUrls;

        setFramePreviews(nextEntries);
        setIsEngineUnavailable(false);
        setIsFramesLoading(false);
      });
    }, delay);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    active,
    assetId,
    debounceMs,
    pageId,
    ppi,
    reloadCounter,
    serializedBlocks,
    targetFrameIdsKey,
  ]);

  const refreshPagePreview = useCallback(() => {
    setReloadCounter((c) => c + 1);
  }, []);

  return {
    pageImageUrl,
    isPageLoading,
    pageDimensions,
    framePreviews,
    isFramesLoading,
    isEngineUnavailable,
    reloadCounter,
    refreshPagePreview,
  };
}
