import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Drawer,
  Group,
  Paper,
  SegmentedControl,
  Select,
  Skeleton,
  Stack,
  Table,
  Text,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconEdit, IconPlus, IconTrash, IconUser, IconUsersGroup } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type { IssueRead, RoutingRuleRead, SectionRead } from '@/shared/api/generated';
import {
  createRuleMutation,
  deleteRuleMutation,
  listBrandSectionsOptions,
  listBrandStatesOptions,
  listGroupsOptions,
  listIssueSectionsOptions,
  listRulesOptions,
  listUsersOptions,
  updateRuleMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { PaginationFooter } from '@/shared/ui/PaginationFooter';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

const PAGE_LIMIT = 20;

const routingRuleSchema = z
  .object({
    state_id: z.string().min(1, 'Campo obligatorio'),
    issue_id: z.string().nullable().optional(),
    section_id: z.string().nullable().optional(),
    target_type: z.enum(['user', 'group']),
    route_to_user_id: z.string().nullable().optional(),
    route_to_group_id: z.string().nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.target_type === 'user' && !data.route_to_user_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['route_to_user_id'],
        message: 'Selecciona un usuario',
      });
    }
    if (data.target_type === 'group' && !data.route_to_group_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['route_to_group_id'],
        message: 'Selecciona un grupo',
      });
    }
  });

type RoutingRuleFormValues = z.infer<typeof routingRuleSchema>;

interface RoutingRulesPanelProps {
  brandId: number | null;
  issueId: number | null;
  issues: Array<IssueRead>;
}

export function RoutingRulesPanel({ brandId, issueId, issues }: RoutingRulesPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [filterIssueId, setFilterIssueId] = useState<string | null>(null);
  const [filterSectionId, setFilterSectionId] = useState<string | null>(null);
  const [filterStateId, setFilterStateId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [drawerOpened, { open: openDrawer, close: closeDrawer }] = useDisclosure(false);
  const [editingRule, setEditingRule] = useState<RoutingRuleRead | null>(null);

  const rulesQuery = useQuery({
    ...listRulesOptions({
      path: { brand_id: brandId ?? 0 },
      query: {
        issue_id: filterIssueId ? Number(filterIssueId) : undefined,
        section_id: filterSectionId ? Number(filterSectionId) : undefined,
        state_id: filterStateId ? Number(filterStateId) : undefined,
        limit: PAGE_LIMIT,
        offset,
      },
    }),
    enabled: Boolean(brandId),
  });

  const statesQuery = useQuery({
    ...listBrandStatesOptions({ path: { brand_id: brandId ?? 0 } }),
    enabled: Boolean(brandId),
  });

  const brandSectionsQuery = useQuery({
    ...listBrandSectionsOptions({ path: { brand_id: brandId ?? 0 } }),
    enabled: Boolean(brandId),
  });

  const issueSectionsQuery = useQuery({
    ...listIssueSectionsOptions({ path: { issue_id: issueId ?? 0 } }),
    enabled: Boolean(issueId),
  });

  const usersQuery = useQuery(listUsersOptions({ query: { limit: 100, offset: 0 } }));
  const groupsQuery = useQuery(listGroupsOptions({ query: { limit: 100, offset: 0 } }));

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

  const states = useMemo(() => statesQuery.data ?? [], [statesQuery.data]);
  const users = useMemo(() => usersQuery.data?.items ?? [], [usersQuery.data?.items]);
  const groups = useMemo(() => groupsQuery.data?.items ?? [], [groupsQuery.data?.items]);

  const stateById = useMemo(() => new Map(states.map((s) => [s.id, s])), [states]);
  const sectionById = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);
  const issueById = useMemo(() => new Map(issues.map((i) => [i.id, i])), [issues]);
  const userById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);

  const {
    control,
    handleSubmit,
    reset,
    setError,
    setValue,
    formState: { errors },
  } = useForm<RoutingRuleFormValues>({
    resolver: zodResolver(routingRuleSchema),
    defaultValues: {
      state_id: '',
      issue_id: null,
      section_id: null,
      target_type: 'group',
      route_to_user_id: null,
      route_to_group_id: null,
    },
  });

  const targetType = useWatch({ control, name: 'target_type' });

  const invalidateRules = () => invalidateQueryById(queryClient, 'listRules');

  const createMut = useMutation({
    ...createRuleMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateRules();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('workflow.ruleSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const updateMut = useMutation({
    ...updateRuleMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateRules();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('workflow.ruleSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const deleteMut = useMutation({
    ...deleteRuleMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateRules();
      notifications.show({ color: 'globo', message: t('workflow.ruleDeleted') });
    },
    onError: (err) => setActionError(err),
  });

  const handleOpenCreate = () => {
    setActionError(null);
    setEditingRule(null);
    reset({
      state_id: '',
      issue_id: null,
      section_id: null,
      target_type: 'group',
      route_to_user_id: null,
      route_to_group_id: null,
    });
    openDrawer();
  };

  const handleOpenEdit = (rule: RoutingRuleRead) => {
    setActionError(null);
    setEditingRule(rule);
    const isUserTarget = Boolean(rule.route_to_user_id);
    reset({
      state_id: String(rule.state_id),
      issue_id: rule.issue_id ? String(rule.issue_id) : null,
      section_id: rule.section_id ? String(rule.section_id) : null,
      target_type: isUserTarget ? 'user' : 'group',
      route_to_user_id: rule.route_to_user_id ? String(rule.route_to_user_id) : null,
      route_to_group_id: rule.route_to_group_id ? String(rule.route_to_group_id) : null,
    });
    openDrawer();
  };

  const onSubmit = handleSubmit((values) => {
    const body = {
      state_id: Number(values.state_id),
      issue_id: values.issue_id ? Number(values.issue_id) : null,
      section_id: values.section_id ? Number(values.section_id) : null,
      route_to_user_id:
        values.target_type === 'user' && values.route_to_user_id
          ? Number(values.route_to_user_id)
          : null,
      route_to_group_id:
        values.target_type === 'group' && values.route_to_group_id
          ? Number(values.route_to_group_id)
          : null,
    };

    if (editingRule) {
      updateMut.mutate({ path: { rule_id: editingRule.id }, body });
      return;
    }

    if (brandId) {
      createMut.mutate({ path: { brand_id: brandId }, body });
    }
  });

  const items = rulesQuery.data?.items ?? [];
  const total = rulesQuery.data?.total ?? 0;

  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="wrap">
        <Group gap="xs" wrap="wrap">
          <Select
            aria-label={t('workflow.issueScope')}
            placeholder={t('workflow.allIssues')}
            clearable
            size="xs"
            w={180}
            value={filterIssueId}
            onChange={(val) => {
              setFilterIssueId(val);
              setOffset(0);
            }}
            data={issues.map((i) => ({ value: String(i.id), label: i.name }))}
          />
          <Select
            aria-label={t('workflow.sectionScope')}
            placeholder={t('workflow.allSections')}
            clearable
            size="xs"
            w={180}
            value={filterSectionId}
            onChange={(val) => {
              setFilterSectionId(val);
              setOffset(0);
            }}
            data={sections.map((s) => ({ value: String(s.id), label: s.name }))}
          />
          <Select
            aria-label={t('workflow.stateScope')}
            placeholder={t('workflow.allStates')}
            clearable
            size="xs"
            w={180}
            value={filterStateId}
            onChange={(val) => {
              setFilterStateId(val);
              setOffset(0);
            }}
            data={states.map((s) => ({ value: String(s.id), label: s.name }))}
          />
        </Group>

        <Button
          leftSection={<IconPlus size={16} />}
          onClick={handleOpenCreate}
          disabled={!brandId}
        >
          {t('workflow.newRule')}
        </Button>
      </Group>

      {actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {rulesQuery.isPending ? (
          <Stack gap="xs">
            <Skeleton height={36} />
            <Skeleton height={36} />
          </Stack>
        ) : rulesQuery.isError ? (
          <ProblemAlert error={rulesQuery.error} onRetry={() => void rulesQuery.refetch()} />
        ) : items.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('common.empty')}
          </Text>
        ) : (
          <>
            <Table highlightOnHover verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('workflow.stateScope')}</Table.Th>
                  <Table.Th>{t('workflow.issueScope')}</Table.Th>
                  <Table.Th>{t('workflow.sectionScope')}</Table.Th>
                  <Table.Th>{t('workflow.routedTo')}</Table.Th>
                  <Table.Th ta="right">{t('common.actions')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {items.map((rule) => {
                  const state = stateById.get(rule.state_id);
                  const issue = rule.issue_id ? issueById.get(rule.issue_id) : null;
                  const section = rule.section_id ? sectionById.get(rule.section_id) : null;
                  const user = rule.route_to_user_id ? userById.get(rule.route_to_user_id) : null;
                  const group = rule.route_to_group_id ? groupById.get(rule.route_to_group_id) : null;

                  return (
                    <Table.Tr key={rule.id}>
                      <Table.Td>{state?.name ?? `#${rule.state_id}`}</Table.Td>
                      <Table.Td>
                        {rule.issue_id ? (
                          issue?.name ?? `#${rule.issue_id}`
                        ) : (
                          <Text size="xs" c="dimmed" className="mp-mono">
                            {t('workflow.allIssues')}
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td>
                        {rule.section_id ? (
                          section?.name ?? `#${rule.section_id}`
                        ) : (
                          <Text size="xs" c="dimmed" className="mp-mono">
                            {t('workflow.allSections')}
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td>
                        {rule.route_to_user_id ? (
                          <Badge variant="light" color="cielo" leftSection={<IconUser size={12} />}>
                            {user ? user.full_name : `User #${rule.route_to_user_id}`}
                          </Badge>
                        ) : (
                          <Badge
                            variant="light"
                            color="conecta"
                            leftSection={<IconUsersGroup size={12} />}
                          >
                            {group ? group.name : `Group #${rule.route_to_group_id}`}
                          </Badge>
                        )}
                      </Table.Td>
                      <Table.Td>
                        <Group gap={4} justify="flex-end">
                          <Tooltip label={t('common.edit')}>
                            <ActionIcon
                              variant="subtle"
                              color="gray"
                              aria-label={`${t('common.edit')} rule ${rule.id}`}
                              onClick={() => handleOpenEdit(rule)}
                            >
                              <IconEdit size={16} />
                            </ActionIcon>
                          </Tooltip>
                          <Tooltip label={t('common.delete')}>
                            <ActionIcon
                              variant="subtle"
                              color="alerta"
                              aria-label={`${t('common.delete')} rule ${rule.id}`}
                              onClick={() => deleteMut.mutate({ path: { rule_id: rule.id } })}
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
        title={editingRule ? t('workflow.editRule') : t('workflow.newRule')}
      >
        <form onSubmit={onSubmit} noValidate>
          <Stack gap="sm">
            <Controller
              name="state_id"
              control={control}
              render={({ field }) => (
                <Select
                  label={t('workflow.stateScope')}
                  required
                  value={field.value || null}
                  onChange={(val) => field.onChange(val ?? '')}
                  data={states.map((s) => ({ value: String(s.id), label: s.name }))}
                  error={errors.state_id?.message}
                />
              )}
            />
            <Controller
              name="issue_id"
              control={control}
              render={({ field }) => (
                <Select
                  label={t('workflow.issueScope')}
                  placeholder={t('workflow.allIssues')}
                  clearable
                  value={field.value ?? null}
                  onChange={field.onChange}
                  data={issues.map((i) => ({ value: String(i.id), label: i.name }))}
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
                  placeholder={t('workflow.allSections')}
                  clearable
                  value={field.value ?? null}
                  onChange={field.onChange}
                  data={sections.map((s) => ({ value: String(s.id), label: s.name }))}
                  error={errors.section_id?.message}
                />
              )}
            />

            <Box>
              <Text size="xs" fw={500} mb={4}>
                {t('workflow.targetType')}
              </Text>
              <Controller
                name="target_type"
                control={control}
                render={({ field }) => (
                  <SegmentedControl
                    fullWidth
                    value={field.value}
                    onChange={(val) => {
                      const next = val === 'user' ? 'user' : 'group';
                      field.onChange(next);
                      if (next === 'user') {
                        setValue('route_to_group_id', null);
                      } else {
                        setValue('route_to_user_id', null);
                      }
                    }}
                    data={[
                      { value: 'user', label: t('workflow.targetUser') },
                      { value: 'group', label: t('workflow.targetGroup') },
                    ]}
                  />
                )}
              />
            </Box>

            {targetType === 'user' ? (
              <Controller
                name="route_to_user_id"
                control={control}
                render={({ field }) => (
                  <Select
                    label={t('workflow.targetUser')}
                    required
                    value={field.value ?? null}
                    onChange={field.onChange}
                    data={users.map((u) => ({
                      value: String(u.id),
                      label: `${u.full_name} (${u.username})`,
                    }))}
                    error={errors.route_to_user_id?.message}
                  />
                )}
              />
            ) : (
              <Controller
                name="route_to_group_id"
                control={control}
                render={({ field }) => (
                  <Select
                    label={t('workflow.targetGroup')}
                    required
                    value={field.value ?? null}
                    onChange={field.onChange}
                    data={groups.map((g) => ({ value: String(g.id), label: g.name }))}
                    error={errors.route_to_group_id?.message}
                  />
                )}
              />
            )}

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
