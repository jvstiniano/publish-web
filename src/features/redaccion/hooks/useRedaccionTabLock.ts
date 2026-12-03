import { useCallback, useEffect, useRef, useState } from 'react';

type TabLockMessage =
  | { type: 'probe'; tabId: string }
  | { type: 'active-editor'; tabId: string }
  | { type: 'claim'; tabId: string }
  | { type: 'release'; tabId: string };

function createTabId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface RedaccionTabLockState {
  /** True when another browser tab for the same user/article currently owns editing. */
  isBlockedByOtherTab: boolean;
  /** True when this tab is currently the active editing tab. */
  isEditingTab: boolean;
  /** Claims editing ownership for this tab, demoting any other open tab to read-only. */
  claimEditingTab: () => void;
  /** Releases editing ownership for this tab (e.g. on check-in). */
  releaseEditingTab: () => void;
}

/**
 * Coordinates single-tab editing for the same article via `BroadcastChannel` (§4.2.6).
 * Only one browser tab may edit at a time; other tabs stay read-only until they explicitly claim control.
 */
export function useRedaccionTabLock(assetId: number): RedaccionTabLockState {
  const tabIdRef = useRef<string>(createTabId());
  const channelRef = useRef<BroadcastChannel | null>(null);
  const isEditingRef = useRef(false);

  const [isEditingTab, setIsEditingTab] = useState(false);
  const [isBlockedByOtherTab, setIsBlockedByOtherTab] = useState(false);

  useEffect(() => {
    isEditingRef.current = isEditingTab;
  }, [isEditingTab]);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined' || !Number.isFinite(assetId) || assetId <= 0) {
      return undefined;
    }

    const channel = new BroadcastChannel(`mypublish-redaccion-tab-${assetId}`);
    channelRef.current = channel;
    const myTabId = tabIdRef.current;

    const handleMessage = (event: MessageEvent<TabLockMessage>) => {
      const msg = event.data;
      if (!msg || msg.tabId === myTabId) {
        return;
      }

      if (msg.type === 'probe') {
        if (isEditingRef.current) {
          channel.postMessage({ type: 'active-editor', tabId: myTabId } satisfies TabLockMessage);
        }
        return;
      }

      if (msg.type === 'active-editor' || msg.type === 'claim') {
        isEditingRef.current = false;
        setIsEditingTab(false);
        setIsBlockedByOtherTab(true);
        return;
      }

      if (msg.type === 'release') {
        setIsBlockedByOtherTab(false);
      }
    };

    channel.addEventListener('message', handleMessage);
    channel.postMessage({ type: 'probe', tabId: myTabId } satisfies TabLockMessage);

    const handleBeforeUnload = () => {
      if (isEditingRef.current) {
        try {
          channel.postMessage({ type: 'release', tabId: myTabId } satisfies TabLockMessage);
        } catch {
          // Ignore channel closed during unload
        }
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (isEditingRef.current) {
        try {
          channel.postMessage({ type: 'release', tabId: myTabId } satisfies TabLockMessage);
        } catch {
          // Ignore
        }
      }
      channel.removeEventListener('message', handleMessage);
      channel.close();
      channelRef.current = null;
    };
  }, [assetId]);

  const claimEditingTab = useCallback(() => {
    isEditingRef.current = true;
    setIsEditingTab(true);
    setIsBlockedByOtherTab(false);
    try {
      channelRef.current?.postMessage({
        type: 'claim',
        tabId: tabIdRef.current,
      } satisfies TabLockMessage);
    } catch {
      // Ignore if channel is closed
    }
  }, []);

  const releaseEditingTab = useCallback(() => {
    isEditingRef.current = false;
    setIsEditingTab(false);
    try {
      channelRef.current?.postMessage({
        type: 'release',
        tabId: tabIdRef.current,
      } satisfies TabLockMessage);
    } catch {
      // Ignore if channel is closed
    }
  }, []);

  return {
    isBlockedByOtherTab,
    isEditingTab,
    claimEditingTab,
    releaseEditingTab,
  };
}
