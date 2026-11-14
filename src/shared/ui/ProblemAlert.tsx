import { Alert, Button, Collapse, Group, Stack, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconAlertCircle, IconAlertTriangle, IconLock, IconRefresh } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { normalizeProblem } from '@/shared/api/problem';

interface ProblemAlertProps {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}

/** Displays RFC 9457 Problem errors consistently according to Conecta §10 patterns. */
export function ProblemAlert({ error, onRetry, title }: ProblemAlertProps) {
  const { t } = useTranslation();
  const [detailOpened, { toggle }] = useDisclosure(false);

  if (!error) {
    return null;
  }

  const problem = normalizeProblem(error);
  const status = problem.status;

  let color: 'alerta' | 'sol' = 'alerta';
  let Icon = IconAlertCircle;
  let message = t('errors.unexpected');

  if (status === 403) {
    Icon = IconLock;
    message = t('errors.forbidden');
  } else if (status === 404) {
    message = t('errors.notFound');
  } else if (status === 409) {
    color = 'sol';
    Icon = IconAlertTriangle;
    message = t('errors.conflict');
  } else if (status === 422) {
    message = t('errors.validation');
  }

  return (
    <Alert
      color={color}
      variant="light"
      icon={<Icon size={18} stroke={1.75} />}
      title={title ?? problem.title}
      role="alert"
    >
      <Stack gap="xs">
        <Text size="sm">{message}</Text>
        <Group gap="xs">
          {problem.detail && (
            <Button variant="subtle" size="xs" color={color} onClick={toggle}>
              {t('errors.technicalDetail')}
            </Button>
          )}
          {status >= 500 && onRetry && (
            <Button
              variant="light"
              size="xs"
              color={color}
              leftSection={<IconRefresh size={14} />}
              onClick={onRetry}
            >
              {t('errors.retry')}
            </Button>
          )}
        </Group>
        {problem.detail && (
          <Collapse expanded={detailOpened}>
            <Text size="xs" c="dimmed" className="mp-mono">
              {problem.detail}
              {problem.instance ? ` (${problem.instance})` : ''}
            </Text>
          </Collapse>
        )}
      </Stack>
    </Alert>
  );
}
