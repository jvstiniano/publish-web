import type { FlatplanAlertRead } from '@/shared/api/generated';

export const FLATPLAN_ALERTS_POLL_INTERVAL_MS = 60_000;

/** Stable composite row key for F20 commercial alerts (`booking_id` + `kind`). */
export function getCommercialAlertKey(alert: FlatplanAlertRead): string {
  return `${alert.booking_id}:${alert.kind}`;
}
