import { useCallback, useMemo } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FitFrame, PlacementRead } from '@/shared/api/generated';
import {
  listPlacementsOptions,
  listPlacementsQueryKey,
  readAssetFitOptions,
  readAssetFitQueryKey,
} from '@/shared/api/generated/@tanstack/react-query.gen';

export interface ArticlePlacedPage {
  issuePageId: number;
  pageNumber: string;
}

export interface UseArticlePlacementsResult {
  frames: FitFrame[];
  placements: PlacementRead[];
  pages: ArticlePlacedPage[];
  isLoading: boolean;
  reloadPlacements: () => Promise<void>;
}

/**
 * Discovers the pages and placements where an article is placed using `GET /assets/{id}/fit`
 * and `GET /issue-pages/{page_id}/placements` (§4.6, §4.8).
 */
export function useArticlePlacements(
  assetId: number | null | undefined,
  enabled: boolean,
): UseArticlePlacementsResult {
  const queryClient = useQueryClient();

  const fitQuery = useQuery({
    ...readAssetFitOptions({ path: { asset_id: assetId ?? 0 } }),
    enabled: Boolean(enabled && assetId && assetId > 0),
  });

  const frames = useMemo(() => fitQuery.data?.frames ?? [], [fitQuery.data?.frames]);

  const pages = useMemo<ArticlePlacedPage[]>(() => {
    const seen = new Map<number, ArticlePlacedPage>();
    for (const frame of frames) {
      if (!seen.has(frame.issue_page_id)) {
        seen.set(frame.issue_page_id, {
          issuePageId: frame.issue_page_id,
          pageNumber: frame.page_number,
        });
      }
    }
    return Array.from(seen.values());
  }, [frames]);

  const placementQueries = useQueries({
    queries: pages.map((page) => ({
      ...listPlacementsOptions({ path: { page_id: page.issuePageId } }),
      enabled: Boolean(enabled && assetId && page.issuePageId > 0),
    })),
  });

  const placements = useMemo<PlacementRead[]>(() => {
    if (!assetId) return [];
    const list: PlacementRead[] = [];
    for (const query of placementQueries) {
      if (query.data) {
        for (const placement of query.data) {
          if (placement.placed_asset_id === assetId) {
            list.push(placement);
          }
        }
      }
    }
    return list;
  }, [assetId, placementQueries]);

  const reloadPlacements = useCallback(async () => {
    if (!assetId) return;
    await queryClient.invalidateQueries({
      queryKey: readAssetFitQueryKey({ path: { asset_id: assetId } }),
    });
    await Promise.all(
      pages.map((page) =>
        queryClient.invalidateQueries({
          queryKey: listPlacementsQueryKey({ path: { page_id: page.issuePageId } }),
        }),
      ),
    );
  }, [assetId, pages, queryClient]);

  const isLoading =
    fitQuery.isPending || placementQueries.some((query) => query.isPending);

  return {
    frames,
    placements,
    pages,
    isLoading,
    reloadPlacements,
  };
}
