import { useCallback, useEffect, useRef, useState } from 'react';
import { MAQUETACION_RESERVATION_RENEW_MS } from '@/features/maquetacion/constants';
import type { Problem, ReservationRead } from '@/shared/api/generated';
import { releaseCanvas, reserveCanvas } from '@/shared/api/generated/sdk.gen';
import { getProblemLockInfo, normalizeProblem } from '@/shared/api/problem';

export type ReservationStatus =
  | 'free'
  | 'reserving'
  | 'owned'
  | 'reserved_by_other'
  | 'no_permission'
  | 'lost_on_renewal';

export interface ReservationHolderInfo {
  holderName: string | null;
  holderId: number | null;
  expiresAt: string | null;
  detail: string;
}

export interface UseMaquetacionReservationOptions {
  pageId: number;
  canEditGeometry: boolean;
  isBlockedByOtherTab: boolean;
  onClaimTab: () => void;
  onReleaseTab: () => void;
  renewIntervalMs?: number;
}

export interface UseMaquetacionReservationResult {
  status: ReservationStatus;
  reservation: ReservationRead | null;
  holderInfo: ReservationHolderInfo | null;
  lastError: Problem | null;
  /** True when this user currently owns an active reservation in this tab. */
  hasActiveReservation: boolean;
  /** True when the user can initiate an implicit reservation on first edit. */
  canTriggerImplicitReserve: boolean;
  /** Explicitly acquires the reservation (Reservar button). */
  reserve: () => Promise<ReservationRead | null>;
  /**
   * Ensures a reservation is active (implicit reservation on first edit, §4.1.3).
   * Returns the active reservation or null if acquisition failed/blocked.
   */
  ensureReservation: () => Promise<ReservationRead | null>;
  /** Releases the active reservation (Liberar button / unmount). */
  release: () => Promise<void>;
  /** Marks reservation lost (e.g. external 409) without discarding unsaved local state. */
  markReservationLost: (problem: Problem) => void;
}

function extractHolderInfo(problem: Problem): ReservationHolderInfo {
  const lockInfo = getProblemLockInfo(problem);
  const raw = problem as unknown as Record<string, unknown>;
  const holderName =
    lockInfo.fullName ??
    (typeof raw.locked_by_username === 'string' ? raw.locked_by_username : null) ??
    (typeof raw.reserved_by_username === 'string' ? raw.reserved_by_username : null) ??
    (typeof raw.holder_name === 'string' ? raw.holder_name : null);
  const holderId =
    lockInfo.userId ??
    (typeof raw.reserved_by_user_id === 'number' ? raw.reserved_by_user_id : null);
  const expiresAt =
    (typeof raw.expires_at === 'string' ? raw.expires_at : null) ?? lockInfo.lockedAt;
  return {
    holderName,
    holderId,
    expiresAt,
    detail: problem.detail ?? problem.title,
  };
}

/**
 * Manages page canvas reservation lifecycle per `docs/contrato_modulo_maquetacion.md` §4.1:
 * - Opens in read-only (`status: 'free'`).
 * - Supports explicit reservation (`reserve`) and implicit reservation on first edit (`ensureReservation`).
 * - Renews every 10 minutes via `PUT .../reservation`.
 * - On `409` renewal failure, switches to read-only (`lost_on_renewal`) preserving unsaved local edits.
 * - Releases on unmount via `DELETE .../reservation/{reservation_id}`.
 */
export function useMaquetacionReservation({
  pageId,
  canEditGeometry,
  isBlockedByOtherTab,
  onClaimTab,
  onReleaseTab,
  renewIntervalMs = MAQUETACION_RESERVATION_RENEW_MS,
}: UseMaquetacionReservationOptions): UseMaquetacionReservationResult {
  const [status, setStatus] = useState<ReservationStatus>('free');
  const [reservation, setReservation] = useState<ReservationRead | null>(null);
  const [holderInfo, setHolderInfo] = useState<ReservationHolderInfo | null>(null);
  const [lastError, setLastError] = useState<Problem | null>(null);

  const reservationRef = useRef<ReservationRead | null>(null);
  const inflightReserveRef = useRef<Promise<ReservationRead | null> | null>(null);

  useEffect(() => {
    reservationRef.current = reservation;
  }, [reservation]);

  const acquire = useCallback(
    async (isRenewal: boolean): Promise<ReservationRead | null> => {
      if (!canEditGeometry) {
        setStatus('no_permission');
        return null;
      }
      if (isBlockedByOtherTab) {
        return null;
      }
      if (inflightReserveRef.current) {
        return inflightReserveRef.current;
      }

      if (!isRenewal) {
        setStatus('reserving');
      }
      setLastError(null);

      const promise = (async () => {
        try {
          const result = await reserveCanvas({
            path: { page_id: pageId },
            throwOnError: false,
          });

          if ('error' in result && result.error !== undefined) {
            const problem = normalizeProblem(result.error, result.response?.status ?? 500);
            setLastError(problem);
            if (problem.status === 409) {
              setReservation(null);
              reservationRef.current = null;
              setHolderInfo(extractHolderInfo(problem));
              setStatus(isRenewal ? 'lost_on_renewal' : 'reserved_by_other');
              onReleaseTab();
              return null;
            }
            if (problem.status === 403) {
              setReservation(null);
              reservationRef.current = null;
              setStatus('no_permission');
              onReleaseTab();
              return null;
            }
            if (!isRenewal) {
              setStatus('free');
            }
            return null;
          }

          if (!result.data) {
            if (!isRenewal) setStatus('free');
            return null;
          }

          reservationRef.current = result.data;
          setReservation(result.data);
          setHolderInfo(null);
          setStatus('owned');
          onClaimTab();
          return result.data;
        } catch (err) {
          const problem = normalizeProblem(err);
          setLastError(problem);
          if (problem.status === 409) {
            setReservation(null);
            reservationRef.current = null;
            setHolderInfo(extractHolderInfo(problem));
            setStatus(isRenewal ? 'lost_on_renewal' : 'reserved_by_other');
            onReleaseTab();
          } else if (problem.status === 403) {
            setReservation(null);
            reservationRef.current = null;
            setStatus('no_permission');
            onReleaseTab();
          } else if (!isRenewal) {
            setStatus('free');
          }
          return null;
        } finally {
          inflightReserveRef.current = null;
        }
      })();

      inflightReserveRef.current = promise;
      return promise;
    },
    [canEditGeometry, isBlockedByOtherTab, onClaimTab, onReleaseTab, pageId],
  );

  const reserve = useCallback(() => acquire(false), [acquire]);

  const ensureReservation = useCallback(async (): Promise<ReservationRead | null> => {
    if (isBlockedByOtherTab || !canEditGeometry) {
      return null;
    }
    if (reservationRef.current && status === 'owned') {
      return reservationRef.current;
    }
    if (status === 'reserved_by_other' || status === 'lost_on_renewal') {
      return null;
    }
    return acquire(false);
  }, [acquire, canEditGeometry, isBlockedByOtherTab, status]);

  const release = useCallback(async () => {
    const active = reservationRef.current;
    reservationRef.current = null;
    setReservation(null);
    setStatus('free');
    onReleaseTab();

    if (!active) return;
    try {
      await releaseCanvas({
        path: {
          page_id: pageId,
          reservation_id: active.reservation_id,
        },
        throwOnError: false,
      });
    } catch {
      // Best-effort release
    }
  }, [onReleaseTab, pageId]);

  const markReservationLost = useCallback(
    (problem: Problem) => {
      reservationRef.current = null;
      setReservation(null);
      setHolderInfo(extractHolderInfo(problem));
      setLastError(problem);
      setStatus('lost_on_renewal');
      onReleaseTab();
    },
    [onReleaseTab],
  );

  // Renew active reservation every 10 minutes (§4.1.3)
  useEffect(() => {
    if (status !== 'owned' || !reservation || isBlockedByOtherTab) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      void acquire(true);
    }, renewIntervalMs);
    return () => {
      window.clearInterval(timer);
    };
  }, [acquire, isBlockedByOtherTab, renewIntervalMs, reservation, status]);

  // Demote local reservation when another tab claims editing
  const isDemoted = isBlockedByOtherTab && status === 'owned';
  const effectiveStatus: ReservationStatus = isDemoted ? 'free' : status;
  const effectiveReservation = isDemoted ? null : reservation;

  useEffect(() => {
    if (!isDemoted) {
      return undefined;
    }
    reservationRef.current = null;
    const timer = window.setTimeout(() => {
      setReservation(null);
      setStatus('free');
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [isDemoted]);

  // Release reservation on unmount (§4.1.3)
  useEffect(() => {
    return () => {
      const active = reservationRef.current;
      if (active) {
        void releaseCanvas({
          path: {
            page_id: pageId,
            reservation_id: active.reservation_id,
          },
          throwOnError: false,
        }).catch(() => undefined);
      }
    };
  }, [pageId]);

  return {
    status: effectiveStatus,
    reservation: effectiveReservation,
    holderInfo,
    lastError,
    hasActiveReservation:
      effectiveStatus === 'owned' && Boolean(effectiveReservation) && !isBlockedByOtherTab,
    canTriggerImplicitReserve:
      canEditGeometry &&
      !isBlockedByOtherTab &&
      (effectiveStatus === 'free' || effectiveStatus === 'owned'),
    reserve,
    ensureReservation,
    release,
    markReservationLost,
  };
}
