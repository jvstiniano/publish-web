import type { ColorRead, FolioConfig, FolioSlots } from '@/shared/api/generated';
import { cmykToCssRgb } from '@/shared/utils/cmyk';

export type FolioToken = NonNullable<FolioSlots['left']>[number];

export type FolioPreviewSlotItem =
  | { kind: 'text'; text: string }
  | { kind: 'section_band'; widthMm: number; color: string };

export interface FolioPreviewResult {
  text: string;
  parity: 'even' | 'odd';
  enabled: boolean;
  left: FolioPreviewSlotItem[];
  center: FolioPreviewSlotItem[];
  right: FolioPreviewSlotItem[];
  ruleBelow: { weightPt: number; colorCss: string | null } | null;
}

export interface FormatFolioPreviewOptions {
  folioConfig?: FolioConfig | Record<string, unknown> | null;
  sectionName?: string | null;
  sectionColor?: string | null;
  issueName?: string | null;
  brandColors?: ColorRead[];
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseSlotTokens(raw: unknown): FolioToken[] {
  if (!Array.isArray(raw)) return [];
  const items: FolioToken[] = [];
  for (const entry of raw) {
    if (!isObjectRecord(entry) || typeof entry.type !== 'string') continue;
    switch (entry.type) {
      case 'page_number':
        items.push({ type: 'page_number' });
        break;
      case 'brand_name':
      case 'section_name':
      case 'issue_name':
        items.push({ type: entry.type });
        break;
      case 'static_text':
        if (typeof entry.value === 'string' && entry.value.length > 0) {
          items.push({ type: 'static_text', value: entry.value });
        }
        break;
      case 'section_color_band':
        items.push({
          type: 'section_color_band',
          width_mm: typeof entry.width_mm === 'number' && entry.width_mm > 0 ? entry.width_mm : 8,
        });
        break;
      case 'date':
        items.push({
          type: 'date',
          pattern:
            typeof entry.pattern === 'string' && entry.pattern.length > 0
              ? entry.pattern
              : "EEEE, d 'de' MMMM 'de' yyyy",
          locale: typeof entry.locale === 'string' && entry.locale.length > 0 ? entry.locale : 'es',
        });
        break;
      default:
        break;
    }
  }
  return items;
}

function parseSlots(raw: unknown): FolioSlots {
  if (!isObjectRecord(raw)) {
    return { left: [], center: [], right: [] };
  }
  return {
    left: parseSlotTokens(raw.left),
    center: parseSlotTokens(raw.center),
    right: parseSlotTokens(raw.right),
  };
}

/** Parses an arbitrary `BrandRead.folio_config` record into a typed `FolioConfig` when present. */
export function parseFolioConfig(raw: unknown): FolioConfig | null {
  if (!isObjectRecord(raw) || !isObjectRecord(raw.odd)) {
    return null;
  }
  const ruleRaw = isObjectRecord(raw.rule_below) ? raw.rule_below : null;
  const ruleBelow =
    ruleRaw && typeof ruleRaw.weight_pt === 'number' && ruleRaw.weight_pt > 0
      ? {
          weight_pt: ruleRaw.weight_pt,
          color_id: typeof ruleRaw.color_id === 'number' ? ruleRaw.color_id : null,
        }
      : null;

  const evenRaw = raw.even;
  const even: FolioConfig['even'] =
    evenRaw === 'mirror' || evenRaw == null
      ? 'mirror'
      : isObjectRecord(evenRaw)
        ? parseSlots(evenRaw)
        : 'mirror';

  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
    height_mm: typeof raw.height_mm === 'number' && raw.height_mm > 0 ? raw.height_mm : 14,
    paragraph_style_role:
      typeof raw.paragraph_style_role === 'string'
        ? (raw.paragraph_style_role as FolioConfig['paragraph_style_role'])
        : 'folio',
    rule_below: ruleBelow,
    odd: parseSlots(raw.odd),
    even,
  };
}

function formatDateInLocale(
  issueDateIso: string | null | undefined,
  locale = 'es',
  pattern = "EEEE, d 'de' MMMM 'de' yyyy",
): string {
  if (!issueDateIso) return '';
  const parsed = new Date(`${issueDateIso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return '';
  let formatted: string;
  try {
    formatted = new Intl.DateTimeFormat(locale || 'es', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(parsed);
  } catch {
    formatted = new Intl.DateTimeFormat('es', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(parsed);
  }
  const capitalized = formatted.charAt(0).toUpperCase() + formatted.slice(1);
  if (pattern.includes("'del'")) {
    return capitalized.replace(/ de (\d{4})$/, ' del $1');
  }
  return capitalized;
}

function evaluateSlotTokens(
  tokens: FolioToken[] | undefined,
  context: {
    pageNumber: string;
    issueDateIso: string | null | undefined;
    brandName: string | null | undefined;
    sectionName: string | null | undefined;
    sectionColor: string | null | undefined;
    issueName: string | null | undefined;
  },
): FolioPreviewSlotItem[] {
  const result: FolioPreviewSlotItem[] = [];
  for (const token of tokens ?? []) {
    switch (token.type) {
      case 'page_number':
        if (context.pageNumber.trim()) {
          result.push({ kind: 'text', text: context.pageNumber });
        }
        break;
      case 'brand_name':
        if (context.brandName?.trim()) {
          result.push({ kind: 'text', text: context.brandName.trim() });
        }
        break;
      case 'section_name':
        if (context.sectionName?.trim()) {
          result.push({ kind: 'text', text: context.sectionName.trim() });
        }
        break;
      case 'issue_name':
        if (context.issueName?.trim()) {
          result.push({ kind: 'text', text: context.issueName.trim() });
        }
        break;
      case 'static_text':
        if (token.value.trim()) {
          result.push({ kind: 'text', text: token.value });
        }
        break;
      case 'date': {
        const text = formatDateInLocale(context.issueDateIso, token.locale, token.pattern);
        if (text) {
          result.push({ kind: 'text', text });
        }
        break;
      }
      case 'section_color_band':
        result.push({
          kind: 'section_band',
          widthMm: token.width_mm > 0 ? token.width_mm : 8,
          color: context.sectionColor?.trim() || 'var(--mp-brand-accent)',
        });
        break;
      default:
        break;
    }
  }
  return result;
}

function joinSlotText(items: FolioPreviewSlotItem[]): string {
  return items
    .filter((item): item is { kind: 'text'; text: string } => item.kind === 'text')
    .map((item) => item.text)
    .join(' · ');
}

/**
 * Formats the folio preview for canvas & admin preview.
 * - Without `options.folioConfig`: preserves legacy MQ-D3 parity output (`12 | Fecha | Marca`).
 * - With `options.folioConfig`: resolves `left`, `center`, `right`, `even: "mirror"`, `section_color_band`, and `rule_below`.
 */
export function formatFolioPreview(
  pageNumber: string,
  pageOrder: number,
  issueDateIso: string | null | undefined,
  brandName: string | null | undefined,
  options?: FormatFolioPreviewOptions,
): FolioPreviewResult {
  const parity: 'even' | 'odd' = pageOrder % 2 === 0 ? 'even' : 'odd';
  const parsedConfig = parseFolioConfig(options?.folioConfig);

  if (!parsedConfig) {
    const formattedDate = formatDateInLocale(issueDateIso, 'es-ES');
    const parts = [pageNumber, formattedDate, brandName ?? ''].filter((p) => p.trim().length > 0);
    if (parity === 'odd') {
      parts.reverse();
    }
    const text = parts.join(' | ');
    const fallbackItem: FolioPreviewSlotItem[] = text ? [{ kind: 'text', text }] : [];
    return {
      text,
      parity,
      enabled: true,
      left: parity === 'even' ? fallbackItem : [],
      center: [],
      right: parity === 'odd' ? fallbackItem : [],
      ruleBelow: null,
    };
  }

  const enabled = parsedConfig.enabled !== false;
  const activeSlots: FolioSlots =
    parity === 'odd'
      ? parsedConfig.odd
      : parsedConfig.even === 'mirror' || !parsedConfig.even
        ? {
            left: [...(parsedConfig.odd.right ?? [])].reverse(),
            center: [...(parsedConfig.odd.center ?? [])],
            right: [...(parsedConfig.odd.left ?? [])].reverse(),
          }
        : parsedConfig.even;

  const evalCtx = {
    pageNumber,
    issueDateIso,
    brandName,
    sectionName: options?.sectionName,
    sectionColor: options?.sectionColor,
    issueName: options?.issueName,
  };

  const left = evaluateSlotTokens(activeSlots.left, evalCtx);
  const center = evaluateSlotTokens(activeSlots.center, evalCtx);
  const right = evaluateSlotTokens(activeSlots.right, evalCtx);

  let ruleBelow: FolioPreviewResult['ruleBelow'] = null;
  if (parsedConfig.rule_below && parsedConfig.rule_below.weight_pt > 0) {
    const color =
      parsedConfig.rule_below.color_id != null
        ? (options?.brandColors ?? []).find((c) => c.id === parsedConfig.rule_below?.color_id)
        : undefined;
    ruleBelow = {
      weightPt: parsedConfig.rule_below.weight_pt,
      colorCss: color ? cmykToCssRgb(color.c, color.m, color.y, color.k) : null,
    };
  }

  const slotStrings = [joinSlotText(left), joinSlotText(center), joinSlotText(right)].filter(
    (s) => s.length > 0,
  );

  return {
    text: slotStrings.join(' · '),
    parity,
    enabled,
    left,
    center,
    right,
    ruleBelow,
  };
}
