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
import { IconCopy, IconEdit, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, type FieldValues, useForm, type UseFormSetError } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { BrandFolioEditor } from '@/features/editorial/components/BrandFolioEditor';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type { BrandRead, FolioConfig, GridConfig } from '@/shared/api/generated';
import {
  cloneBrandMutation,
  createBrandMutation,
  deleteBrandMutation,
  listBrandsOptions,
  listColorsOptions,
  updateBrandMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { PaginationFooter } from '@/shared/ui/PaginationFooter';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { parseFolioConfig } from '@/shared/utils/folio';

const PAGE_LIMIT = 20;

const MAX_POLICY_MINUTES = 2_147_483_647;

const brandSchema = z.object({
  name: z.string().trim().min(1, 'Campo obligatorio').max(120),
  code: z.string().trim().min(1, 'Campo obligatorio').max(32),
  description: z.string().max(255).optional().or(z.literal('')),
  email_notifications: z.boolean(),
  deadline_soft_enabled: z.boolean(),
  deadline_soft_lead_minutes: z.number().int().min(1).max(MAX_POLICY_MINUTES),
  artwork_alert_lead_minutes: z.number().int().min(1).max(MAX_POLICY_MINUTES),
  reading_order_reversed: z.boolean(),
  auto_purge_trash_days: z.number().int().min(1),
  sort_order: z.number().int(),
  grid_config: z.object({
    columns: z.number().int(),
    modules_per_col: z.number().int().min(1),
    page_width_mm: z.number().positive(),
    page_height_mm: z.number().positive(),
    margin_top_mm: z.number().min(0),
    margin_bottom_mm: z.number().min(0),
    margin_inside_mm: z.number().min(0),
    margin_outside_mm: z.number().min(0),
    gutter_mm: z.number().min(0),
    baseline_pt: z.number().positive(),
    module_lines: z.number().int().min(1),
    module_gap_lines: z.number().int().min(0),
  }),
});

type BrandFormValues = z.infer<typeof brandSchema>;

const cloneBrandSchema = z.object({
  name: z.string().trim().min(1, 'Campo obligatorio').max(120),
  code: z.string().trim().min(1, 'Campo obligatorio').max(32),
});

type CloneBrandValues = z.infer<typeof cloneBrandSchema>;

function readGridConfig(raw: Record<string, unknown> | undefined): GridConfig {
  return {
    columns: typeof raw?.columns === 'number' ? raw.columns : 6,
    modules_per_col: typeof raw?.modules_per_col === 'number' ? raw.modules_per_col : 12,
    page_width_mm: typeof raw?.page_width_mm === 'number' ? raw.page_width_mm : 280,
    page_height_mm: typeof raw?.page_height_mm === 'number' ? raw.page_height_mm : 410,
    margin_top_mm: typeof raw?.margin_top_mm === 'number' ? raw.margin_top_mm : 15,
    margin_bottom_mm: typeof raw?.margin_bottom_mm === 'number' ? raw.margin_bottom_mm : 15,
    margin_inside_mm: typeof raw?.margin_inside_mm === 'number' ? raw.margin_inside_mm : 15,
    margin_outside_mm: typeof raw?.margin_outside_mm === 'number' ? raw.margin_outside_mm : 15,
    gutter_mm: typeof raw?.gutter_mm === 'number' ? raw.gutter_mm : 4,
    baseline_pt: typeof raw?.baseline_pt === 'number' ? raw.baseline_pt : 12,
    module_lines: typeof raw?.module_lines === 'number' ? raw.module_lines : 6,
    module_gap_lines: typeof raw?.module_gap_lines === 'number' ? raw.module_gap_lines : 1,
  };
}

interface BrandsPanelProps {
  selectedBrandId: number | null;
  onSelectBrand: (brandId: number) => void;
}

export function BrandsPanel({ selectedBrandId, onSelectBrand }: BrandsPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [actionError, setActionError] = useState<unknown>(null);
  const [drawerOpened, { open: openDrawer, close: closeDrawer }] = useDisclosure(false);
  const [editingBrand, setEditingBrand] = useState<BrandRead | null>(null);
  const [cloningBrand, setCloningBrand] = useState<BrandRead | null>(null);
  const [folioConfig, setFolioConfig] = useState<FolioConfig | null>(null);

  const brandsQuery = useQuery(listBrandsOptions({ query: { limit: PAGE_LIMIT, offset } }));
  const brandColorsQuery = useQuery({
    ...listColorsOptions({ path: { brand_id: editingBrand?.id ?? 0 } }),
    enabled: Boolean(editingBrand && drawerOpened),
    retry: false,
  });

  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<BrandFormValues>({
    resolver: zodResolver(brandSchema),
    defaultValues: {
      name: '',
      code: '',
      description: '',
      email_notifications: true,
      deadline_soft_enabled: false,
      deadline_soft_lead_minutes: 120,
      artwork_alert_lead_minutes: 60,
      reading_order_reversed: false,
      auto_purge_trash_days: 30,
      sort_order: 0,
      grid_config: readGridConfig(undefined),
    },
  });

  const cloneForm = useForm<CloneBrandValues>({
    resolver: zodResolver(cloneBrandSchema),
    defaultValues: { name: '', code: '' },
  });

  const invalidateBrandPolicyDependents = async () => {
    await invalidateQueryById(queryClient, 'listBrands');
    await invalidateQueryById(queryClient, 'readBrand');
    await invalidateQueryById(queryClient, 'listAssets');
    await invalidateQueryById(queryClient, 'readAsset');
    await invalidateQueryById(queryClient, 'listAnnotations');
    await invalidateQueryById(queryClient, 'readFlatplanAlerts');
  };

  const handleError = <T extends FieldValues>(
    err: unknown,
    targetSetError: UseFormSetError<T>,
  ) => {
    const problem = applyProblemToForm(err, targetSetError);
    if (problem.status !== 422) {
      setActionError(problem);
    }
  };

  const createMut = useMutation({
    ...createBrandMutation(),
    onSuccess: async (created) => {
      setActionError(null);
      await invalidateBrandPolicyDependents();
      onSelectBrand(created.id);
      closeDrawer();
      notifications.show({ color: 'globo', message: t('editorial.brandSaved') });
    },
    onError: (err) => handleError(err, setError),
  });

  const updateMut = useMutation({
    ...updateBrandMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateBrandPolicyDependents();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('editorial.brandSaved') });
    },
    onError: (err) => handleError(err, setError),
  });

  const deleteMut = useMutation({
    ...deleteBrandMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateBrandPolicyDependents();
      notifications.show({ color: 'globo', message: t('editorial.brandDeleted') });
    },
    onError: (err) => setActionError(err),
  });

  const cloneMut = useMutation({
    ...cloneBrandMutation(),
    onSuccess: async (cloned) => {
      setActionError(null);
      await invalidateBrandPolicyDependents();
      onSelectBrand(cloned.id);
      setCloningBrand(null);
      notifications.show({ color: 'globo', message: t('editorial.brandCloned') });
    },
    onError: (err) => handleError(err, cloneForm.setError),
  });

  const handleOpenCreate = () => {
    setActionError(null);
    setEditingBrand(null);
    setFolioConfig(null);
    reset({
      name: '',
      code: '',
      description: '',
      email_notifications: true,
      deadline_soft_enabled: false,
      deadline_soft_lead_minutes: 120,
      artwork_alert_lead_minutes: 60,
      reading_order_reversed: false,
      auto_purge_trash_days: 30,
      sort_order: 0,
      grid_config: readGridConfig(undefined),
    });
    openDrawer();
  };

  const handleOpenEdit = (brand: BrandRead) => {
    setActionError(null);
    setEditingBrand(brand);
    setFolioConfig(parseFolioConfig(brand.folio_config));
    const grid = readGridConfig(brand.grid_config);
    reset({
      name: brand.name,
      code: brand.code,
      description: brand.description ?? '',
      email_notifications: brand.email_notifications,
      deadline_soft_enabled: brand.deadline_soft_enabled,
      deadline_soft_lead_minutes: brand.deadline_soft_lead_minutes,
      artwork_alert_lead_minutes: brand.artwork_alert_lead_minutes,
      reading_order_reversed: brand.reading_order_reversed,
      auto_purge_trash_days: brand.auto_purge_trash_days,
      sort_order: brand.sort_order,
      grid_config: grid,
    });
    openDrawer();
  };

  const handleOpenClone = (brand: BrandRead) => {
    setActionError(null);
    setCloningBrand(brand);
    cloneForm.reset({
      name: `${brand.name} (Copia)`,
      code: `${brand.code}_COPY`,
    });
  };

  const onSubmit = handleSubmit((values) => {
    const payload = {
      name: values.name,
      code: values.code,
      description: values.description || null,
      email_notifications: values.email_notifications,
      deadline_soft_enabled: values.deadline_soft_enabled,
      deadline_soft_lead_minutes: values.deadline_soft_lead_minutes,
      artwork_alert_lead_minutes: values.artwork_alert_lead_minutes,
      reading_order_reversed: values.reading_order_reversed,
      auto_purge_trash_days: values.auto_purge_trash_days,
      sort_order: values.sort_order,
      grid_config: {
        ...readGridConfig(editingBrand?.grid_config as Record<string, unknown> | undefined),
        ...values.grid_config,
      },
    };

    if (editingBrand) {
      updateMut.mutate({
        path: { brand_id: editingBrand.id },
        body: {
          ...payload,
          folio_config: folioConfig,
        },
      });
      return;
    }
    createMut.mutate({ body: payload });
  });

  const onCloneSubmit = cloneForm.handleSubmit((values) => {
    if (!cloningBrand) {
      return;
    }
    cloneMut.mutate({ path: { brand_id: cloningBrand.id }, body: values });
  });

  return (
    <Stack gap="md">
      <Group justify="flex-end">
        <Button leftSection={<IconPlus size={16} />} onClick={handleOpenCreate}>
          {t('editorial.newBrand')}
        </Button>
      </Group>

      {!drawerOpened && !cloningBrand && actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {brandsQuery.isPending ? (
          <Stack gap="xs">
            <Skeleton height={36} />
            <Skeleton height={36} />
          </Stack>
        ) : brandsQuery.isError ? (
          <ProblemAlert error={brandsQuery.error} onRetry={() => void brandsQuery.refetch()} />
        ) : brandsQuery.data.items.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('common.empty')}
          </Text>
        ) : (
          <>
            <Table highlightOnHover verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('editorial.code')}</Table.Th>
                  <Table.Th>{t('editorial.name')}</Table.Th>
                  <Table.Th>Grilla</Table.Th>
                  <Table.Th>Purga</Table.Th>
                  <Table.Th>{t('editorial.deadlinePolicyColumn')}</Table.Th>
                  <Table.Th ta="right">{t('common.actions')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {brandsQuery.data.items.map((brand) => {
                  const grid = readGridConfig(brand.grid_config);
                  const isSelected = brand.id === selectedBrandId;
                  return (
                    <Table.Tr
                      key={brand.id}
                      onClick={() => onSelectBrand(brand.id)}
                      style={{ cursor: 'pointer' }}
                    >
                      <Table.Td className="mp-mono">{brand.code}</Table.Td>
                      <Table.Td>
                        <Group gap={8}>
                          <Text size="sm" fw={500}>
                            {brand.name}
                          </Text>
                          {isSelected && (
                            <Badge size="xs" color="cielo" variant="light">
                              Activa
                            </Badge>
                          )}
                        </Group>
                      </Table.Td>
                      <Table.Td className="mp-tabular">
                        {grid.columns} cols × {grid.modules_per_col} mod ({grid.page_width_mm}×
                        {grid.page_height_mm} mm)
                      </Table.Td>
                      <Table.Td className="mp-tabular">{brand.auto_purge_trash_days} d</Table.Td>
                      <Table.Td>
                        <Group gap={6}>
                          {brand.deadline_soft_enabled ? (
                            <Badge size="xs" color="sol" variant="light" className="mp-tabular">
                              {t('editorial.deadlineSoftBadge', {
                                mins: brand.deadline_soft_lead_minutes,
                              })}
                            </Badge>
                          ) : (
                            <Badge size="xs" color="gray" variant="subtle">
                              {t('editorial.deadlinePolicyOff')}
                            </Badge>
                          )}
                          <Text size="xs" c="dimmed" className="mp-tabular">
                            {t('editorial.artworkLeadSummary', {
                              mins: brand.artwork_alert_lead_minutes,
                            })}
                          </Text>
                        </Group>
                      </Table.Td>
                      <Table.Td onClick={(event) => event.stopPropagation()}>
                        <Group gap={4} justify="flex-end">
                          <Tooltip label={t('editorial.cloneBrand')}>
                            <ActionIcon
                              variant="subtle"
                              color="cielo"
                              aria-label={`${t('common.clone')} ${brand.name}`}
                              onClick={() => handleOpenClone(brand)}
                            >
                              <IconCopy size={16} />
                            </ActionIcon>
                          </Tooltip>
                          <Tooltip label={t('common.edit')}>
                            <ActionIcon
                              variant="subtle"
                              color="gray"
                              aria-label={`${t('common.edit')} ${brand.name}`}
                              onClick={() => handleOpenEdit(brand)}
                            >
                              <IconEdit size={16} />
                            </ActionIcon>
                          </Tooltip>
                          <Tooltip label={t('common.delete')}>
                            <ActionIcon
                              variant="subtle"
                              color="alerta"
                              aria-label={`${t('common.delete')} ${brand.name}`}
                              onClick={() => deleteMut.mutate({ path: { brand_id: brand.id } })}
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
              total={brandsQuery.data.total}
              limit={brandsQuery.data.limit}
              offset={brandsQuery.data.offset}
              onChangeOffset={setOffset}
            />
          </>
        )}
      </Paper>

      <Drawer
        opened={drawerOpened}
        onClose={() => {
          setActionError(null);
          closeDrawer();
        }}
        position="right"
        size="md"
        title={editingBrand ? t('editorial.editBrand') : t('editorial.newBrand')}
      >
        {drawerOpened && (
          <Stack gap="sm">
            {actionError ? <ProblemAlert error={actionError} /> : null}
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
              <Group grow>
                <Controller
                  name="grid_config.columns"
                  control={control}
                  render={({ field }) => (
                    <NumberInput
                      label={t('editorial.gridColumns')}
                      value={field.value}
                      onChange={(value) => field.onChange(value === '' ? 0 : Number(value))}
                      error={errors.grid_config?.columns?.message}
                    />
                  )}
                />
                <Controller
                  name="grid_config.modules_per_col"
                  control={control}
                  render={({ field }) => (
                    <NumberInput
                      label={t('editorial.gridModules')}
                      min={1}
                      value={field.value}
                      onChange={(value) => field.onChange(value === '' ? 1 : Number(value))}
                      error={errors.grid_config?.modules_per_col?.message}
                    />
                  )}
                />
              </Group>
              <Group grow>
                <Controller
                  name="grid_config.page_width_mm"
                  control={control}
                  render={({ field }) => (
                    <NumberInput
                      label={t('editorial.pageWidthMm')}
                      min={1}
                      value={field.value}
                      onChange={(value) => field.onChange(value === '' ? 1 : Number(value))}
                      error={errors.grid_config?.page_width_mm?.message}
                    />
                  )}
                />
                <Controller
                  name="grid_config.page_height_mm"
                  control={control}
                  render={({ field }) => (
                    <NumberInput
                      label={t('editorial.pageHeightMm')}
                      min={1}
                      value={field.value}
                      onChange={(value) => field.onChange(value === '' ? 1 : Number(value))}
                      error={errors.grid_config?.page_height_mm?.message}
                    />
                  )}
                />
              </Group>
              <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
                {(
                  [
                    ['margin_top_mm', t('editorial.marginTopMm'), 0],
                    ['margin_bottom_mm', t('editorial.marginBottomMm'), 0],
                    ['margin_inside_mm', t('editorial.marginInsideMm'), 0],
                    ['margin_outside_mm', t('editorial.marginOutsideMm'), 0],
                    ['gutter_mm', t('editorial.gutterMm'), 0],
                    ['baseline_pt', t('editorial.baselinePt'), 1],
                    ['module_lines', t('editorial.moduleLines'), 1],
                    ['module_gap_lines', t('editorial.moduleGapLines'), 0],
                  ] as const
                ).map(([fieldKey, label, minVal]) => (
                  <Controller
                    key={fieldKey}
                    name={`grid_config.${fieldKey}`}
                    control={control}
                    render={({ field }) => (
                      <NumberInput
                        label={label}
                        size="xs"
                        min={minVal}
                        value={field.value}
                        onChange={(value) =>
                          field.onChange(value === '' ? minVal : Number(value))
                        }
                        error={errors.grid_config?.[fieldKey]?.message}
                      />
                    )}
                  />
                ))}
              </SimpleGrid>
              <Controller
                name="auto_purge_trash_days"
                control={control}
                render={({ field }) => (
                  <NumberInput
                    label={t('editorial.autoPurgeDays')}
                    min={1}
                    value={field.value}
                    onChange={(value) => field.onChange(value === '' ? 30 : Number(value))}
                    error={errors.auto_purge_trash_days?.message}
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
                name="email_notifications"
                control={control}
                render={({ field }) => (
                  <Switch
                    label={t('editorial.emailNotifications')}
                    checked={field.value}
                    onChange={(event) => field.onChange(event.currentTarget.checked)}
                  />
                )}
              />
              <Divider label={t('editorial.deadlinePolicyTitle')} labelPosition="left" mt="xs" />
              <Controller
                name="deadline_soft_enabled"
                control={control}
                render={({ field }) => (
                  <Switch
                    label={t('editorial.deadlineSoftEnabled')}
                    description={t('editorial.deadlineSoftDisabledNote')}
                    checked={field.value}
                    onChange={(event) => field.onChange(event.currentTarget.checked)}
                  />
                )}
              />
              <Group grow>
                <Controller
                  name="deadline_soft_lead_minutes"
                  control={control}
                  render={({ field }) => (
                    <NumberInput
                      label={t('editorial.deadlineSoftLeadMinutes')}
                      min={1}
                      max={MAX_POLICY_MINUTES}
                      allowDecimal={false}
                      clampBehavior="none"
                      value={field.value}
                      onChange={(value) => field.onChange(value === '' ? 0 : Number(value))}
                      error={errors.deadline_soft_lead_minutes?.message}
                    />
                  )}
                />
                <Controller
                  name="artwork_alert_lead_minutes"
                  control={control}
                  render={({ field }) => (
                    <NumberInput
                      label={t('editorial.artworkAlertLeadMinutes')}
                      min={1}
                      max={MAX_POLICY_MINUTES}
                      allowDecimal={false}
                      clampBehavior="none"
                      value={field.value}
                      onChange={(value) => field.onChange(value === '' ? 0 : Number(value))}
                      error={errors.artwork_alert_lead_minutes?.message}
                    />
                  )}
                />
              </Group>
              {editingBrand && (
                <>
                  <Divider label="Folio editorial" labelPosition="left" mt="xs" />
                  <BrandFolioEditor
                    value={folioConfig}
                    onChange={setFolioConfig}
                    colors={brandColorsQuery.data ?? []}
                    brandName={editingBrand.name}
                  />
                </>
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
        </Stack>
        )}
      </Drawer>

      <Drawer
        opened={Boolean(cloningBrand)}
        onClose={() => setCloningBrand(null)}
        position="right"
        size="md"
        title={t('editorial.cloneBrand')}
      >
        {Boolean(cloningBrand) && (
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
                name="code"
                control={cloneForm.control}
                render={({ field }) => (
                  <TextInput
                    {...field}
                    label={t('editorial.code')}
                    required
                    error={cloneForm.formState.errors.code?.message}
                  />
                )}
              />
              {editingBrand && (
                <>
                  <Divider label="Folio editorial" labelPosition="left" mt="xs" />
                  <BrandFolioEditor
                    value={folioConfig}
                    onChange={setFolioConfig}
                    colors={brandColorsQuery.data ?? []}
                    brandName={editingBrand.name}
                  />
                </>
              )}
              <Group justify="flex-end" mt="md">
                <Button variant="default" onClick={() => setCloningBrand(null)}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" loading={cloneMut.isPending}>
                  {t('common.clone')}
                </Button>
              </Group>
            </Stack>
          </form>
        )}
      </Drawer>
    </Stack>
  );
}
