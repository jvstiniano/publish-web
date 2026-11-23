import { QueryClient } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  downloadPagePdfBlob,
  fetchPageArtifact,
  formatArtifactBytes,
  pageArtifactQueryKey,
} from '@/features/flatplan/utils/layoutArtifacts';
import { configureApiClient, resetApiClientForTests } from '@/shared/api/client';
import { invalidateQueryById } from '@/shared/api/queryUtils';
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

describe('F24 layoutArtifacts utilities', () => {
  it('returns { status: "missing" } on 404 without throwing', async () => {
    server.use(
      http.get(`${API_BASE}/issue-pages/10/layout/artifacts/preview`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Not Found',
            status: 404,
            instance: '/issue-pages/10/layout/artifacts/preview',
            detail: 'Preview not uploaded yet.',
          },
          { status: 404, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );

    const result = await fetchPageArtifact(10, 'preview');
    expect(result).toEqual({ status: 'missing' });
  });

  it('returns { status: "found", blob, mediaType, sizeBytes } on 200', async () => {
    const pdfBytes = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55]);
    server.use(
      http.get(`${API_BASE}/issue-pages/10/layout/artifacts/pdf`, () =>
        new HttpResponse(pdfBytes, {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Cache-Control': 'private, no-store',
          },
        }),
      ),
    );

    const result = await fetchPageArtifact(10, 'pdf');
    expect(result.status).toBe('found');
    if (result.status === 'found') {
      expect(result.mediaType).toBe('application/pdf');
      expect(result.sizeBytes).toBe(pdfBytes.byteLength);
      expect(result.blob).toBeInstanceOf(Blob);
    }
  });

  it('propagates normalized Problem on non-404 error responses', async () => {
    server.use(
      http.get(`${API_BASE}/issue-pages/10/layout/artifacts/preview`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Forbidden',
            status: 403,
            instance: '/issue-pages/10/layout/artifacts/preview',
            detail: 'Missing permission: read.',
          },
          { status: 403, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );

    await expect(fetchPageArtifact(10, 'preview')).rejects.toMatchObject({
      status: 403,
      title: 'Forbidden',
      detail: 'Missing permission: read.',
    });
  });

  it('builds query keys compatible with invalidateQueryById("readArtifact")', async () => {
    const qc = new QueryClient();
    const key = pageArtifactQueryKey(10, 'preview');
    qc.setQueryData(key, { status: 'missing' });

    await invalidateQueryById(qc, 'readArtifact');

    const query = qc.getQueryCache().find({ queryKey: key });
    expect(query?.state.isInvalidated).toBe(true);
  });

  it('triggers download named page-{pageId}.pdf and revokes the object URL', () => {
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-pdf-url');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    let capturedDownload = '';
    let capturedHref = '';
    const originalAppend = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, 'appendChild').mockImplementation((node) => {
      if (node instanceof HTMLAnchorElement) {
        capturedDownload = node.download;
        capturedHref = node.href;
      }
      return originalAppend(node);
    });

    const blob = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    downloadPagePdfBlob(42, blob);

    expect(createSpy).toHaveBeenCalledWith(blob);
    expect(capturedDownload).toBe('page-42.pdf');
    expect(capturedHref).toBe('blob:mock-pdf-url');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).toHaveBeenCalledWith('blob:mock-pdf-url');
  });

  it('formats artifact byte sizes cleanly', () => {
    expect(formatArtifactBytes(512)).toBe('512 B');
    expect(formatArtifactBytes(2048)).toBe('2.0 KB');
    expect(formatArtifactBytes(1_572_864)).toBe('1.50 MB');
  });
});
