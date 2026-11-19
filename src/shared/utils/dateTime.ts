function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

const LOCAL_DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Converts an ISO 8601 timestamp into a local `YYYY-MM-DDTHH:mm` value for `<input type="datetime-local">`.
 */
export function isoToLocalDateTimeInput(iso: string | null | undefined): string {
  if (!iso) {
    return '';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/**
 * Serializes a local `datetime-local` input string to ISO 8601 preserving the browser timezone offset.
 * Empty or invalid inputs map to `null` (which clears the deadline on PATCH).
 */
export function localDateTimeInputToIsoWithOffset(
  localValue: string | null | undefined,
): string | null {
  if (!localValue) {
    return null;
  }
  const trimmed = localValue.trim();
  if (!trimmed) {
    return null;
  }

  let date: Date;
  const match = LOCAL_DATETIME_RE.exec(trimmed);
  if (match) {
    const [, y, m, d, hh, mm, ss] = match;
    date = new Date(
      Number(y),
      Number(m) - 1,
      Number(d),
      Number(hh),
      Number(mm),
      ss ? Number(ss) : 0,
    );
  } else {
    date = new Date(trimmed);
  }

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absOffset = Math.abs(offsetMinutes);
  const offsetHours = pad2(Math.floor(absOffset / 60));
  const offsetMins = pad2(absOffset % 60);

  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}${sign}${offsetHours}:${offsetMins}`;
}

/**
 * Formats an ISO 8601 date-time string for display in the user's browser timezone.
 */
export function formatDisplayDateTime(
  iso: string | null | undefined,
  locale?: string,
): string {
  if (!iso) {
    return '—';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }

  return date.toLocaleString(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Formats a relative deadline offset in minutes (negative means before deadline).
 */
export function formatRelativeMinutes(minutes: number): string {
  if (minutes > 0) {
    return `+${minutes} min`;
  }
  return `${minutes} min`;
}
