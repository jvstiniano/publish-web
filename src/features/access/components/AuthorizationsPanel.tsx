import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActionIcon,
  Badge,
  Button,
  Drawer,
  Group,
  Paper,
  Select,
  Skeleton,
  Stack,
  Table,
  Text,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconEdit, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type { AuthorizationRead, IssueRead, SectionRead } from '@/shared/api/generated';
import {
  createAuthorizationMutation,
  deleteAuthorizationMutation,
  listAuthorizationsOptions,
  listBrandSectionsOptions,
  listBrandStatesOptions,
  listGroupsOptions,
  listIssueSectionsOptions,
  listProfilesOptions,
  updateAuthorizationMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { PaginationFooter } from '@/shared/ui/PaginationFooter';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

const PAGE_LIMIT = 50;

const authorizationSchema = z.object({
  group_id: z.string().min(1, 'Campo obligatorio'),
  access_profile_id: z.string().min(1, 'Campo obligatorio'),
  issue_id: z.string().nullable().optional(),
  section_id: z.string().nullable().optional(),
  state_id: z.string().nullable().optional(),
});

type AuthorizationFormValues = z.infer<typeof authorizationSchema>;

interface AuthorizationsPanelProps {
  brandId: number | null;
  activeIssueId: number | null;
  issues: Array<IssueRead>;
}

/** Brand authorizations matrix (group × issue × section × state -> profile) displaying `<All>` for null scopes. */
export function AuthorizationsPanel({
  brandId,
  activeIssueId,
  issues,
}: AuthorizationsPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [filterGroupId, setFilterGroupId] = useState<string | null>(null);
  const [filterIssueId, setFilterIssueId] = useState<string | null>(null);
  const [filterSectionId, setFilterSectionId] = useState<string | null>(null);
  const [filterStateId, setFilterStateId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [drawerOpened, { open: openDrawer, close: closeDrawer }] = useDisclosure(false);
  const [editingAuth, setEditingAuth] = useState<AuthorizationRead | null>(null);

  const authsQuery = useQuery({
    ...listAuthorizationsOptions({
      path: { brand_id: brandId ?? 0 },
      query: {
        group_id: filterGroupId ? Number(filterGroupId) : undefined,
        issue_id: filterIssueId ? Number(filterIssueId) : undefined,
        section_id: filterSectionId ? Number(filterSectionId) : undefined,
        state_id: filterStateId ? Number(filterStateId) : undefined,
        limit: PAGE_LIMIT,
        offset,
      },
    }),
    enabled: Boolean(brandId),
  });

  const groupsQuery = useQuery(listGroupsOptions({ query: { limit: 100, offset: 0 } }));
  const profilesQuery = useQuery(listProfilesOptions({ query: { limit: 100, offset: 0 } }));
  const brandSectionsQuery = useQuery({
    ...listBrandSectionsOptions({ path: { brand_id: brandId ?? 0 } }),
    enabled: Boolean(brandId),
  });
  const issueSectionsQuery = useQuery({
    ...listIssueSectionsOptions({ path: { issue_id: activeIssueId ?? 0 } }),
    enabled: Boolean(activeIssueId),
  });
  const statesQuery = useQuery({
    ...listBrandStatesOptions({ path: { brand_id: brandId ?? 0 } }),
    enabled: Boolean(brandId),
  });

  const sections = useMemo(() => {
    const map = new Map<number, SectionRead>();
    for (const s of brandSectionsQuery.data ?? []) {
      map.set(s.id, s);
    }
    for (const s of issueSectionsQuery.data ?? []) {
      map.set(s.id, s);
    }
    return Array.from(map.values());
  }, [brandSectionsQuery.data, issueSectionsQuery.data]);

  const groups = useMemo(() => groupsQuery.data?.items ?? [], [groupsQuery.data?.items]);
  const profiles = useMemo(() => profilesQuery.data?.items ?? [], [profilesQuery.data?.items]);
  const states = useMemo(() => statesQuery.data ?? [], [statesQuery.data]);

  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const profileById = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const issueById = useMemo(() => new Map(issues.map((i) => [i.id, i])), [issues]);
  const sectionById = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);
  const stateById = useMemo(() => new Map(states.map((st) => [st.id, st])), [states]);

  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<AuthorizationFormValues>({
    resolver: zodResolver(authorizationSchema),
    defaultValues: {
      group_id: '',
      access_profile_id: '',
      issue_id: null,
      section_id: null,
      state_id: null,
    },
  });

  const invalidateAuths = () => invalidateQueryById(queryClient, 'listAuthorizations');

  const createMut = useMutation({
    ...createAuthorizationMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateAuths();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('accessMatrix.authorizationSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const updateMut = useMutation({
    ...updateAuthorizationMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateAuths();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('accessMatrix.authorizationSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const deleteMut = useMutation({
    ...deleteAuthorizationMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateAuths();
      notifications.show({ color: 'globo', message: t('accessMatrix.authorizationDeleted') });
    },
    onError: (err) => setActionError(err),
  });

  const handleOpenCreate = () => {
    setActionError(null);
    setEditingAuth(null);
    reset({
      group_id: '',
      access_profile_id: '',
      issue_id: null,
      section_id: null,
      state_id: null,
    });
    openDrawer();
  };

  const handleOpenEdit = (auth: AuthorizationRead) => {
    setActionError(null);
    setEditingAuth(auth);
    reset({
      group_id: String(auth.group_id),
      access_profile_id: String(auth.access_profile_id),
      issue_id: auth.issue_id ? String(auth.issue_id) : null,
      section_id: auth.section_id ? String(auth.section_id) : null,
      state_id: auth.state_id ? String(auth.state_id) : null,
    });
    openDrawer();
  };

  const onSubmit = handleSubmit((values) => {
    if (!brandId) {
      return;
    }

    const body = {
      group_id: Number(values.group_id),
      access_profile_id: Number(values.access_profile_id),
      issue_id: values.issue_id ? Number(values.issue_id) : null,
      section_id: values.section_id ? Number(values.section_id) : null,
      state_id: values.state_id ? Number(values.state_id) : null,
    };

    if (editingAuth) {
      updateMut.mutate({
        path: { brand_id: brandId, authorization_id: editingAuth.id },
        body,
      });
      return;
    }

    createMut.mutate({
      path: { brand_id: brandId },
      body,
    });
  });

  if (!brandId) {
    return (
      <Text size="sm" c="dimmed">
        {t('accessMatrix.brandRequired')}
      </Text>
    );
  }

  const groupOptions = groups.map((g) => ({ value: String(g.id), label: g.name }));
  const profileOptions = profiles.map((p) => ({ value: String(p.id), label: p.name }));
  const issueOptions = issues.map((i) => ({ value: String(i.id), label: i.name }));
  const sectionOptions = sections.map((s) => ({ value: String(s.id), label: s.name }));
  const stateOptions = states.map((st) => ({
    value: String(st.id),
    label: `${st.name} (${st.asset_type})`,
  }));

  const items = authsQuery.data?.items ?? [];
  const total = authsQuery.data?.total ?? 0;

  const renderScopeCell = (label: string | undefined) => {
    if (!label) {
      return (
        <Badge variant="outline" color="gray" size="sm" className="mp-mono">
          {t('accessMatrix.allScope')}
        </Badge>
      );
    }
    return <Text size="sm">{label}</Text>;
  };

  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-end" wrap="wrap">
        <Group gap="xs" wrap="wrap">
          <Select
            aria-label={t('accessMatrix.group')}
            placeholder={t('accessMatrix.group')}
            clearable
            size="xs"
            w={160}
            data={groupOptions}
            value={filterGroupId}
            onChange={(val) => {
              setFilterGroupId(val);
              setOffset(0);
            }}
          />
          <Select
            aria-label={t('workflow.issueScope')}
            placeholder={t('accessMatrix.allScope')}
            clearable
            size="xs"
            w={160}
            data={issueOptions}
            value={filterIssueId}
            onChange={(val) => {
              setFilterIssueId(val);
              setOffset(0);
            }}
          />
          <Select
            aria-label={t('workflow.sectionScope')}
            placeholder={t('accessMatrix.allScope')}
            clearable
            size="xs"
            w={160}
            data={sectionOptions}
            value={filterSectionId}
            onChange={(val) => {
              setFilterSectionId(val);
              setOffset(0);
            }}
          />
          <Select
            aria-label={t('workflow.stateScope')}
            placeholder={t('accessMatrix.allScope')}
            clearable
            size="xs"
            w={170}
            data={stateOptions}
            value={filterStateId}
            onChange={(val) => {
              setFilterStateId(val);
              setOffset(0);
            }}
          />
        </Group>

        <Button leftSection={<IconPlus size={16} />} onClick={handleOpenCreate}>
          {t('accessMatrix.newAuthorization')}
        </Button>
      </Group>

      {actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {authsQuery.isPending ? (
          <Stack gap="xs">
            <Skeleton height={36} />
            <Skeleton height={36} />
          </Stack>
        ) : authsQuery.isError ? (
          <ProblemAlert error={authsQuery.error} onRetry={() => void authsQuery.refetch()} />
        ) : items.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('common.empty')}
          </Text>
        ) : (
          <>
            <Table highlightOnHover verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('accessMatrix.group')}</Table.Th>
                  <Table.Th>{t('workflow.issueScope')}</Table.Th>
                  <Table.Th>{t('workflow.sectionScope')}</Table.Th>
                  <Table.Th>{t('workflow.stateScope')}</Table.Th>
                  <Table.Th>{t('accessMatrix.profile')}</Table.Th>
                  <Table.Th ta="right">{t('common.actions')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {items.map((auth) => {
                  const groupName = groupById.get(auth.group_id)?.name ?? `#${auth.group_id}`;
                  const profileName =
                    profileById.get(auth.access_profile_id)?.name ?? `#${auth.access_profile_id}`;
                  const issueLabel = auth.issue_id
                    ? (issueById.get(auth.issue_id)?.name ?? `#${auth.issue_id}`)
                    : undefined;
                  const sectionLabel = auth.section_id
                    ? (sectionById.get(auth.section_id)?.name ?? `#${auth.section_id}`)
                    : undefined;
                  const stateLabel = auth.state_id
                    ? (stateById.get(auth.state_id)?.name ?? `#${auth.state_id}`)
                    : undefined;

                  return (
                    <Table.Tr key={auth.id}>
                      <Table.Td fw={500}>{groupName}</Table.Td>
                      <Table.Td>{renderScopeCell(issueLabel)}</Table.Td>
                      <Table.Td>{renderScopeCell(sectionLabel)}</Table.Td>
                      <Table.Td>{renderScopeCell(stateLabel)}</Table.Td>
                      <Table.Td>
                        <Badge color="conecta" variant="light">
                          {profileName}
                        </Badge>
                      </Table.Td>
                      <Table.Td>
                        <Group gap={4} justify="flex-end">
                          <Tooltip label={t('common.edit')}>
                            <ActionIcon
                              variant="subtle"
                              color="gray"
                              aria-label={`${t('common.edit')} ${auth.id}`}
                              onClick={() => handleOpenEdit(auth)}
                            >
                              <IconEdit size={16} />
                            </ActionIcon>
                          </Tooltip>
                          <Tooltip label={t('common.delete')}>
                            <ActionIcon
                              variant="subtle"
                              color="alerta"
                              aria-label={t('accessMatrix.deleteAuthorization', { id: auth.id })}
                              onClick={() =>
                                deleteMut.mutate({
                                  path: { brand_id: brandId, authorization_id: auth.id },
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
          editingAuth ? t('accessMatrix.editAuthorization') : t('accessMatrix.newAuthorization')
        }
      >
        <form onSubmit={onSubmit} noValidate>
          <Stack gap="sm">
            <Controller
              name="group_id"
              control={control}
              render={({ field }) => (
                <Select
                  label={t('accessMatrix.group')}
                  required
                  data={groupOptions}
                  value={field.value || null}
                  onChange={(val) => field.onChange(val ?? '')}
                  error={errors.group_id?.message}
                />
              )}
            />
            <Controller
              name="access_profile_id"
              control={control}
              render={({ field }) => (
                <Select
                  label={t('accessMatrix.profile')}
                  required
                  data={profileOptions}
                  value={field.value || null}
                  onChange={(val) => field.onChange(val ?? '')}
                  error={errors.access_profile_id?.message}
                />
              )}
            />
            <Controller
              name="issue_id"
              control={control}
              render={({ field }) => (
                <Select
                  label={t('workflow.issueScope')}
                  placeholder={t('accessMatrix.allScope')}
                  clearable
                  data={issueOptions}
                  value={field.value ?? null}
                  onChange={(val) => field.onChange(val)}
                  error={errors.issue_id?.message}
                />
              )}
            />
            <Controller
              name="section_id"
              control={control}
              render={({ field }) => (
                <Select
                  label={t('workflow.sectionScope')}
                  placeholder={t('accessMatrix.allScope')}
                  clearable
                  data={sectionOptions}
                  value={field.value ?? null}
                  onChange={(val) => field.onChange(val)}
                  error={errors.section_id?.message}
                />
              )}
            />
            <Controller
              name="state_id"
              control={control}
              render={({ field }) => (
                <Select
                  label={t('workflow.stateScope')}
                  placeholder={t('accessMatrix.allScope')}
                  clearable
                  data={stateOptions}
                  value={field.value ?? null}
                  onChange={(val) => field.onChange(val)}
                  error={errors.state_id?.message}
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
    </Stack>
  );
}
