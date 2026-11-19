import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActionIcon,
  Badge,
  Button,
  Drawer,
  Group,
  NumberInput,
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
import { IconClock, IconEdit, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type {
  DeadlineRead,
  IssueRead,
  SectionRead,
  WorkflowStateRead,
} from '@/shared/api/generated';
import {
  createDeadlineMutation,
  deleteDeadlineMutation,
  listBrandSectionsOptions,
  listBrandStatesOptions,
  listDeadlinesOptions,
  listIssueSectionsOptions,
  listIssueStatesOptions,
  updateDeadlineMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

const deadlineSchema = z.object({
  state_id: z.string().min(1, 'Campo obligatorio'),
  issue_id: z.string().nullable().optional(),
  relative_deadline_mins: z.number().int(),
});

type DeadlineFormValues = z.infer<typeof deadlineSchema>;

function formatDeadlineUrgency(
  calculatedIso: string | null | undefined,
  t: TFunction,
) {
  if (!calculatedIso) {
    return null;
  }

  const date = new Date(calculatedIso);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  const diffMins = Math.round((date.getTime() - Date.now()) / 60_000);
  const timeText = date.toLocaleString([], {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  if (diffMins < 0) {
    return {
      timeText,
      label: t('workflow.urgencyOverdue', { mins: Math.abs(diffMins) }),
      color: 'alerta' as const,
      variant: 'filled' as const,
    };
  }
  if (diffMins < 30) {
    return {
      timeText,
      label: t('workflow.urgencySoon'),
      color: 'alerta' as const,
      variant: 'light' as const,
    };
  }
  if (diffMins <= 120) {
    return {
      timeText,
      label: t('workflow.urgencyWarning'),
      color: 'sol' as const,
      variant: 'light' as const,
    };
  }
  return {
    timeText,
    label: t('workflow.urgencyOnTime'),
    color: 'gray' as const,
    variant: 'subtle' as const,
  };
}

interface SectionDeadlinesPanelProps {
  brandId: number | null;
  issueId: number | null;
  issues: Array<IssueRead>;
}

export function SectionDeadlinesPanel({ brandId, issueId, issues }: SectionDeadlinesPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [drawerOpened, { open: openDrawer, close: closeDrawer }] = useDisclosure(false);
  const [editingDeadline, setEditingDeadline] = useState<DeadlineRead | null>(null);

  const brandSectionsQuery = useQuery({
    ...listBrandSectionsOptions({ path: { brand_id: brandId ?? 0 } }),
    enabled: Boolean(brandId),
  });

  const issueSectionsQuery = useQuery({
    ...listIssueSectionsOptions({ path: { issue_id: issueId ?? 0 } }),
    enabled: Boolean(issueId),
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

  const effectiveSectionId = selectedSectionId
    ? Number(selectedSectionId)
    : (sections[0]?.id ?? null);

  const deadlinesQuery = useQuery({
    ...listDeadlinesOptions({ path: { section_id: effectiveSectionId ?? 0 } }),
    enabled: Boolean(effectiveSectionId),
  });

  const brandStatesQuery = useQuery({
    ...listBrandStatesOptions({ path: { brand_id: brandId ?? 0 } }),
    enabled: Boolean(brandId),
  });

  const issueStatesQuery = useQuery({
    ...listIssueStatesOptions({ path: { issue_id: issueId ?? 0 } }),
    enabled: Boolean(issueId),
  });

  const states = useMemo(() => {
    const map = new Map<number, WorkflowStateRead>();
    for (const st of brandStatesQuery.data ?? []) {
      map.set(st.id, st);
    }
    for (const st of issueStatesQuery.data ?? []) {
      map.set(st.id, st);
    }
    return Array.from(map.values());
  }, [brandStatesQuery.data, issueStatesQuery.data]);
  const stateById = useMemo(() => new Map(states.map((s) => [s.id, s])), [states]);
  const issueById = useMemo(() => new Map(issues.map((i) => [i.id, i])), [issues]);

  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<DeadlineFormValues>({
    resolver: zodResolver(deadlineSchema),
    defaultValues: {
      state_id: '',
      issue_id: null,
      relative_deadline_mins: -60,
    },
  });

  const invalidateDeadlines = async () => {
    await invalidateQueryById(queryClient, 'listDeadlines');
    await invalidateQueryById(queryClient, 'listAssets');
    await invalidateQueryById(queryClient, 'readAsset');
    await invalidateQueryById(queryClient, 'listAnnotations');
    await invalidateQueryById(queryClient, 'readFlatplanAlerts');
  };

  const createMut = useMutation({
    ...createDeadlineMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateDeadlines();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('workflow.deadlineSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const updateMut = useMutation({
    ...updateDeadlineMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateDeadlines();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('workflow.deadlineSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const deleteMut = useMutation({
    ...deleteDeadlineMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateDeadlines();
      notifications.show({ color: 'globo', message: t('workflow.deadlineDeleted') });
    },
    onError: (err) => setActionError(err),
  });

  const handleOpenCreate = () => {
    setActionError(null);
    setEditingDeadline(null);
    reset({
      state_id: '',
      issue_id: issueId ? String(issueId) : null,
      relative_deadline_mins: -60,
    });
    openDrawer();
  };

  const handleOpenEdit = (deadline: DeadlineRead) => {
    setActionError(null);
    setEditingDeadline(deadline);
    reset({
      state_id: String(deadline.state_id),
      issue_id: deadline.issue_id ? String(deadline.issue_id) : null,
      relative_deadline_mins: deadline.relative_deadline_mins,
    });
    openDrawer();
  };

  const onSubmit = handleSubmit((values) => {
    if (editingDeadline) {
      updateMut.mutate({
        path: { deadline_id: editingDeadline.id },
        body: { relative_deadline_mins: values.relative_deadline_mins },
      });
      return;
    }

    if (effectiveSectionId) {
      createMut.mutate({
        path: { section_id: effectiveSectionId },
        body: {
          state_id: Number(values.state_id),
          issue_id: values.issue_id ? Number(values.issue_id) : null,
          relative_deadline_mins: values.relative_deadline_mins,
        },
      });
    }
  });

  const deadlines = deadlinesQuery.data ?? [];

  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="wrap">
        <Select
          aria-label={t('workflow.sectionScope')}
          placeholder={t('workflow.sectionScope')}
          w={260}
          value={effectiveSectionId ? String(effectiveSectionId) : null}
          onChange={setSelectedSectionId}
          data={sections.map((s) => ({
            value: String(s.id),
            label: s.issue_id ? `${s.name} (#${s.issue_id})` : s.name,
          }))}
        />
        <Button
          leftSection={<IconPlus size={16} />}
          onClick={handleOpenCreate}
          disabled={!effectiveSectionId}
        >
          {t('workflow.newDeadline')}
        </Button>
      </Group>

      {actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {!effectiveSectionId ? (
          <Text size="sm" c="dimmed">
            {t('common.empty')}
          </Text>
        ) : deadlinesQuery.isPending ? (
          <Stack gap="xs">
            <Skeleton height={36} />
            <Skeleton height={36} />
          </Stack>
        ) : deadlinesQuery.isError ? (
          <ProblemAlert error={deadlinesQuery.error} onRetry={() => void deadlinesQuery.refetch()} />
        ) : deadlines.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('common.empty')}
          </Text>
        ) : (
          <Table highlightOnHover verticalSpacing="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('workflow.stateScope')}</Table.Th>
                <Table.Th>{t('workflow.issueScope')}</Table.Th>
                <Table.Th>{t('workflow.relativeDeadlineMins')}</Table.Th>
                <Table.Th>{t('workflow.calculatedDeadline')}</Table.Th>
                <Table.Th ta="right">{t('common.actions')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {deadlines.map((item) => {
                const state = stateById.get(item.state_id);
                const issue = item.issue_id ? issueById.get(item.issue_id) : null;
                const urgency = formatDeadlineUrgency(item.calculated_deadline, t);

                return (
                  <Table.Tr key={item.id}>
                    <Table.Td>{state?.name ?? `#${item.state_id}`}</Table.Td>
                    <Table.Td>
                      {item.issue_id ? (
                        issue?.name ?? `#${item.issue_id}`
                      ) : (
                        <Text size="xs" c="dimmed" className="mp-mono">
                          {t('workflow.allIssues')}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td className="mp-tabular">{item.relative_deadline_mins}</Table.Td>
                    <Table.Td>
                      {urgency ? (
                        <Group gap="xs">
                          <Text size="xs" c="dimmed" className="mp-tabular">
                            {urgency.timeText}
                          </Text>
                          <Badge
                            size="sm"
                            color={urgency.color}
                            variant={urgency.variant}
                            leftSection={<IconClock size={12} />}
                          >
                            {urgency.label}
                          </Badge>
                        </Group>
                      ) : (
                        '—'
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Group gap={4} justify="flex-end">
                        <Tooltip label={t('common.edit')}>
                          <ActionIcon
                            variant="subtle"
                            color="gray"
                            aria-label={`${t('common.edit')} deadline ${item.id}`}
                            onClick={() => handleOpenEdit(item)}
                          >
                            <IconEdit size={16} />
                          </ActionIcon>
                        </Tooltip>
                        <Tooltip label={t('common.delete')}>
                          <ActionIcon
                            variant="subtle"
                            color="alerta"
                            aria-label={`${t('common.delete')} deadline ${item.id}`}
                            onClick={() => deleteMut.mutate({ path: { deadline_id: item.id } })}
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

      <Drawer
        opened={drawerOpened}
        onClose={closeDrawer}
        position="right"
        size="md"
        title={editingDeadline ? t('workflow.editDeadline') : t('workflow.newDeadline')}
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
                  disabled={Boolean(editingDeadline)}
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
                  disabled={Boolean(editingDeadline)}
                  value={field.value ?? null}
                  onChange={field.onChange}
                  data={issues.map((i) => ({ value: String(i.id), label: i.name }))}
                  error={errors.issue_id?.message}
                />
              )}
            />
            <Controller
              name="relative_deadline_mins"
              control={control}
              render={({ field }) => (
                <NumberInput
                  label={t('workflow.relativeDeadlineMins')}
                  value={field.value}
                  onChange={(val) => field.onChange(val === '' ? 0 : Number(val))}
                  error={errors.relative_deadline_mins?.message}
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
