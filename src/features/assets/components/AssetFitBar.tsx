import { Alert, Badge, Box, Group, Skeleton, Stack, Text } from '@mantine/core';
import { IconAlertTriangle, IconCheck, IconLayoutBoard } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { AssetDetail } from '@/shared/api/generated';
import { readAssetFitOptions } from '@/shared/api/generated/@tanstack/react-query.gen';

interface AssetFitBarProps {
  asset: AssetDetail;
}

/** Displays F13 `placed_page_range`, article frame capacities, and Write-to-Fit status. */
export function AssetFitBar({ asset }: AssetFitBarProps) {
  const { t } = useTranslation();

  const fitQuery = useQuery({
    ...readAssetFitOptions({ path: { asset_id: asset.id } }),
    enabled: asset.asset_type === 'article',
  });

  const fit = fitQuery.data ?? null;

  return (
    <Box
      p="xs"
      style={{
        border: '1px solid var(--mp-border)',
        borderRadius: 'var(--mantine-radius-sm)',
      }}
    >
      <Stack gap="xs">
        <Group justify="space-between" align="center" wrap="wrap" gap="xs">
          <Group gap="xs" wrap="wrap">
            <Badge
              size="sm"
              variant="light"
              color={asset.placed_page_range ? 'conecta' : 'gray'}
              leftSection={<IconLayoutBoard size={12} />}
            >
              {asset.placed_page_range
                ? t('assets.fit.placedRange', { range: asset.placed_page_range })
                : t('assets.fit.unplaced')}
            </Badge>

            {fit && fit.char_capacity !== null ? (
              <Text size="xs" fw={600} className="mp-tabular">
                {t('assets.fit.capacitySummary', {
                  chars: fit.char_count,
                  capacity: fit.char_capacity,
                })}
              </Text>
            ) : null}

            {fit?.status === 'fits' ? (
              <Badge size="sm" color="globo" variant="light" leftSection={<IconCheck size={12} />}>
                {t('assets.fit.fitsOk')}
              </Badge>
            ) : null}
          </Group>

          {fit && fit.frames.length > 0 ? (
            <Group gap={4} wrap="wrap">
              {fit.frames.map((frame) => (
                <Badge key={frame.id} size="xs" variant="outline" color="gray" className="mp-tabular">
                  {t('assets.fit.framePill', {
                    page: frame.page_number,
                    cap: frame.char_capacity,
                  })}
                  {frame.overset_chars > 0
                    ? t('assets.fit.frameOverset', { overset: frame.overset_chars })
                    : ''}
                </Badge>
              ))}
            </Group>
          ) : null}
        </Group>

        {asset.asset_type === 'article' && fitQuery.isPending ? <Skeleton height={24} /> : null}

        {fit?.status === 'overset' ? (
          <Alert color="alerta" variant="light" icon={<IconAlertTriangle size={16} />} py="xs">
            <Text size="xs" fw={600} className="mp-tabular">
              {t('assets.fit.oversetAlert', { diff: fit.difference ?? 0 })}
            </Text>
          </Alert>
        ) : null}

        {fit?.status === 'short' ? (
          <Alert color="sol" variant="light" icon={<IconAlertTriangle size={16} />} py="xs">
            <Text size="xs" fw={600} className="mp-tabular">
              {t('assets.fit.shortAlert', { diff: Math.abs(fit.difference ?? 0) })}
            </Text>
          </Alert>
        ) : null}
      </Stack>
    </Box>
  );
}
