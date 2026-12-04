import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Divider,
  Drawer,
  Group,
  NumberInput,
  Paper,
  Select,
  SimpleGrid,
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
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type {
  BrandRead,
  LayoutTemplateCreate,
  LayoutTemplateRead,
  LayoutTemplateUpdate,
} from '@/shared/api/generated';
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
import { ARTICLE_BLOCK_KEYS } from '@/shared/utils/tiptapArticleBlocks';
import { PARAGRAPH_STYLE_ROLES } from '@/shared/utils/typographyRoles';

const PAGE_LIMIT = 20;

const templateSlotSchema = z.object({
  id: z.string().trim().min(1, 'Campo obligatorio'),
  kind: z.enum(['text', 'image']),
  left: z.number().min(0),
  top: z.number().min(0),
  width: z.number().positive(),
  height: z.number().positive(),
  z: z.number().int(),
  columns_count: z.number().int().min(1),
  gutter_mm: z.number().min(0).nullable().optional(),
  article_field: z.string().nullable().optional(),
  style_role: z.string().nullable().optional(),
  style_variant: z.string().nullable().optional(),
});

const templateSchema = z.object({
  name: z.string().min(1, 'Campo obligatorio'),
  section_id: z.string().nullable().optional(),
  template_type: z.enum(['full_page', 'spread', 'article_module']),
  engine_type: z.enum(['indesign', 'designcraft', 'web_canvas', 'hybrid']),
  columns_span: z.number().int().min(1),
  modules_span: z.number().int().min(1),
  is_active: z.boolean(),
  use_v1_schema: z.boolean(),
  slots: z.array(templateSlotSchema),
});

type TemplateFormValues = z.infer<typeof templateSchema>;
type TemplateSlotFormValue = z.infer<typeof templateSlotSchema>;
type TemplateType = 'full_page' | 'spread' | 'article_module';

interface LayoutTemplatesPanelProps {
  brandId: number | null;
  brand?: BrandRead | null;
}

function parseSlotsFromWebSchema(rawSchema: Record<string, unknown> | undefined): {
  useV1: boolean;
  slots: Array<TemplateSlotFormValue>;
} {
  if (!rawSchema || rawSchema.schema_version !== 1) {
    return { useV1: false, slots: [] };
  }
  const rawSlots = Array.isArray(rawSchema.slots) ? rawSchema.slots : [];
  const slots: Array<TemplateSlotFormValue> = rawSlots
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((item, idx) => ({
      id: typeof item.id === 'string' && item.id ? item.id : `slot-${idx + 1}`,
      kind: item.kind === 'image' ? 'image' : 'text',
      left: typeof item.left === 'number' ? item.left : 0,
      top: typeof item.top === 'number' ? item.top : 0,
      width: typeof item.width === 'number' && item.width > 0 ? item.width : 100,
      height: typeof item.height === 'number' && item.height > 0 ? item.height : 80,
      z: typeof item.z === 'number' ? item.z : idx + 1,
      columns_count:
        typeof item.columns_count === 'number' && item.columns_count >= 1 ? item.columns_count : 1,
      gutter_mm: typeof item.gutter_mm === 'number' ? item.gutter_mm : null,
      article_field: typeof item.article_field === 'string' ? item.article_field : null,
      style_role: typeof item.style_role === 'string' ? item.style_role : null,
      style_variant: typeof item.style_variant === 'string' ? item.style_variant : null,
    }));
  return { useV1: true, slots };
}

function buildTemplateWebSchema(
  values: TemplateFormValues,
  existingSchema: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!values.use_v1_schema) {
    return existingSchema;
  }

  const base: Record<string, unknown> = {};
  if (existingSchema) {
    for (const key of ['frames', 'exclusions', 'editor'] as const) {
      if (existingSchema[key] !== undefined) {
        base[key] = existingSchema[key];
      }
    }
  }

  return {
    ...base,
    schema_version: 1,
    slots: values.slots.map((slot) => ({
      id: slot.id.trim(),
      kind: slot.kind,
      left: slot.left,
      top: slot.top,
      width: slot.width,
      height: slot.height,
      z: slot.z,
      columns_count: slot.columns_count,
      ...(slot.kind === 'text'
        ? {
            ...(slot.gutter_mm !== null && slot.gutter_mm !== undefined
              ? { gutter_mm: slot.gutter_mm }
              : {}),
            ...(slot.article_field ? { article_field: slot.article_field } : {}),
            ...(slot.style_role ? { style_role: slot.style_role } : {}),
            ...(slot.style_role && slot.style_variant?.trim()
              ? { style_variant: slot.style_variant.trim() }
              : {}),
          }
        : {}),
    })),
  };
}

/** Server-paginated catalog and CRUD panel for brand layout templates (F06 & M3 modular slots). */
export function LayoutTemplatesPanel({ brandId, brand = null }: LayoutTemplatesPanelProps) {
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
      use_v1_schema: false,
      slots: [],
    },
  });

  const {
    fields: slotFields,
    append: appendSlot,
    remove: removeSlot,
  } = useFieldArray({
    control,
    name: 'slots',
  });

  const useV1Schema = useWatch({ control, name: 'use_v1_schema' }) ?? false;
  const watchedSlots = useWatch({ control, name: 'slots' }) ?? [];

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
    const rawGrid = brand?.grid_config as Record<string, unknown> | undefined;
    const defaultCols =
      typeof rawGrid?.columns === 'number' && rawGrid.columns >= 1 ? rawGrid.columns : 5;
    const defaultModules =
      typeof rawGrid?.modules_per_col === 'number' && rawGrid.modules_per_col >= 1
        ? rawGrid.modules_per_col
        : 6;
    reset({
      name: '',
      section_id: null,
      template_type: 'full_page',
      engine_type: 'web_canvas',
      columns_span: defaultCols,
      modules_span: defaultModules,
      is_active: true,
      use_v1_schema: false,
      slots: [],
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
    const parsedSchema = parseSlotsFromWebSchema(tpl.web_schema);

    reset({
      name: tpl.name,
      section_id: tpl.section_id ? String(tpl.section_id) : null,
      template_type: tplType,
      engine_type: engineType,
      columns_span: tpl.columns_span,
      modules_span: tpl.modules_span,
      is_active: tpl.is_active,
      use_v1_schema: parsedSchema.useV1,
      slots: parsedSchema.slots,
    });
    openDrawer();
  };

  const onSubmit = handleSubmit((values) => {
    const webSchema = buildTemplateWebSchema(values, editingTemplate?.web_schema);

    if (editingTemplate) {
      const body: LayoutTemplateUpdate = {
        name: values.name,
        section_id: values.section_id ? Number(values.section_id) : null,
        template_type: values.template_type,
        engine_type: values.engine_type,
        columns_span: values.columns_span,
        modules_span: values.modules_span,
        is_active: values.is_active,
        ...(webSchema !== undefined ? { web_schema: webSchema } : {}),
      };
      updateMut.mutate({ path: { template_id: editingTemplate.id }, body });
      return;
    }

    if (brandId) {
      const body: LayoutTemplateCreate = {
        name: values.name,
        section_id: values.section_id ? Number(values.section_id) : null,
        template_type: values.template_type,
        engine_type: values.engine_type,
        columns_span: values.columns_span,
        modules_span: values.modules_span,
        is_active: values.is_active,
        ...(webSchema !== undefined ? { web_schema: webSchema } : {}),
      };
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
                  const slotCount =
                    tpl.web_schema?.schema_version === 1 && Array.isArray(tpl.web_schema.slots)
                      ? tpl.web_schema.slots.length
                      : null;

                  return (
                    <Table.Tr key={tpl.id}>
                      <Table.Td fw={500}>
                        <Group gap="xs" wrap="wrap">
                          <Text size="sm" fw={500}>
                            {tpl.name}
                          </Text>
                          {slotCount !== null ? (
                            <Badge size="xs" variant="light" color="conecta" className="mp-tabular">
                              {t('flatplan.slotsCount', { count: slotCount })}
                            </Badge>
                          ) : null}
                        </Group>
                      </Table.Td>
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
        size="lg"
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
            <Group grow>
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
            </Group>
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

            <Divider label={t('flatplan.slotsTitle')} labelPosition="left" />

            <Controller
              name="use_v1_schema"
              control={control}
              render={({ field }) => (
                <Switch
                  label={t('flatplan.modularSchemaV1')}
                  checked={field.value}
                  onChange={(e) => field.onChange(e.currentTarget.checked)}
                />
              )}
            />

            {useV1Schema ? (
              <Stack gap="xs">
                <Group justify="flex-end">
                  <Button
                    size="xs"
                    variant="light"
                    leftSection={<IconPlus size={12} />}
                    onClick={() =>
                      appendSlot({
                        id: `slot-${slotFields.length + 1}`,
                        kind: 'text',
                        left: 15,
                        top: 15,
                        width: 100,
                        height: 80,
                        z: slotFields.length + 1,
                        columns_count: 1,
                        gutter_mm: null,
                        article_field: null,
                        style_role: null,
                        style_variant: null,
                      })
                    }
                  >
                    {t('flatplan.addSlot')}
                  </Button>
                </Group>

                {slotFields.map((slotField, idx) => {
                  const slotKind = watchedSlots[idx]?.kind ?? 'text';
                  return (
                    <Paper
                      key={slotField.id}
                      p="xs"
                      withBorder
                      style={{ borderColor: 'var(--mp-border)' }}
                    >
                      <Stack gap="xs">
                        <Group justify="space-between" align="flex-end" wrap="wrap">
                          <Controller
                            name={`slots.${idx}.id`}
                            control={control}
                            render={({ field }) => (
                              <TextInput
                                label={t('flatplan.slotId')}
                                size="xs"
                                style={{ flex: 1 }}
                                value={field.value}
                                onChange={field.onChange}
                                error={errors.slots?.[idx]?.id?.message}
                              />
                            )}
                          />
                          <Controller
                            name={`slots.${idx}.kind`}
                            control={control}
                            render={({ field }) => (
                              <Select
                                label={t('flatplan.slotKind')}
                                size="xs"
                                w={160}
                                allowDeselect={false}
                                data={[
                                  { value: 'text', label: t('flatplan.slotText') },
                                  { value: 'image', label: t('flatplan.slotImage') },
                                ]}
                                value={field.value}
                                onChange={(val) =>
                                  field.onChange(val === 'image' ? 'image' : 'text')
                                }
                              />
                            )}
                          />
                          <ActionIcon
                            variant="subtle"
                            color="alerta"
                            aria-label={`${t('common.delete')} ${t('flatplan.slotId')} ${idx + 1}`}
                            onClick={() => removeSlot(idx)}
                          >
                            <IconTrash size={14} />
                          </ActionIcon>
                        </Group>

                        <SimpleGrid cols={{ base: 3, sm: 6 }} spacing="xs">
                          <Controller
                            name={`slots.${idx}.left`}
                            control={control}
                            render={({ field }) => (
                              <NumberInput
                                label={t('flatplan.slotLeft')}
                                size="xs"
                                min={0}
                                value={field.value}
                                onChange={(v) => field.onChange(v === '' ? 0 : Number(v))}
                              />
                            )}
                          />
                          <Controller
                            name={`slots.${idx}.top`}
                            control={control}
                            render={({ field }) => (
                              <NumberInput
                                label={t('flatplan.slotTop')}
                                size="xs"
                                min={0}
                                value={field.value}
                                onChange={(v) => field.onChange(v === '' ? 0 : Number(v))}
                              />
                            )}
                          />
                          <Controller
                            name={`slots.${idx}.width`}
                            control={control}
                            render={({ field }) => (
                              <NumberInput
                                label={t('flatplan.slotWidth')}
                                size="xs"
                                min={1}
                                value={field.value}
                                onChange={(v) => field.onChange(v === '' ? 1 : Number(v))}
                              />
                            )}
                          />
                          <Controller
                            name={`slots.${idx}.height`}
                            control={control}
                            render={({ field }) => (
                              <NumberInput
                                label={t('flatplan.slotHeight')}
                                size="xs"
                                min={1}
                                value={field.value}
                                onChange={(v) => field.onChange(v === '' ? 1 : Number(v))}
                              />
                            )}
                          />
                          <Controller
                            name={`slots.${idx}.z`}
                            control={control}
                            render={({ field }) => (
                              <NumberInput
                                label={t('flatplan.slotZ')}
                                size="xs"
                                value={field.value}
                                onChange={(v) => field.onChange(v === '' ? 0 : Number(v))}
                              />
                            )}
                          />
                          <Controller
                            name={`slots.${idx}.columns_count`}
                            control={control}
                            render={({ field }) => (
                              <NumberInput
                                label={t('flatplan.slotColumns')}
                                size="xs"
                                min={1}
                                value={field.value}
                                onChange={(v) => field.onChange(v === '' ? 1 : Number(v))}
                              />
                            )}
                          />
                        </SimpleGrid>

                        {slotKind === 'text' ? (
                          <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
                            <Controller
                              name={`slots.${idx}.gutter_mm`}
                              control={control}
                              render={({ field }) => (
                                <NumberInput
                                  label={t('flatplan.slotGutter')}
                                  size="xs"
                                  min={0}
                                  value={field.value ?? ''}
                                  onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                                />
                              )}
                            />
                            <Controller
                              name={`slots.${idx}.article_field`}
                              control={control}
                              render={({ field }) => (
                                <Select
                                  label={t('flatplan.slotArticleField')}
                                  size="xs"
                                  clearable
                                  data={ARTICLE_BLOCK_KEYS.map((k) => ({ value: k, label: k }))}
                                  value={field.value ?? null}
                                  onChange={field.onChange}
                                />
                              )}
                            />
                            <Controller
                              name={`slots.${idx}.style_role`}
                              control={control}
                              render={({ field }) => (
                                <Select
                                  label={t('flatplan.slotStyleRole')}
                                  size="xs"
                                  clearable
                                  data={PARAGRAPH_STYLE_ROLES.map((r) => ({ value: r, label: r }))}
                                  value={field.value ?? null}
                                  onChange={field.onChange}
                                />
                              )}
                            />
                            <Controller
                              name={`slots.${idx}.style_variant`}
                              control={control}
                              render={({ field }) => (
                                <TextInput
                                  label={t('flatplan.slotStyleVariant')}
                                  size="xs"
                                  placeholder="default"
                                  value={field.value ?? ''}
                                  onChange={(e) =>
                                    field.onChange(
                                      e.currentTarget.value ? e.currentTarget.value : null,
                                    )
                                  }
                                />
                              )}
                            />
                          </SimpleGrid>
                        ) : null}
                      </Stack>
                    </Paper>
                  );
                })}
              </Stack>
            ) : null}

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
