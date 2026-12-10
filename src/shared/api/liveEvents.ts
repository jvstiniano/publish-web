import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { refreshSession } from '@/shared/api/client';
import { client } from '@/shared/api/generated/client.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { sessionStore, useSession } from '@/shared/auth/sessionStore';

const EVENT_OPERATION_MAP: Record<string, ReadonlyArray<string>> = {
  'asset.content_changed': ['readAsset', 'listVersions', 'readAssetFit'],
  'asset.lock_changed': ['readLock', 'readAsset', 'readCanvasLinkedAssets', 'readPageDocument'],
  'asset.state_changed': [
    'readAsset',
    'listAssets',
    'listVersions',
    'searchAssets',
    'executeSavedQuery',
    'readFlatplan',
    'readPage',
  ],
  'placement.changed': [
    'listPlacements',
    'readAssetFit',
    'readAsset',
    'listAssets',
    'readCanvasLinkedAssets',
    'readPageDocument',
    'readAssetUsage',
  ],
  'booking.changed': [
    'listBookings',
    'readBooking',
    'readAdSpace',
    'readArtwork',
    'approvalStatus',
    'readFlatplanAlerts',
    'readContent',
    'readCanvasAds',
  ],
  'page.changed': [
    'readFlatplan',
    'readPage',
    'readAdSpace',
    'listPlacements',
    'readFlatplanAlerts',
    'listAnnotations',
    'readContent',
    'readArtifact',
    'readCanvas',
    'readPageDocument',
    'readCanvasLinkedAssets',
    'readCanvasAds',
  ],
  'print_output.stale': ['listPrintOutputs'],
  'deadline.alert_changed': ['listAnnotations'],
};

const ALL_LIVE_RESYNC_OPERATIONS: ReadonlyArray<string> = Array.from(
  new Set([
    ...Object.values(EVENT_OPERATION_MAP).flat(),
    'listAssets',
    'readAsset',
    'readFlatplan',
    'listBookings',
    'searchAssets',
    'executeSavedQuery',
  ]),
);

/** Returns the TanStack Query operation IDs to invalidate for a given F19 SSE domain event name. */
export function getInvalidatedOperationsForEvent(eventName: string): ReadonlyArray<string> {
  return EVENT_OPERATION_MAP[eventName] ?? [];
}

export interface LiveEventMessage {
  event: string;
  data: unknown;
}

type LiveEventListener = (message: LiveEventMessage) => void;

const liveEventListeners = new Set<LiveEventListener>();

/** Subscribes to decoded SSE domain events (and `ready` reconnect notifications). */
export function subscribeLiveEvents(listener: LiveEventListener): () => void {
  liveEventListeners.add(listener);
  return () => {
    liveEventListeners.delete(listener);
  };
}

/** Dispatches a live event to active listeners (used by SSE stream and tests). */
export function emitLiveEvent(event: string, rawData: unknown): void {
  let data: unknown = rawData;
  if (typeof rawData === 'string' && rawData.trim()) {
    try {
      data = JSON.parse(rawData);
    } catch {
      data = rawData;
    }
  }
  const message: LiveEventMessage = { event, data };
  for (const listener of liveEventListeners) {
    listener(message);
  }
}

interface ParsedSseFrame {
  event: string;
  data: string;
}

function parseSseFrames(buffer: string): { frames: Array<ParsedSseFrame>; remainder: string } {
  const normalized = buffer.replace(/\r\n/g, '\n');
  const blocks = normalized.split('\n\n');
  const remainder = blocks.pop() ?? '';
  const frames: Array<ParsedSseFrame> = [];

  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;

    let event = 'message';
    const dataLines: Array<string> = [];

    for (const line of block.split('\n')) {
      if (line.startsWith(':')) continue;
      if (line.startsWith('event:')) {
        event = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (event || dataLines.length > 0) {
      frames.push({ event, data: dataLines.join('\n') });
    }
  }

  return { frames, remainder };
}

function invalidateOperations(queryClient: QueryClient, opIds: ReadonlyArray<string>): void {
  for (const opId of opIds) {
    void invalidateQueryById(queryClient, opId);
  }
}

function waitWithAbort(ms: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      resolve(false);
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export interface UseLiveEventsOptions {
  brandId: number | null;
  issueId: number | null;
  enabled?: boolean;
  initialBackoffMs?: number;
  maxBackoffMs?: number;
}

function buildEventsUrl(brandId: number | null, issueId: number | null): string {
  const baseUrl = (client.getConfig().baseUrl ?? 'http://localhost:8000').replace(/\/+$/, '');
  const url = new URL(`${baseUrl}/events`);
  if (brandId !== null) {
    url.searchParams.set('brand_id', String(brandId));
    if (issueId !== null) {
      url.searchParams.set('issue_id', String(issueId));
    }
  }
  return url.toString();
}

interface LiveEventsLoopParams {
  signal: AbortSignal;
  queryClient: QueryClient;
  brandId: number | null;
  issueId: number | null;
  initialBackoffMs: number;
  maxBackoffMs: number;
}

async function runLiveEventsLoop({
  signal,
  queryClient,
  brandId,
  issueId,
  initialBackoffMs,
  maxBackoffMs,
}: LiveEventsLoopParams): Promise<void> {
  let backoffMs = initialBackoffMs;

  while (!signal.aborted) {
    const currentSnap = sessionStore.getSnapshot();
    if (!currentSnap.accessToken) {
      break;
    }

    if (currentSnap.refreshToken && sessionStore.isAccessTokenExpiringSoon(60)) {
      const ok = await refreshSession();
      if (!ok || signal.aborted) break;
    }

    const activeToken = sessionStore.getSnapshot().accessToken;
    if (!activeToken || signal.aborted) {
      break;
    }

    let shouldDelayReconnect = true;

    try {
      const response = await globalThis.fetch(buildEventsUrl(brandId, issueId), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${activeToken}`,
          Accept: 'text/event-stream',
        },
        signal,
      });

      if (signal.aborted) break;

      if (response.status === 401) {
        const refreshed = await refreshSession();
        if (!refreshed || signal.aborted) break;
        backoffMs = initialBackoffMs;
        continue;
      }

      if (response.status === 403 || response.status === 404 || response.status === 422) {
        break;
      }

      if (!response.ok || !response.body) {
        // 503 or unexpected failure -> progressive backoff
        const waited = await waitWithAbort(backoffMs, signal);
        if (!waited) break;
        backoffMs = Math.min(maxBackoffMs, backoffMs * 2);
        continue;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let reconnectNow = false;

      while (!signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parsed = parseSseFrames(buffer);
        buffer = parsed.remainder;

        const batchInvalidateOps = new Set<string>();
        for (const frame of parsed.frames) {
          if (frame.event === 'ready') {
            backoffMs = initialBackoffMs;
            invalidateOperations(queryClient, ALL_LIVE_RESYNC_OPERATIONS);
            emitLiveEvent('ready', frame.data);
          } else if (frame.event === 'auth_expired') {
            try {
              await reader.cancel();
            } catch {
              // ignore cancel error
            }
            const refreshed = await refreshSession();
            if (!refreshed || signal.aborted) {
              return;
            }
            backoffMs = initialBackoffMs;
            reconnectNow = true;
            shouldDelayReconnect = false;
            break;
          } else if (frame.event === 'resync') {
            try {
              await reader.cancel();
            } catch {
              // ignore cancel error
            }
            reconnectNow = false;
            shouldDelayReconnect = true;
            break;
          } else {
            for (const op of getInvalidatedOperationsForEvent(frame.event)) {
              batchInvalidateOps.add(op);
            }
            emitLiveEvent(frame.event, frame.data);
          }
        }
        if (batchInvalidateOps.size > 0) {
          invalidateOperations(queryClient, Array.from(batchInvalidateOps));
        }

        if (reconnectNow || (shouldDelayReconnect && parsed.frames.some((f) => f.event === 'resync'))) {
          break;
        }
      }

      if (reconnectNow) {
        continue;
      }
    } catch {
      if (signal.aborted) break;
    }

    if (signal.aborted) break;

    if (shouldDelayReconnect) {
      const waited = await waitWithAbort(backoffMs, signal);
      if (!waited) break;
      backoffMs = Math.min(maxBackoffMs, backoffMs * 2);
    }
  }
}

/**
 * F19 streaming `fetch` SSE client for `GET /events?brand_id&issue_id`.
 * Never uses query tokens or native `EventSource`. Waits for `ready` before resyncing,
 * handles `auth_expired`/`401` via `refreshSession()`, and reconnects with progressive backoff.
 */
export function useLiveEvents({
  brandId,
  issueId,
  enabled = true,
  initialBackoffMs = 1000,
  maxBackoffMs = 15_000,
}: UseLiveEventsOptions): void {
  const queryClient = useQueryClient();
  const session = useSession();
  const isAuthenticated = session.isAuthenticated && Boolean(session.accessToken);

  useEffect(() => {
    if (!enabled || !isAuthenticated) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    void runLiveEventsLoop({
      signal,
      queryClient,
      brandId,
      issueId,
      initialBackoffMs,
      maxBackoffMs,
    });

    return () => {
      controller.abort();
    };
  }, [brandId, enabled, initialBackoffMs, isAuthenticated, issueId, maxBackoffMs, queryClient]);
}
