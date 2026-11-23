import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CANVAS_DRAFT_MAX_BYTES,
  CANVAS_RESERVATION_RENEW_MS,
  downloadWebPdfBlob,
  fetchWebPdfBlob,
  isCanvasDraftEmpty,
  isReadOnlyChangeStateCode,
  isWebPdfCurrentForDocument,
  validateCanvasDraftState,
} from '@/features/flatplan/utils/webCanvas';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import { sessionStore } from '@/shared/auth/sessionStore';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

function createEditorJwt(): string {
  const now = Math.floor(Date.now() / 1000);
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({
      sub: '2',
      username: 'designer',
      adm: false,
      grp: [2],
      iat: now,
      exp: now + 900,
    }),
  );
  return `${header}.${payload}.sig`;
}

beforeAll(() => {
  configureApiClient(API_BASE);
  server.listen();
});

afterEach(() => {
  server.resetHandlers();
  sessionStore.clearSession();
  resetApiClientForTests();
  vi.restoreAllMocks();
});

afterAll(() => {
  server.close();
});

beforeEach(() => {
  sessionStore.setTokens({
    access_token: createEditorJwt(),
    refresh_token: 'refresh-1',
    token_type: 'bearer',
    expires_in: 900,
  });
});

describe('F25 webCanvas utilities', () => {
  it('exposes contract constants for draft limit and reservation renewal', () => {
    expect(CANVAS_DRAFT_MAX_BYTES).toBe(1024 * 1024);
    expect(CANVAS_RESERVATION_RENEW_MS).toBe(12 * 60 * 1000);
  });

  it('detects empty vs non-empty canvas drafts', () => {
    expect(isCanvasDraftEmpty(null)).toBe(true);
    expect(isCanvasDraftEmpty(undefined)).toBe(true);
    expect(isCanvasDraftEmpty({})).toBe(true);
    expect(isCanvasDraftEmpty({ columns: 5 })).toBe(false);
  });

  it('validates compact draft JSON size and rejects NUL characters', () => {
    const valid = validateCanvasDraftState({ grid: { columns: 5 }, notes: 'OK' });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.json).toBe('{"grid":{"columns":5},"notes":"OK"}');
      expect(valid.byteLength).toBeGreaterThan(0);
    }

    const withNul = validateCanvasDraftState({ nested: { title: 'bad\u0000text' } });
    expect(withNul).toMatchObject({ ok: false, reason: 'nul_char' });

    const withNulKey = validateCanvasDraftState({ 'bad\u0000key': 1 });
    expect(withNulKey).toMatchObject({ ok: false, reason: 'nul_char' });

    const oversized = validateCanvasDraftState({
      payload: 'a'.repeat(CANVAS_DRAFT_MAX_BYTES + 10),
    });
    expect(oversized.ok).toBe(false);
    if (!oversized.ok) {
      expect(oversized.reason).toBe('too_large');
      expect(oversized.byteLength).toBeGreaterThan(CANVAS_DRAFT_MAX_BYTES);
    }
  });

  it('identifies read-only IM_Cambio and IF_Cambio workflow state codes', () => {
    expect(isReadOnlyChangeStateCode('IM_Cambio')).toBe(true);
    expect(isReadOnlyChangeStateCode('IF_Cambio')).toBe(true);
    expect(isReadOnlyChangeStateCode(' im_cambio ')).toBe(true);
    expect(isReadOnlyChangeStateCode('if_cambio')).toBe(true);
    expect(isReadOnlyChangeStateCode('ED_Redaccion')).toBe(false);
    expect(isReadOnlyChangeStateCode(null)).toBe(false);
  });

  it('evaluates web PDF currency strictly against latest version and output-trigger state (Gap B8)', () => {
    const latest = { major_version: 2, minor_version: 1 };
    const older = { major_version: 2, minor_version: 0 };

    expect(
      isWebPdfCurrentForDocument({
        selectedVersion: latest,
        latestVersion: latest,
        currentStateIsOutputTrigger: true,
      }),
    ).toBe(true);

    expect(
      isWebPdfCurrentForDocument({
        selectedVersion: older,
        latestVersion: latest,
        currentStateIsOutputTrigger: true,
      }),
    ).toBe(false);

    expect(
      isWebPdfCurrentForDocument({
        selectedVersion: latest,
        latestVersion: latest,
        currentStateIsOutputTrigger: false,
      }),
    ).toBe(false);
  });

  it('fetches authenticated web PDF blob and normalizes 403/404 Problems', async () => {
    const pdfBytes = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55]);
    server.use(
      http.get(`${API_BASE}/layout-documents/55/versions/1/2/pages/10/web-pdf`, () =>
        new HttpResponse(pdfBytes, {
          status: 200,
          headers: { 'Content-Type': 'application/pdf' },
        }),
      ),
    );

    const blob = await fetchWebPdfBlob(55, 1, 2, 10);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBe(pdfBytes.byteLength);

    server.use(
      http.get(`${API_BASE}/layout-documents/55/versions/1/2/pages/10/web-pdf`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Not Found',
            status: 404,
            instance: '/layout-documents/55/versions/1/2/pages/10/web-pdf',
            detail: 'No ready web PDF for this page.',
          },
          { status: 404, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );

    await expect(fetchWebPdfBlob(55, 1, 2, 10)).rejects.toMatchObject({
      status: 404,
      title: 'Not Found',
      detail: 'No ready web PDF for this page.',
    });

    server.use(
      http.get(`${API_BASE}/layout-documents/55/versions/1/2/pages/10/web-pdf`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Forbidden',
            status: 403,
            instance: '/layout-documents/55/versions/1/2/pages/10/web-pdf',
            detail: 'Missing page read permission.',
          },
          { status: 403, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );

    await expect(fetchWebPdfBlob(55, 1, 2, 10)).rejects.toMatchObject({
      status: 403,
      title: 'Forbidden',
    });
  });

  it('downloads web PDF blob as page-{pageId}-v{major}.{minor}.pdf and revokes object URL', () => {
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:web-pdf-url');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    let capturedDownload = '';
    const originalAppend = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, 'appendChild').mockImplementation((node) => {
      if (node instanceof HTMLAnchorElement) {
        capturedDownload = node.download;
      }
      return originalAppend(node);
    });

    downloadWebPdfBlob(10, 2, 3, new Blob(['%PDF-1.7'], { type: 'application/pdf' }));

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(capturedDownload).toBe('page-10-v2.3.pdf');
    expect(revokeSpy).toHaveBeenCalledWith('blob:web-pdf-url');
  });
});
