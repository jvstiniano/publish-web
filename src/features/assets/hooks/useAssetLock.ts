import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  abortCheckoutMutation,
  checkinAssetMutation,
  checkoutAssetMutation,
  heartbeatAssetMutation,
  readAssetQueryKey,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import type { AssetDetail, LockRead } from '@/shared/api/generated';
import { getProblemCode, getProblemLockInfo, normalizeProblem, type ProblemLockInfo } from '@/shared/api/problem';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { useSession } from '@/shared/auth/sessionStore';
import { useIsBrandAdmin } from '@/shared/permissions/usePermissions';

const MIN_HEARTBEAT_MS = 15_000;
const MAX_HEARTBEAT_MS = 10 * 60_000;

/** Retries an asset write once after acquiring checkout when the API reports `asset_not_checked_out`. */
export async function executeWithCheckoutRetry<T>(
  checkoutNow: (() => Promise<unknown>) | undefined,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (err) {
    const problem = normalizeProblem(err);
    if (
      checkoutNow &&
      problem.status === 409 &&
      getProblemCode(problem) === 'asset_not_checked_out'
    ) {
      await checkoutNow();
      return await run();
    }
    throw err;
  }
}

export interface AssetLockController {
  activeLock: LockRead | null;
  holdsLock: boolean;
  lockedByOther: boolean;
  lockedByName: string | null;
  lockedSince: string | null;
  isBrandAdmin: boolean;
  isPending: boolean;
  conflictError: unknown;
  checkoutNow: () => Promise<LockRead>;
  checkinNow: () => void;
  abortCheckoutNow: () => void;
  heartbeatNow: () => void;
}

/** Manages F11 check-out, periodic heartbeat, check-in, and admin abort-checkout for an open asset. */
export function useAssetLock(asset: AssetDetail | null, canEdit: boolean): AssetLockController {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { claims } = useSession();
  const currentUserId = claims?.sub ? Number(claims.sub) : null;
  const isBrandAdmin = useIsBrandAdmin(asset?.brand_id ?? null);

  const [lockOverride, setLockOverride] = useState<{ assetId: number; lock: LockRead | null } | null>(null);
  const [conflictState, setConflictState] = useState<{
    assetId: number;
    info: ProblemLockInfo;
    rawError: unknown;
  } | null>(null);
  const [releasedState, setReleasedState] = useState<{ assetId: number; released: boolean } | null>(null);
  const autoAttemptedAssetIdRef = useRef<number | null>(null);

  const assetId = asset?.id ?? null;

  const activeLock = useMemo<LockRead | null>(() => {
    if (!asset) return null;
    if (lockOverride && lockOverride.assetId === asset.id) {
      return lockOverride.lock;
    }
    return asset.lock ?? null;
  }, [asset, lockOverride]);

  const activeConflict = conflictState && assetId !== null && conflictState.assetId === assetId ? conflictState : null;
  const manuallyReleased = releasedState !== null && assetId !== null && releasedState.assetId === assetId && releasedState.released;

  const holdsLock = Boolean(
    activeLock && currentUserId !== null && activeLock.user_id === currentUserId,
  );
  const lockedByOther = Boolean(
    (activeLock && currentUserId !== null && activeLock.user_id !== currentUserId) ||
      activeConflict?.info.code === 'asset_locked',
  );

  const lockedByName =
    activeLock && currentUserId !== null && activeLock.user_id !== currentUserId
      ? activeLock.full_name
      : activeConflict?.info.fullName ??
        (activeConflict?.info.userId ? `#${activeConflict.info.userId}` : null);

  const lockedSince =
    activeLock && currentUserId !== null && activeLock.user_id !== currentUserId
      ? activeLock.locked_at
      : activeConflict?.info.lockedAt ?? null;

  const checkoutMut = useMutation({
    ...checkoutAssetMutation(),
    onSuccess: (lock, vars) => {
      const targetId = vars.path.asset_id;
      setLockOverride({ assetId: targetId, lock });
      setConflictState(null);
      setReleasedState({ assetId: targetId, released: false });
      queryClient.setQueryData<AssetDetail>(
        readAssetQueryKey({ path: { asset_id: targetId } }),
        (prev) => (prev ? { ...prev, lock } : prev),
      );
    },
    onError: (err, vars) => {
      const targetId = vars.path.asset_id;
      const problem = normalizeProblem(err);
      const info = getProblemLockInfo(problem);
      if (problem.status === 409 && info.code === 'asset_locked') {
        setLockOverride({ assetId: targetId, lock: null });
        setConflictState({ assetId: targetId, info, rawError: err });
      }
    },
  });

  const heartbeatMut = useMutation({
    ...heartbeatAssetMutation(),
    onSuccess: (lock, vars) => {
      const targetId = vars.path.asset_id;
      setLockOverride({ assetId: targetId, lock });
      setConflictState(null);
    },
    onError: (err, vars) => {
      const targetId = vars.path.asset_id;
      const problem = normalizeProblem(err);
      const info = getProblemLockInfo(problem);
      if (problem.status === 409 && (info.code === 'asset_locked' || info.code === 'asset_not_checked_out')) {
        setLockOverride({ assetId: targetId, lock: null });
        if (info.code === 'asset_locked') {
          setConflictState({ assetId: targetId, info, rawError: err });
        }
      }
    },
  });

  const checkinMut = useMutation({
    ...checkinAssetMutation(),
    onSuccess: async (_data, vars) => {
      const targetId = vars.path.asset_id;
      setLockOverride({ assetId: targetId, lock: null });
      setConflictState(null);
      setReleasedState({ assetId: targetId, released: true });
      await invalidateQueryById(queryClient, 'readAsset');
      notifications.show({ color: 'globo', message: t('assets.lock.checkedIn') });
    },
    onError: (err, vars) => {
      const targetId = vars.path.asset_id;
      const problem = normalizeProblem(err);
      if (problem.status === 409 && getProblemCode(problem) === 'asset_not_checked_out') {
        setLockOverride({ assetId: targetId, lock: null });
        setReleasedState({ assetId: targetId, released: true });
      }
    },
  });

  const abortMut = useMutation({
    ...abortCheckoutMutation(),
    onSuccess: async (_data, vars) => {
      const targetId = vars.path.asset_id;
      setLockOverride({ assetId: targetId, lock: null });
      setConflictState(null);
      setReleasedState({ assetId: targetId, released: true });
      await invalidateQueryById(queryClient, 'readAsset');
      notifications.show({ color: 'globo', message: t('assets.lock.aborted') });
    },
  });

  const { mutate: triggerCheckout, mutateAsync: triggerCheckoutAsync } = checkoutMut;
  const { mutate: triggerHeartbeat } = heartbeatMut;
  const { mutate: triggerCheckin } = checkinMut;
  const { mutate: triggerAbort } = abortMut;

  const existingLockUserId = asset?.lock?.user_id ?? null;

  // Automatically acquire/renew lock when opening an editable asset not held by another user.
  useEffect(() => {
    if (!assetId || !canEdit || manuallyReleased) {
      return;
    }
    if (autoAttemptedAssetIdRef.current === assetId) {
      return;
    }
    if (existingLockUserId !== null && currentUserId !== null && existingLockUserId !== currentUserId) {
      autoAttemptedAssetIdRef.current = assetId;
      return;
    }
    autoAttemptedAssetIdRef.current = assetId;
    triggerCheckout({
      path: { asset_id: assetId },
      body: { lock_mode: 'edit', app_name: 'MyPublish Web' },
    });
  }, [assetId, canEdit, currentUserId, existingLockUserId, manuallyReleased, triggerCheckout]);

  // Schedule periodic heartbeat at half the remaining TTL while holding the lock.
  useEffect(() => {
    if (!assetId || !holdsLock || !activeLock?.expires_at) {
      return;
    }
    const expiresMs = new Date(activeLock.expires_at).getTime();
    const delayMs = Number.isNaN(expiresMs)
      ? 5 * 60_000
      : Math.min(MAX_HEARTBEAT_MS, Math.max(MIN_HEARTBEAT_MS, Math.floor((expiresMs - Date.now()) / 2)));

    const timer = window.setTimeout(() => {
      triggerHeartbeat({ path: { asset_id: assetId } });
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [activeLock?.expires_at, assetId, holdsLock, triggerHeartbeat]);

  const checkoutNow = useCallback(async (): Promise<LockRead> => {
    if (!assetId) {
      throw new Error('No active asset selected');
    }
    return triggerCheckoutAsync({
      path: { asset_id: assetId },
      body: { lock_mode: 'edit', app_name: 'MyPublish Web' },
    });
  }, [assetId, triggerCheckoutAsync]);

  const checkinNow = useCallback(() => {
    if (!assetId) return;
    triggerCheckin({ path: { asset_id: assetId } });
  }, [assetId, triggerCheckin]);

  const abortCheckoutNow = useCallback(() => {
    if (!assetId) return;
    triggerAbort({ path: { asset_id: assetId } });
  }, [assetId, triggerAbort]);

  const heartbeatNow = useCallback(() => {
    if (!assetId) return;
    triggerHeartbeat({ path: { asset_id: assetId } });
  }, [assetId, triggerHeartbeat]);

  return {
    activeLock,
    holdsLock,
    lockedByOther,
    lockedByName,
    lockedSince,
    isBrandAdmin,
    isPending:
      checkoutMut.isPending ||
      checkinMut.isPending ||
      abortMut.isPending ||
      heartbeatMut.isPending,
    conflictError: activeConflict?.rawError ?? abortMut.error ?? checkinMut.error ?? null,
    checkoutNow,
    checkinNow,
    abortCheckoutNow,
    heartbeatNow,
  };
}
