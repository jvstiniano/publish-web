import {
  Badge,
  Box,
  Group,
  Paper,
  Progress,
  SimpleGrid,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  doPlacementsOverlap,
  getBookingStatusVisual,
  type GridPlacementRect,
  toPlacementRect,
} from '@/features/advertising/utils/adGrid';
import type { AdSpaceRead, BookingRead } from '@/shared/api/generated';

interface PageAdGridCanvasProps {
  adSpace: AdSpaceRead;
  pageFolio: string;
  bookings: Array<BookingRead>;
  showCancelled: boolean;
  selectedBookingId: number | null;
  placingBookingId: number | null;
  conflictZone: GridPlacementRect | null;
  onSelectBooking?: (bookingId: number) => void;
  onCellClick?: (colStart: number, rowStart: number) => void;
}

/** Interactive modular ad-space grid displaying placed ads, remaining editorial area, and 409 conflicts (F10). */
export function PageAdGridCanvas({
  adSpace,
  pageFolio,
  bookings,
  showCancelled,
  selectedBookingId,
  placingBookingId,
  conflictZone,
  onSelectBooking,
  onCellClick,
}: PageAdGridCanvasProps) {
  const { t } = useTranslation();

  const occupiedPercent =
    adSpace.total_modules > 0
      ? Math.min(100, Math.round((adSpace.occupied_modules / adSpace.total_modules) * 100))
      : 0;

  const gridBookings = useMemo(() => {
    const byId = new Map<number, BookingRead>();
    for (const b of adSpace.bookings) {
      byId.set(b.id, b);
    }
    for (const b of bookings) {
      if (b.assigned_page_id === adSpace.page_id) {
        byId.set(b.id, b);
      }
    }
    return Array.from(byId.values()).filter(
      (b) =>
        b.grid_col_start != null &&
        b.grid_row_start != null &&
        (showCancelled || b.status !== 'cancelled'),
    );
  }, [adSpace.bookings, adSpace.page_id, bookings, showCancelled]);

  const cells = useMemo(() => {
    const result: Array<{ col: number; row: number }> = [];
    for (let row = 1; row <= adSpace.modules_per_col; row += 1) {
      for (let col = 1; col <= adSpace.columns; col += 1) {
        result.push({ col, row });
      }
    }
    return result;
  }, [adSpace.columns, adSpace.modules_per_col]);

  return (
    <Stack gap="sm">
      <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Stack gap="xs">
          <Group justify="space-between" align="center">
            <Text fw={600} size="sm">
              {t('advertising.adSpaceTitle', { folio: pageFolio })}
            </Text>
            <Text size="xs" c="dimmed" className="mp-tabular">
              {`${adSpace.columns} × ${adSpace.modules_per_col} · ${adSpace.page_width_mm} × ${adSpace.page_height_mm} mm`}
            </Text>
          </Group>

          <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs" data-testid="ad-space-metrics">
            <Box>
              <Text size="xs" c="dimmed">
                {t('advertising.occupiedModules')}
              </Text>
              <Text size="sm" fw={700} className="mp-tabular">
                {`${adSpace.occupied_modules} / ${adSpace.total_modules}`}
              </Text>
            </Box>
            <Box>
              <Text size="xs" c="dimmed">
                {t('advertising.remainingModules')}
              </Text>
              <Text size="sm" fw={700} className="mp-tabular">
                {String(adSpace.remaining_modules)}
              </Text>
            </Box>
            <Box>
              <Text size="xs" c="dimmed">
                {t('advertising.occupiedAreaMm2')}
              </Text>
              <Text size="sm" fw={700} className="mp-tabular">
                {`${Math.round(adSpace.occupied_area_mm2)} mm²`}
              </Text>
            </Box>
            <Box>
              <Text size="xs" c="dimmed">
                {t('advertising.remainingAreaMm2')}
              </Text>
              <Text size="sm" fw={700} className="mp-tabular">
                {`${Math.round(adSpace.remaining_area_mm2)} mm²`}
              </Text>
            </Box>
          </SimpleGrid>

          <Progress value={occupiedPercent} color="conecta" size="sm" />
        </Stack>
      </Paper>

      {conflictZone ? (
        <Text size="xs" c="alerta" fw={600}>
          {t('advertising.gridConflictHint')}
        </Text>
      ) : null}

      <Box
        data-testid="page-ad-grid"
        p="xs"
        style={{
          border: '1px solid var(--mp-border)',
          borderRadius: 'var(--mantine-radius-sm)',
          background: 'var(--mp-surface-sunken)',
          display: 'grid',
          gridTemplateColumns: `repeat(${adSpace.columns}, minmax(32px, 1fr))`,
          gridTemplateRows: `repeat(${adSpace.modules_per_col}, 34px)`,
          gap: '2px',
          overflowX: 'auto',
        }}
      >
        {cells.map(({ col, row }) => (
          <UnstyledButton
            key={`cell-${col}-${row}`}
            type="button"
            aria-label={`Col ${col} Row ${row}`}
            onClick={() => onCellClick?.(col, row)}
            style={{
              gridColumn: `${col} / span 1`,
              gridRow: `${row} / span 1`,
              border: '1px dashed var(--mp-border)',
              borderRadius: '2px',
              background: placingBookingId ? 'var(--mp-surface)' : 'transparent',
              cursor: onCellClick ? 'pointer' : 'default',
              zIndex: 1,
            }}
          />
        ))}

        {gridBookings.map((booking) => {
          const rect = toPlacementRect(booking);
          if (!rect) return null;
          const visual = getBookingStatusVisual(booking.status);
          const isConflicting = conflictZone ? doPlacementsOverlap(rect, conflictZone) : false;
          const isSelected = booking.id === selectedBookingId || booking.id === placingBookingId;

          return (
            <Box
              key={`booking-${booking.id}`}
              role="button"
              tabIndex={0}
              data-conflict={isConflicting ? 'true' : undefined}
              className={visual.hatched ? 'mp-hatch' : undefined}
              onClick={() => onSelectBooking?.(booking.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectBooking?.(booking.id);
                }
              }}
              p={4}
              style={{
                gridColumn: `${rect.colStart} / span ${rect.colSpan}`,
                gridRow: `${rect.rowStart} / span ${rect.rowSpan}`,
                zIndex: 2,
                cursor: 'pointer',
                background: `var(--mantine-color-${visual.color}-light)`,
                border: isConflicting
                  ? '2px solid var(--mantine-color-alerta-filled)'
                  : isSelected
                    ? '2px solid var(--mp-primary)'
                    : '1px solid var(--mp-border-strong)',
                borderRadius: 'var(--mantine-radius-xs)',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <Text size="xs" fw={700} lineClamp={2}>
                {booking.advertiser_name}
              </Text>
              <Group gap={4} justify="space-between" wrap="nowrap">
                <Text size="xs" className="mp-tabular">
                  {`${booking.columns_width}×${booking.modules_height}`}
                </Text>
                <Badge size="xs" color={visual.color} variant={visual.variant}>
                  {t(`advertising.statuses.${booking.status}`)}
                </Badge>
              </Group>
            </Box>
          );
        })}

        {conflictZone ? (
          <Box
            data-conflict="true"
            style={{
              gridColumn: `${conflictZone.colStart} / span ${conflictZone.colSpan}`,
              gridRow: `${conflictZone.rowStart} / span ${conflictZone.rowSpan}`,
              zIndex: 3,
              pointerEvents: 'none',
              border: '2px dashed var(--mantine-color-alerta-filled)',
              background: 'var(--mantine-color-alerta-light)',
              opacity: 0.65,
              borderRadius: 'var(--mantine-radius-xs)',
            }}
          />
        ) : null}
      </Box>
    </Stack>
  );
}
