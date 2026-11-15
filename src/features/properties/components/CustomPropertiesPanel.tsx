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
  SegmentedControl,
  Select,
  Skeleton,
  Stack,
  Switch,
  Table,
  Text,
  Textarea,
  TextInput,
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
import { DynamicMetadataPreview } from '@/features/properties/components/DynamicMetadataPreview';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type { BrandRead, CustomPropertyRead } from '@/shared/api/generated';
import {
  createCustomPropertyMutation,
  deleteCustomPropertyMutation,
  listCustomPropertiesOptions,
  updateCustomPropertyMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { PaginationFooter } from '@/shared/ui/PaginationFooter';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

const PAGE_LIMIT = 50;

const DATA_TYPES = [
  'string',
  'multistring',
  'multiline',
  'boolean',
  'int',
  'double',
  'date',
  'datetime',
  'list',
  'multilist',
] as const;

type CustomDataType = (typeof DATA_TYPES)[number];

const ASSET_TYPE_OPTIONS = [
  'All',
  'article',
  'dossier',
  'image',
  'layout',
  'ad',
  'task',
  'template',
] as const;

const customPropertySchema = z.object({
  scope_mode: z.enum(['global', 'brand']),
  asset_type: z.string().min(1),
  name: z.string().min(1, 'Campo obligatorio'),
  display_name: z.string().min(1, 'Campo obligatorio'),
  ui_group_tab: z.string().nullable().optional(),
  data_type: z.enum(DATA_TYPES),
  default_value: z.string().nullable().optional(),
  value_list_text: z.string().optional(),
  sort_order: z.number().int(),
  is_editable: z.boolean(),
  is_mandatory: z.boolean(),
  is_restricted: z.boolean(),
});

type CustomPropertyFormValues = z.infer<typeof customPropertySchema>;

function parseValueList(raw: string | undefined): Array<string> | null {
  if (!raw || !raw.trim()) {
    return null;
  }
  const items = raw
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length > 0 ? items : null;
}

interface CustomPropertiesPanelProps {
  activeBrandId: number | null;
  brands: Array<BrandRead>;
}

/** Custom properties (F07) ABM table with scope filters and live grouped metadata preview. */
export function CustomPropertiesPanel({ activeBrandId, brands }: CustomPropertiesPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [filterBrandId, setFilterBrandId] = useState<string | null>(null);
  const [filterAssetType, setFilterAssetType] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [drawerOpened, { open: openDrawer, close: closeDrawer }] = useDisclosure(false);
  const [editingProp, setEditingProp] = useState<CustomPropertyRead | null>(null);

  const brandById = useMemo(() => new Map(brands.map((b) => [b.id, b])), [brands]);

  const propsQuery = useQuery(
    listCustomPropertiesOptions({
      query: {
        brand_id: filterBrandId ? Number(filterBrandId) : undefined,
        asset_type: filterAssetType ?? undefined,
        limit: PAGE_LIMIT,
        offset,
      },
    }),
  );

  const {
    control,
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<CustomPropertyFormValues>({
    resolver: zodResolver(customPropertySchema),
    defaultValues: {
      scope_mode: 'global',
      asset_type: 'All',
      name: '',
      display_name: '',
      ui_group_tab: '',
      data_type: 'string',
      default_value: '',
      value_list_text: '',
      sort_order: 1,
      is_editable: true,
      is_mandatory: false,
      is_restricted: false,
    },
  });

  const invalidateProps = () => invalidateQueryById(queryClient, 'listCustomProperties');

  const createMut = useMutation({
    ...createCustomPropertyMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateProps();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('properties.propertySaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const updateMut = useMutation({
    ...updateCustomPropertyMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateProps();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('properties.propertySaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const deleteMut = useMutation({
    ...deleteCustomPropertyMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateProps();
      notifications.show({ color: 'globo', message: t('properties.propertyDeleted') });
    },
    onError: (err) => setActionError(err),
  });

  const handleOpenCreate = () => {
    setActionError(null);
    setEditingProp(null);
    reset({
      scope_mode: 'global',
      asset_type: 'All',
      name: '',
      display_name: '',
      ui_group_tab: '',
      data_type: 'string',
      default_value: '',
      value_list_text: '',
      sort_order: 1,
      is_editable: true,
      is_mandatory: false,
      is_restricted: false,
    });
    openDrawer();
  };

  const handleOpenEdit = (prop: CustomPropertyRead) => {
    setActionError(null);
    setEditingProp(prop);
    const dataType: CustomDataType = DATA_TYPES.includes(prop.data_type as CustomDataType)
      ? (prop.data_type as CustomDataType)
      : 'string';

    reset({
      scope_mode: prop.brand_id === null ? 'global' : 'brand',
      asset_type: prop.asset_type,
      name: prop.name,
      display_name: prop.display_name,
      ui_group_tab: prop.ui_group_tab ?? '',
      data_type: dataType,
      default_value: prop.default_value ?? '',
      value_list_text: Array.isArray(prop.value_list)
        ? prop.value_list.map(String).join('\n')
        : '',
      sort_order: prop.sort_order,
      is_editable: prop.is_editable,
      is_mandatory: prop.is_mandatory,
      is_restricted: prop.is_restricted,
    });
    openDrawer();
  };

  const onSubmit = handleSubmit((values) => {
    const parsedValues = parseValueList(values.value_list_text);
    const normalizedTab = values.ui_group_tab?.trim() || null;
    const normalizedDefault = values.default_value?.trim() || null;

    if (editingProp) {
      updateMut.mutate({
        path: { definition_id: editingProp.id },
        body: {
          asset_type: values.asset_type,
          name: values.name,
          display_name: values.display_name,
          ui_group_tab: normalizedTab,
          data_type: values.data_type,
          default_value: normalizedDefault,
          value_list: parsedValues,
          sort_order: values.sort_order,
          is_editable: values.is_editable,
          is_mandatory: values.is_mandatory,
          is_restricted: values.is_restricted,
        },
      });
      return;
    }

    createMut.mutate({
      body: {
        brand_id: values.scope_mode === 'brand' ? activeBrandId : null,
        asset_type: values.asset_type,
        name: values.name,
        display_name: values.display_name,
        ui_group_tab: normalizedTab,
        data_type: values.data_type,
        default_value: normalizedDefault,
        value_list: parsedValues,
        sort_order: values.sort_order,
        is_editable: values.is_editable,
        is_mandatory: values.is_mandatory,
        is_restricted: values.is_restricted,
      },
    });
  });

  const items = propsQuery.data?.items ?? [];
  const total = propsQuery.data?.total ?? 0;

  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="wrap">
        <Group gap="xs" wrap="wrap">
          <Select
            aria-label={t('context.brand')}
            placeholder={t('properties.allBrandsFilter')}
            clearable
            size="xs"
            w={200}
            value={filterBrandId}
            onChange={(val) => {
              setFilterBrandId(val);
              setOffset(0);
            }}
            data={brands.map((b) => ({ value: String(b.id), label: b.name }))}
          />
          <Select
            aria-label={t('workflow.assetType')}
            placeholder={t('properties.allAssetTypes')}
            clearable
            size="xs"
            w={180}
            value={filterAssetType}
            onChange={(val) => {
              setFilterAssetType(val);
              setOffset(0);
            }}
            data={ASSET_TYPE_OPTIONS.map((item) => ({ value: item, label: item }))}
          />
        </Group>

        <Button leftSection={<IconPlus size={16} />} onClick={handleOpenCreate}>
          {t('properties.newProperty')}
        </Button>
      </Group>

      {actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {propsQuery.isPending ? (
          <Stack gap="xs">
            <Skeleton height={36} />
            <Skeleton height={36} />
          </Stack>
        ) : propsQuery.isError ? (
          <ProblemAlert error={propsQuery.error} onRetry={() => void propsQuery.refetch()} />
        ) : items.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('common.empty')}
          </Text>
        ) : (
          <>
            <Table highlightOnHover verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('properties.displayName')}</Table.Th>
                  <Table.Th>{t('properties.keyName')}</Table.Th>
                  <Table.Th>{t('properties.dataType')}</Table.Th>
                  <Table.Th>{t('properties.scope')}</Table.Th>
                  <Table.Th>{t('workflow.assetType')}</Table.Th>
                  <Table.Th>{t('properties.uiGroupTab')}</Table.Th>
                  <Table.Th ta="right">{t('common.actions')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {items.map((prop) => {
                  const brand = prop.brand_id ? brandById.get(prop.brand_id) : null;
                  return (
                    <Table.Tr key={prop.id}>
                      <Table.Td fw={500}>
                        <Group gap={6}>
                          <Text size="sm" fw={500}>
                            {prop.display_name}
                          </Text>
                          {prop.is_mandatory && (
                            <Badge size="xs" color="sol" variant="light">
                              *
                            </Badge>
                          )}
                        </Group>
                      </Table.Td>
                      <Table.Td className="mp-mono">{prop.name}</Table.Td>
                      <Table.Td>
                        <Badge size="xs" variant="outline" color="gray" className="mp-mono">
                          {prop.data_type}
                        </Badge>
                      </Table.Td>
                      <Table.Td>
                        {prop.brand_id === null ? (
                          <Text size="xs" c="dimmed" className="mp-mono">
                            {'<All>'}
                          </Text>
                        ) : (
                          brand?.name ?? `#${prop.brand_id}`
                        )}
                      </Table.Td>
                      <Table.Td className="mp-mono">{prop.asset_type}</Table.Td>
                      <Table.Td>{prop.ui_group_tab ?? t('properties.generalTab')}</Table.Td>
                      <Table.Td>
                        <Group gap={4} justify="flex-end">
                          <Tooltip label={t('common.edit')}>
                            <ActionIcon
                              variant="subtle"
                              color="gray"
                              aria-label={`${t('common.edit')} ${prop.display_name}`}
                              onClick={() => handleOpenEdit(prop)}
                            >
                              <IconEdit size={16} />
                            </ActionIcon>
                          </Tooltip>
                          <Tooltip label={t('common.delete')}>
                            <ActionIcon
                              variant="subtle"
                              color="alerta"
                              aria-label={`${t('common.delete')} ${prop.display_name}`}
                              onClick={() => deleteMut.mutate({ path: { definition_id: prop.id } })}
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

      <DynamicMetadataPreview properties={items} />

      <Drawer
        opened={drawerOpened}
        onClose={closeDrawer}
        position="right"
        size="md"
        title={editingProp ? t('properties.editProperty') : t('properties.newProperty')}
      >
        <form onSubmit={onSubmit} noValidate>
          <Stack gap="sm">
            <Box>
              <Text size="xs" fw={500} mb={4}>
                {t('properties.scope')}
              </Text>
              <Controller
                name="scope_mode"
                control={control}
                render={({ field }) => (
                  <SegmentedControl
                    fullWidth
                    disabled={Boolean(editingProp)}
                    value={field.value}
                    onChange={(val) => field.onChange(val === 'brand' ? 'brand' : 'global')}
                    data={[
                      { value: 'global', label: t('properties.globalBrand') },
                      {
                        value: 'brand',
                        label: t('properties.activeBrand'),
                        disabled: !activeBrandId,
                      },
                    ]}
                  />
                )}
              />
            </Box>

            <Controller
              name="asset_type"
              control={control}
              render={({ field }) => (
                <Select
                  label={t('workflow.assetType')}
                  value={field.value}
                  onChange={(val) => field.onChange(val ?? 'All')}
                  data={ASSET_TYPE_OPTIONS.map((item) => ({ value: item, label: item }))}
                  error={errors.asset_type?.message}
                />
              )}
            />

            <TextInput
              label={t('properties.keyName')}
              required
              {...register('name')}
              error={errors.name?.message}
            />

            <TextInput
              label={t('properties.displayName')}
              required
              {...register('display_name')}
              error={errors.display_name?.message}
            />

            <Controller
              name="data_type"
              control={control}
              render={({ field }) => (
                <Select
                  label={t('properties.dataType')}
                  required
                  value={field.value}
                  onChange={(val) =>
                    field.onChange(
                      DATA_TYPES.includes(val as CustomDataType) ? val : 'string',
                    )
                  }
                  data={DATA_TYPES.map((dt) => ({ value: dt, label: dt }))}
                  error={errors.data_type?.message}
                />
              )}
            />

            <TextInput
              label={t('properties.uiGroupTab')}
              placeholder={t('properties.generalTab')}
              {...register('ui_group_tab')}
              error={errors.ui_group_tab?.message}
            />

            <TextInput
              label={t('properties.defaultValue')}
              {...register('default_value')}
              error={errors.default_value?.message}
            />

            <Textarea
              label={t('properties.valueList')}
              minRows={2}
              {...register('value_list_text')}
              error={errors.value_list_text?.message}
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

            <Controller
              name="is_editable"
              control={control}
              render={({ field }) => (
                <Switch
                  label={t('properties.isEditable')}
                  checked={field.value}
                  onChange={(e) => field.onChange(e.currentTarget.checked)}
                />
              )}
            />

            <Controller
              name="is_mandatory"
              control={control}
              render={({ field }) => (
                <Switch
                  label={t('properties.isMandatory')}
                  checked={field.value}
                  onChange={(e) => field.onChange(e.currentTarget.checked)}
                />
              )}
            />

            <Controller
              name="is_restricted"
              control={control}
              render={({ field }) => (
                <Switch
                  label={t('properties.isRestricted')}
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
