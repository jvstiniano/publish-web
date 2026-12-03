import type { CSSProperties } from 'react';
import type { ArticleField } from '@/features/redaccion/constants';
import type { CatalogRead, ColorRead, FontRead, PlacementRead, StyleRead } from '@/shared/api/generated';

const FIELD_ROLE_CANDIDATES: Record<ArticleField, readonly string[]> = {
  kicker: ['kicker', 'eyebrow', 'volanta', 'antetitulo'],
  headline: ['headline', 'title', 'titular'],
  standfirst: ['standfirst', 'deck', 'lead', 'bajada', 'subhead'],
  byline: ['byline', 'author', 'firma'],
  body: ['body', 'body_text', 'text', 'cuerpo'],
  highlights: ['highlights', 'pull_quote', 'quote', 'destacado'],
  captions: ['captions', 'caption', 'epigrafe', 'pie_de_foto'],
};

const DEFAULT_FIELD_STYLES: Record<ArticleField, CSSProperties> = {
  kicker: { fontSize: '0.85rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' },
  headline: { fontSize: '1.5rem', fontWeight: 700, lineHeight: 1.25 },
  standfirst: { fontSize: '1.05rem', fontWeight: 500, lineHeight: 1.45 },
  byline: { fontSize: '0.9rem', fontWeight: 600, lineHeight: 1.4 },
  body: { fontSize: '0.95rem', lineHeight: 1.65 },
  highlights: { fontSize: '1.05rem', fontWeight: 600, lineHeight: 1.45 },
  captions: { fontSize: '0.85rem', lineHeight: 1.45 },
};

export interface ResolvedFieldTypography {
  style: StyleRead | null;
  font: FontRead | null;
  styleLabel: string | null;
  cssStyle: CSSProperties;
  isApproximate: boolean;
}

/** Converts CMYK percentages (0..100) to an approximate sRGB CSS color string. */
export function cmykToCssRgb(color: Pick<ColorRead, 'c' | 'm' | 'y' | 'k'>): string {
  const c = Math.max(0, Math.min(100, color.c)) / 100;
  const m = Math.max(0, Math.min(100, color.m)) / 100;
  const y = Math.max(0, Math.min(100, color.y)) / 100;
  const k = Math.max(0, Math.min(100, color.k)) / 100;
  const r = Math.round(255 * (1 - c) * (1 - k));
  const g = Math.round(255 * (1 - m) * (1 - k));
  const b = Math.round(255 * (1 - y) * (1 - k));
  return `rgb(${r}, ${g}, ${b})`;
}

/** Stable CSS font-family name for a brand catalog font loaded via FontFace. */
export function getCatalogFontCssFamily(font: Pick<FontRead, 'id' | 'family' | 'face'>): string {
  return `mp-brand-font-${font.id}`;
}

function inferFontWeightAndStyle(face: string): { fontWeight?: number; fontStyle?: CSSProperties['fontStyle'] } {
  const lower = face.toLowerCase();
  const fontStyle: CSSProperties['fontStyle'] =
    lower.includes('italic') || lower.includes('oblique') ? 'italic' : 'normal';
  let fontWeight: number | undefined;
  if (lower.includes('black') || lower.includes('heavy')) fontWeight = 900;
  else if (lower.includes('extrabold') || lower.includes('ultrabold')) fontWeight = 800;
  else if (lower.includes('bold')) fontWeight = 700;
  else if (lower.includes('semibold') || lower.includes('demibold')) fontWeight = 600;
  else if (lower.includes('medium')) fontWeight = 500;
  else if (lower.includes('light')) fontWeight = 300;
  else if (lower.includes('thin')) fontWeight = 100;
  else if (lower.includes('regular') || lower.includes('book') || lower.includes('roman')) fontWeight = 400;
  return { fontWeight, fontStyle };
}

function mapAlignment(alignment: string): CSSProperties['textAlign'] | undefined {
  switch (alignment.toLowerCase()) {
    case 'left':
      return 'left';
    case 'right':
      return 'right';
    case 'center':
    case 'centered':
      return 'center';
    case 'justify':
    case 'justified':
    case 'justify_left':
    case 'justify_all':
      return 'justify';
    default:
      return undefined;
  }
}

function mapCapitalization(capitalization: string): CSSProperties['textTransform'] | undefined {
  switch (capitalization.toLowerCase()) {
    case 'all_caps':
    case 'uppercase':
      return 'uppercase';
    case 'lowercase':
      return 'lowercase';
    case 'title':
    case 'capitalize':
      return 'capitalize';
    case 'normal':
    case 'none':
      return 'none';
    default:
      return undefined;
  }
}

function findMatchingCatalogStyle(
  styles: StyleRead[],
  role: string,
  variant: string | null | undefined,
): StyleRead | null {
  const normalizedRole = role.toLowerCase();
  const byRole = styles.filter((s) => s.role.toLowerCase() === normalizedRole);
  if (byRole.length === 0) {
    return null;
  }
  if (variant) {
    const exact = byRole.find((s) => s.variant.toLowerCase() === variant.toLowerCase());
    if (exact) {
      return exact;
    }
  }
  return byRole.find((s) => s.variant.toLowerCase() === 'default') ?? byRole[0] ?? null;
}

/**
 * Resolves the brand paragraph style for a given article field (§4.8):
 * 1. If the article is placed on a page, prefer the placement's `(style_role, style_variant)`.
 * 2. Otherwise fall back to the default catalog style matching the field's editorial role.
 */
export function resolveStyleForField(
  field: ArticleField,
  catalog: CatalogRead | null | undefined,
  placements: PlacementRead[],
): StyleRead | null {
  if (!catalog || catalog.paragraph_styles.length === 0) {
    return null;
  }

  // 1. Placement-driven style (for placed articles)
  const matchingPlacement =
    placements.find((p) => p.article_field === field && p.style_role) ??
    (field === 'body' ? placements.find((p) => !p.article_field && p.style_role) : undefined);

  if (matchingPlacement?.style_role) {
    const matched = findMatchingCatalogStyle(
      catalog.paragraph_styles,
      matchingPlacement.style_role,
      matchingPlacement.style_variant,
    );
    if (matched) {
      return matched;
    }
  }

  // 2. Unplaced fallback: default style for the field's role
  for (const candidateRole of FIELD_ROLE_CANDIDATES[field]) {
    const matched = findMatchingCatalogStyle(catalog.paragraph_styles, candidateRole, 'default');
    if (matched) {
      return matched;
    }
  }

  return null;
}

export function buildFieldTypography(
  field: ArticleField,
  catalog: CatalogRead | null | undefined,
  placements: PlacementRead[],
  loadedFontFamilies: ReadonlyMap<number, string>,
  fallbackFontIds: ReadonlySet<number>,
): ResolvedFieldTypography {
  const style = resolveStyleForField(field, catalog, placements);
  if (!style || !catalog) {
    return {
      style: null,
      font: null,
      styleLabel: null,
      cssStyle: DEFAULT_FIELD_STYLES[field],
      isApproximate: false,
    };
  }

  const font = catalog.fonts.find((f) => f.id === style.font_id) ?? null;
  const color = style.color_id ? catalog.colors.find((c) => c.id === style.color_id) ?? null : null;
  const loadedFamily = font ? loadedFontFamilies.get(font.id) : undefined;
  const isApproximate = Boolean(font && (!loadedFamily || fallbackFontIds.has(font.id)));

  const fallbackStack =
    field === 'headline' || field === 'standfirst' || field === 'body'
      ? 'var(--mp-font-editorial), Georgia, serif'
      : 'var(--mp-font-ui), sans-serif';

  const { fontWeight, fontStyle } = font ? inferFontWeightAndStyle(font.face) : {};
  const sizePx = Math.max(11, Math.round((style.size_pt * 96) / 72));
  const lineHeight =
    style.leading_pt && style.size_pt > 0
      ? Number((style.leading_pt / style.size_pt).toFixed(2))
      : DEFAULT_FIELD_STYLES[field].lineHeight;

  const cssStyle: CSSProperties = {
    fontFamily: loadedFamily ? `"${loadedFamily}", ${fallbackStack}` : fallbackStack,
    fontSize: `${sizePx}px`,
    lineHeight,
    letterSpacing: style.tracking !== 0 ? `${(style.tracking / 1000).toFixed(3)}em` : undefined,
    textAlign: mapAlignment(style.alignment),
    textTransform: mapCapitalization(style.capitalization),
    fontWeight,
    fontStyle,
    color: color ? cmykToCssRgb(color) : undefined,
  };

  const styleLabel = style.source_name || `${style.role}${style.variant && style.variant !== 'default' ? ` · ${style.variant}` : ''}`;

  return {
    style,
    font,
    styleLabel,
    cssStyle,
    isApproximate,
  };
}
