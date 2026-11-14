import { Button, Group, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';

interface PaginationFooterProps {
  total: number;
  limit: number;
  offset: number;
  onChangeOffset: (nextOffset: number) => void;
}

/** Server-backed pagination footer (`limit` / `offset` / `total`). */
export function PaginationFooter({
  total,
  limit,
  offset,
  onChangeOffset,
}: PaginationFooterProps) {
  const { t } = useTranslation();
  const start = total === 0 ? 0 : offset + 1;
  const end = Math.min(offset + limit, total);
  const canPrevious = offset > 0;
  const canNext = offset + limit < total;

  return (
    <Group justify="space-between" pt="sm" mt="xs" style={{ borderTop: '1px solid var(--mp-border)' }}>
      <Text size="xs" c="dimmed" className="mp-tabular">
        {t('common.total')}: {total} · {start}–{end}
      </Text>
      <Group gap="xs">
        <Button
          size="xs"
          variant="default"
          disabled={!canPrevious}
          onClick={() => onChangeOffset(Math.max(0, offset - limit))}
        >
          {t('common.previous')}
        </Button>
        <Button
          size="xs"
          variant="default"
          disabled={!canNext}
          onClick={() => onChangeOffset(offset + limit)}
        >
          {t('common.next')}
        </Button>
      </Group>
    </Group>
  );
}
