import {
  ActionIcon,
  Badge,
  Button,
  Divider,
  Group,
  NumberInput,
  Paper,
  Radio,
  Select,
  Skeleton,
  Stack,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconLink, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AssetTypeIcon } from '@/features/assets/components/AssetTypeIcon';
import type { AssetRead } from '@/shared/api/generated';
import {
  addMemberMutation,
  createTaskMutation,
  listAssetsOptions,
  listGroupsOptions,
  listMembersOptions,
  listUsersOptions,
  removeMemberMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

interface DossierMembersTasksPanelProps {
  asset: AssetRead;
  brandId: number | null;
  canEdit: boolean;
}

/** Manages dossier linked member assets and exclusive user/group routed tasks (F08). */
export function DossierMembersTasksPanel({
  asset,
  brandId,
  canEdit,
}: DossierMembersTasksPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [candidateAssetId, setCandidateAssetId] = useState<string | null>(null);
  const [taskName, setTaskName] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [routeTargetType, setRouteTargetType] = useState<'none' | 'user' | 'group'>('none');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [fallbackTargetId, setFallbackTargetId] = useState<number | ''>('');
  const [actionError, setActionError] = useState<unknown>(null);

  const membersQuery = useQuery(listMembersOptions({ path: { asset_id: asset.id } }));
  const tasksQuery = useQuery(
    listMembersOptions({ path: { asset_id: asset.id }, query: { asset_type: 'task' } }),
  );
  const candidateAssetsQuery = useQuery({
    ...listAssetsOptions({
      query: { brand_id: brandId ?? undefined, limit: 100, offset: 0 },
    }),
    enabled: Boolean(brandId),
  });
  const usersQuery = useQuery({
    ...listUsersOptions({ query: { limit: 100, offset: 0 } }),
    retry: false,
  });
  const groupsQuery = useQuery({
    ...listGroupsOptions({ query: { limit: 100, offset: 0 } }),
    retry: false,
  });

  const invalidateMembers = () => invalidateQueryById(queryClient, 'listMembers');

  const addMemberMut = useMutation({
    ...addMemberMutation(),
    onSuccess: async () => {
      setActionError(null);
      setCandidateAssetId(null);
      await invalidateMembers();
      notifications.show({ color: 'globo', message: t('assets.dossier.memberAdded') });
    },
    onError: (err) => setActionError(err),
  });

  const removeMemberMut = useMutation({
    ...removeMemberMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateMembers();
      notifications.show({ color: 'globo', message: t('assets.dossier.memberRemoved') });
    },
    onError: (err) => setActionError(err),
  });

  const createTaskMut = useMutation({
    ...createTaskMutation(),
    onSuccess: async () => {
      setActionError(null);
      setTaskName('');
      setTaskDescription('');
      setSelectedUserId(null);
      setSelectedGroupId(null);
      setFallbackTargetId('');
      await Promise.all([invalidateMembers(), invalidateQueryById(queryClient, 'listAssets')]);
      notifications.show({ color: 'globo', message: t('assets.dossier.taskCreated') });
    },
    onError: (err) => setActionError(err),
  });

  const candidateOptions = useMemo(
    () =>
      (candidateAssetsQuery.data?.items ?? [])
        .filter((item) => item.asset_type !== 'dossier' && item.id !== asset.id)
        .map((item) => ({
          value: String(item.id),
          label: `${item.name} (${item.asset_type})`,
        })),
    [candidateAssetsQuery.data?.items, asset.id],
  );

  const userOptions = useMemo(
    () =>
      (usersQuery.data?.items ?? []).map((u) => ({
        value: String(u.id),
        label: `${u.full_name} (@${u.username})`,
      })),
    [usersQuery.data?.items],
  );

  const groupOptions = useMemo(
    () =>
      (groupsQuery.data?.items ?? []).map((g) => ({
        value: String(g.id),
        label: g.name,
      })),
    [groupsQuery.data?.items],
  );

  const members = membersQuery.data ?? [];
  const tasks = tasksQuery.data ?? [];

  const handleCreateTask = () => {
    if (!taskName.trim()) {
      return;
    }
    const routedUser =
      routeTargetType === 'user'
        ? selectedUserId
          ? Number(selectedUserId)
          : fallbackTargetId !== ''
            ? Number(fallbackTargetId)
            : null
        : null;
    const routedGroup =
      routeTargetType === 'group'
        ? selectedGroupId
          ? Number(selectedGroupId)
          : fallbackTargetId !== ''
            ? Number(fallbackTargetId)
            : null
        : null;

    createTaskMut.mutate({
      path: { asset_id: asset.id },
      body: {
        name: taskName.trim(),
        description: taskDescription.trim() || null,
        routed_to_user_id: routedUser,
        routed_to_group_id: routedGroup,
      },
    });
  };

  return (
    <Stack gap="md">
      {actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Stack gap="sm">
          <Text fw={600} size="sm">
            {t('assets.dossier.membersTitle')}
          </Text>

          <Group gap="xs" align="flex-end" wrap="wrap">
            <Select
              aria-label={t('assets.dossier.memberAssetId')}
              placeholder={t('assets.dossier.memberAssetId')}
              searchable
              w={260}
              disabled={!canEdit}
              data={candidateOptions}
              value={candidateAssetId}
              onChange={setCandidateAssetId}
            />
            <Tooltip label={t('assets.noPermEdit')} disabled={canEdit}>
              <span>
                <Button
                  size="xs"
                  leftSection={<IconLink size={14} />}
                  disabled={!canEdit || !candidateAssetId}
                  loading={addMemberMut.isPending}
                  onClick={() => {
                    if (!candidateAssetId) return;
                    addMemberMut.mutate({
                      path: { asset_id: asset.id },
                      body: { asset_id: Number(candidateAssetId) },
                    });
                  }}
                >
                  {t('assets.dossier.addMember')}
                </Button>
              </span>
            </Tooltip>
          </Group>

          {membersQuery.isPending ? (
            <Skeleton height={36} />
          ) : membersQuery.isError ? (
            <ProblemAlert error={membersQuery.error} onRetry={() => void membersQuery.refetch()} />
          ) : members.length === 0 ? (
            <Text size="sm" c="dimmed">
              {t('assets.dossier.noMembers')}
            </Text>
          ) : (
            <Stack gap="xs" data-testid="dossier-members-list">
              {members.map((member) => (
                <Group
                  key={member.relation_id}
                  justify="space-between"
                  p="xs"
                  style={{
                    border: '1px solid var(--mp-border)',
                    borderRadius: 'var(--mantine-radius-sm)',
                  }}
                >
                  <Group gap="xs">
                    <AssetTypeIcon assetType={member.asset.asset_type} size={15} />
                    <Text size="sm" fw={500}>
                      {member.asset.name}
                    </Text>
                    <Badge size="xs" variant="light" color="gray">
                      {member.asset.asset_type}
                    </Badge>
                  </Group>

                  <Tooltip label={t('assets.noPermEdit')} disabled={canEdit}>
                    <span>
                      <ActionIcon
                        variant="subtle"
                        color="alerta"
                        aria-label={`${t('common.delete')} ${member.asset.name}`}
                        disabled={!canEdit}
                        onClick={() =>
                          removeMemberMut.mutate({
                            path: { asset_id: asset.id, member_id: member.asset.id },
                          })
                        }
                      >
                        <IconTrash size={14} />
                      </ActionIcon>
                    </span>
                  </Tooltip>
                </Group>
              ))}
            </Stack>
          )}
        </Stack>
      </Paper>

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Stack gap="sm">
          <Text fw={600} size="sm">
            {t('assets.dossier.tasksTitle')}
          </Text>

          <Stack gap="xs">
            <TextInput
              label={t('assets.dossier.taskName')}
              disabled={!canEdit}
              value={taskName}
              onChange={(e) => setTaskName(e.currentTarget.value)}
            />
            <Textarea
              label={t('assets.dossier.taskDescription')}
              minRows={2}
              disabled={!canEdit}
              value={taskDescription}
              onChange={(e) => setTaskDescription(e.currentTarget.value)}
            />

            <Radio.Group
              label={t('assets.dossier.routeToType')}
              value={routeTargetType}
              onChange={(val) => {
                setRouteTargetType(val as 'none' | 'user' | 'group');
                setSelectedUserId(null);
                setSelectedGroupId(null);
                setFallbackTargetId('');
              }}
            >
              <Group gap="md" mt={4}>
                <Radio value="none" label={t('assets.dossier.routeUnassigned')} />
                <Radio value="user" label={t('assets.dossier.routeToUser')} />
                <Radio value="group" label={t('assets.dossier.routeToGroup')} />
              </Group>
            </Radio.Group>

            {routeTargetType === 'user' ? (
              usersQuery.isError ? (
                <NumberInput
                  label={t('assets.dossier.routingTargetId')}
                  description={t('assets.dossier.routingTargetHelp')}
                  min={1}
                  value={fallbackTargetId}
                  onChange={(val) => setFallbackTargetId(val === '' ? '' : Number(val))}
                />
              ) : (
                <Select
                  label={t('assets.dossier.routeToUser')}
                  data={userOptions}
                  value={selectedUserId}
                  onChange={setSelectedUserId}
                />
              )
            ) : null}

            {routeTargetType === 'group' ? (
              groupsQuery.isError ? (
                <NumberInput
                  label={t('assets.dossier.routingTargetId')}
                  description={t('assets.dossier.routingTargetHelp')}
                  min={1}
                  value={fallbackTargetId}
                  onChange={(val) => setFallbackTargetId(val === '' ? '' : Number(val))}
                />
              ) : (
                <Select
                  label={t('assets.dossier.routeToGroup')}
                  data={groupOptions}
                  value={selectedGroupId}
                  onChange={setSelectedGroupId}
                />
              )
            ) : null}

            <Group justify="flex-end">
              <Tooltip label={t('assets.noPermEdit')} disabled={canEdit}>
                <span>
                  <Button
                    size="xs"
                    leftSection={<IconPlus size={14} />}
                    disabled={!canEdit || !taskName.trim()}
                    loading={createTaskMut.isPending}
                    onClick={handleCreateTask}
                  >
                    {t('assets.dossier.newTask')}
                  </Button>
                </span>
              </Tooltip>
            </Group>
          </Stack>

          <Divider />

          {tasksQuery.isPending ? (
            <Skeleton height={36} />
          ) : tasksQuery.isError ? (
            <ProblemAlert error={tasksQuery.error} onRetry={() => void tasksQuery.refetch()} />
          ) : tasks.length === 0 ? (
            <Text size="sm" c="dimmed">
              {t('assets.dossier.noTasks')}
            </Text>
          ) : (
            <Stack gap="xs">
              {tasks.map((task) => (
                <Group
                  key={task.relation_id}
                  justify="space-between"
                  p="xs"
                  style={{
                    border: '1px solid var(--mp-border)',
                    borderRadius: 'var(--mantine-radius-sm)',
                  }}
                >
                  <Group gap="xs">
                    <AssetTypeIcon assetType="task" size={15} />
                    <Text size="sm" fw={500}>
                      {task.asset.name}
                    </Text>
                  </Group>
                  <Badge size="xs" variant="outline" color="conecta" className="mp-mono">
                    {task.asset.routed_to_user_id
                      ? `U#${task.asset.routed_to_user_id}`
                      : task.asset.routed_to_group_id
                        ? `G#${task.asset.routed_to_group_id}`
                        : t('assets.dossier.routeUnassigned')}
                  </Badge>
                </Group>
              ))}
            </Stack>
          )}
        </Stack>
      </Paper>
    </Stack>
  );
}
