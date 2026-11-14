import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Drawer,
  Group,
  Paper,
  PasswordInput,
  Select,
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
import { IconEdit, IconPlus, IconTrash, IconUsersGroup } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type { UserRead } from '@/shared/api/generated';
import {
  addUserToGroupMutation,
  createUserMutation,
  deleteUserMutation,
  listGroupsOptions,
  listUserGroupsOptions,
  listUserGroupsQueryKey,
  listUsersOptions,
  listUsersQueryKey,
  removeUserFromGroupMutation,
  updateUserMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { PaginationFooter } from '@/shared/ui/PaginationFooter';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

const PAGE_LIMIT = 20;

const userFormSchema = z.object({
  username: z.string().trim().min(1, 'Campo obligatorio').max(64),
  full_name: z.string().trim().min(1, 'Campo obligatorio').max(255),
  email: z.string().trim().min(1, 'Campo obligatorio').max(150),
  password: z.string().max(128).optional().or(z.literal('')),
  organization: z.string().max(150).optional().or(z.literal('')),
  location: z.string().max(150).optional().or(z.literal('')),
  is_active: z.boolean(),
});

type UserFormValues = z.infer<typeof userFormSchema>;

export function UsersAdminPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [actionError, setActionError] = useState<unknown>(null);
  const [drawerOpened, { open: openDrawer, close: closeDrawer }] = useDisclosure(false);
  const [editingUser, setEditingUser] = useState<UserRead | null>(null);
  const [membershipUser, setMembershipUser] = useState<UserRead | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);

  const usersQuery = useQuery(listUsersOptions({ query: { limit: PAGE_LIMIT, offset } }));
  const allGroupsQuery = useQuery(listGroupsOptions({ query: { limit: 100, offset: 0 } }));
  const userGroupsQuery = useQuery({
    ...listUserGroupsOptions({ path: { user_id: membershipUser?.id ?? 0 } }),
    enabled: Boolean(membershipUser),
  });

  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<UserFormValues>({
    resolver: zodResolver(userFormSchema),
    defaultValues: {
      username: '',
      full_name: '',
      email: '',
      password: '',
      organization: '',
      location: '',
      is_active: true,
    },
  });

  const invalidateUsers = () =>
    queryClient.invalidateQueries({
      queryKey: listUsersQueryKey({ query: { limit: PAGE_LIMIT, offset } }),
    });

  const createMut = useMutation({
    ...createUserMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateUsers();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('identity.userSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const updateMut = useMutation({
    ...updateUserMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateUsers();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('identity.userSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const deleteMut = useMutation({
    ...deleteUserMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateUsers();
      notifications.show({ color: 'globo', message: t('identity.userDeleted') });
    },
    onError: (err) => {
      setActionError(err);
    },
  });

  const addToGroupMut = useMutation({
    ...addUserToGroupMutation(),
    onSuccess: async () => {
      if (!membershipUser) return;
      setSelectedGroupId(null);
      await queryClient.invalidateQueries({
        queryKey: listUserGroupsQueryKey({ path: { user_id: membershipUser.id } }),
      });
    },
    onError: (err) => setActionError(err),
  });

  const removeFromGroupMut = useMutation({
    ...removeUserFromGroupMutation(),
    onSuccess: async () => {
      if (!membershipUser) return;
      await queryClient.invalidateQueries({
        queryKey: listUserGroupsQueryKey({ path: { user_id: membershipUser.id } }),
      });
    },
    onError: (err) => setActionError(err),
  });

  const handleOpenCreate = () => {
    setEditingUser(null);
    setActionError(null);
    reset({
      username: '',
      full_name: '',
      email: '',
      password: '',
      organization: '',
      location: '',
      is_active: true,
    });
    openDrawer();
  };

  const handleOpenEdit = (user: UserRead) => {
    setEditingUser(user);
    setActionError(null);
    reset({
      username: user.username,
      full_name: user.full_name,
      email: user.email,
      password: '',
      organization: user.organization ?? '',
      location: user.location ?? '',
      is_active: user.is_active,
    });
    openDrawer();
  };

  const onSubmit = handleSubmit((values) => {
    setActionError(null);
    if (editingUser) {
      updateMut.mutate({
        path: { user_id: editingUser.id },
        body: {
          username: values.username,
          full_name: values.full_name,
          email: values.email,
          password: values.password ? values.password : null,
          organization: values.organization || null,
          location: values.location || null,
          is_active: values.is_active,
        },
      });
      return;
    }

    if (!values.password || values.password.length < 8) {
      setError('password', { type: 'manual', message: 'La contraseña requiere al menos 8 caracteres' });
      return;
    }

    createMut.mutate({
      body: {
        username: values.username,
        full_name: values.full_name,
        email: values.email,
        password: values.password,
        organization: values.organization || null,
        location: values.location || null,
        is_active: values.is_active,
      },
    });
  });

  const assignedGroupIds = new Set((userGroupsQuery.data ?? []).map((g) => g.id));
  const availableGroupOptions = (allGroupsQuery.data?.items ?? [])
    .filter((group) => !assignedGroupIds.has(group.id))
    .map((group) => ({ value: String(group.id), label: group.name }));

  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-end">
        <Box>
          <Title order={2}>{t('identity.usersTitle')}</Title>
          <Text size="sm" c="dimmed">
            {t('identity.usersSubtitle')}
          </Text>
        </Box>
        <Button leftSection={<IconPlus size={16} />} onClick={handleOpenCreate}>
          {t('identity.newUser')}
        </Button>
      </Group>

      {actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {usersQuery.isPending ? (
          <Stack gap="xs">
            <Skeleton height={36} />
            <Skeleton height={36} />
            <Skeleton height={36} />
          </Stack>
        ) : usersQuery.isError ? (
          <ProblemAlert error={usersQuery.error} onRetry={() => void usersQuery.refetch()} />
        ) : (
          <>
            <Table highlightOnHover verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>ID</Table.Th>
                  <Table.Th>{t('auth.username')}</Table.Th>
                  <Table.Th>{t('identity.fullName')}</Table.Th>
                  <Table.Th>{t('identity.email')}</Table.Th>
                  <Table.Th>Estado</Table.Th>
                  <Table.Th ta="right">{t('common.actions')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {usersQuery.data.items.map((user) => (
                  <Table.Tr key={user.id}>
                    <Table.Td className="mp-mono">{user.id}</Table.Td>
                    <Table.Td fw={500}>{user.username}</Table.Td>
                    <Table.Td>{user.full_name}</Table.Td>
                    <Table.Td>{user.email}</Table.Td>
                    <Table.Td>
                      <Badge color={user.is_active ? 'globo' : 'gray'} variant="light" size="sm">
                        {user.is_active ? t('common.active') : t('common.inactive')}
                      </Badge>
                    </Table.Td>
                    <Table.Td>
                      <Group gap={4} justify="flex-end">
                        <Tooltip label={t('identity.userGroups')}>
                          <ActionIcon
                            variant="subtle"
                            color="cielo"
                            aria-label={`${t('identity.userGroups')} ${user.username}`}
                            onClick={() => setMembershipUser(user)}
                          >
                            <IconUsersGroup size={16} />
                          </ActionIcon>
                        </Tooltip>
                        <Tooltip label={t('common.edit')}>
                          <ActionIcon
                            variant="subtle"
                            color="gray"
                            aria-label={`${t('common.edit')} ${user.username}`}
                            onClick={() => handleOpenEdit(user)}
                          >
                            <IconEdit size={16} />
                          </ActionIcon>
                        </Tooltip>
                        <Tooltip label={t('common.delete')}>
                          <ActionIcon
                            variant="subtle"
                            color="alerta"
                            aria-label={`${t('common.delete')} ${user.username}`}
                            onClick={() => deleteMut.mutate({ path: { user_id: user.id } })}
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
              total={usersQuery.data.total}
              limit={usersQuery.data.limit}
              offset={usersQuery.data.offset}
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
        title={editingUser ? t('identity.editUser') : t('identity.newUser')}
      >
        <form onSubmit={onSubmit} noValidate>
          <Stack gap="sm">
            <Controller
              name="username"
              control={control}
              render={({ field }) => (
                <TextInput
                  {...field}
                  label={t('auth.username')}
                  required
                  error={errors.username?.message}
                />
              )}
            />
            <Controller
              name="full_name"
              control={control}
              render={({ field }) => (
                <TextInput
                  {...field}
                  label={t('identity.fullName')}
                  required
                  error={errors.full_name?.message}
                />
              )}
            />
            <Controller
              name="email"
              control={control}
              render={({ field }) => (
                <TextInput
                  {...field}
                  label={t('identity.email')}
                  type="email"
                  required
                  error={errors.email?.message}
                />
              )}
            />
            <Controller
              name="password"
              control={control}
              render={({ field }) => (
                <PasswordInput
                  {...field}
                  label={editingUser ? t('identity.passwordOptional') : t('auth.password')}
                  required={!editingUser}
                  error={errors.password?.message}
                />
              )}
            />
            <Controller
              name="organization"
              control={control}
              render={({ field }) => (
                <TextInput
                  {...field}
                  label={t('identity.organization')}
                  error={errors.organization?.message}
                />
              )}
            />
            <Controller
              name="location"
              control={control}
              render={({ field }) => (
                <TextInput
                  {...field}
                  label={t('identity.location')}
                  error={errors.location?.message}
                />
              )}
            />
            <Controller
              name="is_active"
              control={control}
              render={({ field }) => (
                <Switch
                  label={t('identity.isActive')}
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
        opened={Boolean(membershipUser)}
        onClose={() => setMembershipUser(null)}
        position="right"
        size="md"
        title={
          membershipUser
            ? `${t('identity.userGroups')} · ${membershipUser.username}`
            : t('identity.userGroups')
        }
      >
        {membershipUser && (
          <Stack gap="md">
            <Group align="flex-end">
              <Select
                label={t('identity.addGroup')}
                placeholder="Selecciona un grupo"
                value={selectedGroupId}
                onChange={setSelectedGroupId}
                data={availableGroupOptions}
                style={{ flex: 1 }}
              />
              <Button
                disabled={!selectedGroupId}
                loading={addToGroupMut.isPending}
                onClick={() => {
                  if (!selectedGroupId) return;
                  addToGroupMut.mutate({
                    path: {
                      user_id: membershipUser.id,
                      group_id: Number(selectedGroupId),
                    },
                  });
                }}
              >
                {t('common.create')}
              </Button>
            </Group>

            {userGroupsQuery.isPending ? (
              <Skeleton height={120} />
            ) : (
              <Stack gap="xs">
                {(userGroupsQuery.data ?? []).map((group) => (
                  <Group
                    key={group.id}
                    justify="space-between"
                    p="xs"
                    style={{
                      border: '1px solid var(--mp-border)',
                      borderRadius: 'var(--mantine-radius-sm)',
                    }}
                  >
                    <Box>
                      <Text size="sm" fw={500}>
                        {group.name}
                      </Text>
                      {group.is_system_admin && (
                        <Badge size="xs" color="fucsia" variant="light">
                          {t('identity.isSystemAdmin')}
                        </Badge>
                      )}
                    </Box>
                    <Button
                      size="xs"
                      variant="subtle"
                      color="alerta"
                      loading={removeFromGroupMut.isPending}
                      onClick={() =>
                        removeFromGroupMut.mutate({
                          path: { user_id: membershipUser.id, group_id: group.id },
                        })
                      }
                    >
                      {t('identity.removeGroup')}
                    </Button>
                  </Group>
                ))}
              </Stack>
            )}
          </Stack>
        )}
      </Drawer>
    </Stack>
  );
}
