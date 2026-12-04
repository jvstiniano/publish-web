import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActionIcon,
  Badge,
  Button,
  Divider,
  Drawer,
  Group,
  NumberInput,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconEdit, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  ALIGNMENTS,
  CAPITALIZATIONS,
  PARAGRAPH_STYLE_ROLES,
  type ParagraphStyleRole,
  type StyleAlignment,
  type StyleCapitalization,
} from '@/features/editorial/components/typography/constants';
import { applyProblemToForm } from '@/shared/api/formErrors';
import { extractProblemFieldErrors } from '@/shared/api/problem';
import type {
  Bounds,
  ColorRead,
  FirstWordsRule,
  FontRead,
  GrepRule,
  StyleCreate,
  StyleRead,
  StyleUpdate,
  ThroughDelimiterRule,
} from '@/shared/api/generated';
import {
  createStyleMutation,
  deleteStyleMutation,
  updateStyleMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

const boundRangeSchema = z.object({
  min: z.number().nullable(),
  max: z.number().nullable(),
});

const styleRuleSchema = z.object({
  kind: z.enum(['first_words', 'through_delimiter', 'grep']),
  count: z.number().int().min(1).optional(),
  delimiter: z.string().optional(),
  pattern: z.string().optional(),
  font_id: z.string().nullable().optional(),
  color_id: z.string().nullable().optional(),
  capitalization: z.enum(CAPITALIZATIONS).nullable().optional(),
});

const styleFormSchema = z.object({
  role: z.enum(PARAGRAPH_STYLE_ROLES),
  variant: z.string().trim().min(1, 'Campo obligatorio').max(60),
  source_name: z.string().max(120).optional().or(z.literal('')),
  font_id: z.string().min(1, 'Campo obligatorio'),
  color_id: z.string().nullable().optional(),
  next_style_id: z.string().nullable().optional(),
  size_pt: z.number().positive(),
  leading_pt: z.number().positive().nullable(),
  tracking: z.number(),
  horizontal_scale: z.number().positive(),
  alignment: z.enum(ALIGNMENTS),
  capitalization: z.enum(CAPITALIZATIONS),
  first_line_indent_pt: z.number(),
  left_indent_pt: z.number(),
  right_indent_pt: z.number(),
  space_before_pt: z.number().min(0),
  space_after_pt: z.number().min(0),
  hyphenation: z.boolean(),
  orphans: z.number().int().min(1),
  widows: z.number().int().min(1),
  bounds: z.object({
    size_pt: boundRangeSchema,
    leading_pt: boundRangeSchema,
    tracking: boundRangeSchema,
    horizontal_scale: boundRangeSchema,
  }),
  rules: z.array(styleRuleSchema).max(10),
});

type StyleFormValues = z.infer<typeof styleFormSchema>;
type BoundKey = 'size_pt' | 'leading_pt' | 'tracking' | 'horizontal_scale';
type RuleItem = FirstWordsRule | ThroughDelimiterRule | GrepRule;

interface ParagraphStylesSectionProps {
  brandId: number;
  styles: Array<StyleRead>;
  fonts: Array<FontRead>;
  colors: Array<ColorRead>;
  onCatalogChanged: () => Promise<void>;
}

const EMPTY_BOUNDS: StyleFormValues['bounds'] = {
  size_pt: { min: null, max: null },
  leading_pt: { min: null, max: null },
  tracking: { min: null, max: null },
  horizontal_scale: { min: null, max: null },
};

function readBoundRange(raw: unknown): { min: number | null; max: number | null } {
  if (!raw || typeof raw !== 'object') {
    return { min: null, max: null };
  }
  const obj = raw as Record<string, unknown>;
  return {
    min: typeof obj.min === 'number' ? obj.min : null,
    max: typeof obj.max === 'number' ? obj.max : null,
  };
}

function readRuleList(rawRules: Array<Record<string, unknown>>): StyleFormValues['rules'] {
  return rawRules.slice(0, 10).map((rule) => {
    const kind =
      rule.kind === 'through_delimiter' || rule.kind === 'grep' ? rule.kind : 'first_words';
    const cap =
      rule.capitalization === 'normal' ||
      rule.capitalization === 'all_caps' ||
      rule.capitalization === 'small_caps'
        ? rule.capitalization
        : null;
    return {
      kind,
      count: typeof rule.count === 'number' ? rule.count : 1,
      delimiter: typeof rule.delimiter === 'string' ? rule.delimiter : ':',
      pattern: typeof rule.pattern === 'string' ? rule.pattern : '',
      font_id: typeof rule.font_id === 'number' ? String(rule.font_id) : null,
      color_id: typeof rule.color_id === 'number' ? String(rule.color_id) : null,
      capitalization: cap,
    };
  });
}

function serializeBounds(bounds: StyleFormValues['bounds']): Bounds {
  const out: Bounds = {};
  for (const key of ['size_pt', 'leading_pt', 'tracking', 'horizontal_scale'] as const) {
    const entry = bounds[key];
    if (entry.min !== null && entry.max !== null) {
      out[key] = { min: entry.min, max: entry.max };
    }
  }
  return out;
}

function serializeRules(rules: StyleFormValues['rules']): Array<RuleItem> {
  return rules.map((rule) => {
    const base = {
      font_id: rule.font_id ? Number(rule.font_id) : null,
      color_id: rule.color_id ? Number(rule.color_id) : null,
      capitalization: rule.capitalization ?? null,
    };
    if (rule.kind === 'through_delimiter') {
      return { ...base, kind: 'through_delimiter', delimiter: rule.delimiter || ':' };
    }
    if (rule.kind === 'grep') {
      return { ...base, kind: 'grep', pattern: rule.pattern || '' };
    }
    return { ...base, kind: 'first_words', count: rule.count ?? 1 };
  });
}

function normalizeRole(val: string): ParagraphStyleRole {
  return PARAGRAPH_STYLE_ROLES.includes(val as ParagraphStyleRole)
    ? (val as ParagraphStyleRole)
    : 'body';
}

function normalizeAlignment(val: string): StyleAlignment {
  return ALIGNMENTS.includes(val as StyleAlignment) ? (val as StyleAlignment) : 'left';
}

function normalizeCapitalization(val: string): StyleCapitalization {
  return CAPITALIZATIONS.includes(val as StyleCapitalization)
    ? (val as StyleCapitalization)
    : 'normal';
}

/** CRUD section for brand paragraph styles with adjustment bounds and GREP/nested rules (M2). */
export function ParagraphStylesSection({
  brandId,
  styles,
  fonts,
  colors,
  onCatalogChanged,
}: ParagraphStylesSectionProps) {
  const { t } = useTranslation();
  const [roleFilter, setRoleFilter] = useState<string | null>(null);
  const [drawerOpened, { open: openDrawer, close: closeDrawer }] = useDisclosure(false);
  const [editingStyle, setEditingStyle] = useState<StyleRead | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);

  const fontById = useMemo(() => new Map(fonts.map((f) => [f.id, f])), [fonts]);
  const filteredStyles = useMemo(
    () => (roleFilter ? styles.filter((s) => s.role === roleFilter) : styles),
    [roleFilter, styles],
  );

  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<StyleFormValues>({
    resolver: zodResolver(styleFormSchema),
    defaultValues: {
      role: 'body',
      variant: 'default',
      source_name: '',
      font_id: fonts[0] ? String(fonts[0].id) : '',
      color_id: null,
      next_style_id: null,
      size_pt: 10,
      leading_pt: 12,
      tracking: 0,
      horizontal_scale: 100,
      alignment: 'left',
      capitalization: 'normal',
      first_line_indent_pt: 0,
      left_indent_pt: 0,
      right_indent_pt: 0,
      space_before_pt: 0,
      space_after_pt: 0,
      hyphenation: true,
      orphans: 2,
      widows: 2,
      bounds: EMPTY_BOUNDS,
      rules: [],
    },
  });

  const { fields: ruleFields, append: appendRule, remove: removeRule } = useFieldArray({
    control,
    name: 'rules',
  });

  const watchedRules = useWatch({ control, name: 'rules' }) ?? [];

  const createMut = useMutation({
    ...createStyleMutation(),
    onSuccess: async () => {
      setActionError(null);
      await onCatalogChanged();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('editorial.typography.styleSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (
        problem.status !== 422 ||
        Object.keys(extractProblemFieldErrors(problem).fieldErrors).length === 0
      ) {
        setActionError(problem);
      }
    },
  });

  const updateMut = useMutation({
    ...updateStyleMutation(),
    onSuccess: async () => {
      setActionError(null);
      await onCatalogChanged();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('editorial.typography.styleSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (
        problem.status !== 422 ||
        Object.keys(extractProblemFieldErrors(problem).fieldErrors).length === 0
      ) {
        setActionError(problem);
      }
    },
  });

  const deleteMut = useMutation({
    ...deleteStyleMutation(),
    onSuccess: async () => {
      setActionError(null);
      await onCatalogChanged();
      notifications.show({ color: 'globo', message: t('editorial.typography.styleDeleted') });
    },
    onError: (err) => setActionError(err),
  });

  const handleOpenCreate = () => {
    setActionError(null);
    setEditingStyle(null);
    reset({
      role: 'body',
      variant: 'default',
      source_name: '',
      font_id: fonts[0] ? String(fonts[0].id) : '',
      color_id: null,
      next_style_id: null,
      size_pt: 10,
      leading_pt: 12,
      tracking: 0,
      horizontal_scale: 100,
      alignment: 'left',
      capitalization: 'normal',
      first_line_indent_pt: 0,
      left_indent_pt: 0,
      right_indent_pt: 0,
      space_before_pt: 0,
      space_after_pt: 0,
      hyphenation: true,
      orphans: 2,
      widows: 2,
      bounds: EMPTY_BOUNDS,
      rules: [],
    });
    openDrawer();
  };

  const handleOpenEdit = (style: StyleRead) => {
    setActionError(null);
    setEditingStyle(style);
    reset({
      role: normalizeRole(style.role),
      variant: style.variant,
      source_name: style.source_name ?? '',
      font_id: String(style.font_id),
      color_id: style.color_id ? String(style.color_id) : null,
      next_style_id: style.next_style_id ? String(style.next_style_id) : null,
      size_pt: style.size_pt,
      leading_pt: style.leading_pt,
      tracking: style.tracking,
      horizontal_scale: style.horizontal_scale,
      alignment: normalizeAlignment(style.alignment),
      capitalization: normalizeCapitalization(style.capitalization),
      first_line_indent_pt: style.first_line_indent_pt,
      left_indent_pt: style.left_indent_pt,
      right_indent_pt: style.right_indent_pt,
      space_before_pt: style.space_before_pt,
      space_after_pt: style.space_after_pt,
      hyphenation: style.hyphenation,
      orphans: style.orphans,
      widows: style.widows,
      bounds: {
        size_pt: readBoundRange(style.bounds?.size_pt),
        leading_pt: readBoundRange(style.bounds?.leading_pt),
        tracking: readBoundRange(style.bounds?.tracking),
        horizontal_scale: readBoundRange(style.bounds?.horizontal_scale),
      },
      rules: readRuleList(style.rules),
    });
    openDrawer();
  };

  const onSubmit = handleSubmit((values) => {
    setActionError(null);
    const bounds = serializeBounds(values.bounds);
    const rules = serializeRules(values.rules);

    if (editingStyle) {
      const body: StyleUpdate = {
        variant: values.variant,
        source_name: values.source_name ? values.source_name : null,
        font_id: Number(values.font_id),
        color_id: values.color_id ? Number(values.color_id) : null,
        next_style_id: values.next_style_id ? Number(values.next_style_id) : null,
        size_pt: values.size_pt,
        leading_pt: values.leading_pt,
        tracking: values.tracking,
        horizontal_scale: values.horizontal_scale,
        alignment: values.alignment,
        capitalization: values.capitalization,
        first_line_indent_pt: values.first_line_indent_pt,
        left_indent_pt: values.left_indent_pt,
        right_indent_pt: values.right_indent_pt,
        space_before_pt: values.space_before_pt,
        space_after_pt: values.space_after_pt,
        hyphenation: values.hyphenation,
        orphans: values.orphans,
        widows: values.widows,
        bounds,
        rules,
      };
      updateMut.mutate({ path: { style_id: editingStyle.id }, body });
      return;
    }

    const body: StyleCreate = {
      role: values.role,
      variant: values.variant,
      source_name: values.source_name ? values.source_name : null,
      font_id: Number(values.font_id),
      color_id: values.color_id ? Number(values.color_id) : null,
      next_style_id: values.next_style_id ? Number(values.next_style_id) : null,
      size_pt: values.size_pt,
      leading_pt: values.leading_pt,
      tracking: values.tracking,
      horizontal_scale: values.horizontal_scale,
      alignment: values.alignment,
      capitalization: values.capitalization,
      first_line_indent_pt: values.first_line_indent_pt,
      left_indent_pt: values.left_indent_pt,
      right_indent_pt: values.right_indent_pt,
      space_before_pt: values.space_before_pt,
      space_after_pt: values.space_after_pt,
      hyphenation: values.hyphenation,
      orphans: values.orphans,
      widows: values.widows,
      bounds,
      rules,
    };
    createMut.mutate({ path: { brand_id: brandId }, body });
  });

  const fontOptions = fonts.map((f) => ({ value: String(f.id), label: `${f.family} ${f.face}` }));
  const colorOptions = colors.map((c) => ({ value: String(c.id), label: c.name }));
  const nextStyleOptions = styles
    .filter((s) => s.id !== editingStyle?.id)
    .map((s) => ({ value: String(s.id), label: `${s.role} (${s.variant})` }));

  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="wrap">
        <Select
          aria-label={t('editorial.typography.filterByRole')}
          placeholder={t('editorial.typography.allRoles')}
          clearable
          size="xs"
          w={220}
          value={roleFilter}
          onChange={setRoleFilter}
          data={PARAGRAPH_STYLE_ROLES.map((r) => ({ value: r, label: r }))}
        />

        <Button
          size="xs"
          leftSection={<IconPlus size={14} />}
          disabled={fonts.length === 0}
          onClick={handleOpenCreate}
        >
          {t('editorial.typography.newStyle')}
        </Button>
      </Group>

      {!drawerOpened && actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {filteredStyles.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('editorial.typography.noStyles')}
          </Text>
        ) : (
          <Table striped highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('editorial.typography.role')}</Table.Th>
                <Table.Th>{t('editorial.typography.font')}</Table.Th>
                <Table.Th>{t('editorial.typography.sizePt')}</Table.Th>
                <Table.Th>{t('editorial.typography.alignment')}</Table.Th>
                <Table.Th>{t('editorial.typography.boundsTitle')}</Table.Th>
                <Table.Th>{t('editorial.typography.rulesTitle')}</Table.Th>
                <Table.Th w={96} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {filteredStyles.map((style) => {
                const font = fontById.get(style.font_id);
                const boundsCount = Object.keys(style.bounds ?? {}).length;
                return (
                  <Table.Tr key={style.id}>
                    <Table.Td>
                      <Group gap={6} wrap="nowrap">
                        <Badge size="xs" variant="light" color="conecta" className="mp-mono">
                          {style.role}
                        </Badge>
                        <Text size="xs" fw={600}>
                          {style.variant}
                        </Text>
                      </Group>
                      {style.source_name ? (
                        <Text size="xs" c="dimmed">
                          {style.source_name}
                        </Text>
                      ) : null}
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">
                        {font ? `${font.family} ${font.face}` : `#${style.font_id}`}
                      </Text>
                    </Table.Td>
                    <Table.Td className="mp-tabular">
                      {style.size_pt} pt /{' '}
                      {style.leading_pt !== null
                        ? `${style.leading_pt} pt`
                        : t('editorial.typography.leadingAuto')}
                    </Table.Td>
                    <Table.Td>{style.alignment}</Table.Td>
                    <Table.Td className="mp-tabular">{boundsCount}</Table.Td>
                    <Table.Td className="mp-tabular">{style.rules.length}</Table.Td>
                    <Table.Td>
                      <Group gap={4} justify="flex-end" wrap="nowrap">
                        <Tooltip label={t('common.edit')}>
                          <ActionIcon
                            variant="subtle"
                            aria-label={`${t('common.edit')} ${style.role} ${style.variant}`}
                            onClick={() => handleOpenEdit(style)}
                          >
                            <IconEdit size={16} />
                          </ActionIcon>
                        </Tooltip>
                        <Tooltip label={t('common.delete')}>
                          <ActionIcon
                            variant="subtle"
                            color="alerta"
                            aria-label={`${t('common.delete')} ${style.role} ${style.variant}`}
                            onClick={() => {
                              setActionError(null);
                              deleteMut.mutate({ path: { style_id: style.id } });
                            }}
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
        size="lg"
        title={
          editingStyle ? t('editorial.typography.editStyle') : t('editorial.typography.newStyle')
        }
      >
        <form onSubmit={onSubmit} noValidate>
          <Stack gap="sm">
            {actionError ? <ProblemAlert error={actionError} /> : null}

            <Group grow>
              <Controller
                name="role"
                control={control}
                render={({ field }) => (
                  <Select
                    label={t('editorial.typography.role')}
                    allowDeselect={false}
                    disabled={Boolean(editingStyle)}
                    data={PARAGRAPH_STYLE_ROLES.map((r) => ({ value: r, label: r }))}
                    value={field.value}
                    onChange={(val) => field.onChange(normalizeRole(val ?? 'body'))}
                    error={errors.role?.message}
                  />
                )}
              />
              <Controller
                name="variant"
                control={control}
                render={({ field }) => (
                  <TextInput
                    label={t('editorial.typography.variant')}
                    required
                    value={field.value}
                    onChange={field.onChange}
                    error={errors.variant?.message}
                  />
                )}
              />
            </Group>

            <Group grow>
              <Controller
                name="font_id"
                control={control}
                render={({ field }) => (
                  <Select
                    label={t('editorial.typography.font')}
                    required
                    allowDeselect={false}
                    data={fontOptions}
                    value={field.value || null}
                    onChange={(val) => field.onChange(val ?? '')}
                    error={errors.font_id?.message}
                  />
                )}
              />
              <Controller
                name="color_id"
                control={control}
                render={({ field }) => (
                  <Select
                    label={t('editorial.typography.color')}
                    clearable
                    data={colorOptions}
                    value={field.value ?? null}
                    onChange={field.onChange}
                  />
                )}
              />
            </Group>

            <Group grow>
              <Controller
                name="source_name"
                control={control}
                render={({ field }) => (
                  <TextInput
                    label={t('editorial.typography.sourceName')}
                    value={field.value ?? ''}
                    onChange={field.onChange}
                  />
                )}
              />
              <Controller
                name="next_style_id"
                control={control}
                render={({ field }) => (
                  <Select
                    label={t('editorial.typography.nextStyle')}
                    clearable
                    data={nextStyleOptions}
                    value={field.value ?? null}
                    onChange={field.onChange}
                  />
                )}
              />
            </Group>

            <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
              <Controller
                name="size_pt"
                control={control}
                render={({ field }) => (
                  <NumberInput
                    label={t('editorial.typography.sizePt')}
                    min={1}
                    step={0.5}
                    value={field.value}
                    onChange={(val) => field.onChange(val === '' ? 10 : Number(val))}
                    error={errors.size_pt?.message}
                  />
                )}
              />
              <Controller
                name="leading_pt"
                control={control}
                render={({ field }) => (
                  <NumberInput
                    label={t('editorial.typography.leadingPt')}
                    placeholder={t('editorial.typography.leadingAuto')}
                    min={1}
                    step={0.5}
                    value={field.value ?? ''}
                    onChange={(val) => field.onChange(val === '' ? null : Number(val))}
                    error={errors.leading_pt?.message}
                  />
                )}
              />
              <Controller
                name="tracking"
                control={control}
                render={({ field }) => (
                  <NumberInput
                    label={t('editorial.typography.tracking')}
                    value={field.value}
                    onChange={(val) => field.onChange(val === '' ? 0 : Number(val))}
                    error={errors.tracking?.message}
                  />
                )}
              />
              <Controller
                name="horizontal_scale"
                control={control}
                render={({ field }) => (
                  <NumberInput
                    label={t('editorial.typography.horizontalScale')}
                    min={1}
                    value={field.value}
                    onChange={(val) => field.onChange(val === '' ? 100 : Number(val))}
                    error={errors.horizontal_scale?.message}
                  />
                )}
              />
            </SimpleGrid>

            <Group grow>
              <Controller
                name="alignment"
                control={control}
                render={({ field }) => (
                  <Select
                    label={t('editorial.typography.alignment')}
                    allowDeselect={false}
                    data={ALIGNMENTS.map((a) => ({ value: a, label: a }))}
                    value={field.value}
                    onChange={(val) => field.onChange(normalizeAlignment(val ?? 'left'))}
                  />
                )}
              />
              <Controller
                name="capitalization"
                control={control}
                render={({ field }) => (
                  <Select
                    label={t('editorial.typography.capitalization')}
                    allowDeselect={false}
                    data={CAPITALIZATIONS.map((c) => ({ value: c, label: c }))}
                    value={field.value}
                    onChange={(val) => field.onChange(normalizeCapitalization(val ?? 'normal'))}
                  />
                )}
              />
            </Group>

            <Divider label={t('editorial.typography.indentsAndSpacing')} labelPosition="left" />

            <SimpleGrid cols={{ base: 2, sm: 5 }} spacing="xs">
              {(
                [
                  ['first_line_indent_pt', t('editorial.typography.firstLineIndent')],
                  ['left_indent_pt', t('editorial.typography.leftIndent')],
                  ['right_indent_pt', t('editorial.typography.rightIndent')],
                  ['space_before_pt', t('editorial.typography.spaceBefore')],
                  ['space_after_pt', t('editorial.typography.spaceAfter')],
                ] as const
              ).map(([fieldName, label]) => (
                <Controller
                  key={fieldName}
                  name={fieldName}
                  control={control}
                  render={({ field }) => (
                    <NumberInput
                      label={label}
                      step={0.5}
                      value={field.value}
                      onChange={(val) => field.onChange(val === '' ? 0 : Number(val))}
                    />
                  )}
                />
              ))}
            </SimpleGrid>

            <Group grow align="flex-end">
              <Controller
                name="orphans"
                control={control}
                render={({ field }) => (
                  <NumberInput
                    label={t('editorial.typography.orphans')}
                    min={1}
                    value={field.value}
                    onChange={(val) => field.onChange(val === '' ? 2 : Number(val))}
                  />
                )}
              />
              <Controller
                name="widows"
                control={control}
                render={({ field }) => (
                  <NumberInput
                    label={t('editorial.typography.widows')}
                    min={1}
                    value={field.value}
                    onChange={(val) => field.onChange(val === '' ? 2 : Number(val))}
                  />
                )}
              />
              <Controller
                name="hyphenation"
                control={control}
                render={({ field }) => (
                  <Switch
                    mb={6}
                    label={t('editorial.typography.hyphenation')}
                    checked={field.value}
                    onChange={(e) => field.onChange(e.currentTarget.checked)}
                  />
                )}
              />
            </Group>

            <Divider label={t('editorial.typography.boundsTitle')} labelPosition="left" />

            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
              {(
                [
                  ['size_pt', t('editorial.typography.sizePt')],
                  ['leading_pt', t('editorial.typography.leadingPt')],
                  ['tracking', t('editorial.typography.tracking')],
                  ['horizontal_scale', t('editorial.typography.horizontalScale')],
                ] as Array<[BoundKey, string]>
              ).map(([key, label]) => (
                <Paper key={key} p="xs" withBorder style={{ borderColor: 'var(--mp-border)' }}>
                  <Text size="xs" fw={600} mb={4}>
                    {label}
                  </Text>
                  <Group grow gap="xs">
                    <Controller
                      name={`bounds.${key}.min`}
                      control={control}
                      render={({ field }) => (
                        <NumberInput
                          aria-label={`${label} ${t('editorial.typography.min')}`}
                          placeholder={t('editorial.typography.min')}
                          size="xs"
                          value={field.value ?? ''}
                          onChange={(val) => field.onChange(val === '' ? null : Number(val))}
                        />
                      )}
                    />
                    <Controller
                      name={`bounds.${key}.max`}
                      control={control}
                      render={({ field }) => (
                        <NumberInput
                          aria-label={`${label} ${t('editorial.typography.max')}`}
                          placeholder={t('editorial.typography.max')}
                          size="xs"
                          value={field.value ?? ''}
                          onChange={(val) => field.onChange(val === '' ? null : Number(val))}
                        />
                      )}
                    />
                  </Group>
                </Paper>
              ))}
            </SimpleGrid>

            <Divider label={t('editorial.typography.rulesTitle')} labelPosition="left" />

            <Group justify="space-between" align="center">
              <Text size="xs" c="dimmed">
                {t('editorial.typography.maxRulesHint')}
              </Text>
              <Button
                size="xs"
                variant="light"
                leftSection={<IconPlus size={12} />}
                disabled={ruleFields.length >= 10}
                onClick={() =>
                  appendRule({
                    kind: 'first_words',
                    count: 2,
                    delimiter: ':',
                    pattern: '',
                    font_id: null,
                    color_id: null,
                    capitalization: 'all_caps',
                  })
                }
              >
                {t('editorial.typography.addRule')}
              </Button>
            </Group>

            {ruleFields.map((ruleField, idx) => {
              const currentKind = watchedRules[idx]?.kind ?? 'first_words';
              return (
                <Paper
                  key={ruleField.id}
                  p="xs"
                  withBorder
                  style={{ borderColor: 'var(--mp-border)' }}
                >
                  <Stack gap="xs">
                    <Group justify="space-between" align="flex-end" wrap="wrap">
                      <Controller
                        name={`rules.${idx}.kind`}
                        control={control}
                        render={({ field }) => (
                          <Select
                            label={t('editorial.typography.ruleKind')}
                            size="xs"
                            w={170}
                            allowDeselect={false}
                            data={[
                              {
                                value: 'first_words',
                                label: t('editorial.typography.ruleFirstWords'),
                              },
                              {
                                value: 'through_delimiter',
                                label: t('editorial.typography.ruleThroughDelimiter'),
                              },
                              { value: 'grep', label: t('editorial.typography.ruleGrep') },
                            ]}
                            value={field.value}
                            onChange={(val) =>
                              field.onChange(
                                val === 'through_delimiter' || val === 'grep' ? val : 'first_words',
                              )
                            }
                          />
                        )}
                      />

                      {currentKind === 'first_words' ? (
                        <Controller
                          name={`rules.${idx}.count`}
                          control={control}
                          render={({ field }) => (
                            <NumberInput
                              label={t('editorial.typography.ruleCount')}
                              size="xs"
                              w={100}
                              min={1}
                              value={field.value ?? 1}
                              onChange={(val) => field.onChange(val === '' ? 1 : Number(val))}
                            />
                          )}
                        />
                      ) : currentKind === 'through_delimiter' ? (
                        <Controller
                          name={`rules.${idx}.delimiter`}
                          control={control}
                          render={({ field }) => (
                            <TextInput
                              label={t('editorial.typography.ruleDelimiter')}
                              size="xs"
                              w={120}
                              value={field.value ?? ':'}
                              onChange={field.onChange}
                            />
                          )}
                        />
                      ) : (
                        <Controller
                          name={`rules.${idx}.pattern`}
                          control={control}
                          render={({ field }) => (
                            <TextInput
                              label={t('editorial.typography.rulePattern')}
                              size="xs"
                              w={180}
                              value={field.value ?? ''}
                              onChange={field.onChange}
                            />
                          )}
                        />
                      )}

                      <ActionIcon
                        variant="subtle"
                        color="alerta"
                        aria-label={`${t('common.delete')} ${t('editorial.typography.ruleKind')} ${idx + 1}`}
                        onClick={() => removeRule(idx)}
                      >
                        <IconTrash size={14} />
                      </ActionIcon>
                    </Group>

                    <Group grow>
                      <Controller
                        name={`rules.${idx}.font_id`}
                        control={control}
                        render={({ field }) => (
                          <Select
                            label={t('editorial.typography.font')}
                            size="xs"
                            clearable
                            data={fontOptions}
                            value={field.value ?? null}
                            onChange={field.onChange}
                          />
                        )}
                      />
                      <Controller
                        name={`rules.${idx}.color_id`}
                        control={control}
                        render={({ field }) => (
                          <Select
                            label={t('editorial.typography.color')}
                            size="xs"
                            clearable
                            data={colorOptions}
                            value={field.value ?? null}
                            onChange={field.onChange}
                          />
                        )}
                      />
                      <Controller
                        name={`rules.${idx}.capitalization`}
                        control={control}
                        render={({ field }) => (
                          <Select
                            label={t('editorial.typography.capitalization')}
                            size="xs"
                            clearable
                            data={CAPITALIZATIONS.map((c) => ({ value: c, label: c }))}
                            value={field.value ?? null}
                            onChange={(val) =>
                              field.onChange(val ? normalizeCapitalization(val) : null)
                            }
                          />
                        )}
                      />
                    </Group>
                  </Stack>
                </Paper>
              );
            })}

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
