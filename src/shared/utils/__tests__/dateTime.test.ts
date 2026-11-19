import { describe, expect, it } from 'vitest';
import {
  formatDisplayDateTime,
  formatRelativeMinutes,
  isoToLocalDateTimeInput,
  localDateTimeInputToIsoWithOffset,
} from '@/shared/utils/dateTime';

describe('dateTime utilities (F20)', () => {
  it('converts ISO timestamps into local datetime-local strings without slicing UTC', () => {
    const iso = '2026-11-18T23:30:00Z';
    const localInput = isoToLocalDateTimeInput(iso);

    expect(localInput).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(new Date(localInput).getTime()).toBe(new Date(iso).getTime());

    expect(isoToLocalDateTimeInput(null)).toBe('');
    expect(isoToLocalDateTimeInput('')).toBe('');
    expect(isoToLocalDateTimeInput('invalid-date')).toBe('');
  });

  it('serializes datetime-local input to ISO 8601 with explicit timezone offset and maps empty to null', () => {
    const localInput = '2026-11-18T18:45';
    const serialized = localDateTimeInputToIsoWithOffset(localInput);

    expect(serialized).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00[+-]\d{2}:\d{2}$/);
    expect(new Date(serialized as string).getTime()).toBe(new Date(localInput).getTime());

    expect(localDateTimeInputToIsoWithOffset('')).toBeNull();
    expect(localDateTimeInputToIsoWithOffset('   ')).toBeNull();
    expect(localDateTimeInputToIsoWithOffset(null)).toBeNull();
    expect(localDateTimeInputToIsoWithOffset(undefined)).toBeNull();
  });

  it('formats display date-times and relative minute offsets cleanly', () => {
    expect(formatDisplayDateTime(null)).toBe('—');
    expect(formatDisplayDateTime('')).toBe('—');
    expect(formatDisplayDateTime('bad-date')).toBe('—');

    const formatted = formatDisplayDateTime('2026-11-18T23:30:00Z', 'es');
    expect(formatted).not.toBe('—');
    expect(formatted.length).toBeGreaterThan(4);

    expect(formatRelativeMinutes(-60)).toBe('-60 min');
    expect(formatRelativeMinutes(0)).toBe('0 min');
    expect(formatRelativeMinutes(45)).toBe('+45 min');
  });
});
