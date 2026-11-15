import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Checkbox,
  Drawer,
  Group,
  NumberInput,
  Paper,
  Skeleton,
  Stack,
  Table,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconEdit, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type { AccessProfileRead, Permissions } from '@/shared/api/generated';
import {
  createProfileMutation,
  deleteProfileMutation,
  listProfilesOptions,
  updateProfileMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { PaginationFooter } from '@/shared/ui/PaginationFooter';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

const PAGE_LIMIT = 50;

const PERMISSION_KEYS = [
  'listed',
  'read',
  'edit',
  'edit_geometry',
  'change_state_forward',
  'change_state_backward',
  'delete',
  'download_original',
] as const;

type PermissionKey = (typeof PERMISSION_KEYS)[number];

const permissionsSchema = z.object({
  listed: z.boolean(),
  read: z.boolean(),
  edit: z.boolean(),
  edit_geometry: z.boolean(),
  change_state_forward: z.boolean(),
  change_state_backward: z.boolean(),
  delete: z.boolean(),
  download_original: z.boolean(),
});

const profileSchema = z.object({
  name: z.string().min(1, 'Campo obligatorio'),
  description: z.string().nullable().optional(),
  sort_order: z.number().int(),
  permissions: permissionsSchema,
});

type ProfileFormValues = z.infer<typeof profileSchema>;

function emptyPermissions(): Required<Permissions> {
  return {
    listed: false,
    read: false,
    edit: false,
    edit_geometry: false,
    change_state_forward: false,
    change_state_backward: false,
    delete: false,
    download_original: false,
  };
}

function normalizePermissions(raw: Record<string, boolean> | undefined): Required<Permissions> {
  const base = emptyPermissions();
  if (!raw) {
    return base;
  }
  for (const key of PERMISSION_KEYS) {
    base[key] = Boolean(raw[key]);
  }
  return base;
}

/** Access profiles ABM table and full 8-flag permission editor drawer. */
export function AccessProfilesPanel() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [actionError, setActionError] = useState<unknown>(null);
  const [drawerOpened, { open: openDrawer, close: closeDrawer }] = useDisclosure(false);
  const [editingProfile, setEditingProfile] = useState<AccessProfileRead | null>(null);

  const profilesQuery = useQuery(listProfilesOptions({ query: { limit: PAGE_LIMIT, offset } }));

  const {
    control,
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: '',
      description: '',
      sort_order: 1,
      permissions: emptyPermissions(),
    },
  });

  const invalidateProfiles = () => invalidateQueryById(queryClient, 'listProfiles');

  const createMut = useMutation({
    ...createProfileMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateProfiles();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('accessProfiles.profileSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const updateMut = useMutation({
    ...updateProfileMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateProfiles();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('accessProfiles.profileSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const deleteMut = useMutation({
    ...deleteProfileMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateProfiles();
      notifications.show({ color: 'globo', message: t('accessProfiles.profileDeleted') });
    },
    onError: (err) => setActionError(err),
  });

  const handleOpenCreate = () => {
    setActionError(null);
    setEditingProfile(null);
    reset({
      name: '',
      description: '',
      sort_order: 1,
      permissions: emptyPermissions(),
    });
    openDrawer();
  };

  const handleOpenEdit = (profile: AccessProfileRead) => {
    setActionError(null);
    setEditingProfile(profile);
    reset({
      name: profile.name,
      description: profile.description ?? '',
      sort_order: profile.sort_order,
      permissions: normalizePermissions(profile.permissions),
    });
    openDrawer();
  };

  const onSubmit = handleSubmit((values) => {
    const body = {
      name: values.name,
      description: values.description?.trim() || null,
      sort_order: values.sort_order,
      permissions: values.permissions,
    };

    if (editingProfile) {
      updateMut.mutate({ path: { profile_id: editingProfile.id }, body });
      return;
    }

    createMut.mutate({ body });
  });

  const items = profilesQuery.data?.items ?? [];
  const total = profilesQuery.data?.total ?? 0;

  return (
    <Stack gap="md">
      <Group justify="flex-end">
        <Button leftSection={<IconPlus size={16} />} onClick={handleOpenCreate}>
          {t('accessProfiles.newProfile')}
        </Button>
      </Group>

      {actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {profilesQuery.isPending ? (
          <Stack gap="xs">
            <Skeleton height={36} />
            <Skeleton height={36} />
          </Stack>
        ) : profilesQuery.isError ? (
          <ProblemAlert error={profilesQuery.error} onRetry={() => void profilesQuery.refetch()} />
        ) : items.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('common.empty')}
          </Text>
        ) : (
          <>
            <Table highlightOnHover verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('common.name')}</Table.Th>
                  <Table.Th>{t('identity.description')}</Table.Th>
                  <Table.Th>{t('accessProfiles.permissions')}</Table.Th>
                  <Table.Th ta="right">{t('common.actions')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {items.map((profile) => {
                  const granted = PERMISSION_KEYS.filter((k) => Boolean(profile.permissions[k]));
                  return (
                    <Table.Tr key={profile.id}>
                      <Table.Td fw={500}>{profile.name}</Table.Td>
                      <Table.Td c="dimmed">{profile.description ?? '—'}</Table.Td>
                      <Table.Td>
                        <Group gap={4} wrap="wrap">
                          {granted.map((perm: PermissionKey) => (
                            <Badge key={perm} size="xs" variant="light" color="conecta">
                              {perm}
                            </Badge>
                          ))}
                        </Group>
                      </Table.Td>
                      <Table.Td>
                        <Group gap={4} justify="flex-end">
                          <Tooltip label={t('common.edit')}>
                            <ActionIcon
                              variant="subtle"
                              color="gray"
                              aria-label={`${t('common.edit')} ${profile.name}`}
                              onClick={() => handleOpenEdit(profile)}
                            >
                              <IconEdit size={16} />
                            </ActionIcon>
                          </Tooltip>
                          <Tooltip label={t('common.delete')}>
                            <ActionIcon
                              variant="subtle"
                              color="alerta"
                              aria-label={`${t('common.delete')} ${profile.name}`}
                              onClick={() => deleteMut.mutate({ path: { profile_id: profile.id } })}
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

            <PaginationFooter
              total={total}
              limit={PAGE_LIMIT}
              offset={offset}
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
        title={
          editingProfile ? t('accessProfiles.editProfile') : t('accessProfiles.newProfile')
        }
      >
        <form onSubmit={onSubmit} noValidate>
          <Stack gap="sm">
            <TextInput
              label={t('common.name')}
              required
              {...register('name')}
              error={errors.name?.message}
            />
            <TextInput
              label={t('identity.description')}
              {...register('description')}
              error={errors.description?.message}
            />
            <Controller
              name="sort_order"
              control={control}
              render={({ field }) => (
                <NumberInput
                  label={t('editorial.sortOrder')}
                  value={field.value}
                  onChange={(val) => field.onChange(val === '' ? 0 : Number(val))}
                  error={errors.sort_order?.message}
                />
              )}
            />

            <Box>
              <Text size="xs" fw={600} mb="xs">
                {t('accessProfiles.permissions')}
              </Text>
              <Stack gap="xs">
                {PERMISSION_KEYS.map((key) => (
                  <Controller
                    key={key}
                    name={`permissions.${key}`}
                    control={control}
                    render={({ field }) => (
                      <Checkbox
                        label={t(`accessProfiles.keys.${key}`)}
                        checked={field.value}
                        onChange={(e) => field.onChange(e.currentTarget.checked)}
                      />
                    )}
                  />
                ))}
              </Stack>
            </Box>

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
    </Stack>
  );
}
