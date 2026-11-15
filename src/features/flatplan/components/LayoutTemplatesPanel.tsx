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
  Select,
  Skeleton,
  Stack,
  Switch,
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
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type { LayoutTemplateRead } from '@/shared/api/generated';
import {
  createTemplateMutation,
  deleteTemplateMutation,
  listBrandSectionsOptions,
  listTemplatesOptions,
  updateTemplateMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { PaginationFooter } from '@/shared/ui/PaginationFooter';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { DEFAULT_SECTION_COLOR, ensureVisible } from '@/shared/ui/theme/color';

const PAGE_LIMIT = 20;

const templateSchema = z.object({
  name: z.string().min(1, 'Campo obligatorio'),
  section_id: z.string().nullable().optional(),
  template_type: z.enum(['full_page', 'spread', 'article_module']),
  engine_type: z.enum(['indesign', 'designcraft', 'web_canvas', 'hybrid']),
  columns_span: z.number().int().min(1),
  modules_span: z.number().int().min(1),
  is_active: z.boolean(),
});

type TemplateFormValues = z.infer<typeof templateSchema>;

type TemplateType = 'full_page' | 'spread' | 'article_module';

interface LayoutTemplatesPanelProps {
  brandId: number | null;
}

/** Server-paginated catalog and CRUD panel for brand layout templates (F06). */
export function LayoutTemplatesPanel({ brandId }: LayoutTemplatesPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const colorScheme = useComputedColorScheme('light');
  const [offset, setOffset] = useState(0);
  const [filterType, setFilterType] = useState<TemplateType | null>(null);
  const [onlyActive, setOnlyActive] = useState(false);
  const [actionError, setActionError] = useState<unknown>(null);
  const [drawerOpened, { open: openDrawer, close: closeDrawer }] = useDisclosure(false);
  const [editingTemplate, setEditingTemplate] = useState<LayoutTemplateRead | null>(null);

  const templatesQuery = useQuery({
    ...listTemplatesOptions({
      path: { brand_id: brandId ?? 0 },
      query: {
        template_type: filterType ?? undefined,
        is_active: onlyActive ? true : undefined,
        limit: PAGE_LIMIT,
        offset,
      },
    }),
    enabled: Boolean(brandId),
  });

  const sectionsQuery = useQuery({
    ...listBrandSectionsOptions({ path: { brand_id: brandId ?? 0 } }),
    enabled: Boolean(brandId),
  });

  const sections = useMemo(() => sectionsQuery.data ?? [], [sectionsQuery.data]);
  const sectionById = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);

  const {
    control,
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<TemplateFormValues>({
    resolver: zodResolver(templateSchema),
    defaultValues: {
      name: '',
      section_id: null,
      template_type: 'full_page',
      engine_type: 'web_canvas',
      columns_span: 5,
      modules_span: 6,
      is_active: true,
    },
  });

  const invalidateTemplates = () => invalidateQueryById(queryClient, 'listTemplates');

  const createMut = useMutation({
    ...createTemplateMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateTemplates();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('flatplan.templateSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const updateMut = useMutation({
    ...updateTemplateMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateTemplates();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('flatplan.templateSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const deleteMut = useMutation({
    ...deleteTemplateMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateTemplates();
      notifications.show({ color: 'globo', message: t('flatplan.templateDeleted') });
    },
    onError: (err) => setActionError(err),
  });

  const handleOpenCreate = () => {
    setActionError(null);
    setEditingTemplate(null);
    reset({
      name: '',
      section_id: null,
      template_type: 'full_page',
      engine_type: 'web_canvas',
      columns_span: 5,
      modules_span: 6,
      is_active: true,
    });
    openDrawer();
  };

  const handleOpenEdit = (tpl: LayoutTemplateRead) => {
    setActionError(null);
    setEditingTemplate(tpl);
    const tplType =
      tpl.template_type === 'spread' || tpl.template_type === 'article_module'
        ? tpl.template_type
        : 'full_page';
    const engineType =
      tpl.engine_type === 'indesign' ||
      tpl.engine_type === 'designcraft' ||
      tpl.engine_type === 'hybrid'
        ? tpl.engine_type
        : 'web_canvas';

    reset({
      name: tpl.name,
      section_id: tpl.section_id ? String(tpl.section_id) : null,
      template_type: tplType,
      engine_type: engineType,
      columns_span: tpl.columns_span,
      modules_span: tpl.modules_span,
      is_active: tpl.is_active,
    });
    openDrawer();
  };

  const onSubmit = handleSubmit((values) => {
    const body = {
      name: values.name,
      section_id: values.section_id ? Number(values.section_id) : null,
      template_type: values.template_type,
      engine_type: values.engine_type,
      columns_span: values.columns_span,
      modules_span: values.modules_span,
      is_active: values.is_active,
    };

    if (editingTemplate) {
      updateMut.mutate({ path: { template_id: editingTemplate.id }, body });
      return;
    }

    if (brandId) {
      createMut.mutate({ path: { brand_id: brandId }, body });
    }
  });

  const items = templatesQuery.data?.items ?? [];
  const total = templatesQuery.data?.total ?? 0;

  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="wrap">
        <Group gap="sm" wrap="wrap">
          <Select
            aria-label={t('flatplan.templateType')}
            placeholder={t('flatplan.allTypes')}
            clearable
            size="xs"
            w={180}
            value={filterType}
            onChange={(val) => {
              const next: TemplateType | null =
                val === 'full_page' || val === 'spread' || val === 'article_module' ? val : null;
              setFilterType(next);
              setOffset(0);
            }}
            data={[
              { value: 'full_page', label: 'full_page' },
              { value: 'spread', label: 'spread' },
              { value: 'article_module', label: 'article_module' },
            ]}
          />
          <Switch
            size="xs"
            label={t('flatplan.onlyActive')}
            checked={onlyActive}
            onChange={(e) => {
              setOnlyActive(e.currentTarget.checked);
              setOffset(0);
            }}
          />
        </Group>

        <Button
          leftSection={<IconPlus size={16} />}
          onClick={handleOpenCreate}
          disabled={!brandId}
        >
          {t('flatplan.newTemplate')}
        </Button>
      </Group>

      {actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {templatesQuery.isPending ? (
          <Stack gap="xs">
            <Skeleton height={36} />
            <Skeleton height={36} />
          </Stack>
        ) : templatesQuery.isError ? (
          <ProblemAlert error={templatesQuery.error} onRetry={() => void templatesQuery.refetch()} />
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
                  <Table.Th>{t('flatplan.templateType')}</Table.Th>
                  <Table.Th>{t('flatplan.engineType')}</Table.Th>
                  <Table.Th>{t('workflow.sectionScope')}</Table.Th>
                  <Table.Th>{t('flatplan.columnsSpan')}</Table.Th>
                  <Table.Th>{t('common.status')}</Table.Th>
                  <Table.Th ta="right">{t('common.actions')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {items.map((tpl) => {
                  const section = tpl.section_id ? sectionById.get(tpl.section_id) : null;
                  const sectionColor = section?.color || DEFAULT_SECTION_COLOR;

                  return (
                    <Table.Tr key={tpl.id}>
                      <Table.Td fw={500}>{tpl.name}</Table.Td>
                      <Table.Td className="mp-mono">{tpl.template_type}</Table.Td>
                      <Table.Td className="mp-mono">{tpl.engine_type}</Table.Td>
                      <Table.Td>
                        {section ? (
                          <Group gap={6}>
                            <Box
                              style={{
                                width: '8px',
                                height: '8px',
                                borderRadius: '999px',
                                backgroundColor: sectionColor,
                                border: ensureVisible(sectionColor, colorScheme),
                              }}
                            />
                            <Text size="sm">{section.name}</Text>
                          </Group>
                        ) : (
                          <Text size="xs" c="dimmed" className="mp-mono">
                            {'<All>'}
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td className="mp-tabular">
                        {tpl.columns_span} × {tpl.modules_span}
                      </Table.Td>
                      <Table.Td>
                        <Badge
                          size="xs"
                          variant="light"
                          color={tpl.is_active ? 'globo' : 'gray'}
                        >
                          {tpl.is_active ? t('common.active') : t('common.inactive')}
                        </Badge>
                      </Table.Td>
                      <Table.Td>
                        <Group gap={4} justify="flex-end">
                          <Tooltip label={t('common.edit')}>
                            <ActionIcon
                              variant="subtle"
                              color="gray"
                              aria-label={`${t('common.edit')} ${tpl.name}`}
                              onClick={() => handleOpenEdit(tpl)}
                            >
                              <IconEdit size={16} />
                            </ActionIcon>
                          </Tooltip>
                          <Tooltip label={t('common.delete')}>
                            <ActionIcon
                              variant="subtle"
                              color="alerta"
                              aria-label={`${t('common.delete')} ${tpl.name}`}
                              onClick={() => deleteMut.mutate({ path: { template_id: tpl.id } })}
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
        title={editingTemplate ? t('flatplan.editTemplate') : t('flatplan.newTemplate')}
      >
        <form onSubmit={onSubmit} noValidate>
          <Stack gap="sm">
            <TextInput
              label={t('common.name')}
              required
              {...register('name')}
              error={errors.name?.message}
            />
            <Controller
              name="section_id"
              control={control}
              render={({ field }) => (
                <Select
                  label={t('workflow.sectionScope')}
                  placeholder={'<All>'}
                  clearable
                  value={field.value ?? null}
                  onChange={field.onChange}
                  data={sections.map((s) => ({ value: String(s.id), label: s.name }))}
                  error={errors.section_id?.message}
                />
              )}
            />
            <Controller
              name="template_type"
              control={control}
              render={({ field }) => (
                <Select
                  label={t('flatplan.templateType')}
                  value={field.value}
                  onChange={(val) =>
                    field.onChange(
                      val === 'spread' || val === 'article_module' ? val : 'full_page',
                    )
                  }
                  data={[
                    { value: 'full_page', label: 'full_page' },
                    { value: 'spread', label: 'spread' },
                    { value: 'article_module', label: 'article_module' },
                  ]}
                  error={errors.template_type?.message}
                />
              )}
            />
            <Controller
              name="engine_type"
              control={control}
              render={({ field }) => (
                <Select
                  label={t('flatplan.engineType')}
                  value={field.value}
                  onChange={(val) =>
                    field.onChange(
                      val === 'indesign' || val === 'designcraft' || val === 'hybrid'
                        ? val
                        : 'web_canvas',
                    )
                  }
                  data={[
                    { value: 'web_canvas', label: 'web_canvas' },
                    { value: 'indesign', label: 'indesign' },
                    { value: 'designcraft', label: 'designcraft' },
                    { value: 'hybrid', label: 'hybrid' },
                  ]}
                  error={errors.engine_type?.message}
                />
              )}
            />
            <Group grow>
              <Controller
                name="columns_span"
                control={control}
                render={({ field }) => (
                  <NumberInput
                    label={t('flatplan.columnsSpan')}
                    min={1}
                    value={field.value}
                    onChange={(val) => field.onChange(val === '' ? 1 : Number(val))}
                    error={errors.columns_span?.message}
                  />
                )}
              />
              <Controller
                name="modules_span"
                control={control}
                render={({ field }) => (
                  <NumberInput
                    label={t('flatplan.modulesSpan')}
                    min={1}
                    value={field.value}
                    onChange={(val) => field.onChange(val === '' ? 1 : Number(val))}
                    error={errors.modules_span?.message}
                  />
                )}
              />
            </Group>
            <Controller
              name="is_active"
              control={control}
              render={({ field }) => (
                <Switch
                  label={t('common.active')}
                  checked={field.value}
                  onChange={(e) => field.onChange(e.currentTarget.checked)}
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
