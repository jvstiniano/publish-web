import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Drawer,
  Group,
  NumberInput,
  Paper,
  SimpleGrid,
  Skeleton,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconCheck, IconCopy, IconEdit, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type { BrandRead, IssueRead } from '@/shared/api/generated';
import {
  cloneIssueMutation,
  createIssueMutation,
  deleteIssueMutation,
  listIssuesOptions,
  markCurrentIssueMutation,
  readCurrentIssueOptions,
  updateIssueMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { PaginationFooter } from '@/shared/ui/PaginationFooter';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import {
  formatDisplayDateTime,
  isoToLocalDateTimeInput,
  localDateTimeInputToIsoWithOffset,
} from '@/shared/utils/dateTime';

const PAGE_LIMIT = 20;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const issueSchema = z.object({
  name: z.string().trim().min(1, 'Campo obligatorio').max(120),
  code: z.string().max(32).optional().or(z.literal('')),
  publication_date: z.string().regex(DATE_PATTERN, 'Usa formato AAAA-MM-DD'),
  deadline: z.string().optional().or(z.literal('')),
  expected_pages: z.number().int().min(1),
  is_active: z.boolean(),
  overrule_brand_config: z.boolean(),
  reading_order_reversed: z.boolean(),
  description: z.string().max(255).optional().or(z.literal('')),
});

type IssueFormValues = z.infer<typeof issueSchema>;

const cloneIssueSchema = z.object({
  name: z.string().trim().min(1, 'Campo obligatorio').max(120),
  publication_date: z.string().regex(DATE_PATTERN, 'Usa formato AAAA-MM-DD'),
  code: z.string().max(32).optional().or(z.literal('')),
  deadline: z.string().optional().or(z.literal('')),
});

type CloneIssueValues = z.infer<typeof cloneIssueSchema>;

function formatLocalToday(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

interface IssuesPanelProps {
  channelId: number | null;
  brand?: BrandRead | null;
  selectedIssueId: number | null;
  onSelectIssue: (issueId: number) => void;
}

export function IssuesPanel({
  channelId,
  brand = null,
  selectedIssueId,
  onSelectIssue,
}: IssuesPanelProps) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [actionError, setActionError] = useState<unknown>(null);
  const [drawerOpened, { open: openDrawer, close: closeDrawer }] = useDisclosure(false);
  const [editingIssue, setEditingIssue] = useState<IssueRead | null>(null);
  const [cloningIssue, setCloningIssue] = useState<IssueRead | null>(null);

  const issuesQuery = useQuery({
    ...listIssuesOptions({ path: { channel_id: channelId ?? 0 }, query: { limit: PAGE_LIMIT, offset } }),
    enabled: Boolean(channelId),
  });

  const currentWindowQuery = useQuery({
    ...readCurrentIssueOptions({ path: { channel_id: channelId ?? 0 } }),
    enabled: Boolean(channelId),
    retry: false,
  });

  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<IssueFormValues>({
    resolver: zodResolver(issueSchema),
    defaultValues: {
      name: '',
      code: '',
      publication_date: formatLocalToday(),
      deadline: '',
      expected_pages: 32,
      is_active: true,
      overrule_brand_config: false,
      reading_order_reversed: brand?.reading_order_reversed ?? false,
      description: '',
    },
  });

  const cloneForm = useForm<CloneIssueValues>({
    resolver: zodResolver(cloneIssueSchema),
    defaultValues: {
      name: '',
      publication_date: formatLocalToday(),
      code: '',
      deadline: '',
    },
  });

  const invalidateIssues = async () => {
    await invalidateQueryById(queryClient, 'listIssues');
    await invalidateQueryById(queryClient, 'readCurrentIssue');
    await invalidateQueryById(queryClient, 'readIssue');
    await invalidateQueryById(queryClient, 'listAssets');
    await invalidateQueryById(queryClient, 'readAsset');
    await invalidateQueryById(queryClient, 'listDeadlines');
    await invalidateQueryById(queryClient, 'listAnnotations');
    await invalidateQueryById(queryClient, 'readFlatplanAlerts');
  };

  const createMut = useMutation({
    ...createIssueMutation(),
    onSuccess: async (created) => {
      setActionError(null);
      await invalidateIssues();
      onSelectIssue(created.id);
      closeDrawer();
      notifications.show({ color: 'globo', message: t('editorial.issueSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const updateMut = useMutation({
    ...updateIssueMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateIssues();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('editorial.issueSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const deleteMut = useMutation({
    ...deleteIssueMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateIssues();
      notifications.show({ color: 'globo', message: t('editorial.issueDeleted') });
    },
    onError: (err) => setActionError(err),
  });

  const markCurrentMut = useMutation({
    ...markCurrentIssueMutation(),
    onSuccess: async (updated) => {
      setActionError(null);
      await invalidateIssues();
      onSelectIssue(updated.id);
      notifications.show({ color: 'globo', message: t('editorial.issueMarkedCurrent') });
    },
    onError: (err) => setActionError(err),
  });

  const cloneMut = useMutation({
    ...cloneIssueMutation(),
    onSuccess: async (cloned) => {
      setActionError(null);
      await invalidateIssues();
      onSelectIssue(cloned.id);
      setCloningIssue(null);
      notifications.show({ color: 'globo', message: t('editorial.issueCloned') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, cloneForm.setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const handleOpenCreate = () => {
    setActionError(null);
    setEditingIssue(null);
    reset({
      name: '',
      code: '',
      publication_date: formatLocalToday(),
      deadline: '',
      expected_pages: 32,
      is_active: true,
      overrule_brand_config: false,
      reading_order_reversed: brand?.reading_order_reversed ?? false,
      description: '',
    });
    openDrawer();
  };

  const handleOpenEdit = (issue: IssueRead) => {
    setActionError(null);
    setEditingIssue(issue);
    reset({
      name: issue.name,
      code: issue.code ?? '',
      publication_date: issue.publication_date,
      deadline: isoToLocalDateTimeInput(issue.deadline),
      expected_pages: issue.expected_pages,
      is_active: issue.is_active,
      overrule_brand_config: issue.overrule_brand_config,
      reading_order_reversed: issue.reading_order_reversed,
      description: issue.description ?? '',
    });
    openDrawer();
  };

  const handleOpenClone = (issue: IssueRead) => {
    setActionError(null);
    setCloningIssue(issue);
    cloneForm.reset({
      name: `${issue.name} (Copia)`,
      publication_date: issue.publication_date,
      code: '',
      deadline: '',
    });
  };

  const onSubmit = handleSubmit((values) => {
    if (!channelId) {
      return;
    }

    const payload = {
      name: values.name,
      code: values.code || null,
      publication_date: values.publication_date,
      deadline: localDateTimeInputToIsoWithOffset(values.deadline),
      expected_pages: values.expected_pages,
      is_active: values.is_active,
      overrule_brand_config: values.overrule_brand_config,
      reading_order_reversed: values.reading_order_reversed,
      description: values.description || null,
    };

    if (editingIssue) {
      updateMut.mutate({ path: { issue_id: editingIssue.id }, body: payload });
      return;
    }
    createMut.mutate({ path: { channel_id: channelId }, body: payload });
  });

  const onCloneSubmit = cloneForm.handleSubmit((values) => {
    if (!cloningIssue) {
      return;
    }
    cloneMut.mutate({
      path: { issue_id: cloningIssue.id },
      body: {
        name: values.name,
        publication_date: values.publication_date,
        code: values.code || null,
        deadline: localDateTimeInputToIsoWithOffset(values.deadline),
      },
    });
  });

  if (!channelId) {
    return (
      <Text size="sm" c="dimmed">
        {t('common.empty')}
      </Text>
    );
  }

  return (
    <Stack gap="md">
      {currentWindowQuery.data && (
        <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
          <Stack gap="xs">
            <Text size="xs" fw={600} tt="uppercase" c="dimmed">
              {t('editorial.currentWindow')}
            </Text>
            <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
              {[
                { label: t('editorial.previousIssue'), item: currentWindowQuery.data.previous, highlight: false },
                { label: t('editorial.currentBadge'), item: currentWindowQuery.data.current, highlight: true },
                { label: t('editorial.nextIssue'), item: currentWindowQuery.data.next, highlight: false },
              ].map((slot) => (
                <Box
                  key={slot.label}
                  p="sm"
                  style={{
                    borderRadius: 'var(--mantine-radius-sm)',
                    border: slot.highlight
                      ? '1px solid var(--mp-primary)'
                      : '1px solid var(--mp-border)',
                    backgroundColor: slot.highlight ? 'var(--mp-tint-cielo)' : 'var(--mp-surface)',
                  }}
                >
                  <Group justify="space-between" mb={4}>
                    <Text size="xs" c="dimmed" fw={600}>
                      {slot.label}
                    </Text>
                    {slot.item && (
                      <Text size="xs" className="mp-mono" c="dimmed">
                        {slot.item.publication_date}
                      </Text>
                    )}
                  </Group>
                  <Text size="sm" fw={600}>
                    {slot.item ? slot.item.name : '—'}
                  </Text>
                </Box>
              ))}
            </SimpleGrid>
          </Stack>
        </Paper>
      )}

      <Group justify="flex-end">
        <Button leftSection={<IconPlus size={16} />} onClick={handleOpenCreate}>
          {t('editorial.newIssue')}
        </Button>
      </Group>

      {actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {issuesQuery.isPending ? (
          <Stack gap="xs">
            <Skeleton height={36} />
            <Skeleton height={36} />
          </Stack>
        ) : issuesQuery.isError ? (
          <ProblemAlert error={issuesQuery.error} onRetry={() => void issuesQuery.refetch()} />
        ) : issuesQuery.data.items.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('common.empty')}
          </Text>
        ) : (
          <>
            <Table highlightOnHover verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('editorial.name')}</Table.Th>
                  <Table.Th>{t('editorial.publicationDate')}</Table.Th>
                  <Table.Th>{t('editorial.deadline')}</Table.Th>
                  <Table.Th>{t('editorial.expectedPages')}</Table.Th>
                  <Table.Th>Estado</Table.Th>
                  <Table.Th ta="right">{t('common.actions')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {issuesQuery.data.items.map((issue) => {
                  const isSelected = issue.id === selectedIssueId;
                  return (
                    <Table.Tr
                      key={issue.id}
                      onClick={() => onSelectIssue(issue.id)}
                      style={{ cursor: 'pointer' }}
                    >
                      <Table.Td>
                        <Group gap={8}>
                          <Text size="sm" fw={500}>
                            {issue.name}
                          </Text>
                          {issue.is_current && (
                            <Badge color="globo" variant="light" size="sm">
                              {t('editorial.currentBadge')}
                            </Badge>
                          )}
                          {isSelected && (
                            <Badge color="cielo" variant="outline" size="xs">
                              Sel.
                            </Badge>
                          )}
                        </Group>
                      </Table.Td>
                      <Table.Td className="mp-mono">{issue.publication_date}</Table.Td>
                      <Table.Td className="mp-tabular">
                        {formatDisplayDateTime(issue.deadline, i18n.language)}
                      </Table.Td>
                      <Table.Td className="mp-tabular">{issue.expected_pages}</Table.Td>
                      <Table.Td>
                        <Badge color={issue.is_active ? 'cielo' : 'gray'} variant="light" size="sm">
                          {issue.is_active ? t('common.active') : t('common.inactive')}
                        </Badge>
                      </Table.Td>
                      <Table.Td onClick={(event) => event.stopPropagation()}>
                        <Group gap={4} justify="flex-end">
                          {!issue.is_current && (
                            <Tooltip label={t('editorial.markCurrent')}>
                              <ActionIcon
                                variant="subtle"
                                color="globo"
                                aria-label={`${t('editorial.markCurrent')} ${issue.name}`}
                                onClick={() => markCurrentMut.mutate({ path: { issue_id: issue.id } })}
                              >
                                <IconCheck size={16} />
                              </ActionIcon>
                            </Tooltip>
                          )}
                          <Tooltip label={t('editorial.cloneIssue')}>
                            <ActionIcon
                              variant="subtle"
                              color="cielo"
                              aria-label={`${t('common.clone')} ${issue.name}`}
                              onClick={() => handleOpenClone(issue)}
                            >
                              <IconCopy size={16} />
                            </ActionIcon>
                          </Tooltip>
                          <Tooltip label={t('common.edit')}>
                            <ActionIcon
                              variant="subtle"
                              color="gray"
                              aria-label={`${t('common.edit')} ${issue.name}`}
                              onClick={() => handleOpenEdit(issue)}
                            >
                              <IconEdit size={16} />
                            </ActionIcon>
                          </Tooltip>
                          <Tooltip label={t('common.delete')}>
                            <ActionIcon
                              variant="subtle"
                              color="alerta"
                              aria-label={`${t('common.delete')} ${issue.name}`}
                              onClick={() => deleteMut.mutate({ path: { issue_id: issue.id } })}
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
              total={issuesQuery.data.total}
              limit={issuesQuery.data.limit}
              offset={issuesQuery.data.offset}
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
        title={editingIssue ? t('editorial.editIssue') : t('editorial.newIssue')}
      >
        <form onSubmit={onSubmit} noValidate>
          <Stack gap="sm">
            <Controller
              name="name"
              control={control}
              render={({ field }) => (
                <TextInput
                  {...field}
                  label={t('editorial.name')}
                  required
                  error={errors.name?.message}
                />
              )}
            />
            <Controller
              name="code"
              control={control}
              render={({ field }) => (
                <TextInput
                  {...field}
                  label={t('editorial.code')}
                  error={errors.code?.message}
                />
              )}
            />
            <Controller
              name="publication_date"
              control={control}
              render={({ field }) => (
                <TextInput
                  {...field}
                  type="date"
                  label={t('editorial.publicationDate')}
                  required
                  error={errors.publication_date?.message}
                />
              )}
            />
            <Controller
              name="deadline"
              control={control}
              render={({ field }) => (
                <Stack gap={4}>
                  <TextInput
                    {...field}
                    value={field.value ?? ''}
                    type="datetime-local"
                    label={t('editorial.deadline')}
                    error={errors.deadline?.message}
                  />
                  {field.value ? (
                    <Group justify="flex-end">
                      <Button
                        size="compact-xs"
                        variant="subtle"
                        color="gray"
                        type="button"
                        onClick={() => field.onChange('')}
                      >
                        {t('editorial.clearDeadline')}
                      </Button>
                    </Group>
                  ) : null}
                </Stack>
              )}
            />
            <Controller
              name="expected_pages"
              control={control}
              render={({ field }) => (
                <NumberInput
                  label={t('editorial.expectedPages')}
                  min={1}
                  value={field.value}
                  onChange={(value) => field.onChange(value === '' ? 1 : Number(value))}
                  error={errors.expected_pages?.message}
                />
              )}
            />
            <Controller
              name="overrule_brand_config"
              control={control}
              render={({ field }) => (
                <Switch
                  label={t('editorial.overruleBrand')}
                  checked={field.value}
                  onChange={(event) => field.onChange(event.currentTarget.checked)}
                />
              )}
            />
            <Controller
              name="reading_order_reversed"
              control={control}
              render={({ field }) => (
                <Switch
                  label={t('editorial.readingOrderReversed')}
                  checked={field.value}
                  onChange={(event) => field.onChange(event.currentTarget.checked)}
                />
              )}
            />
            <Controller
              name="is_active"
              control={control}
              render={({ field }) => (
                <Switch
                  label={t('common.active')}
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
        opened={Boolean(cloningIssue)}
        onClose={() => setCloningIssue(null)}
        position="right"
        size="md"
        title={t('editorial.cloneIssue')}
      >
        <form onSubmit={onCloneSubmit} noValidate>
          <Stack gap="sm">
            <Controller
              name="name"
              control={cloneForm.control}
              render={({ field }) => (
                <TextInput
                  {...field}
                  label={t('editorial.name')}
                  required
                  error={cloneForm.formState.errors.name?.message}
                />
              )}
            />
            <Controller
              name="publication_date"
              control={cloneForm.control}
              render={({ field }) => (
                <TextInput
                  {...field}
                  type="date"
                  label={t('editorial.publicationDate')}
                  required
                  error={cloneForm.formState.errors.publication_date?.message}
                />
              )}
            />
            <Controller
              name="code"
              control={cloneForm.control}
              render={({ field }) => (
                <TextInput
                  {...field}
                  label={t('editorial.code')}
                  error={cloneForm.formState.errors.code?.message}
                />
              )}
            />
            <Controller
              name="deadline"
              control={cloneForm.control}
              render={({ field }) => (
                <TextInput
                  {...field}
                  value={field.value ?? ''}
                  type="datetime-local"
                  label={t('editorial.deadline')}
                  error={cloneForm.formState.errors.deadline?.message}
                />
              )}
            />
            <Group justify="flex-end" mt="md">
              <Button variant="default" onClick={() => setCloningIssue(null)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" loading={cloneMut.isPending}>
                {t('common.clone')}
              </Button>
            </Group>
          </Stack>
        </form>
      </Drawer>
    </Stack>
  );
}
