export {
  PARAGRAPH_STYLE_ROLES,
  type ParagraphStyleRole,
} from '@/shared/utils/typographyRoles';

export const FONT_FORMATS = ['otf', 'ttf', 'ttc', 'type1'] as const;
export type FontFormat = (typeof FONT_FORMATS)[number];

export const LICENSE_VALUES = ['unknown', 'allowed', 'denied'] as const;
export type LicenseValue = (typeof LICENSE_VALUES)[number];

export const ALIGNMENTS = ['left', 'center', 'right', 'justify', 'justify_all'] as const;
export type StyleAlignment = (typeof ALIGNMENTS)[number];

export const CAPITALIZATIONS = ['normal', 'all_caps', 'small_caps'] as const;
export type StyleCapitalization = (typeof CAPITALIZATIONS)[number];

/** Converts CMYK percentages (0–100) into an approximate sRGB CSS color string for swatches. */
export function cmykToCssRgb(c: number, m: number, y: number, k: number): string {
  const cNorm = Math.min(1, Math.max(0, c / 100));
  const mNorm = Math.min(1, Math.max(0, m / 100));
  const yNorm = Math.min(1, Math.max(0, y / 100));
  const kNorm = Math.min(1, Math.max(0, k / 100));
  const r = Math.round(255 * (1 - cNorm) * (1 - kNorm));
  const g = Math.round(255 * (1 - mNorm) * (1 - kNorm));
  const b = Math.round(255 * (1 - yNorm) * (1 - kNorm));
  return `rgb(${r}, ${g}, ${b})`;
}

/** Formats byte sizes cleanly for font file indicators. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
