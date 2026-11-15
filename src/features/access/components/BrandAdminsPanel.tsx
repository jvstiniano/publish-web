import {
  ActionIcon,
  Button,
  Group,
  Paper,
  Select,
  Skeleton,
  Stack,
  Table,
  Text,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  addBrandAdminMutation,
  listBrandAdminsOptions,
  listGroupsOptions,
  removeBrandAdminMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

interface BrandAdminsPanelProps {
  brandId: number | null;
}

/** Manages groups holding full brand administrator privileges (`GET/PUT/DELETE /brands/{brand_id}/admins`). */
export function BrandAdminsPanel({ brandId }: BrandAdminsPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);

  const adminsQuery = useQuery({
    ...listBrandAdminsOptions({ path: { brand_id: brandId ?? 0 } }),
    enabled: Boolean(brandId),
  });

  const groupsQuery = useQuery(listGroupsOptions({ query: { limit: 100, offset: 0 } }));

  const groups = useMemo(() => groupsQuery.data?.items ?? [], [groupsQuery.data?.items]);
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const adminGroupIds = useMemo(
    () => new Set((adminsQuery.data ?? []).map((item) => item.group_id)),
    [adminsQuery.data],
  );

  const invalidateAdmins = () => invalidateQueryById(queryClient, 'listBrandAdmins');

  const addMut = useMutation({
    ...addBrandAdminMutation(),
    onSuccess: async () => {
      setActionError(null);
      setSelectedGroupId(null);
      await invalidateAdmins();
      notifications.show({ color: 'globo', message: t('accessMatrix.brandAdminAdded') });
    },
    onError: (err) => setActionError(err),
  });

  const removeMut = useMutation({
    ...removeBrandAdminMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateAdmins();
      notifications.show({ color: 'globo', message: t('accessMatrix.brandAdminRemoved') });
    },
    onError: (err) => setActionError(err),
  });

  if (!brandId) {
    return (
      <Text size="sm" c="dimmed">
        {t('accessMatrix.brandRequired')}
      </Text>
    );
  }

  const availableGroups = groups
    .filter((g) => !adminGroupIds.has(g.id))
    .map((g) => ({ value: String(g.id), label: g.name }));

  const items = adminsQuery.data ?? [];

  return (
    <Stack gap="md">
      <Text size="sm" c="dimmed">
        {t('accessMatrix.brandAdminsSubtitle')}
      </Text>

      <Group gap="xs" align="flex-end" wrap="wrap">
        <Select
          aria-label={t('accessMatrix.selectGroup')}
          placeholder={t('accessMatrix.selectGroup')}
          w={260}
          data={availableGroups}
          value={selectedGroupId}
          onChange={setSelectedGroupId}
        />
        <Button
          leftSection={<IconPlus size={16} />}
          disabled={!selectedGroupId}
          loading={addMut.isPending}
          onClick={() => {
            if (!selectedGroupId) return;
            addMut.mutate({
              path: { brand_id: brandId, group_id: Number(selectedGroupId) },
            });
          }}
        >
          {t('accessMatrix.addBrandAdmin')}
        </Button>
      </Group>

      {actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {adminsQuery.isPending ? (
          <Stack gap="xs">
            <Skeleton height={32} />
            <Skeleton height={32} />
          </Stack>
        ) : adminsQuery.isError ? (
          <ProblemAlert error={adminsQuery.error} onRetry={() => void adminsQuery.refetch()} />
        ) : items.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('common.empty')}
          </Text>
        ) : (
          <Table highlightOnHover verticalSpacing="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('accessMatrix.group')}</Table.Th>
                <Table.Th ta="right">{t('common.actions')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {items.map((admin) => {
                const groupName = groupById.get(admin.group_id)?.name ?? `#${admin.group_id}`;
                return (
                  <Table.Tr key={admin.group_id}>
                    <Table.Td fw={500}>{groupName}</Table.Td>
                    <Table.Td>
                      <Group justify="flex-end">
                        <Tooltip label={t('accessMatrix.removeBrandAdmin')}>
                          <ActionIcon
                            variant="subtle"
                            color="alerta"
                            aria-label={`${t('accessMatrix.removeBrandAdmin')} ${groupName}`}
                            onClick={() =>
                              removeMut.mutate({
                                path: { brand_id: brandId, group_id: admin.group_id },
                              })
                            }
                          >
                            <IconTrash size={16} />
                          </ActionIcon>
                        </Tooltip>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        )}
      </Paper>
    </Stack>
  );
}
