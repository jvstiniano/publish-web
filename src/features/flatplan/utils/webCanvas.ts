import { readWebPdf } from '@/shared/api/generated/sdk.gen';
import { normalizeProblem } from '@/shared/api/problem';

export const CANVAS_DRAFT_MAX_BYTES = 1024 * 1024;
export const CANVAS_RESERVATION_RENEW_MS = 12 * 60 * 1000;

export type CanvasDraftValidationResult =
  | {
      ok: true;
      json: string;
      byteLength: number;
    }
  | {
      ok: false;
      reason: 'nul_char' | 'too_large';
      byteLength: number;
    };

export interface WebPdfCurrencyInput {
  selectedVersion: { major_version: number; minor_version: number } | null | undefined;
  latestVersion: { major_version: number; minor_version: number } | null | undefined;
  currentStateIsOutputTrigger: boolean;
}

/** Returns true when `web_canvas_state` is null/undefined or an empty object `{}`. */
export function isCanvasDraftEmpty(state: Record<string, unknown> | null | undefined): boolean {
  return !state || Object.keys(state).length === 0;
}

function hasNulCharacter(value: unknown): boolean {
  if (typeof value === 'string') {
    return value.includes('\u0000');
  }
  if (Array.isArray(value)) {
    return value.some(hasNulCharacter);
  }
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).some(([k, v]) => k.includes('\u0000') || hasNulCharacter(v));
  }
  return false;
}

/**
 * Validates compact serialized size (`<= 1 MiB`) and absence of NUL characters
 * for a `web_canvas_state` payload prior to calling `PUT /canvas`.
 */
export function validateCanvasDraftState(
  state: Record<string, unknown>,
): CanvasDraftValidationResult {
  const json = JSON.stringify(state) ?? '{}';
  const byteLength = new TextEncoder().encode(json).length;

  if (hasNulCharacter(state) || json.includes('\u0000')) {
    return {
      ok: false,
      reason: 'nul_char',
      byteLength,
    };
  }

  if (byteLength > CANVAS_DRAFT_MAX_BYTES) {
    return {
      ok: false,
      reason: 'too_large',
      byteLength,
    };
  }

  return {
    ok: true,
    json,
    byteLength,
  };
}

/**
 * Identifies workflow state codes where linked resources in the web canvas
 * remain readable (`read`) but must be presented as read-only (`IM_Cambio` / `IF_Cambio`).
 */
export function isReadOnlyChangeStateCode(code: string | null | undefined): boolean {
  const normalized = code?.trim().toLowerCase();
  return normalized === 'im_cambio' || normalized === 'if_cambio';
}

/**
 * Gap B8 & single-version web PDF guard:
 * a web PDF is current only for the latest version of the layout document
 * while that document remains in an `is_output_trigger` workflow state.
 */
export function isWebPdfCurrentForDocument({
  selectedVersion,
  latestVersion,
  currentStateIsOutputTrigger,
}: WebPdfCurrencyInput): boolean {
  if (!selectedVersion || !latestVersion || !currentStateIsOutputTrigger) {
    return false;
  }
  return (
    selectedVersion.major_version === latestVersion.major_version &&
    selectedVersion.minor_version === latestVersion.minor_version
  );
}

/**
 * Fetches the authenticated web PDF bytes (`parseAs: 'blob'`) for a layout document version page,
 * throwing a normalized RFC 9457 `Problem` on error.
 */
export async function fetchWebPdfBlob(
  assetId: number,
  major: number,
  minor: number,
  pageId: number,
  signal?: AbortSignal,
): Promise<Blob> {
  const result = await readWebPdf({
    path: {
      asset_id: assetId,
      major,
      minor,
      page_id: pageId,
    },
    parseAs: 'blob',
    signal,
    throwOnError: false,
  });

  if ('error' in result && result.error !== undefined) {
    throw normalizeProblem(result.error, result.response?.status ?? 500);
  }

  if (!result.response?.ok) {
    throw normalizeProblem(undefined, result.response?.status ?? 500);
  }

  const raw = 'data' in result ? result.data : undefined;
  if (raw instanceof Blob) {
    return raw.type ? raw : new Blob([raw], { type: 'application/pdf' });
  }

  return new Blob(raw !== undefined ? [raw as unknown as BlobPart] : [], {
    type: 'application/pdf',
  });
}

/** Builds the SPA path for the F25 web canvas editor route. */
export function buildWebCanvasPath(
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
  return qs ? `/flatplan/pages/${pageId}/canvas?${qs}` : `/flatplan/pages/${pageId}/canvas`;
}

/** Triggers a browser download named `page-{pageId}-v{major}.{minor}.pdf` and revokes the URL. */
export function downloadWebPdfBlob(
  pageId: number,
  major: number,
  minor: number,
  blob: Blob,
): void {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = `page-${pageId}-v${major}.${minor}.pdf`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
