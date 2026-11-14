import { Badge } from '@mantine/core';
import { IconCircleCheck, IconPlugConnectedX, IconRefresh } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { healthOptions } from '@/shared/api/generated/@tanstack/react-query.gen';

/** Displays live API liveness from `GET /health`. */
export function HealthStatusBadge() {
  const { t } = useTranslation();
  const { data, isPending, isError } = useQuery({
    ...healthOptions(),
    retry: false,
    refetchInterval: 30_000,
  });

  if (isPending) {
    return (
      <Badge
        variant="light"
        color="gray"
        size="sm"
        leftSection={<IconRefresh size={12} />}
      >
        {t('health.checking')}
      </Badge>
    );
  }

  const ok = !isError && data?.status === 'ok';
  if (ok) {
    return (
      <Badge
        variant="light"
        color="globo"
        size="sm"
        leftSection={<IconCircleCheck size={12} />}
      >
        {t('health.online')}
      </Badge>
    );
  }

  return (
    <Badge
      variant="light"
      color="alerta"
      size="sm"
      leftSection={<IconPlugConnectedX size={12} />}
    >
      {t('health.offline')}
    </Badge>
  );
}
