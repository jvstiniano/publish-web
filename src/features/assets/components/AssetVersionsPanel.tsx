import {
  Badge,
  Box,
  Button,
  Group,
  Paper,
  Select,
  Skeleton,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconGitCompare, IconRestore } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  diffVersionsOptions,
  listVersionsOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { restoreVersion } from '@/shared/api/generated/sdk.gen';
import { executeWithCheckoutRetry } from '@/features/assets/hooks/useAssetLock';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { PaginationFooter } from '@/shared/ui/PaginationFooter';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

const PAGE_LIMIT = 50;

interface AssetVersionsPanelProps {
  assetId: number;
  canEdit: boolean;
  ensureCheckout?: () => Promise<unknown>;
}

/** Version timeline along "el hilo", unified plain-content diff, and version restore (F08). */
export function AssetVersionsPanel({ assetId, canEdit, ensureCheckout }: AssetVersionsPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [fromVersionId, setFromVersionId] = useState<string | null>(null);
  const [toVersionId, setToVersionId] = useState<string | null>(null);
  const [showDiff, setShowDiff] = useState(false);
  const [actionError, setActionError] = useState<unknown>(null);

  const versionsQuery = useQuery(
    listVersionsOptions({
      path: { asset_id: assetId },
      query: { limit: PAGE_LIMIT, offset },
    }),
  );

  const versions = versionsQuery.data?.items ?? [];
  const total = versionsQuery.data?.total ?? 0;

  const effectiveFromId = fromVersionId ?? (versions[1] ? String(versions[1].id) : versions[0] ? String(versions[0].id) : null);
  const effectiveToId = toVersionId ?? (versions[0] ? String(versions[0].id) : null);

  const diffQuery = useQuery({
    ...diffVersionsOptions({
      path: { asset_id: assetId },
      query: {
        from_version_id: Number(effectiveFromId ?? 0),
        to_version_id: Number(effectiveToId ?? 0),
      },
    }),
    enabled: showDiff && Boolean(effectiveFromId && effectiveToId),
  });

  const restoreMut = useMutation({
    mutationFn: (vars: { path: { asset_id: number; version_id: number } }) =>
      executeWithCheckoutRetry(ensureCheckout, async () => {
        const { data } = await restoreVersion({ ...vars, throwOnError: true });
        return data;
      }),
    onSuccess: async () => {
      setActionError(null);
      await Promise.all([
        invalidateQueryById(queryClient, 'readAsset'),
        invalidateQueryById(queryClient, 'listVersions'),
        invalidateQueryById(queryClient, 'listAssets'),
        invalidateQueryById(queryClient, 'readAssetFit'),
      ]);
      notifications.show({ color: 'globo', message: t('assets.versions.restored') });
    },
    onError: (err) => setActionError(err),
  });

  const versionOptions = versions.map((v) => ({
    value: String(v.id),
    label: `v${v.major_version}.${v.minor_version} (#${v.id})`,
  }));

  return (
    <Stack gap="md">
      {actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Stack gap="sm">
          <Group gap="xs" align="flex-end" wrap="wrap">
            <Select
              label={t('assets.versions.compareFrom')}
              size="xs"
              w={180}
              data={versionOptions}
              value={effectiveFromId}
              onChange={(val) => {
                setFromVersionId(val);
                setShowDiff(false);
              }}
            />
            <Select
              label={t('assets.versions.compareTo')}
              size="xs"
              w={180}
              data={versionOptions}
              value={effectiveToId}
              onChange={(val) => {
                setToVersionId(val);
                setShowDiff(false);
              }}
            />
            <Button
              size="xs"
              variant="light"
              leftSection={<IconGitCompare size={14} />}
              disabled={!effectiveFromId || !effectiveToId}
              onClick={() => setShowDiff(true)}
            >
              {t('assets.versions.compareAction')}
            </Button>
          </Group>

          {showDiff ? (
            diffQuery.isPending ? (
              <Skeleton height={60} />
            ) : diffQuery.isError ? (
              <ProblemAlert error={diffQuery.error} onRetry={() => void diffQuery.refetch()} />
            ) : !diffQuery.data?.diff ? (
              <Text size="xs" c="dimmed">
                {t('assets.versions.emptyDiff')}
              </Text>
            ) : (
              <Box
                p="xs"
                style={{
                  border: '1px solid var(--mp-border)',
                  borderRadius: 'var(--mantine-radius-sm)',
                  background: 'var(--mp-surface-sunken)',
                  overflowX: 'auto',
                }}
              >
                {diffQuery.data.diff.split('\n').map((line, idx) => {
                  const isAdd = line.startsWith('+') && !line.startsWith('+++');
                  const isDel = line.startsWith('-') && !line.startsWith('---');
                  const background = isAdd
                    ? 'var(--mantine-color-globo-light)'
                    : isDel
                      ? 'var(--mantine-color-alerta-light)'
                      : 'transparent';
                  return (
                    <Text
                      key={`diff-line-${idx}`}
                      size="xs"
                      className="mp-mono"
                      style={{
                        background,
                        paddingInline: '6px',
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      {line}
                    </Text>
                  );
                })}
              </Box>
            )
          ) : null}
        </Stack>
      </Paper>

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Stack gap="sm">
          <Text fw={600} size="sm">
            {t('assets.versions.title')}
          </Text>

          {versionsQuery.isPending ? (
            <Stack gap="xs">
              <Skeleton height={44} />
              <Skeleton height={44} />
            </Stack>
          ) : versionsQuery.isError ? (
            <ProblemAlert error={versionsQuery.error} onRetry={() => void versionsQuery.refetch()} />
          ) : versions.length === 0 ? (
            <Text size="sm" c="dimmed">
              {t('assets.versions.noVersions')}
            </Text>
          ) : (
            <Box
              pl="md"
              style={{
                borderLeft: '2px solid var(--mp-border-strong)',
              }}
            >
              <Stack gap="sm" data-testid="asset-versions-timeline">
                {versions.map((ver, index) => (
                  <Box
                    key={ver.id}
                    pos="relative"
                    p="xs"
                    style={{
                      border: '1px solid var(--mp-border)',
                      borderRadius: 'var(--mantine-radius-sm)',
                    }}
                  >
                    <Box
                      style={{
                        position: 'absolute',
                        left: '-23px',
                        top: '14px',
                        width: '10px',
                        height: '10px',
                        borderRadius: '50%',
                        background: index === 0 ? 'var(--mp-primary)' : 'var(--mp-surface)',
                        border: '2px solid var(--mp-primary)',
                      }}
                    />
                    <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                      <Group gap="xs">
                        <Badge
                          color={index === 0 ? 'conecta' : 'gray'}
                          variant={index === 0 ? 'filled' : 'light'}
                          className="mp-tabular"
                        >
                          {t('assets.versionBadge', {
                            major: ver.major_version,
                            minor: ver.minor_version,
                          })}
                        </Badge>
                        <Text size="sm" fw={500}>
                          {ver.comment ?? ver.slugline}
                        </Text>
                        <Text size="xs" c="dimmed" className="mp-tabular">
                          {new Date(ver.created_at).toLocaleString()}
                        </Text>
                      </Group>

                      <Tooltip label={t('assets.noPermRestore')} disabled={canEdit}>
                        <span>
                          <Button
                            size="xs"
                            variant="subtle"
                            leftSection={<IconRestore size={14} />}
                            disabled={!canEdit}
                            loading={restoreMut.isPending}
                            onClick={() =>
                              restoreMut.mutate({
                                path: { asset_id: assetId, version_id: ver.id },
                              })
                            }
                          >
                            {t('assets.versions.restoreAction')}
                          </Button>
                        </span>
                      </Tooltip>
                    </Group>
                  </Box>
                ))}
              </Stack>
            </Box>
          )}

          <PaginationFooter
            total={total}
            limit={PAGE_LIMIT}
            offset={offset}
            onChangeOffset={setOffset}
          />
        </Stack>
      </Paper>
    </Stack>
  );
}
