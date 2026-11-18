import { type ColorSchemeName, tokens } from '@/shared/ui/theme/tokens';

export const DEFAULT_SECTION_COLOR = '#3B82F6';
export const DEFAULT_TRACK_CHANGES_COLOR = '#2563EB';
export const DEFAULT_WORKFLOW_STATE_COLOR = '#64748B';

/** Deterministic 12-color author palette for F14 article `tracked_changes` (`(user_id - 1) mod 12`). */
export const TRACK_CHANGES_AUTHOR_PALETTE = [
  '#2563EB',
  '#DC2626',
  '#16A34A',
  '#9333EA',
  '#EA580C',
  '#0891B2',
  '#CA8A04',
  '#DB2777',
  '#4F46E5',
  '#65A30D',
  '#0D9488',
  '#7C3AED',
] as const;

/** Maps a numeric `user_id` to its deterministic F14 author color. */
export function getAuthorTrackChangesColor(userId: number): string {
  const index = (((userId - 1) % 12) + 12) % 12;
  return TRACK_CHANGES_AUTHOR_PALETTE[index];
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean.slice(0, 6);

  if (!/^[0-9A-Fa-f]{6}$/.test(full)) {
    return [0, 0, 0];
  }

  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Computes WCAG 2.2 contrast ratio between two `#RRGGBB` colors. */
export function wcagContrast(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Mixes a user-supplied hex color safely into the active surface token. */
export function tint(hex: string, scheme: ColorSchemeName): string {
  const mixRatio = scheme === 'dark' ? '22%' : '14%';
  return `color-mix(in oklab, ${hex} ${mixRatio}, var(--mp-surface))`;
}

/** Picks dark ink or white depending on whichever yields higher WCAG contrast on `hex`. */
export function readableOn(hex: string): string {
  const darkInk = tokens.light['paper-ink'];
  const lightInk = '#FFFFFF';
  return wcagContrast(hex, darkInk) >= wcagContrast(hex, lightInk) ? darkInk : lightInk;
}

/** Returns a border rule when a user-supplied color falls below 3:1 contrast against surface. */
export function ensureVisible(hex: string, scheme: ColorSchemeName): string | undefined {
  const surface = tokens[scheme].surface;
  return wcagContrast(hex, surface) < 3 ? '1px solid var(--mp-border-strong)' : undefined;
}
