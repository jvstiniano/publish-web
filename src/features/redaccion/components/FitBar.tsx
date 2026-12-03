import { Badge, Box, Group, Loader, Text, Tooltip } from '@mantine/core';
import { IconAlertTriangle, IconRulerMeasure } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { ARTICLE_FIELDS, type ArticleField } from '@/features/redaccion/constants';
import type { LocalTextCounts } from '@/features/redaccion/hooks/useComposeFit';
import type { ComposeFitRead, FieldFitRead } from '@/shared/api/generated';

export interface FitBarProps {
  fit: ComposeFitRead | null;
  isCalculating: boolean;
  isEngineUnavailable: boolean;
  error: unknown;
  localCounts: LocalTextCounts;
}

function getStatusColor(status: FieldFitRead['status']): string {
  switch (status) {
    case 'overset':
      return 'alerta';
    case 'short':
      return 'sol';
    case 'fits':
    default:
      return 'gray';
  }
}

function formatDeltaLines(delta: number): string {
  if (delta > 0) return `+${delta}`;
  return String(delta);
}

function isArticleField(value: string | null): value is ArticleField {
  return value !== null && (ARTICLE_FIELDS as readonly string[]).includes(value);
}

/**
 * Always-visible text-fit bar (§4.5):
 * - Displays per placed field: lines used/available, ΔL (`delta_lines`), and `overflow_chars`.
 * - Colors by status: `fits` neutral, `overset` danger (`alerta`), `short` warning (`sol`).
 * - Handles `method === 'estimated'` with character capacity + reason.
 * - Shows «Sin ubicar» + local character/word counts when `fields` is empty.
 */
export function FitBar({
  fit,
  isCalculating,
  isEngineUnavailable,
  error,
  localCounts,
}: FitBarProps) {
  const { t } = useTranslation();

  const fields = fit?.fields ?? [];
  const isUnplaced = Boolean(fit && fields.length === 0);

  return (
    <Box
      px="md"
      py={6}
      data-testid="redaccion-fit-bar"
      aria-live="polite"
      style={{
        backgroundColor: 'var(--mp-surface)',
        borderBottom: '1px solid var(--mp-border)',
      }}
    >
      <Group justify="space-between" align="center" wrap="wrap" gap="xs">
        <Group gap="xs" wrap="wrap" align="center">
          <Group gap={4} wrap="nowrap">
            <IconRulerMeasure size={14} aria-hidden="true" />
            <Text size="xs" fw={600} c="dimmed">
              {t('redaccion.fitBar.label')}
            </Text>
          </Group>

          {isEngineUnavailable ? (
            <Badge
              size="sm"
              variant="light"
              color="sol"
              leftSection={<IconAlertTriangle size={12} />}
              data-testid="redaccion-fit-engine-unavailable"
            >
              {t('redaccion.fitBar.engineUnavailable')}
            </Badge>
          ) : null}

          {isUnplaced ? (
            <Group gap="xs" data-testid="redaccion-fit-unplaced">
              <Badge size="sm" variant="light" color="gray">
                {t('redaccion.fitBar.unplaced')}
              </Badge>
              <Text size="xs" c="dimmed" className="mp-tabular">
                {t('redaccion.fitBar.localCounts', {
                  words: localCounts.words,
                  chars: localCounts.chars,
                })}
              </Text>
            </Group>
          ) : fields.length > 0 ? (
            fields.map((fieldFit) => {
              const fieldKey = fieldFit.field ?? 'whole';
              const fieldLabel = isArticleField(fieldFit.field)
                ? t(`redaccion.editor.fields.${fieldFit.field}`)
                : t('redaccion.fitBar.wholeArticle');
              const color = getStatusColor(fieldFit.status);

              if (fieldFit.method === 'estimated' || fieldFit.lines_used === null) {
                const badge = (
                  <Badge
                    key={fieldKey}
                    size="sm"
                    variant="light"
                    color={color}
                    className="mp-tabular"
                    data-testid={`redaccion-fit-field-${fieldKey}`}
                    data-fit-status={fieldFit.status}
                    data-fit-method="estimated"
                  >
                    {fieldLabel}: {t('redaccion.fitBar.estimatedCapacity', {
                      chars: fieldFit.char_count,
                      capacity: fieldFit.char_capacity,
                    })}
                    {fieldFit.overflow_chars > 0
                      ? ` (${t('redaccion.fitBar.overflowChars', { count: fieldFit.overflow_chars })})`
                      : ''}
                  </Badge>
                );

                return fieldFit.reason ? (
                  <Tooltip key={fieldKey} label={fieldFit.reason}>
                    <span>{badge}</span>
                  </Tooltip>
                ) : (
                  badge
                );
              }

              const deltaText =
                fieldFit.delta_lines !== null
                  ? `ΔL ${formatDeltaLines(fieldFit.delta_lines)}`
                  : '';

              return (
                <Badge
                  key={fieldKey}
                  size="sm"
                  variant="light"
                  color={color}
                  className="mp-tabular"
                  data-testid={`redaccion-fit-field-${fieldKey}`}
                  data-fit-status={fieldFit.status}
                  data-fit-method="engine"
                >
                  {fieldLabel}: {fieldFit.lines_used}/{fieldFit.lines_available ?? '—'}{' '}
                  {t('redaccion.fitBar.linesUnit')}
                  {deltaText ? ` · ${deltaText}` : ''}
                  {fieldFit.overflow_chars > 0
                    ? ` · ${t('redaccion.fitBar.overflowChars', { count: fieldFit.overflow_chars })}`
                    : ''}
                </Badge>
              );
            })
          ) : !isCalculating && !isEngineUnavailable && error ? (
            <Text size="xs" c="dimmed">
              {t('redaccion.fitBar.localCounts', {
                words: localCounts.words,
                chars: localCounts.chars,
              })}
            </Text>
          ) : !fit && !isEngineUnavailable ? (
            <Text size="xs" c="dimmed" className="mp-tabular">
              {t('redaccion.fitBar.localCounts', {
                words: localCounts.words,
                chars: localCounts.chars,
              })}
            </Text>
          ) : null}
        </Group>

        {isCalculating ? (
          <Group gap={6} wrap="nowrap" data-testid="redaccion-fit-calculating">
            <Loader size={12} />
            <Text size="xs" c="dimmed">
              {t('redaccion.fitBar.calculating')}
            </Text>
          </Group>
        ) : null}
      </Group>
    </Box>
  );
}
