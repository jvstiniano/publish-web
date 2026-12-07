import { useMemo, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Group,
  Paper,
  Select,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core';
import { IconGitCompare, IconHistory, IconRestore } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { AssetDetail } from '@/shared/api/generated';
import {
  diffVersionsOptions,
  listUsersOptions,
  listVersionsOptions,
  listVersionsQueryKey,
  readAssetQueryKey,
  restoreVersionMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { formatDisplayDateTime } from '@/shared/utils/dateTime';

export interface HistorialPanelProps {
  assetId: number;
  /** Restore requires own checkout (§4.10, §6). */
  canRestore: boolean;
  onVersionRestored: (asset: AssetDetail) => void;
}

/**
 * Version history panel (§4.10):
 * - Lists versions (`GET /assets/{id}/versions`).
 * - Compares any two versions (`GET /assets/{id}/versions/diff`, plain-text unified diff).
 * - Restores a version (`POST /assets/{id}/versions/{version_id}/restore`) requiring own checkout.
 */
export function HistorialPanel({
  assetId,
  canRestore,
  onVersionRestored,
}: HistorialPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const [fromVersionId, setFromVersionId] = useState<string | null>(null);
  const [toVersionId, setToVersionId] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<unknown>(null);

  const versionsQuery = useQuery({
    ...listVersionsOptions({ path: { asset_id: assetId } }),
    enabled: assetId > 0,
  });

  const versions = useMemo(() => versionsQuery.data?.items ?? [], [versionsQuery.data?.items]);
  const needsUserDirectory = versions.some((v) => !v.created_by_display_name);

  const usersQuery = useQuery({
    ...listUsersOptions({ query: { limit: 200, offset: 0 } }),
    enabled: assetId > 0 && needsUserDirectory,
    retry: false,
  });

  const usersById = useMemo(() => {
    const map = new Map<number, string>();
    for (const u of usersQuery.data?.items ?? []) {
      const label = u.full_name?.trim() || u.username;
      if (label) map.set(u.id, label);
    }
    return map;
  }, [usersQuery.data?.items]);

  const versionOptions = useMemo(
    () =>
      versions.map((v) => ({
        value: String(v.id),
        label: `v${v.major_version}.${v.minor_version}${v.is_permanent ? ' ★' : ''}`,
      })),
    [versions],
  );

  const parsedFrom = fromVersionId ? Number(fromVersionId) : null;
  const parsedTo = toVersionId ? Number(toVersionId) : null;
  const canQueryDiff = Boolean(parsedFrom && parsedTo && parsedFrom !== parsedTo);

  const diffQuery = useQuery({
    ...diffVersionsOptions({
      path: { asset_id: assetId },
      query: {
        from_version_id: parsedFrom ?? 0,
        to_version_id: parsedTo ?? 0,
      },
    }),
    enabled: canQueryDiff,
  });

  const restoreMut = useMutation({
    ...restoreVersionMutation(),
    onSuccess: async (restoredAsset) => {
      setRestoreError(null);
      await queryClient.invalidateQueries({
        queryKey: readAssetQueryKey({ path: { asset_id: assetId } }),
      });
      await queryClient.invalidateQueries({
        queryKey: listVersionsQueryKey({ path: { asset_id: assetId } }),
      });
      onVersionRestored(restoredAsset);
    },
    onError: (err) => setRestoreError(err),
  });

  return (
    <Stack gap="sm" data-testid="redaccion-historial-panel">
      {versions.length >= 2 ? (
        <Paper p="xs" withBorder style={{ backgroundColor: 'var(--mp-surface)' }}>
          <Stack gap="xs">
            <Group gap={4}>
              <IconGitCompare size={14} aria-hidden="true" />
              <Text size="xs" fw={600}>
                {t('redaccion.historial.compareTitle')}
              </Text>
            </Group>
            <Group grow gap="xs">
              <Select
                size="xs"
                label={t('redaccion.historial.fromLabel')}
                placeholder={t('redaccion.historial.selectVersion')}
                data={versionOptions}
                value={fromVersionId}
                onChange={setFromVersionId}
                comboboxProps={{ withinPortal: false }}
              />
              <Select
                size="xs"
                label={t('redaccion.historial.toLabel')}
                placeholder={t('redaccion.historial.selectVersion')}
                data={versionOptions}
                value={toVersionId}
                onChange={setToVersionId}
                comboboxProps={{ withinPortal: false }}
              />
            </Group>

            {canQueryDiff ? (
              diffQuery.isPending ? (
                <Text size="xs" c="dimmed">
                  {t('redaccion.historial.loadingDiff')}
                </Text>
              ) : diffQuery.isError ? (
                <ProblemAlert error={diffQuery.error} />
              ) : (
                <Box
                  component="pre"
                  p="xs"
                  m={0}
                  data-testid="redaccion-historial-diff"
                  className="mp-mono"
                  style={{
                    fontSize: '0.75rem',
                    whiteSpace: 'pre-wrap',
                    overflowX: 'auto',
                    maxHeight: 220,
                    backgroundColor: 'var(--mp-bg)',
                    borderRadius: 'var(--mantine-radius-xs)',
                    border: '1px solid var(--mp-border)',
                  }}
                >
                  {diffQuery.data?.diff?.trim()
                    ? diffQuery.data.diff
                    : t('redaccion.historial.noDiff')}
                </Box>
              )
            ) : null}
          </Stack>
        </Paper>
      ) : null}

      {restoreError ? <ProblemAlert error={restoreError} /> : null}
      {versionsQuery.isError ? (
        <ProblemAlert error={versionsQuery.error} onRetry={() => void versionsQuery.refetch()} />
      ) : null}

      {versions.length === 0 && !versionsQuery.isPending ? (
        <Text size="xs" c="dimmed" ta="center" py="md" data-testid="redaccion-historial-empty">
          {t('redaccion.historial.empty')}
        </Text>
      ) : (
        <Stack gap="xs">
          {versions.map((version, index) => {
            const previousVersion = versions[index + 1];

            return (
              <Paper
                key={version.id}
                p="xs"
                withBorder
                data-testid={`redaccion-version-${version.id}`}
                style={{ backgroundColor: 'var(--mp-surface)' }}
              >
                <Group justify="space-between" align="center" mb={4}>
                  <Group gap={6}>
                    <IconHistory size={13} aria-hidden="true" />
                    <Badge size="xs" variant="outline" className="mp-tabular">
                      v{version.major_version}.{version.minor_version}
                    </Badge>
                    {version.is_permanent ? (
                      <Badge size="xs" variant="light" color="conecta">
                        {t('redaccion.historial.permanentBadge')}
                      </Badge>
                    ) : null}
                  </Group>
                  <Text size="xs" c="dimmed" className="mp-tabular">
                    {formatDisplayDateTime(version.created_at)}
                  </Text>
                </Group>

                {version.comment ? (
                  <Text size="xs" mb={4}>
                    {version.comment}
                  </Text>
                ) : null}

                <Group justify="space-between" align="center" mt={4}>
                  <Text size="xs" c="dimmed">
                    {version.created_by_display_name ??
                      usersById.get(version.created_by) ??
                      t('redaccion.cambios.authorUser', { id: version.created_by })}
                  </Text>

                  <Group gap={4}>
                    {previousVersion ? (
                      <Button
                        size="compact-xs"
                        variant="subtle"
                        onClick={() => {
                          setFromVersionId(String(previousVersion.id));
                          setToVersionId(String(version.id));
                        }}
                      >
                        {t('redaccion.historial.diffWithPrev')}
                      </Button>
                    ) : null}

                    <Tooltip
                      label={t('redaccion.historial.restoreRequiresCheckout')}
                      disabled={canRestore}
                    >
                      <span>
                        <Button
                          size="compact-xs"
                          variant="light"
                          color="conecta"
                          leftSection={<IconRestore size={12} />}
                          disabled={!canRestore}
                          loading={restoreMut.isPending}
                          onClick={() =>
                            restoreMut.mutate({
                              path: { asset_id: assetId, version_id: version.id },
                            })
                          }
                          data-testid={`redaccion-version-restore-${version.id}`}
                        >
                          {t('redaccion.historial.restoreAction')}
                        </Button>
                      </span>
                    </Tooltip>
                  </Group>
                </Group>
              </Paper>
            );
          })}
        </Stack>
      )}
    </Stack>
  );
}
