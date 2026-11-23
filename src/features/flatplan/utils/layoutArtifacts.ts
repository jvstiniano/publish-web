import { readArtifactQueryKey } from '@/shared/api/generated/@tanstack/react-query.gen';
import { readArtifact } from '@/shared/api/generated/sdk.gen';
import { normalizeProblem } from '@/shared/api/problem';

export type LayoutArtifactKind = 'preview' | 'pdf';

export type PageArtifactResult =
  | {
      status: 'found';
      blob: Blob;
      mediaType: string;
      sizeBytes: number;
    }
  | {
      status: 'missing';
    };

/**
 * Returns the TanStack Query key for `GET /issue-pages/{page_id}/layout/artifacts/{kind}`
 * aligned with `invalidateQueryById(queryClient, 'readArtifact')` and F19 SSE events.
 */
export function pageArtifactQueryKey(pageId: number, kind: LayoutArtifactKind) {
  return readArtifactQueryKey({ path: { page_id: pageId, kind } });
}

/**
 * Fetches the latest page preview or PDF artifact using authenticated `fetch` (`parseAs: 'blob'`).
 * Returns `{ status: 'missing' }` on HTTP 404 (expected empty state), and throws normalized `Problem` otherwise.
 */
export async function fetchPageArtifact(
  pageId: number,
  kind: LayoutArtifactKind,
  signal?: AbortSignal,
): Promise<PageArtifactResult> {
  const result = await readArtifact({
    path: { page_id: pageId, kind },
    parseAs: 'blob',
    signal,
    throwOnError: false,
  });

  if (result.response?.status === 404) {
    return { status: 'missing' };
  }

  if ('error' in result && result.error !== undefined) {
    throw normalizeProblem(result.error, result.response?.status ?? 500);
  }

  if (!result.response?.ok) {
    throw normalizeProblem(undefined, result.response?.status ?? 500);
  }

  const raw = 'data' in result ? result.data : undefined;
  const fallbackMime = kind === 'pdf' ? 'application/pdf' : 'image/png';
  const headerMime = result.response.headers.get('content-type')?.split(';')[0]?.trim();
  const mediaType =
    (raw instanceof Blob && raw.type ? raw.type : undefined) ||
    (headerMime && headerMime.length > 0 ? headerMime : undefined) ||
    fallbackMime;

  const blob =
    raw instanceof Blob
      ? raw
      : new Blob(raw !== undefined ? [raw as unknown as BlobPart] : [], { type: mediaType });

  const headerSize = Number(result.response.headers.get('content-length') ?? NaN);
  const sizeBytes = blob.size > 0 ? blob.size : Number.isFinite(headerSize) ? headerSize : 0;

  return {
    status: 'found',
    blob,
    mediaType,
    sizeBytes,
  };
}

/** Triggers a browser download for a page PDF blob named `page-{pageId}.pdf`. */
export function downloadPagePdfBlob(pageId: number, blob: Blob): void {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = `page-${pageId}.pdf`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Formats artifact byte sizes for human-readable UI badges. */
export function formatArtifactBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
