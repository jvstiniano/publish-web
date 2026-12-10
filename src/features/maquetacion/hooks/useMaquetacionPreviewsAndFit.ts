import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComposeFitRead, DocumentPlacement } from '@/shared/api/generated';
import {
  composeFit,
  listRenditions,
  previewFrame,
  readRenditionContent,
} from '@/shared/api/generated/sdk.gen';
import { normalizeProblem } from '@/shared/api/problem';

async function resolveErrorPayload(error: unknown): Promise<unknown> {
  if (error instanceof Blob) {
    try {
      const text = await error.text();
      return JSON.parse(text) as unknown;
    } catch {
      return error;
    }
  }
  if (typeof error === 'string') {
    try {
      return JSON.parse(error) as unknown;
    } catch {
      return error;
    }
  }
  return error;
}

async function formatPreviewErrorMessage(
  status: number | undefined,
  error: unknown,
  styleRole: string | null | undefined,
): Promise<string> {
  if (status === 503) {
    return 'Motor de composición no disponible';
  }
  const resolved = error !== undefined ? await resolveErrorPayload(error) : undefined;
  const rawDetail =
    typeof resolved === 'object' &&
    resolved !== null &&
    'detail' in resolved &&
    typeof (resolved as { detail?: unknown }).detail === 'string' &&
    (resolved as { detail: string }).detail.trim().length > 0
      ? (resolved as { detail: string }).detail.trim()
      : null;
  const problem = resolved !== undefined ? normalizeProblem(resolved, status ?? 500) : null;
  if (problem?.status === 503) {
    return 'Motor de composición no disponible';
  }
  if (status === 422 || problem?.status === 422) {
    if (rawDetail ?? problem?.detail) {
      return rawDetail ?? problem?.detail ?? '';
    }
    if (styleRole) {
      return `Falta estilo tipográfico para el rol «${styleRole}»`;
    }
    return 'Sin estilo tipográfico configurado';
  }
  return rawDetail ?? problem?.detail ?? problem?.title ?? 'No se pudo componer la vista previa';
}

export interface FitOverflowSummary {
  assetId: number;
  field: string | null;
  lastPlacementId: number;
  deltaLines: number | null;
  overflowChars: number;
  status: 'fits' | 'overset' | 'short';
}

export interface UseMaquetacionPreviewsAndFitResult {
  /** Object URLs for real per-box previews (article PNG or image rendition). */
  previewUrls: Record<number, string>;
  /** Readable Spanish error messages keyed by placement ID when `POST /compose/preview` fails. */
  previewErrors: Record<number, string>;
  /** Latest `POST /compose/fit` result per article asset ID. */
  fitByAssetId: Record<number, ComposeFitRead>;
  /** Placement IDs that should render the red `+` overset badge (§4.5). */
  oversetPlacementIds: Set<number>;
  /** Fit overflow entries for Comprobación (§4.7) and Vínculos (§4.5). */
  overflowSummaries: FitOverflowSummary[];
  /** Force refresh of previews and fit for a specific asset (e.g. `asset.content_changed`). */
  refreshAsset: (assetId: number) => void;
}

/**
 * Loads real per-box previews (§4.2) and article fit (§4.5):
 * - Articles: `POST /compose/preview` PNG per placement + `POST /compose/fit` (no draft) per article.
 * - Images: F16 preview rendition via `GET /assets/{id}/renditions` + `/content`.
 */
export function useMaquetacionPreviewsAndFit(
  placements: DocumentPlacement[],
  chains: number[][],
  enabled = true,
): UseMaquetacionPreviewsAndFitResult {
  const [previewUrls, setPreviewUrls] = useState<Record<number, string>>({});
  const [previewErrors, setPreviewErrors] = useState<Record<number, string>>({});
  const [fitByAssetId, setFitByAssetId] = useState<Record<number, ComposeFitRead>>({});
  const [refreshTickByAsset, setRefreshTickByAsset] = useState<Record<number, number>>({});
  const objectUrlsRef = useRef<string[]>([]);
  const placementsRef = useRef<DocumentPlacement[]>(placements);
  useEffect(() => {
    placementsRef.current = placements;
  }, [placements]);

  const refreshAsset = useCallback((assetId: number) => {
    setRefreshTickByAsset((prev) => ({
      ...prev,
      [assetId]: (prev[assetId] ?? 0) + 1,
    }));
  }, []);

  // Stable fingerprint of placements geometry/version so previews reload only when boxes change
  const placementsKey = useMemo(
    () =>
      placements
        .map(
          (p) =>
            `${p.id}:${p.placement_type}:${p.placed_asset_id ?? 0}:${p.updated_at}:${p.width}x${p.height}:${p.article_field ?? ''}:${p.style_role ?? ''}:${p.style_variant ?? ''}:${p.text_override ?? ''}:${p.smart_role ?? ''}:${refreshTickByAsset[p.placed_asset_id ?? 0] ?? 0}`,
        )
        .join('|'),
    [placements, refreshTickByAsset],
  );

  // Fetch article fit via POST /compose/fit (without draft)
  useEffect(() => {
    const currentPlacements = placementsRef.current;
    if (!enabled || currentPlacements.length === 0) {
      setFitByAssetId((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      return undefined;
    }

    let cancelled = false;
    const articleAssetIds = Array.from(
      new Set(
        currentPlacements
          .filter(
            (p) =>
              p.placement_type === 'article_frame' &&
              p.placed_asset_id != null &&
              p.placed_asset_type !== 'image' &&
              p.article_field !== 'image_caption' &&
              p.article_field !== 'image_credit' &&
              p.article_field !== 'jump_line',
          )
          .map((p) => p.placed_asset_id as number),
      ),
    );

    if (articleAssetIds.length === 0) {
      setFitByAssetId((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      return undefined;
    }

    void (async () => {
      const next: Record<number, ComposeFitRead> = {};
      await Promise.all(
        articleAssetIds.map(async (assetId) => {
          try {
            const res = await composeFit({
              body: { asset_id: assetId },
              throwOnError: false,
            });
            if (!cancelled && res.data) {
              next[assetId] = res.data;
            }
          } catch {
            // Non-blocking: fit badge simply omitted if unavailable
          }
        }),
      );
      if (!cancelled) {
        setFitByAssetId(next);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [enabled, placementsKey]);

  // Fetch real per-box previews (article PNG + image rendition)
  useEffect(() => {
    const currentPlacements = placementsRef.current;
    if (!enabled || currentPlacements.length === 0) {
      setPreviewUrls((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      setPreviewErrors((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      return undefined;
    }

    let cancelled = false;
    const createdUrls: string[] = [];

    void (async () => {
      const nextUrls: Record<number, string> = {};
      const nextErrors: Record<number, string> = {};

      await Promise.all(
        currentPlacements.map(async (p) => {
          if (!p.placed_asset_id) return;

          if (p.placement_type === 'article_frame') {
            try {
              const res = await previewFrame({
                body: {
                  asset_id: p.placed_asset_id,
                  placement_id: p.id,
                  ppi: 144,
                },
                parseAs: 'blob',
                throwOnError: false,
              });
              if (!cancelled && res.response?.ok && res.data instanceof Blob && res.data.size > 0) {
                const url = URL.createObjectURL(res.data);
                createdUrls.push(url);
                nextUrls[p.id] = url;
              } else if (!cancelled && (!res.response?.ok || ('error' in res && res.error !== undefined))) {
                nextErrors[p.id] = await formatPreviewErrorMessage(
                  res.response?.status,
                  'error' in res ? res.error : undefined,
                  p.style_role,
                );
              }
            } catch (err) {
              if (!cancelled) {
                nextErrors[p.id] = await formatPreviewErrorMessage(undefined, err, p.style_role);
              }
            }
            return;
          }

          if (p.placement_type === 'image_frame') {
            try {
              const listRes = await listRenditions({
                path: { asset_id: p.placed_asset_id },
                throwOnError: false,
              });
              const renditions = listRes.data ?? [];
              const preferred =
                renditions.find((r) => r.rendition_type === 'preview') ??
                renditions.find((r) => r.rendition_type === 'thumb') ??
                renditions[0];
              if (!preferred) return;

              const blobRes = await readRenditionContent({
                path: { asset_id: p.placed_asset_id, rendition_id: preferred.id },
                parseAs: 'blob',
                throwOnError: false,
              });
              if (
                !cancelled &&
                blobRes.response?.ok &&
                blobRes.data instanceof Blob &&
                blobRes.data.size > 0
              ) {
                const url = URL.createObjectURL(blobRes.data);
                createdUrls.push(url);
                nextUrls[p.id] = url;
              }
            } catch {
              // Fallback to image placeholder
            }
          }
        }),
      );

      if (cancelled) {
        for (const url of createdUrls) URL.revokeObjectURL(url);
        return;
      }

      // Revoke previous object URLs
      for (const oldUrl of objectUrlsRef.current) {
        URL.revokeObjectURL(oldUrl);
      }
      objectUrlsRef.current = createdUrls;
      setPreviewUrls(nextUrls);
      setPreviewErrors(nextErrors);
    })();

    return () => {
      cancelled = true;
    };
  }, [enabled, placementsKey]);

  // Cleanup all object URLs on unmount
  useEffect(() => {
    return () => {
      for (const url of objectUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      objectUrlsRef.current = [];
    };
  }, []);

  const { oversetPlacementIds, overflowSummaries } = useMemo(() => {
    const overset = new Set<number>();
    const summaries: FitOverflowSummary[] = [];

    for (const [rawAssetId, fit] of Object.entries(fitByAssetId)) {
      const assetId = Number(rawAssetId);
      for (const fieldFit of fit.fields ?? []) {
        const isOverset =
          fieldFit.status === 'overset' ||
          (fieldFit.delta_lines != null && fieldFit.delta_lines > 0) ||
          fieldFit.overflow_chars > 0;

        // Resolve last box in chain if chained, else last placement_id
        let lastPlacementId = fieldFit.placement_ids[fieldFit.placement_ids.length - 1];
        if (lastPlacementId != null) {
          const matchingChain = chains.find((c) => c.some((id) => fieldFit.placement_ids.includes(id)));
          if (matchingChain && matchingChain.length > 0) {
            lastPlacementId = matchingChain[matchingChain.length - 1];
          }
        }

        if (isOverset && lastPlacementId != null) {
          overset.add(lastPlacementId);
          summaries.push({
            assetId,
            field: fieldFit.field,
            lastPlacementId,
            deltaLines: fieldFit.delta_lines,
            overflowChars: fieldFit.overflow_chars,
            status: fieldFit.status,
          });
        }
      }
    }

    return { oversetPlacementIds: overset, overflowSummaries: summaries };
  }, [chains, fitByAssetId]);

  return {
    previewUrls,
    previewErrors,
    fitByAssetId,
    oversetPlacementIds,
    overflowSummaries,
    refreshAsset,
  };
}
