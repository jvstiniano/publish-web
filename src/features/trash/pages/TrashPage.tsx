import {
  Badge,
  Box,
  Button,
  Group,
  Modal,
  Paper,
  Select,
  Skeleton,
  Stack,
  Text,
  Title,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconRestore, IconTrashX } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useActiveEditorialScope } from '@/app/context/useActiveEditorialScope';
import { AssetTypeIcon } from '@/features/assets/components/AssetTypeIcon';
import { ASSET_TYPES, type AssetType } from '@/features/assets/constants';
import type { TrashItem } from '@/shared/api/generated';
import {
  listTrashOptions,
  purgeAssetMutation,
  restoreAssetMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { useIsBrandAdmin, usePermissions } from '@/shared/permissions/usePermissions';
import { PaginationFooter } from '@/shared/ui/PaginationFooter';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

const PAGE_LIMIT = 50;

interface TrashItemRowProps {
  item: TrashItem;
  isRestoring: boolean;
  isPurging: boolean;
  onRestore: (assetId: number) => void;
  onRequestPurge: (item: TrashItem) => void;
}

function TrashItemRow({
  item,
  isRestoring,
  isPurging,
  onRestore,
  onRequestPurge,
}: TrashItemRowProps) {
  const { t } = useTranslation();
  const permissions = usePermissions({
    brandId: item.brand_id,
    issueId: item.issue_id,
    sectionId: item.section_id,
  });
  const isBrandAdmin = useIsBrandAdmin(item.brand_id);

  const canRestore = permissions.has('delete');
  const canPurge = isBrandAdmin;

  return (
    <Paper
      data-testid={`trash-item-${item.id}`}
      p="sm"
      withBorder
      style={{ borderColor: 'var(--mp-border)' }}
    >
      <Group justify="space-between" align="center" wrap="wrap" gap="sm">
        <Stack gap={4}>
          <Group gap="xs" wrap="wrap">
            <AssetTypeIcon assetType={item.asset_type} size={18} />
            <Text size="sm" fw={600}>
              {item.name}
            </Text>
            <Badge size="xs" variant="outline" color="gray">
              {t(`workflow.assetTypes.${item.asset_type}`, { defaultValue: item.asset_type })}
            </Badge>

            {item.purge_after !== null ? (
              <Badge size="xs" variant="light" color="sol" className="mp-tabular">
                {t('trash.purgeOn', {
                  date: new Date(item.purge_after).toLocaleDateString(),
                })}
              </Badge>
            ) : item.has_permanent_version ? (
              <Badge size="xs" variant="light" color="conecta">
                {t('trash.permanentNoAutoPurge')}
              </Badge>
            ) : (
              <Badge size="xs" variant="light" color="gray">
                {t('trash.noAutoPurge')}
              </Badge>
            )}
          </Group>

          <Text size="xs" c="dimmed" className="mp-tabular">
            {t('trash.deletedAt')}: {new Date(item.deleted_at).toLocaleString()} ·{' '}
            {t('trash.deletedBy', { id: item.deleted_by })}
          </Text>
        </Stack>

        <Group gap="xs" wrap="wrap">
          <Tooltip label={t('trash.noPermRestore')} disabled={canRestore}>
            <span>
              <Button
                size="xs"
                variant="light"
                leftSection={<IconRestore size={14} />}
                disabled={!canRestore}
                loading={isRestoring}
                onClick={() => onRestore(item.id)}
              >
                {t('trash.restore')}
              </Button>
            </span>
          </Tooltip>

          <Tooltip label={t('trash.noPermPurge')} disabled={canPurge}>
            <span>
              <Button
                size="xs"
                variant="light"
                color="alerta"
                leftSection={<IconTrashX size={14} />}
                disabled={!canPurge}
                loading={isPurging}
                onClick={() => onRequestPurge(item)}
              >
                {t('trash.purge')}
              </Button>
            </span>
          </Tooltip>
        </Group>
      </Group>
    </Paper>
  );
}

/** F15 Trash workspace for restoring deleted assets or permanently purging them as admin. */
export function TrashPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const {
    brands,
    channels,
    issues,
    effectiveBrandId,
    effectiveChannelId,
    effectiveIssueId,
    selectBrand,
    selectChannel,
    selectIssue,
  } = useActiveEditorialScope();

  const [offset, setOffset] = useState(0);
  const [filterType, setFilterType] = useState<string | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<TrashItem | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);

  const trashQuery = useQuery({
    ...listTrashOptions({
      query: {
        brand_id: effectiveBrandId ?? undefined,
        issue_id: effectiveIssueId ?? undefined,
        asset_type: (filterType as AssetType | null) ?? undefined,
        limit: PAGE_LIMIT,
        offset,
      },
    }),
    enabled: Boolean(effectiveBrandId),
    placeholderData: (previousData) => previousData,
  });

  const restoreMut = useMutation({
    ...restoreAssetMutation(),
    onSuccess: async () => {
      setActionError(null);
      await Promise.all([
        invalidateQueryById(queryClient, 'listTrash'),
        invalidateQueryById(queryClient, 'listAssets'),
        invalidateQueryById(queryClient, 'listMembers'),
        invalidateQueryById(queryClient, 'listAnnotations'),
      ]);
      notifications.show({ color: 'globo', message: t('trash.restored') });
    },
    onError: (err) => setActionError(err),
  });

  const purgeMut = useMutation({
    ...purgeAssetMutation(),
    onSuccess: async () => {
      setActionError(null);
      setPurgeTarget(null);
      await Promise.all([
        invalidateQueryById(queryClient, 'listTrash'),
        invalidateQueryById(queryClient, 'listAssets'),
        invalidateQueryById(queryClient, 'readFlatplan'),
        invalidateQueryById(queryClient, 'listPlacements'),
        invalidateQueryById(queryClient, 'readAssetFit'),
      ]);
      notifications.show({ color: 'globo', message: t('trash.purged') });
    },
    onError: (err) => {
      setPurgeTarget(null);
      setActionError(err);
    },
  });

  const items = trashQuery.data?.items ?? [];
  const total = trashQuery.data?.total ?? 0;

  const typeOptions = ASSET_TYPES.map((type) => ({
    value: type,
    label: t(`workflow.assetTypes.${type}`),
  }));

  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-end" wrap="wrap">
        <Box>
          <Title order={2}>{t('trash.title')}</Title>
          <Text size="sm" c="dimmed">
            {t('trash.subtitle')}
          </Text>
        </Box>

        <Group gap="xs" wrap="wrap">
          <Select
            aria-label={t('context.brand')}
            placeholder={t('context.brand')}
            size="xs"
            w={160}
            value={effectiveBrandId ? String(effectiveBrandId) : null}
            onChange={(val) => {
              if (val) {
                selectBrand(Number(val));
                setOffset(0);
              }
            }}
            data={brands.map((b) => ({ value: String(b.id), label: b.name }))}
          />
          <Select
            aria-label={t('context.channel')}
            placeholder={t('context.channel')}
            size="xs"
            w={140}
            value={effectiveChannelId ? String(effectiveChannelId) : null}
            onChange={(val) => {
              if (val) {
                selectChannel(Number(val));
                setOffset(0);
              }
            }}
            data={channels.map((c) => ({ value: String(c.id), label: c.name }))}
          />
          <Select
            aria-label={t('context.issue')}
            placeholder={t('context.issue')}
            size="xs"
            w={160}
            clearable
            value={effectiveIssueId ? String(effectiveIssueId) : null}
            onChange={(val) => {
              if (val) selectIssue(Number(val));
              setOffset(0);
            }}
            data={issues.map((i) => ({ value: String(i.id), label: i.name }))}
          />
          <Select
            aria-label={t('assets.assetType')}
            placeholder={t('assets.allTypes')}
            clearable
            size="xs"
            w={160}
            data={typeOptions}
            value={filterType}
            onChange={(val) => {
              setFilterType(val);
              setOffset(0);
            }}
          />
        </Group>
      </Group>

      {actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {trashQuery.isPending ? (
          <Stack gap="xs">
            <Skeleton height={52} />
            <Skeleton height={52} />
          </Stack>
        ) : trashQuery.isError ? (
          <ProblemAlert error={trashQuery.error} onRetry={() => void trashQuery.refetch()} />
        ) : items.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('trash.empty')}
          </Text>
        ) : (
          <Stack gap="sm">
            {items.map((item) => (
              <TrashItemRow
                key={item.id}
                item={item}
                isRestoring={restoreMut.isPending}
                isPurging={purgeMut.isPending}
                onRestore={(assetId) => restoreMut.mutate({ path: { asset_id: assetId } })}
                onRequestPurge={(target) => setPurgeTarget(target)}
              />
            ))}

            <PaginationFooter
              total={total}
              limit={PAGE_LIMIT}
              offset={offset}
              onChangeOffset={setOffset}
            />
          </Stack>
        )}
      </Paper>

      <Modal
        opened={Boolean(purgeTarget)}
        onClose={() => setPurgeTarget(null)}
        transitionProps={{ duration: 0 }}
        title={
          purgeTarget
            ? t('trash.purgeConfirmTitle', { name: purgeTarget.name })
            : t('trash.purge')
        }
      >
        <Stack gap="md">
          <Text size="sm">{t('trash.purgeConfirmBody')}</Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setPurgeTarget(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              color="alerta"
              loading={purgeMut.isPending}
              onClick={() => {
                if (!purgeTarget) return;
                purgeMut.mutate({ path: { asset_id: purgeTarget.id } });
              }}
            >
              {t('trash.purge')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
