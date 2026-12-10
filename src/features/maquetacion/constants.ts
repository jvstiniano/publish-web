/** Constants and route helpers for the Maquetación (InDesign-role) workspace. */

export const MAQUETACION_RESERVATION_RENEW_MS = 10 * 60 * 1000; // 10 min (30 min server TTL)
export const MAQUETACION_DRAFT_DEBOUNCE_MS = 1000; // 1 s debounce (§4.3)
export const MAQUETACION_PRINT_POLL_MS = 5000; // 5 s polling while pending (§4.7)
export const MAQUETACION_DRAFT_MAX_BYTES = 1024 * 1024; // 1 MiB

/** CSS reference pixel density: 96 px per 25.4 mm (~3.7795 px/mm). */
export const PX_PER_MM = 96 / 25.4;

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4;
export const ZOOM_STEP = 0.15;

export type MaquetacionTool =
  | 'select'
  | 'direct_select'
  | 'text'
  | 'rule'
  | 'box'
  | 'folio'
  | 'exclusion'
  | 'note';

export type MaquetacionPanelTab =
  | 'inspector'
  | 'templates'
  | 'content'
  | 'links'
  | 'preflight'
  | 'output'
  | 'notes';

export function buildMaquetacionPath(
  pageId: number,
  issueId?: number | null,
  brandId?: number | null,
): string {
  const params = new URLSearchParams();
  if (typeof issueId === 'number' && Number.isFinite(issueId) && issueId > 0) {
    params.set('issueId', String(issueId));
  }
  if (typeof brandId === 'number' && Number.isFinite(brandId) && brandId > 0) {
    params.set('brandId', String(brandId));
  }
  const qs = params.toString();
  return qs ? `/maquetacion/paginas/${pageId}?${qs}` : `/maquetacion/paginas/${pageId}`;
}

export function clampZoom(zoom: number): number {
  return Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom)) * 100) / 100;
}

export const ARTICLE_FIELD_LABELS: Record<string, string> = {
  kicker: 'Volanta',
  headline: 'Título',
  standfirst: 'Bajada',
  byline: 'Firma',
  body: 'Cuerpo',
  captions: 'Epígrafes',
  highlights: 'Destacados',
  image_caption: 'Epígrafe',
  image_credit: 'Crédito',
  jump_line: 'Cintillo de salto',
};

export const ELEMENT_LABEL_LABELS: Record<string, string> = {
  ...ARTICLE_FIELD_LABELS,
  image: 'Foto',
};

export const ARTICLE_FIELD_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'kicker', label: 'Volanta' },
  { value: 'headline', label: 'Título' },
  { value: 'standfirst', label: 'Bajada' },
  { value: 'byline', label: 'Firma' },
  { value: 'body', label: 'Cuerpo' },
  { value: 'captions', label: 'Epígrafes' },
  { value: 'highlights', label: 'Destacados' },
];

export const ELEMENT_LABEL_OPTIONS: Array<{ value: string; label: string }> = [
  ...ARTICLE_FIELD_OPTIONS,
  { value: 'image', label: 'Foto' },
];

export function getBoxElementLabel(
  frame: { properties?: Record<string, unknown> } | null | undefined,
): string | null {
  const raw = frame?.properties?.element_label;
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : null;
}

export function resolveDefaultStyleRole(
  articleField?: string | null,
  availableRoles?: string[],
): string {
  const normalized = articleField?.trim().toLowerCase();
  const hasRole = (role: string) => Boolean(availableRoles?.includes(role));
  switch (normalized) {
    case 'highlights':
    case 'destacado':
    case 'destacados':
      return 'pull_quote';
    case 'title':
    case 'headline':
    case 'titular':
    case 'titulo':
    case 'título':
      return 'headline';
    case 'bajada':
    case 'standfirst':
      return hasRole('standfirst') ? 'standfirst' : 'subhead';
    case 'kicker':
    case 'volanta':
      return hasRole('kicker') ? 'kicker' : 'subhead';
    case 'subtitle':
    case 'subhead':
      return 'subhead';
    case 'byline':
    case 'firma':
      return 'byline';
    case 'caption':
    case 'captions':
    case 'epigrafe':
    case 'epígrafe':
    case 'epigrafes':
    case 'epígrafes':
      return 'caption';
    default:
      return 'body';
  }
}

export function resolveDefaultStyleVariant(
  styles: Array<{ role: string; variant: string }> | undefined,
  role?: string | null,
): string | undefined {
  if (!styles || !role) return undefined;
  const matching = styles.filter((s) => s.role === role);
  if (matching.length === 0) return undefined;
  if (matching.some((s) => s.variant === 'default')) return undefined;
  return matching[0]?.variant;
}
