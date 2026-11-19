import { Badge } from '@mantine/core';
import { IconFileAlert, IconMapPinOff } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import type { FlatplanAlertRead } from '@/shared/api/generated';

interface CommercialAlertBadgeProps {
  alert: FlatplanAlertRead;
  showBookingId?: boolean;
}

/**
 * Renders a single API-evaluated F20 commercial alert (`pending_placement` or `missing_artwork`)
 * using semantic theme tokens with icon + text (never color alone).
 */
export function CommercialAlertBadge({
  alert,
  showBookingId = false,
}: CommercialAlertBadgeProps) {
  const { t } = useTranslation();
  const isPendingPlacement = alert.kind === 'pending_placement';
  const color = isPendingPlacement ? 'sol' : 'alerta';
  const icon = isPendingPlacement ? <IconMapPinOff size={12} /> : <IconFileAlert size={12} />;
  const kindLabel = t(`deadlines.commercial.${alert.kind}`);
  const label = showBookingId
    ? `${t('deadlines.bookingLabel', { id: alert.booking_id })} · ${kindLabel}`
    : kindLabel;

  return (
    <Badge
      size="xs"
      variant="light"
      color={color}
      leftSection={icon}
      className="mp-tabular"
    >
      {label}
    </Badge>
  );
}
