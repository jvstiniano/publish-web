import type { BookingRead } from '@/shared/api/generated';

export type BookingStatus =
  | 'reserved'
  | 'placed'
  | 'art_received'
  | 'in_review'
  | 'approved'
  | 'cancelled';

export interface GridBounds {
  columns: number;
  modulesPerCol: number;
}

export interface GridPlacementRect {
  colStart: number;
  rowStart: number;
  colSpan: number;
  rowSpan: number;
}

export interface BookingStatusVisual {
  color: 'sol' | 'cielo' | 'conecta' | 'globo' | 'gray';
  variant: 'light' | 'filled' | 'outline';
  hatched: boolean;
}

/** Validates 1-based placement bounds against the active brand page grid. */
export function isPlacementWithinBounds(rect: GridPlacementRect, bounds: GridBounds): boolean {
  if (rect.colStart < 1 || rect.rowStart < 1 || rect.colSpan < 1 || rect.rowSpan < 1) {
    return false;
  }
  return (
    rect.colStart + rect.colSpan - 1 <= bounds.columns &&
    rect.rowStart + rect.rowSpan - 1 <= bounds.modulesPerCol
  );
}

/** Checks whether two 1-based grid placements intersect on at least one module cell. */
export function doPlacementsOverlap(a: GridPlacementRect, b: GridPlacementRect): boolean {
  return (
    a.colStart < b.colStart + b.colSpan &&
    a.colStart + a.colSpan > b.colStart &&
    a.rowStart < b.rowStart + b.rowSpan &&
    a.rowStart + a.rowSpan > b.rowStart
  );
}

/** Returns the next legal status step for `POST /ad-bookings/{id}/status`, or `null`. */
export function getNextBookingStatus(
  status: string,
): 'art_received' | 'in_review' | 'approved' | null {
  switch (status) {
    case 'placed':
      return 'art_received';
    case 'art_received':
      return 'in_review';
    case 'in_review':
      return 'approved';
    default:
      return null;
  }
}

/** Semantic theme token mapping for ad booking lifecycle states (Conecta §4.2). */
export function getBookingStatusVisual(status: string): BookingStatusVisual {
  switch (status) {
    case 'reserved':
      return { color: 'sol', variant: 'outline', hatched: false };
    case 'placed':
      return { color: 'cielo', variant: 'light', hatched: false };
    case 'art_received':
      return { color: 'cielo', variant: 'filled', hatched: false };
    case 'in_review':
      return { color: 'conecta', variant: 'light', hatched: false };
    case 'approved':
      return { color: 'globo', variant: 'filled', hatched: false };
    case 'cancelled':
      return { color: 'gray', variant: 'outline', hatched: true };
    default:
      return { color: 'gray', variant: 'light', hatched: false };
  }
}

/** Extracts a 1-based placement rectangle from a booking record if placed on a grid. */
export function toPlacementRect(
  booking: Pick<BookingRead, 'grid_col_start' | 'grid_row_start' | 'columns_width' | 'modules_height'>,
): GridPlacementRect | null {
  if (booking.grid_col_start == null || booking.grid_row_start == null) {
    return null;
  }
  return {
    colStart: booking.grid_col_start,
    rowStart: booking.grid_row_start,
    colSpan: booking.columns_width,
    rowSpan: booking.modules_height,
  };
}
