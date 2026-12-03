import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AssetDetail, LockRead } from '@/shared/api/generated';
import {
  abortCheckoutMutation,
  checkinAssetMutation,
  checkoutAssetMutation,
  heartbeatAssetMutation,
  readAssetQueryKey,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import {
  getProblemLockInfo,
  normalizeProblem,
  type ProblemLockInfo,
} from '@/shared/api/problem';
import { useIsAdmin, useSession } from '@/shared/auth/sessionStore';
import { useIsBrandAdmin } from '@/shared/permissions/usePermissions';

export const REDACCION_APP_NAME = 'publish-web/redaccion';
export const DEFAULT_HEARTBEAT_INTERVAL_MS = 5 * 60_000;

export interface UseRedaccionCheckoutOptions {
  asset: AssetDetail | null;
  canEdit: boolean;
  /** Whether this browser tab holds editing control (from `useRedaccionTabLock`). */
  isEditingTab: boolean;
  isBlockedByOtherTab: boolean;
  onClaimTab: () => void;
  onReleaseTab: () => void;
  /** Override heartbeat interval in ms (defaults to 5 minutes per §4.2.3). */
  heartbeatIntervalMs?: number;
}

export interface RedaccionCheckoutController {
  activeLock: LockRead | null;
  /** True only when this user holds the server lock AND this tab owns editing. */
  canType: boolean;
  /** True when server lock belongs to current user (either this tab or another session). */
  lockedByMeOnServer: boolean;
  /** True when server lock belongs to current user, but this tab hasn't activated editing yet. */
  lockedByMeOtherSession: boolean;
  /** True when another user holds the lock (from server `asset.lock` or a `409` conflict). */
  lockedByOther: boolean;
  lockedByName: string | null;
  lockedExpiresAt: string | null;
  /** True when a 5-min heartbeat returned 409 (editor fell back to read-only preserving local text). */
  lockLostOnHeartbeat: boolean;
  canAbortOtherLock: boolean;
  conflictError: unknown;
  isBusy: boolean;
  /** Explicitly checks out (`app_name: "publish-web/redaccion"`) or claims editing for this tab. */
  checkoutNow: () => Promise<LockRead | null>;
  /** Releases the server lock (`POST /assets/{id}/checkin`) and clears tab ownership. */
  checkinNow: () => Promise<boolean>;
  /** Admin-only forced release of another user's lock (`POST /assets/{id}/abort-checkout`). */
  abortCheckoutNow: () => Promise<boolean>;
  /** Marks lock lost after an external `asset.lock_changed` event, preserving local text (§4.12). */
  markLockLostExternally: () => void;
  clearConflict: () => void;
}

/**
 * Manages Redacción checkout lifecycle (§4.2):
 * - Opens in read-only mode.
 * - Explicit ("Reservar" / "Continuar aquí") and implicit checkout (`app_name: "publish-web/redaccion"`).
 * - 5-minute heartbeat (`409` → read-only preserving local text).
 * - Checkin and admin-only abort-checkout.
 */
export function useRedaccionCheckout({
  asset,
  canEdit,
  isEditingTab,
  isBlockedByOtherTab,
  onClaimTab,
  onReleaseTab,
  heartbeatIntervalMs = DEFAULT_HEARTBEAT_INTERVAL_MS,
}: UseRedaccionCheckoutOptions): RedaccionCheckoutController {
  const queryClient = useQueryClient();
  const { claims } = useSession();
  const isSystemAdmin = useIsAdmin();
  const isBrandAdmin = useIsBrandAdmin(asset?.brand_id ?? null);
  const currentUserId = claims?.sub ? Number(claims.sub) : null;

  const [lockOverride, setLockOverride] = useState<{ assetId: number; lock: LockRead | null } | null>(null);
  const [conflictState, setConflictState] = useState<{
    assetId: number;
    info: ProblemLockInfo;
    rawError: unknown;
  } | null>(null);
  const [lockLostAssetId, setLockLostAssetId] = useState<number | null>(null);

  const assetId = asset?.id ?? null;
  const inflightCheckoutRef = useRef<Promise<LockRead | null> | null>(null);

  const activeLock = useMemo<LockRead | null>(() => {
    if (!asset) return null;
    if (lockOverride && lockOverride.assetId === asset.id) {
      return lockOverride.lock;
    }
    return asset.lock ?? null;
  }, [asset, lockOverride]);

  const activeConflict =
    conflictState && assetId !== null && conflictState.assetId === assetId ? conflictState : null;

  const lockedByMeOnServer = Boolean(
    activeLock && currentUserId !== null && activeLock.user_id === currentUserId,
  );
  const lockedByOther = Boolean(
    (activeLock && (currentUserId === null || activeLock.user_id !== currentUserId)) ||
      activeConflict?.info.code === 'asset_locked',
  );
  const lockedByMeOtherSession = lockedByMeOnServer && !isEditingTab;
  const lockLostOnHeartbeat = assetId !== null && lockLostAssetId === assetId;

  const canType = Boolean(
    asset &&
      canEdit &&
      lockedByMeOnServer &&
      isEditingTab &&
      !isBlockedByOtherTab &&
      !lockedByOther &&
      !lockLostOnHeartbeat,
  );

  const lockedByName =
    activeLock && currentUserId !== null && activeLock.user_id !== currentUserId
      ? activeLock.full_name
      : activeConflict?.info.fullName ??
        (activeConflict?.info.userId ? `#${activeConflict.info.userId}` : null);

  const lockedExpiresAt = activeLock?.expires_at ?? null;
  const canAbortOtherLock = Boolean(lockedByOther && (isSystemAdmin || isBrandAdmin));

  const checkoutMut = useMutation({
    ...checkoutAssetMutation(),
  });
  const heartbeatMut = useMutation({
    ...heartbeatAssetMutation(),
  });
  const checkinMut = useMutation({
    ...checkinAssetMutation(),
  });
  const abortMut = useMutation({
    ...abortCheckoutMutation(),
  });

  const checkoutMutRef = useRef(checkoutMut);
  const heartbeatMutRef = useRef(heartbeatMut);
  const checkinMutRef = useRef(checkinMut);
  const abortMutRef = useRef(abortMut);

  useEffect(() => {
    checkoutMutRef.current = checkoutMut;
    heartbeatMutRef.current = heartbeatMut;
    checkinMutRef.current = checkinMut;
    abortMutRef.current = abortMut;
  });

  const invalidateAsset = useCallback(
    async (targetAssetId: number) => {
      await queryClient.invalidateQueries({
        queryKey: readAssetQueryKey({ path: { asset_id: targetAssetId } }),
      });
    },
    [queryClient],
  );

  const checkoutNow = useCallback(async (): Promise<LockRead | null> => {
    if (!assetId || !canEdit) {
      return null;
    }
    if (inflightCheckoutRef.current) {
      return inflightCheckoutRef.current;
    }

    const promise = (async () => {
      try {
        const lock = await checkoutMutRef.current.mutateAsync({
          path: { asset_id: assetId },
          body: { lock_mode: 'edit', app_name: REDACCION_APP_NAME },
        });
        setLockOverride({ assetId, lock });
        setConflictState(null);
        setLockLostAssetId(null);
        onClaimTab();
        await invalidateAsset(assetId);
        return lock;
      } catch (err) {
        const problem = normalizeProblem(err);
        if (problem.status === 409) {
          const info = getProblemLockInfo(problem);
          setConflictState({ assetId, info, rawError: problem });
          onReleaseTab();
          await invalidateAsset(assetId);
          return null;
        }
        setConflictState({
          assetId,
          info: getProblemLockInfo(problem),
          rawError: problem,
        });
        return null;
      } finally {
        inflightCheckoutRef.current = null;
      }
    })();

    inflightCheckoutRef.current = promise;
    return promise;
  }, [assetId, canEdit, invalidateAsset, onClaimTab, onReleaseTab]);

  const checkinNow = useCallback(async (): Promise<boolean> => {
    if (!assetId) {
      return false;
    }
    try {
      await checkinMutRef.current.mutateAsync({ path: { asset_id: assetId } });
      setLockOverride({ assetId, lock: null });
      setConflictState(null);
      setLockLostAssetId(null);
      onReleaseTab();
      await invalidateAsset(assetId);
      return true;
    } catch (err) {
      const problem = normalizeProblem(err);
      setConflictState({
        assetId,
        info: getProblemLockInfo(problem),
        rawError: problem,
      });
      return false;
    }
  }, [assetId, invalidateAsset, onReleaseTab]);

  const abortCheckoutNow = useCallback(async (): Promise<boolean> => {
    if (!assetId || !canAbortOtherLock) {
      return false;
    }
    try {
      await abortMutRef.current.mutateAsync({ path: { asset_id: assetId } });
      setLockOverride({ assetId, lock: null });
      setConflictState(null);
      setLockLostAssetId(null);
      await invalidateAsset(assetId);
      return true;
    } catch (err) {
      const problem = normalizeProblem(err);
      setConflictState({
        assetId,
        info: getProblemLockInfo(problem),
        rawError: problem,
      });
      return false;
    }
  }, [assetId, canAbortOtherLock, invalidateAsset]);

  // 5-minute heartbeat while open and checked out in this tab (§4.2.3)
  useEffect(() => {
    if (!assetId || !canType || heartbeatIntervalMs <= 0) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      void (async () => {
        try {
          const renewed = await heartbeatMutRef.current.mutateAsync({
            path: { asset_id: assetId },
          });
          setLockOverride({ assetId, lock: renewed });
        } catch (err) {
          const problem = normalizeProblem(err);
          if (problem.status === 409) {
            setLockOverride({ assetId, lock: null });
            setLockLostAssetId(assetId);
            setConflictState({
              assetId,
              info: getProblemLockInfo(problem),
              rawError: problem,
            });
            onReleaseTab();
          }
        }
      })();
    }, heartbeatIntervalMs);

    return () => {
      window.clearInterval(timer);
    };
  }, [assetId, canType, heartbeatIntervalMs, onReleaseTab]);

  const clearConflict = useCallback(() => {
    setConflictState(null);
  }, []);

  const markLockLostExternally = useCallback(() => {
    if (!assetId) return;
    setLockOverride(null);
    setLockLostAssetId(assetId);
    onReleaseTab();
  }, [assetId, onReleaseTab]);

  return {
    activeLock,
    canType,
    lockedByMeOnServer,
    lockedByMeOtherSession,
    lockedByOther,
    lockedByName,
    lockedExpiresAt,
    lockLostOnHeartbeat,
    canAbortOtherLock,
    conflictError: activeConflict?.rawError ?? null,
    isBusy:
      checkoutMut.isPending ||
      checkinMut.isPending ||
      abortMut.isPending,
    checkoutNow,
    checkinNow,
    abortCheckoutNow,
    markLockLostExternally,
    clearConflict,
  };
}
