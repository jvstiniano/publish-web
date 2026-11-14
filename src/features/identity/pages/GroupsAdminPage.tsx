import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Drawer,
  Group,
  Paper,
  Skeleton,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconEdit, IconPlus, IconTrash, IconUsers } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type { GroupRead } from '@/shared/api/generated';
import {
  createGroupMutation,
  deleteGroupMutation,
  listGroupsOptions,
  listGroupsQueryKey,
  listGroupUsersOptions,
  updateGroupMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { PaginationFooter } from '@/shared/ui/PaginationFooter';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

const PAGE_LIMIT = 20;

const groupSchema = z.object({
  name: z.string().trim().min(1, 'Campo obligatorio').max(100),
  description: z.string().max(255).optional().or(z.literal('')),
  is_system_admin: z.boolean(),
  is_routable: z.boolean(),
});

type GroupFormValues = z.infer<typeof groupSchema>;

export function GroupsAdminPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [actionError, setActionError] = useState<unknown>(null);
  const [drawerOpened, { open: openDrawer, close: closeDrawer }] = useDisclosure(false);
  const [editingGroup, setEditingGroup] = useState<GroupRead | null>(null);
  const [membersGroup, setMembersGroup] = useState<GroupRead | null>(null);

  const groupsQuery = useQuery(listGroupsOptions({ query: { limit: PAGE_LIMIT, offset } }));
  const groupUsersQuery = useQuery({
    ...listGroupUsersOptions({ path: { group_id: membersGroup?.id ?? 0 } }),
    enabled: Boolean(membersGroup),
  });

  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<GroupFormValues>({
    resolver: zodResolver(groupSchema),
    defaultValues: {
      name: '',
      description: '',
      is_system_admin: false,
      is_routable: true,
    },
  });

  const invalidateGroups = () =>
    queryClient.invalidateQueries({
      queryKey: listGroupsQueryKey({ query: { limit: PAGE_LIMIT, offset } }),
    });

  const createMut = useMutation({
    ...createGroupMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateGroups();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('identity.groupSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const updateMut = useMutation({
    ...updateGroupMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateGroups();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('identity.groupSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const deleteMut = useMutation({
    ...deleteGroupMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateGroups();
      notifications.show({ color: 'globo', message: t('identity.groupDeleted') });
    },
    onError: (err) => setActionError(err),
  });

  const handleOpenCreate = () => {
    setEditingGroup(null);
    setActionError(null);
    reset({
      name: '',
      description: '',
      is_system_admin: false,
      is_routable: true,
    });
    openDrawer();
  };

  const handleOpenEdit = (group: GroupRead) => {
    setEditingGroup(group);
    setActionError(null);
    reset({
      name: group.name,
      description: group.description ?? '',
      is_system_admin: group.is_system_admin,
      is_routable: group.is_routable,
    });
    openDrawer();
  };

  const onSubmit = handleSubmit((values) => {
    setActionError(null);
    const payload = {
      name: values.name,
      description: values.description || null,
      is_system_admin: values.is_system_admin,
      is_routable: values.is_routable,
    };

    if (editingGroup) {
      updateMut.mutate({ path: { group_id: editingGroup.id }, body: payload });
      return;
    }
    createMut.mutate({ body: payload });
  });

  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-end">
        <Box>
          <Title order={2}>{t('identity.groupsTitle')}</Title>
          <Text size="sm" c="dimmed">
            {t('identity.groupsSubtitle')}
          </Text>
        </Box>
        <Button leftSection={<IconPlus size={16} />} onClick={handleOpenCreate}>
          {t('identity.newGroup')}
        </Button>
      </Group>

      {actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {groupsQuery.isPending ? (
          <Stack gap="xs">
            <Skeleton height={36} />
            <Skeleton height={36} />
          </Stack>
        ) : groupsQuery.isError ? (
          <ProblemAlert error={groupsQuery.error} onRetry={() => void groupsQuery.refetch()} />
        ) : (
          <>
            <Table highlightOnHover verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>ID</Table.Th>
                  <Table.Th>{t('identity.groupName')}</Table.Th>
                  <Table.Th>{t('identity.description')}</Table.Th>
                  <Table.Th>Rol</Table.Th>
                  <Table.Th ta="right">{t('common.actions')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {groupsQuery.data.items.map((group) => (
                  <Table.Tr key={group.id}>
                    <Table.Td className="mp-mono">{group.id}</Table.Td>
                    <Table.Td fw={500}>{group.name}</Table.Td>
                    <Table.Td>{group.description ?? '—'}</Table.Td>
                    <Table.Td>
                      <Group gap={6}>
                        {group.is_system_admin && (
                          <Badge color="fucsia" variant="light" size="sm">
                            Admin
                          </Badge>
                        )}
                        {group.is_routable && (
                          <Badge color="cielo" variant="light" size="sm">
                            Ruteable
                          </Badge>
                        )}
                      </Group>
                    </Table.Td>
                    <Table.Td>
                      <Group gap={4} justify="flex-end">
                        <Tooltip label={t('identity.members')}>
                          <ActionIcon
                            variant="subtle"
                            color="cielo"
                            aria-label={`${t('identity.members')} ${group.name}`}
                            onClick={() => setMembersGroup(group)}
                          >
                            <IconUsers size={16} />
                          </ActionIcon>
                        </Tooltip>
                        <Tooltip label={t('common.edit')}>
                          <ActionIcon
                            variant="subtle"
                            color="gray"
                            aria-label={`${t('common.edit')} ${group.name}`}
                            onClick={() => handleOpenEdit(group)}
                          >
                            <IconEdit size={16} />
                          </ActionIcon>
                        </Tooltip>
                        <Tooltip label={t('common.delete')}>
                          <ActionIcon
                            variant="subtle"
                            color="alerta"
                            aria-label={`${t('common.delete')} ${group.name}`}
                            onClick={() => deleteMut.mutate({ path: { group_id: group.id } })}
                          >
                            <IconTrash size={16} />
                          </ActionIcon>
                        </Tooltip>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>

            <PaginationFooter
              total={groupsQuery.data.total}
              limit={groupsQuery.data.limit}
              offset={groupsQuery.data.offset}
              onChangeOffset={setOffset}
            />
          </>
        )}
      </Paper>

      <Drawer
        opened={drawerOpened}
        onClose={closeDrawer}
        position="right"
        size="md"
        title={editingGroup ? t('identity.editGroup') : t('identity.newGroup')}
      >
        <form onSubmit={onSubmit} noValidate>
          <Stack gap="sm">
            <Controller
              name="name"
              control={control}
              render={({ field }) => (
                <TextInput
                  {...field}
                  label={t('identity.groupName')}
                  required
                  error={errors.name?.message}
                />
              )}
            />
            <Controller
              name="description"
              control={control}
              render={({ field }) => (
                <TextInput
                  {...field}
                  label={t('identity.description')}
                  error={errors.description?.message}
                />
              )}
            />
            <Controller
              name="is_system_admin"
              control={control}
              render={({ field }) => (
                <Switch
                  label={t('identity.isSystemAdmin')}
                  checked={field.value}
                  onChange={(event) => field.onChange(event.currentTarget.checked)}
                />
              )}
            />
            <Controller
              name="is_routable"
              control={control}
              render={({ field }) => (
                <Switch
                  label={t('identity.isRoutable')}
                  checked={field.value}
                  onChange={(event) => field.onChange(event.currentTarget.checked)}
                />
              )}
            />

            <Group justify="flex-end" mt="md">
              <Button variant="default" onClick={closeDrawer}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" loading={createMut.isPending || updateMut.isPending}>
                {t('common.save')}
              </Button>
            </Group>
          </Stack>
        </form>
      </Drawer>

      <Drawer
        opened={Boolean(membersGroup)}
        onClose={() => setMembersGroup(null)}
        position="right"
        size="md"
        title={
          membersGroup
            ? `${t('identity.members')} · ${membersGroup.name}`
            : t('identity.members')
        }
      >
        {groupUsersQuery.isPending ? (
          <Skeleton height={120} />
        ) : (groupUsersQuery.data ?? []).length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('identity.noMembers')}
          </Text>
        ) : (
          <Stack gap="xs">
            {(groupUsersQuery.data ?? []).map((member) => (
              <Box
                key={member.id}
                p="xs"
                style={{
                  border: '1px solid var(--mp-border)',
                  borderRadius: 'var(--mantine-radius-sm)',
                }}
              >
                <Text size="sm" fw={500}>
                  {member.full_name}
                </Text>
                <Text size="xs" c="dimmed" className="mp-mono">
                  @{member.username} · {member.email}
                </Text>
              </Box>
            ))}
          </Stack>
        )}
      </Drawer>
    </Stack>
  );
}
