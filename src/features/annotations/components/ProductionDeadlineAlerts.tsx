import { Alert, Badge, Group, Stack, Text } from '@mantine/core';
import { IconAlertOctagon, IconAlertTriangle } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { listAnnotationsOptions } from '@/shared/api/generated/@tanstack/react-query.gen';
import { formatDisplayDateTime } from '@/shared/utils/dateTime';

interface ProductionDeadlineAlertsProps {
  assetId?: number;
  issuePageId?: number;
}

/**
 * Displays read-only F20 `deadline_alert` system notices for an asset or a flatplan page.
 * Does not poll on a client timer; refreshed by server-driven F19 SSE `deadline.alert_changed`
 * events and configuration/state mutations.
 */
export function ProductionDeadlineAlerts({
  assetId,
  issuePageId,
}: ProductionDeadlineAlertsProps) {
  const { t, i18n } = useTranslation();

  const alertsQuery = useQuery({
    ...listAnnotationsOptions({
      query: {
        annotation_type: 'deadline_alert',
        asset_id: assetId,
        issue_page_id: issuePageId,
        limit: 50,
        offset: 0,
      },
    }),
    enabled: assetId !== undefined || issuePageId !== undefined,
  });

  const alerts = alertsQuery.data?.items ?? [];
  if (alerts.length === 0) {
    return null;
  }

  return (
    <Stack gap="xs" data-testid="production-deadline-alerts">
      {alerts.map((alert) => {
        const isCritical = alert.severity === 'error';
        const color = isCritical ? 'alerta' : 'sol';

        return (
          <Alert
            key={alert.id}
            color={color}
            variant="light"
            icon={
              isCritical ? <IconAlertOctagon size={16} /> : <IconAlertTriangle size={16} />
            }
            title={
              <Group gap="xs" wrap="wrap">
                <Badge size="xs" color={color} variant="filled">
                  {isCritical
                    ? t('deadlines.criticalSeverity')
                    : t('deadlines.preventiveSeverity')}
                </Badge>
                <Badge size="xs" color="gray" variant="outline">
                  {t('annotations.systemAuthor')}
                </Badge>
                <Text size="xs" c="dimmed" className="mp-tabular">
                  {formatDisplayDateTime(alert.updated_at ?? alert.created_at, i18n.language)}
                </Text>
              </Group>
            }
          >
            <Text size="sm">{alert.message}</Text>
          </Alert>
        );
      })}
    </Stack>
  );
}
