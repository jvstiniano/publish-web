import { useEffect, useMemo, useRef, useState } from 'react';
import { ARTICLE_FIELDS } from '@/features/redaccion/constants';
import type { ArticleContentBlocks, TipTapBlockNode, TipTapInlineNode } from '@/features/redaccion/utils/contentBlocks';
import { composeFit, type ComposeFitRead } from '@/shared/api/generated';

export const DEFAULT_FIT_DEBOUNCE_MS = 400;

export interface LocalTextCounts {
  chars: number;
  words: number;
}

function collectVisibleTextFromInline(nodes: TipTapInlineNode[] | undefined): string {
  if (!nodes) return '';
  let out = '';
  for (const node of nodes) {
    if (node.type === 'hardBreak') {
      out += '\n';
      continue;
    }
    if (node.type === 'text' && typeof node.text === 'string') {
      const isDeletion = Boolean(node.marks?.some((m) => m.type === 'deletion'));
      if (!isDeletion) {
        out += node.text;
      }
    }
  }
  return out;
}

function collectVisibleTextFromBlocks(blocks: TipTapBlockNode[] | undefined): string {
  if (!blocks) return '';
  return blocks
    .map((block) => collectVisibleTextFromInline(block.content))
    .join('\n');
}

/** Computes local visible character and word counts across all article fields (§4.5, §4.7). */
export function computeLocalTextCounts(blocks: ArticleContentBlocks | null): LocalTextCounts {
  if (!blocks) {
    return { chars: 0, words: 0 };
  }
  const parts: string[] = [];
  for (const field of ARTICLE_FIELDS) {
    const text = collectVisibleTextFromBlocks(blocks[field]?.content).trim();
    if (text) {
      parts.push(text);
    }
  }
  const combined = parts.join('\n');
  if (!combined) {
    return { chars: 0, words: 0 };
  }
  const words = combined.split(/\s+/).filter(Boolean).length;
  return { chars: combined.length, words };
}

export interface UseComposeFitOptions {
  assetId: number | null | undefined;
  contentBlocks: ArticleContentBlocks | null;
  enabled: boolean;
  debounceMs?: number;
  /** Increment to force re-running POST /compose/fit (e.g. on placement.changed / page.changed). */
  refreshToken?: number;
}

export interface UseComposeFitResult {
  fit: ComposeFitRead | null;
  isCalculating: boolean;
  isEngineUnavailable: boolean;
  error: unknown;
  localCounts: LocalTextCounts;
}

/**
 * Calls `POST /compose/fit` with the current unsaved draft `content_blocks` after 400 ms of idle
 * typing, cancelling in-flight requests via `AbortController` and ignoring out-of-order responses (§4.5).
 */
export function useComposeFit({
  assetId,
  contentBlocks,
  enabled,
  debounceMs = DEFAULT_FIT_DEBOUNCE_MS,
  refreshToken = 0,
}: UseComposeFitOptions): UseComposeFitResult {
  const [fit, setFit] = useState<ComposeFitRead | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);
  const [isEngineUnavailable, setIsEngineUnavailable] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const requestSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const blocksRef = useRef(contentBlocks);
  useEffect(() => {
    blocksRef.current = contentBlocks;
  }, [contentBlocks]);

  const serializedBlocks = useMemo(
    () => (contentBlocks ? JSON.stringify(contentBlocks) : null),
    [contentBlocks],
  );

  const localCounts = useMemo(() => computeLocalTextCounts(contentBlocks), [contentBlocks]);

  useEffect(() => {
    if (!enabled || !assetId || !serializedBlocks) {
      abortRef.current?.abort();
      abortRef.current = null;
      return undefined;
    }

    const seq = ++requestSeqRef.current;

    const timer = window.setTimeout(() => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setIsCalculating(true);

      void composeFit({
        body: {
          asset_id: assetId,
          content_blocks: (blocksRef.current ?? {}) as unknown as Record<string, unknown>,
        },
        signal: controller.signal,
      })
        .then((result) => {
          if (controller.signal.aborted || seq !== requestSeqRef.current) {
            return;
          }
          if (result.response?.status === 503) {
            setIsEngineUnavailable(true);
            setError(null);
            setIsCalculating(false);
            return;
          }
          if (result.error || !result.data) {
            setIsEngineUnavailable(false);
            setError(result.error ?? new Error('Compose fit failed'));
            setIsCalculating(false);
            return;
          }
          setFit(result.data);
          setIsEngineUnavailable(false);
          setError(null);
          setIsCalculating(false);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted || seq !== requestSeqRef.current) {
            return;
          }
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
          setError(err);
          setIsCalculating(false);
        });
    }, debounceMs);

    return () => {
      window.clearTimeout(timer);
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [assetId, debounceMs, enabled, refreshToken, serializedBlocks]);

  return {
    fit: assetId && fit?.asset_id === assetId ? fit : null,
    isCalculating,
    isEngineUnavailable,
    error,
    localCounts,
  };
}
