import { useMemo, useState } from 'react';
import { Badge, Box, Group, Paper, Select, Stack, Text, UnstyledButton } from '@mantine/core';
import { IconArrowRight, IconMinus, IconPlus } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import type { ArticleField } from '@/features/redaccion/constants';
import type { TrackChangeItem } from '@/features/redaccion/extensions/trackChanges';
import { formatDisplayDateTime } from '@/shared/utils/dateTime';

export interface CambiosPanelProps {
  changes: TrackChangeItem[];
  currentUserId: number | null;
  onJumpToField: (field: ArticleField) => void;
}

const ALL_AUTHORS = '__all__';
const LOCAL_UNSAVED_AUTHOR = '__local__';

/**
 * Read-only Track Changes inspection panel (§4.7, R-D4):
 * - Lists insertions and deletions by author and date across all fields.
 * - Filters by author and jumps to the marked field on click.
 * - Intentionally has NO Accept or Reject buttons (server applies marks on permanent version).
 */
export function CambiosPanel({
  changes,
  currentUserId,
  onJumpToField,
}: CambiosPanelProps) {
  const { t } = useTranslation();
  const [authorFilter, setAuthorFilter] = useState<string>(ALL_AUTHORS);

  const authorOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const item of changes) {
      if (item.userId === null) {
        seen.set(LOCAL_UNSAVED_AUTHOR, t('redaccion.cambios.unsavedLocalAuthor'));
      } else {
        const key = String(item.userId);
        if (!seen.has(key)) {
          seen.set(
            key,
            item.userId === currentUserId
              ? t('redaccion.cambios.authorMe', { id: item.userId })
              : t('redaccion.cambios.authorUser', { id: item.userId }),
          );
        }
      }
    }

    return [
      { value: ALL_AUTHORS, label: t('redaccion.cambios.allAuthors') },
      ...Array.from(seen.entries()).map(([value, label]) => ({ value, label })),
    ];
  }, [changes, currentUserId, t]);

  const filtered = useMemo(() => {
    if (authorFilter === ALL_AUTHORS) return changes;
    if (authorFilter === LOCAL_UNSAVED_AUTHOR) {
      return changes.filter((c) => c.userId === null);
    }
    const targetId = Number(authorFilter);
    return changes.filter((c) => c.userId === targetId);
  }, [authorFilter, changes]);

  return (
    <Stack gap="sm" data-testid="redaccion-cambios-panel">
      <Text size="xs" c="dimmed">
        {t('redaccion.cambios.readOnlyHint')}
      </Text>

      {changes.length > 0 ? (
        <Select
          size="xs"
          label={t('redaccion.cambios.filterByAuthor')}
          data={authorOptions}
          value={authorFilter}
          onChange={(val) => setAuthorFilter(val ?? ALL_AUTHORS)}
          comboboxProps={{ withinPortal: false }}
        />
      ) : null}

      {filtered.length === 0 ? (
        <Text size="xs" c="dimmed" ta="center" py="md" data-testid="redaccion-cambios-empty">
          {t('redaccion.cambios.empty')}
        </Text>
      ) : (
        <Stack gap="xs">
          {filtered.map((item) => {
            const authorLabel =
              item.userId === null
                ? t('redaccion.cambios.unsavedLocalAuthor')
                : item.userId === currentUserId
                  ? t('redaccion.cambios.authorMe', { id: item.userId })
                  : t('redaccion.cambios.authorUser', { id: item.userId });

            return (
              <UnstyledButton
                key={item.key}
                onClick={() => onJumpToField(item.field)}
                data-testid={`redaccion-cambio-item-${item.field}`}
                style={{ width: '100%', textAlign: 'left' }}
              >
                <Paper
                  p="xs"
                  withBorder
                  style={{
                    backgroundColor: 'var(--mp-surface)',
                    borderColor: 'var(--mp-border)',
                  }}
                >
                  <Group justify="space-between" align="center" mb={4} wrap="nowrap">
                    <Group gap={6} wrap="nowrap">
                      <Badge
                        size="xs"
                        variant="light"
                        color={item.kind === 'insertion' ? 'globo' : 'alerta'}
                        leftSection={
                          item.kind === 'insertion' ? <IconPlus size={10} /> : <IconMinus size={10} />
                        }
                      >
                        {item.kind === 'insertion'
                          ? t('redaccion.cambios.insertion')
                          : t('redaccion.cambios.deletion')}
                      </Badge>
                      <Text size="xs" fw={600}>
                        {t(`redaccion.editor.fields.${item.field}`)}
                      </Text>
                    </Group>
                    <IconArrowRight size={12} aria-hidden="true" />
                  </Group>

                  <Box
                    mb={4}
                    px={6}
                    py={2}
                    style={{
                      borderRadius: 'var(--mantine-radius-xs)',
                      backgroundColor: 'var(--mp-bg)',
                    }}
                  >
                    <Text
                      size="xs"
                      lineClamp={2}
                      td={item.kind === 'deletion' ? 'line-through' : undefined}
                    >
                      {item.text}
                    </Text>
                  </Box>

                  <Group justify="space-between" gap="xs">
                    <Text size="xs" c="dimmed">
                      {authorLabel}
                    </Text>
                    {item.createdAt ? (
                      <Text size="xs" c="dimmed" className="mp-tabular">
                        {formatDisplayDateTime(item.createdAt)}
                      </Text>
                    ) : null}
                  </Group>
                </Paper>
              </UnstyledButton>
            );
          })}
        </Stack>
      )}
    </Stack>
  );
}
