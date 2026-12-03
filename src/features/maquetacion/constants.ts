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
  | 'exclusion';

export type MaquetacionPanelTab =
  | 'inspector'
  | 'templates'
  | 'content'
  | 'links'
  | 'preflight'
  | 'output';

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
