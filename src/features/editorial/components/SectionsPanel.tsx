import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActionIcon,
  Box,
  Button,
  ColorInput,
  Drawer,
  Group,
  NumberInput,
  Paper,
  SegmentedControl,
  Skeleton,
  Stack,
  Table,
  Text,
  TextInput,
  Tooltip,
  useComputedColorScheme,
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
import type { SectionRead } from '@/shared/api/generated';
import {
  createBrandSectionMutation,
  createIssueSectionMutation,
  deleteSectionMutation,
  listBrandSectionsOptions,
  listIssueSectionsOptions,
  updateSectionMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { DEFAULT_SECTION_COLOR, ensureVisible } from '@/shared/ui/theme/color';
import { formatRelativeMinutes } from '@/shared/utils/dateTime';

const sectionSchema = z.object({
  name: z.string().trim().min(1, 'Campo obligatorio').max(120),
  code: z.string().trim().min(1, 'Campo obligatorio').max(32),
  color: z.string().trim().min(1, 'Campo obligatorio'),
  description: z.string().max(255).optional().or(z.literal('')),
  expected_pages: z.number().int().min(0),
  relative_deadline_mins: z.number().int(),
  sort_order: z.number().int(),
});

type SectionFormValues = z.infer<typeof sectionSchema>;

interface SectionsPanelProps {
  brandId: number | null;
  issueId: number | null;
}

export function SectionsPanel({ brandId, issueId }: SectionsPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const colorScheme = useComputedColorScheme('light');
  const [scope, setScope] = useState<'brand' | 'issue'>('brand');
  const [actionError, setActionError] = useState<unknown>(null);
  const [drawerOpened, { open: openDrawer, close: closeDrawer }] = useDisclosure(false);
  const [editingSection, setEditingSection] = useState<SectionRead | null>(null);

  const effectiveScope = scope === 'issue' && issueId ? 'issue' : 'brand';

  const brandSectionsQuery = useQuery({
    ...listBrandSectionsOptions({ path: { brand_id: brandId ?? 0 } }),
    enabled: effectiveScope === 'brand' && Boolean(brandId),
  });

  const issueSectionsQuery = useQuery({
    ...listIssueSectionsOptions({ path: { issue_id: issueId ?? 0 } }),
    enabled: effectiveScope === 'issue' && Boolean(issueId),
  });

  const activeQuery = effectiveScope === 'issue' ? issueSectionsQuery : brandSectionsQuery;

  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<SectionFormValues>({
    resolver: zodResolver(sectionSchema),
    defaultValues: {
      name: '',
      code: '',
      color: DEFAULT_SECTION_COLOR,
      description: '',
      expected_pages: 4,
      relative_deadline_mins: 0,
      sort_order: 0,
    },
  });

  const invalidateSections = async () => {
    await invalidateQueryById(queryClient, 'listBrandSections');
    await invalidateQueryById(queryClient, 'listIssueSections');
    await invalidateQueryById(queryClient, 'listDeadlines');
    await invalidateQueryById(queryClient, 'listAssets');
    await invalidateQueryById(queryClient, 'readAsset');
    await invalidateQueryById(queryClient, 'listAnnotations');
    await invalidateQueryById(queryClient, 'readFlatplanAlerts');
  };

  const createBrandMut = useMutation({
    ...createBrandSectionMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateSections();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('editorial.sectionSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const createIssueMut = useMutation({
    ...createIssueSectionMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateSections();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('editorial.sectionSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const updateMut = useMutation({
    ...updateSectionMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateSections();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('editorial.sectionSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const deleteMut = useMutation({
    ...deleteSectionMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateSections();
      notifications.show({ color: 'globo', message: t('editorial.sectionDeleted') });
    },
    onError: (err) => setActionError(err),
  });

  const handleOpenCreate = () => {
    setActionError(null);
    setEditingSection(null);
    reset({
      name: '',
      code: '',
      color: DEFAULT_SECTION_COLOR,
      description: '',
      expected_pages: 4,
      relative_deadline_mins: 0,
      sort_order: 0,
    });
    openDrawer();
  };

  const handleOpenEdit = (section: SectionRead) => {
    setActionError(null);
    setEditingSection(section);
    reset({
      name: section.name,
      code: section.code,
      color: section.color || DEFAULT_SECTION_COLOR,
      description: section.description ?? '',
      expected_pages: section.expected_pages,
      relative_deadline_mins: section.relative_deadline_mins,
      sort_order: section.sort_order,
    });
    openDrawer();
  };

  const onSubmit = handleSubmit((values) => {
    const payload = {
      name: values.name,
      code: values.code,
      color: values.color || DEFAULT_SECTION_COLOR,
      description: values.description || null,
      expected_pages: values.expected_pages,
      relative_deadline_mins: values.relative_deadline_mins,
      sort_order: values.sort_order,
    };

    if (editingSection) {
      updateMut.mutate({ path: { section_id: editingSection.id }, body: payload });
      return;
    }

    if (effectiveScope === 'issue' && issueId) {
      createIssueMut.mutate({ path: { issue_id: issueId }, body: payload });
      return;
    }

    if (brandId) {
      createBrandMut.mutate({ path: { brand_id: brandId }, body: payload });
    }
  });

  const sections = activeQuery.data ?? [];

  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="wrap">
        <SegmentedControl
          value={effectiveScope}
          onChange={(val) => setScope(val === 'issue' ? 'issue' : 'brand')}
          data={[
            { value: 'brand', label: t('editorial.sectionScopeBrand') },
            {
              value: 'issue',
              label: t('editorial.sectionScopeIssue'),
              disabled: !issueId,
            },
          ]}
        />
        <Button
          leftSection={<IconPlus size={16} />}
          onClick={handleOpenCreate}
          disabled={effectiveScope === 'brand' ? !brandId : !issueId}
        >
          {t('editorial.newSection')}
        </Button>
      </Group>

      {actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {activeQuery.isPending ? (
          <Stack gap="xs">
            <Skeleton height={36} />
            <Skeleton height={36} />
          </Stack>
        ) : activeQuery.isError ? (
          <ProblemAlert error={activeQuery.error} onRetry={() => void activeQuery.refetch()} />
        ) : sections.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('common.empty')}
          </Text>
        ) : (
          <Table highlightOnHover verticalSpacing="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('editorial.code')}</Table.Th>
                <Table.Th>{t('editorial.name')}</Table.Th>
                <Table.Th>{t('editorial.expectedPages')}</Table.Th>
                <Table.Th>{t('editorial.relativeDeadlineMins')}</Table.Th>
                <Table.Th>{t('editorial.sortOrder')}</Table.Th>
                <Table.Th ta="right">{t('common.actions')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {sections.map((section) => {
                const dotColor = section.color || DEFAULT_SECTION_COLOR;
                const dotBorder = ensureVisible(dotColor, colorScheme);
                return (
                  <Table.Tr key={section.id}>
                    <Table.Td className="mp-mono">{section.code}</Table.Td>
                    <Table.Td>
                      <Group gap={8}>
                        <Box
                          data-testid={`section-color-dot-${section.id}`}
                          style={{
                            width: '8px',
                            height: '8px',
                            borderRadius: '999px',
                            flexShrink: 0,
                            backgroundColor: dotColor,
                            border: dotBorder,
                          }}
                        />
                        <Text size="sm" fw={500}>
                          {section.name}
                        </Text>
                      </Group>
                    </Table.Td>
                    <Table.Td className="mp-tabular">{section.expected_pages}</Table.Td>
                    <Table.Td className="mp-tabular">
                      {formatRelativeMinutes(section.relative_deadline_mins)}
                    </Table.Td>
                    <Table.Td className="mp-tabular">{section.sort_order}</Table.Td>
                    <Table.Td>
                      <Group gap={4} justify="flex-end">
                        <Tooltip label={t('common.edit')}>
                          <ActionIcon
                            variant="subtle"
                            color="gray"
                            aria-label={`${t('common.edit')} ${section.name}`}
                            onClick={() => handleOpenEdit(section)}
                          >
                            <IconEdit size={16} />
                          </ActionIcon>
                        </Tooltip>
                        <Tooltip label={t('common.delete')}>
                          <ActionIcon
                            variant="subtle"
                            color="alerta"
                            aria-label={`${t('common.delete')} ${section.name}`}
                            onClick={() => deleteMut.mutate({ path: { section_id: section.id } })}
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
        title={editingSection ? t('editorial.editSection') : t('editorial.newSection')}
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
                  required
                  error={errors.code?.message}
                />
              )}
            />
            <Controller
              name="color"
              control={control}
              render={({ field }) => (
                <ColorInput
                  label={t('editorial.color')}
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.color?.message}
                />
              )}
            />
            <Group grow>
              <Controller
                name="expected_pages"
                control={control}
                render={({ field }) => (
                  <NumberInput
                    label={t('editorial.expectedPages')}
                    min={0}
                    value={field.value}
                    onChange={(value) => field.onChange(value === '' ? 0 : Number(value))}
                    error={errors.expected_pages?.message}
                  />
                )}
              />
              <Controller
                name="sort_order"
                control={control}
                render={({ field }) => (
                  <NumberInput
                    label={t('editorial.sortOrder')}
                    value={field.value}
                    onChange={(value) => field.onChange(value === '' ? 0 : Number(value))}
                    error={errors.sort_order?.message}
                  />
                )}
              />
            </Group>
            <Controller
              name="relative_deadline_mins"
              control={control}
              render={({ field }) => (
                <NumberInput
                  label={t('editorial.relativeDeadlineMins')}
                  description={t('editorial.relativeOffsetHint')}
                  allowDecimal={false}
                  min={-2_147_483_648}
                  max={2_147_483_647}
                  value={field.value}
                  onChange={(value) => field.onChange(value === '' ? 0 : Number(value))}
                  error={errors.relative_deadline_mins?.message}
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
            <Group justify="flex-end" mt="md">
              <Button variant="default" onClick={closeDrawer}>
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                loading={createBrandMut.isPending || createIssueMut.isPending || updateMut.isPending}
              >
                {t('common.save')}
              </Button>
            </Group>
          </Stack>
        </form>
      </Drawer>
    </Stack>
  );
}
