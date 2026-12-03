import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ARTICLE_FIELDS, type ArticleField } from '@/features/redaccion/constants';
import {
  buildFieldTypography,
  getCatalogFontCssFamily,
  type ResolvedFieldTypography,
} from '@/features/redaccion/utils/typography';
import { readWebFontUrl, type FontRead, type PlacementRead } from '@/shared/api/generated';
import { readCatalogOptions } from '@/shared/api/generated/@tanstack/react-query.gen';

type CachedFontEntry =
  | { status: 'loaded'; familyName: string; expiresAtMs: number }
  | { status: 'fallback' };

const webFontSessionCache = new Map<number, CachedFontEntry>();

/** Clears the in-memory web-font session cache (for unit tests). */
export function resetWebFontCacheForTests(): void {
  webFontSessionCache.clear();
}

function canAttemptWebFont(font: FontRead): boolean {
  if (font.license_web !== 'allowed') {
    return false;
  }
  if (font.file_format.toLowerCase() === 'type1') {
    return false;
  }
  if (font.file_size_bytes === null || font.file_size_bytes <= 0) {
    return false;
  }
  return true;
}

async function loadFontFaceIntoDocument(font: FontRead, url: string): Promise<string> {
  const familyName = getCatalogFontCssFamily(font);
  if (typeof FontFace !== 'undefined' && typeof document !== 'undefined' && 'fonts' in document) {
    const face = new FontFace(familyName, `url("${url}")`);
    const loaded = await face.load();
    document.fonts.add(loaded);
  }
  return familyName;
}

export interface UseBrandTypographyResult {
  isLoading: boolean;
  fieldTypography: Record<ArticleField, ResolvedFieldTypography>;
  hasApproximateTypography: boolean;
}

/**
 * Loads `GET /brands/{brand_id}/typography` (cached per session) and resolves web fonts via
 * `GET /fonts/{font_id}/web-url` for fonts with `license_web === 'allowed'` (§4.8).
 * Any font without web license, Type 1, or returning 403/404/422 gracefully falls back to the
 * design-system stack and marks `hasApproximateTypography = true`.
 */
export function useBrandTypography(
  brandId: number | null | undefined,
  placements: PlacementRead[],
): UseBrandTypographyResult {
  const catalogQuery = useQuery({
    ...readCatalogOptions({ path: { brand_id: brandId ?? 0 } }),
    enabled: Boolean(brandId && brandId > 0),
    staleTime: Infinity,
    gcTime: Infinity,
  });

  const catalog = catalogQuery.data ?? null;
  const [fontRevision, setFontRevision] = useState(0);

  // Determine the unique fonts referenced by the resolved styles for this article
  const referencedFonts = useMemo<FontRead[]>(() => {
    if (!catalog) return [];
    const seen = new Set<number>();
    const result: FontRead[] = [];
    for (const field of ARTICLE_FIELDS) {
      const resolved = buildFieldTypography(field, catalog, placements, new Map(), new Set());
      if (resolved.font && !seen.has(resolved.font.id)) {
        seen.add(resolved.font.id);
        result.push(resolved.font);
      }
    }
    return result;
  }, [catalog, placements]);

  useEffect(() => {
    if (referencedFonts.length === 0) {
      return undefined;
    }

    let cancelled = false;

    const loadMissingFonts = async () => {
      let changed = false;
      const now = Date.now();

      await Promise.all(
        referencedFonts.map(async (font) => {
          const cached = webFontSessionCache.get(font.id);
          if (cached) {
            if (cached.status === 'fallback' || cached.expiresAtMs > now + 30_000) {
              return;
            }
          }

          if (!canAttemptWebFont(font)) {
            webFontSessionCache.set(font.id, { status: 'fallback' });
            changed = true;
            return;
          }

          try {
            const response = await readWebFontUrl({ path: { font_id: font.id } });
            if (cancelled) return;
            if (!response.data?.url) {
              webFontSessionCache.set(font.id, { status: 'fallback' });
              changed = true;
              return;
            }
            const familyName = await loadFontFaceIntoDocument(font, response.data.url);
            if (cancelled) return;
            const parsedExpiry = Date.parse(response.data.expires_at);
            const expiresAtMs = Number.isNaN(parsedExpiry) ? now + 3_600_000 : parsedExpiry;
            webFontSessionCache.set(font.id, {
              status: 'loaded',
              familyName,
              expiresAtMs,
            });
            changed = true;
          } catch {
            if (cancelled) return;
            webFontSessionCache.set(font.id, { status: 'fallback' });
            changed = true;
          }
        }),
      );

      if (!cancelled && changed) {
        setFontRevision((v) => v + 1);
      }
    };

    void loadMissingFonts();
    return () => {
      cancelled = true;
    };
  }, [referencedFonts]);

  const { fieldTypography, hasApproximateTypography } = useMemo(() => {
    // Depend on fontRevision so map recalculates as fonts finish loading
    void fontRevision;
    const loadedFontFamilies = new Map<number, string>();
    const fallbackFontIds = new Set<number>();

    for (const font of referencedFonts) {
      const entry = webFontSessionCache.get(font.id);
      if (entry?.status === 'loaded') {
        loadedFontFamilies.set(font.id, entry.familyName);
      } else if (entry?.status === 'fallback' || !canAttemptWebFont(font)) {
        fallbackFontIds.add(font.id);
      }
    }

    const map = {} as Record<ArticleField, ResolvedFieldTypography>;
    let approximate = false;
    for (const field of ARTICLE_FIELDS) {
      const resolved = buildFieldTypography(
        field,
        catalog,
        placements,
        loadedFontFamilies,
        fallbackFontIds,
      );
      map[field] = resolved;
      if (resolved.isApproximate) {
        approximate = true;
      }
    }

    return {
      fieldTypography: map,
      hasApproximateTypography: approximate,
    };
  }, [catalog, fontRevision, placements, referencedFonts]);

  return {
    isLoading: catalogQuery.isPending,
    fieldTypography,
    hasApproximateTypography,
  };
}
