import { useCallback, useMemo } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FitFrame, FitJumpChain, PlacementRead } from '@/shared/api/generated';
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
  jumps: FitJumpChain[];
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
  const jumps = useMemo(() => fitQuery.data?.jumps ?? [], [fitQuery.data?.jumps]);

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

  const combinePlacements = useCallback(
    (results: Array<{ data?: PlacementRead[]; isPending: boolean }>) => {
      const list: PlacementRead[] = [];
      if (assetId) {
        for (const query of results) {
          if (query.data) {
            for (const placement of query.data) {
              if (placement.placed_asset_id === assetId) {
                list.push(placement);
              }
            }
          }
        }
      }
      return {
        placements: list,
        isPlacementsPending: results.some((query) => query.isPending),
      };
    },
    [assetId],
  );

  const { placements, isPlacementsPending } = useQueries({
    queries: pages.map((page) => ({
      ...listPlacementsOptions({ path: { page_id: page.issuePageId } }),
      enabled: Boolean(enabled && assetId && page.issuePageId > 0),
    })),
    combine: combinePlacements,
  });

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

  const isLoading = fitQuery.isPending || isPlacementsPending;

  return useMemo(
    () => ({
      frames,
      jumps,
      placements,
      pages,
      isLoading,
      reloadPlacements,
    }),
    [frames, jumps, placements, pages, isLoading, reloadPlacements],
  );
}
