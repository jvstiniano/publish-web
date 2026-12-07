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

export { cmykToCssRgb } from '@/shared/utils/cmyk';

/** Formats byte sizes cleanly for font file indicators. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
