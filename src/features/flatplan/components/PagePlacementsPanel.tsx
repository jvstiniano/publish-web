import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Divider,
  Grid,
  Group,
  NumberInput,
  Paper,
  Select,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconEdit, IconLock, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type { PageRead, PlacementCreate, PlacementRead, PlacementUpdate } from '@/shared/api/generated';
import {
  createPlacementMutation,
  deletePlacementMutation,
  listAssetsOptions,
  listBookingsOptions,
  listPlacementsOptions,
  updatePlacementMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { usePermissions } from '@/shared/permissions/usePermissions';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { ARTICLE_BLOCK_KEYS } from '@/shared/utils/tiptapArticleBlocks';
import { PARAGRAPH_STYLE_ROLES } from '@/shared/utils/typographyRoles';

type PlacementType = 'article_frame' | 'image_frame' | 'ad_slot' | 'graphic_rule';

const compositionFieldsShape = {
  gutter_mm: z.number().min(0).nullable().optional(),
  article_field: z.string().nullable().optional(),
  style_role: z.string().nullable().optional(),
  style_variant: z.string().nullable().optional(),
  pinned_major_version: z.number().int().min(0).nullable().optional(),
  pinned_minor_version: z.number().int().min(0).nullable().optional(),
  override_size_pt: z.number().positive().nullable().optional(),
  override_leading_pt: z.number().positive().nullable().optional(),
  override_tracking: z.number().nullable().optional(),
  override_horizontal_scale: z.number().positive().nullable().optional(),
};

function hasValidPinnedPair(data: {
  pinned_major_version?: number | null;
  pinned_minor_version?: number | null;
}): boolean {
  const hasMajor = data.pinned_major_version !== null && data.pinned_major_version !== undefined;
  const hasMinor = data.pinned_minor_version !== null && data.pinned_minor_version !== undefined;
  return hasMajor === hasMinor;
}

const createPlacementSchema = z
  .object({
    placement_type: z.enum(['article_frame', 'image_frame', 'ad_slot', 'graphic_rule']),
    placed_asset_id: z.string().nullable().optional(),
    ad_booking_id: z.string().nullable().optional(),
    width: z.number().positive(),
    height: z.number().positive(),
    pos_left: z.number().min(0),
    pos_top: z.number().min(0),
    columns_count: z.number().int().min(1),
    frame_order: z.number().int().min(0),
    char_capacity: z.number().int().min(0).nullable().optional(),
    ...compositionFieldsShape,
  })
  .refine(hasValidPinnedPair, {
    message: 'Fija versión mayor y menor juntas, o deja ambas vacías.',
    path: ['pinned_minor_version'],
  });

type CreatePlacementValues = z.infer<typeof createPlacementSchema>;

const editPlacementSchema = z
  .object({
    issue_page_id: z.string().min(1),
    width: z.number().positive(),
    height: z.number().positive(),
    pos_left: z.number().min(0),
    pos_top: z.number().min(0),
    columns_count: z.number().int().min(1),
    frame_order: z.number().int().min(0),
    char_capacity: z.number().int().min(0).nullable().optional(),
    ...compositionFieldsShape,
  })
  .refine(hasValidPinnedPair, {
    message: 'Fija versión mayor y menor juntas, o deja ambas vacías.',
    path: ['pinned_minor_version'],
  });

type EditPlacementValues = z.infer<typeof editPlacementSchema>;

interface PagePlacementsPanelProps {
  issueId: number;
  brandId: number | null;
  page: PageRead;
  allPages: Array<PageRead>;
  onOpenInRedaccion?: (assetId: number) => void;
}

function readNumericOverride(overrides: unknown, key: string): number | null {
  if (!overrides || typeof overrides !== 'object') {
    return null;
  }
  const val = (overrides as Record<string, unknown>)[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function buildStyleOverrides(values: {
  override_size_pt?: number | null;
  override_leading_pt?: number | null;
  override_tracking?: number | null;
  override_horizontal_scale?: number | null;
}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (values.override_size_pt !== null && values.override_size_pt !== undefined) {
    out.size_pt = values.override_size_pt;
  }
  if (values.override_leading_pt !== null && values.override_leading_pt !== undefined) {
    out.leading_pt = values.override_leading_pt;
  }
  if (values.override_tracking !== null && values.override_tracking !== undefined) {
    out.tracking = values.override_tracking;
  }
  if (values.override_horizontal_scale !== null && values.override_horizontal_scale !== undefined) {
    out.horizontal_scale = values.override_horizontal_scale;
  }
  return out;
}

function getBoxTone(placementType: string): { border: string; background: string } {
  if (placementType === 'image_frame') {
    return {
      border: '1.5px solid var(--mantine-color-cielo-filled)',
      background: 'var(--mantine-color-cielo-light)',
    };
  }
  if (placementType === 'ad_slot') {
    return {
      border: '1.5px solid var(--mantine-color-sol-filled)',
      background: 'var(--mantine-color-sol-light)',
    };
  }
  if (placementType === 'graphic_rule') {
    return {
      border: '1.5px solid var(--mp-border-strong)',
      background: 'var(--mp-surface-sunken)',
    };
  }
  return {
    border: '1.5px solid var(--mp-primary)',
    background: 'var(--mantine-color-conecta-light)',
  };
}

/** Manages F13 geometric placements and M3 composition attributes on a flatplan page. */
export function PagePlacementsPanel({
  issueId,
  brandId,
  page,
  allPages,
  onOpenInRedaccion,
}: PagePlacementsPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [selectedPlacementId, setSelectedPlacementId] = useState<number | null>(null);
  const [activePlacementType, setActivePlacementType] = useState<PlacementType>('article_frame');
  const [actionError, setActionError] = useState<unknown>(null);

  const permissions = usePermissions({
    brandId,
    issueId,
    sectionId: page.section_id,
    stateId: page.state_id,
  });
  const canEditGeometry = permissions.has('edit_geometry');

  const placementsQuery = useQuery(listPlacementsOptions({ path: { page_id: page.id } }));

  const assetsQuery = useQuery({
    ...listAssetsOptions({
      query: {
        brand_id: brandId ?? undefined,
        issue_id: issueId,
        limit: 100,
        offset: 0,
      },
    }),
    enabled: Boolean(brandId),
  });

  const bookingsQuery = useQuery({
    ...listBookingsOptions({
      path: { issue_id: issueId },
      query: { limit: 100, offset: 0 },
    }),
    enabled: Boolean(issueId),
  });

  const placements = useMemo(() => placementsQuery.data ?? [], [placementsQuery.data]);
  const assets = useMemo(() => assetsQuery.data?.items ?? [], [assetsQuery.data?.items]);
  const bookings = useMemo(() => bookingsQuery.data?.items ?? [], [bookingsQuery.data?.items]);

  const selectedPlacement: PlacementRead | null = useMemo(
    () => placements.find((p) => p.id === selectedPlacementId) ?? null,
    [placements, selectedPlacementId],
  );

  const invalidateRelated = () =>
    Promise.all([
      invalidateQueryById(queryClient, 'listPlacements'),
      invalidateQueryById(queryClient, 'readAssetFit'),
      invalidateQueryById(queryClient, 'readAsset'),
      invalidateQueryById(queryClient, 'listAssets'),
    ]);

  const createForm = useForm<CreatePlacementValues>({
    resolver: zodResolver(createPlacementSchema),
    defaultValues: {
      placement_type: 'article_frame',
      placed_asset_id: null,
      ad_booking_id: null,
      width: 100,
      height: 80,
      pos_left: 0,
      pos_top: 0,
      columns_count: 1,
      frame_order: 0,
      char_capacity: null,
      gutter_mm: null,
      article_field: null,
      style_role: null,
      style_variant: null,
      pinned_major_version: null,
      pinned_minor_version: null,
      override_size_pt: null,
      override_leading_pt: null,
      override_tracking: null,
      override_horizontal_scale: null,
    },
  });

  const editFormValues = useMemo<EditPlacementValues>(
    () =>
      selectedPlacement
        ? {
            issue_page_id: String(selectedPlacement.issue_page_id),
            width: selectedPlacement.width,
            height: selectedPlacement.height,
            pos_left: selectedPlacement.pos_left,
            pos_top: selectedPlacement.pos_top,
            columns_count: selectedPlacement.columns_count,
            frame_order: selectedPlacement.frame_order,
            char_capacity: selectedPlacement.char_capacity,
            gutter_mm: selectedPlacement.gutter_mm ?? null,
            article_field: selectedPlacement.article_field ?? null,
            style_role: selectedPlacement.style_role ?? null,
            style_variant: selectedPlacement.style_variant ?? null,
            pinned_major_version: selectedPlacement.pinned_major_version ?? null,
            pinned_minor_version: selectedPlacement.pinned_minor_version ?? null,
            override_size_pt: readNumericOverride(selectedPlacement.style_overrides, 'size_pt'),
            override_leading_pt: readNumericOverride(
              selectedPlacement.style_overrides,
              'leading_pt',
            ),
            override_tracking: readNumericOverride(selectedPlacement.style_overrides, 'tracking'),
            override_horizontal_scale: readNumericOverride(
              selectedPlacement.style_overrides,
              'horizontal_scale',
            ),
          }
        : {
            issue_page_id: String(page.id),
            width: 100,
            height: 80,
            pos_left: 0,
            pos_top: 0,
            columns_count: 1,
            frame_order: 0,
            char_capacity: null,
            gutter_mm: null,
            article_field: null,
            style_role: null,
            style_variant: null,
            pinned_major_version: null,
            pinned_minor_version: null,
            override_size_pt: null,
            override_leading_pt: null,
            override_tracking: null,
            override_horizontal_scale: null,
          },
    [page.id, selectedPlacement],
  );

  const editForm = useForm<EditPlacementValues>({
    resolver: zodResolver(editPlacementSchema),
    defaultValues: editFormValues,
    values: editFormValues,
  });

  const createMut = useMutation({
    ...createPlacementMutation(),
    onSuccess: async (created) => {
      setActionError(null);
      setSelectedPlacementId(created.id);
      createForm.reset({
        ...createForm.getValues(),
        placed_asset_id: null,
        ad_booking_id: null,
        article_field: null,
        style_role: null,
        style_variant: null,
        pinned_major_version: null,
        pinned_minor_version: null,
        override_size_pt: null,
        override_leading_pt: null,
        override_tracking: null,
        override_horizontal_scale: null,
      });
      await invalidateRelated();
      notifications.show({ color: 'globo', message: t('placements.created') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, createForm.setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const updateMut = useMutation({
    ...updatePlacementMutation(),
    onSuccess: async (updated) => {
      setActionError(null);
      if (updated.issue_page_id !== page.id) {
        setSelectedPlacementId(null);
      }
      await invalidateRelated();
      notifications.show({ color: 'globo', message: t('placements.updated') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, editForm.setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const deleteMut = useMutation({
    ...deletePlacementMutation(),
    onSuccess: async (_data, vars) => {
      setActionError(null);
      if (selectedPlacementId === vars.path.placement_id) {
        setSelectedPlacementId(null);
      }
      await invalidateRelated();
      notifications.show({ color: 'globo', message: t('placements.deleted') });
    },
    onError: (err) => setActionError(err),
  });

  const assetOptions = useMemo(() => {
    const requiredType =
      activePlacementType === 'article_frame'
        ? 'article'
        : activePlacementType === 'image_frame'
          ? 'image'
          : null;
    return assets
      .filter((a) => !requiredType || a.asset_type === requiredType)
      .map((a) => ({ value: String(a.id), label: `${a.name} (#${a.id})` }));
  }, [activePlacementType, assets]);

  const bookingOptions = useMemo(
    () =>
      bookings
        .filter((b) => b.status !== 'cancelled')
        .map((b) => ({ value: String(b.id), label: `${b.advertiser_name} (#${b.id})` })),
    [bookings],
  );

  const pageOptions = useMemo(
    () =>
      (allPages.length > 0 ? allPages : [page]).map((p) => ({
        value: String(p.id),
        label: `Pág. ${p.page_number} (#${p.page_order})`,
      })),
    [allPages, page],
  );

  const onCreateSubmit = createForm.handleSubmit((values) => {
    const isArticle = values.placement_type === 'article_frame';
    const overrides = buildStyleOverrides(values);
    const hasOverrides = Object.keys(overrides).length > 0;
    const body: PlacementCreate = {
      placement_type: values.placement_type,
      width: values.width,
      height: values.height,
      pos_left: values.pos_left,
      pos_top: values.pos_top,
      columns_count: values.columns_count,
      frame_order: values.frame_order,
      char_capacity: values.char_capacity ?? null,
      placed_asset_id:
        values.placement_type === 'article_frame' || values.placement_type === 'image_frame'
          ? values.placed_asset_id
            ? Number(values.placed_asset_id)
            : null
          : null,
      ad_booking_id:
        values.placement_type === 'ad_slot' && values.ad_booking_id
          ? Number(values.ad_booking_id)
          : null,
      ...(values.gutter_mm !== null && values.gutter_mm !== undefined
        ? { gutter_mm: values.gutter_mm }
        : {}),
      ...(values.pinned_major_version !== null &&
      values.pinned_major_version !== undefined &&
      values.pinned_minor_version !== null &&
      values.pinned_minor_version !== undefined
        ? {
            pinned_major_version: values.pinned_major_version,
            pinned_minor_version: values.pinned_minor_version,
          }
        : {}),
      ...(isArticle && values.article_field ? { article_field: values.article_field } : {}),
      ...(isArticle && values.style_role ? { style_role: values.style_role } : {}),
      ...(isArticle && values.style_role && values.style_variant?.trim()
        ? { style_variant: values.style_variant.trim() }
        : {}),
      ...(isArticle && values.style_role && hasOverrides ? { style_overrides: overrides } : {}),
    };

    createMut.mutate({
      path: { page_id: page.id },
      body,
    });
  });

  const onEditSubmit = editForm.handleSubmit((values) => {
    if (!selectedPlacement) return;
    const isArticle = selectedPlacement.placement_type === 'article_frame';
    const overrides = buildStyleOverrides(values);
    const body: PlacementUpdate = {
      issue_page_id:
        Number(values.issue_page_id) !== selectedPlacement.issue_page_id
          ? Number(values.issue_page_id)
          : undefined,
      width: values.width,
      height: values.height,
      pos_left: values.pos_left,
      pos_top: values.pos_top,
      columns_count: values.columns_count,
      frame_order: values.frame_order,
      char_capacity: values.char_capacity ?? null,
      gutter_mm: values.gutter_mm ?? null,
      pinned_major_version: values.pinned_major_version ?? null,
      pinned_minor_version: values.pinned_minor_version ?? null,
      ...(isArticle
        ? {
            article_field: values.article_field ?? null,
            style_role: values.style_role ?? null,
            style_variant:
              values.style_role && values.style_variant?.trim()
                ? values.style_variant.trim()
                : null,
            ...(values.style_role ? { style_overrides: overrides } : {}),
          }
        : {}),
    };
    updateMut.mutate({
      path: { placement_id: selectedPlacement.id },
      body,
    });
  });

  const pageWidth = page.width > 0 ? page.width : 280;
  const pageHeight = page.height > 0 ? page.height : 390;

  return (
    <Stack gap="md">
      {!canEditGeometry ? (
        <Alert color="sol" variant="light" icon={<IconLock size={16} />} py="xs">
          <Text size="xs">{t('placements.noPermEditGeometry')}</Text>
        </Alert>
      ) : null}

      {actionError ? <ProblemAlert error={actionError} /> : null}

      <Grid gap="md" align="flex-start">
        <Grid.Col span={{ base: 12, md: 5 }}>
          <Paper
            p="sm"
            withBorder
            style={{ borderColor: 'var(--mp-border)', background: 'var(--mp-surface-sunken)' }}
          >
            <Stack gap="xs">
              <Text size="xs" fw={600} className="mp-tabular">
                {t('placements.canvasTitle', { width: pageWidth, height: pageHeight })}
              </Text>

              <Box
                pos="relative"
                style={{
                  width: '100%',
                  aspectRatio: `${pageWidth} / ${pageHeight}`,
                  background: 'var(--mp-paper)',
                  color: 'var(--mp-paper-ink)',
                  border: '1px solid var(--mp-border-strong)',
                  overflow: 'hidden',
                }}
              >
                {placements.map((p) => {
                  const tone = getBoxTone(p.placement_type);
                  const isSelected = p.id === selectedPlacementId;
                  return (
                    <Box
                      key={p.id}
                      component="button"
                      type="button"
                      data-testid={`placement-box-${p.id}`}
                      onClick={() => setSelectedPlacementId(p.id)}
                      style={{
                        position: 'absolute',
                        left: `${(p.pos_left / pageWidth) * 100}%`,
                        top: `${(p.pos_top / pageHeight) * 100}%`,
                        width: `${Math.min(100, (p.width / pageWidth) * 100)}%`,
                        height: `${Math.min(100, (p.height / pageHeight) * 100)}%`,
                        border: isSelected ? '2px solid var(--mp-primary)' : tone.border,
                        background: tone.background,
                        color: 'var(--mp-paper-ink)',
                        padding: '2px',
                        cursor: 'pointer',
                        textAlign: 'left',
                        overflow: 'hidden',
                      }}
                    >
                      <Text size="10px" fw={700} truncate="end">
                        #{p.id} ·{' '}
                        {t(`placements.types.${p.placement_type}`, {
                          defaultValue: p.placement_type,
                        })}
                      </Text>
                      <Text size="9px" className="mp-tabular">
                        {p.width}×{p.height}
                      </Text>
                    </Box>
                  );
                })}
              </Box>
            </Stack>
          </Paper>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 7 }}>
          <Stack gap="md">
            <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
              <form onSubmit={onCreateSubmit} noValidate>
                <Stack gap="xs">
                  <Text size="xs" fw={600}>
                    {t('placements.newPlacement')}
                  </Text>

                  <Grid gap="xs">
                    <Grid.Col span={6}>
                      <Controller
                        name="placement_type"
                        control={createForm.control}
                        render={({ field }) => (
                          <Select
                            label={t('placements.placementType')}
                            size="xs"
                            disabled={!canEditGeometry}
                            data={[
                              { value: 'article_frame', label: t('placements.types.article_frame') },
                              { value: 'image_frame', label: t('placements.types.image_frame') },
                              { value: 'ad_slot', label: t('placements.types.ad_slot') },
                              { value: 'graphic_rule', label: t('placements.types.graphic_rule') },
                            ]}
                            value={field.value}
                            onChange={(val) => {
                              const nextType = (val as PlacementType) ?? 'article_frame';
                              setActivePlacementType(nextType);
                              field.onChange(nextType);
                            }}
                          />
                        )}
                      />
                    </Grid.Col>

                    <Grid.Col span={6}>
                      {activePlacementType === 'article_frame' ||
                      activePlacementType === 'image_frame' ? (
                        <Controller
                          name="placed_asset_id"
                          control={createForm.control}
                          render={({ field }) => (
                            <Select
                              label={t('placements.placedAsset')}
                              size="xs"
                              clearable
                              disabled={!canEditGeometry}
                              data={assetOptions}
                              value={field.value ?? null}
                              onChange={field.onChange}
                              error={createForm.formState.errors.placed_asset_id?.message}
                            />
                          )}
                        />
                      ) : activePlacementType === 'ad_slot' ? (
                        <Controller
                          name="ad_booking_id"
                          control={createForm.control}
                          render={({ field }) => (
                            <Select
                              label={t('placements.adBooking')}
                              size="xs"
                              clearable
                              disabled={!canEditGeometry}
                              data={bookingOptions}
                              value={field.value ?? null}
                              onChange={field.onChange}
                              error={createForm.formState.errors.ad_booking_id?.message}
                            />
                          )}
                        />
                      ) : null}
                    </Grid.Col>

                    <Grid.Col span={3}>
                      <Controller
                        name="width"
                        control={createForm.control}
                        render={({ field }) => (
                          <NumberInput
                            label={t('placements.widthMm')}
                            size="xs"
                            min={1}
                            disabled={!canEditGeometry}
                            value={field.value}
                            onChange={(v) => field.onChange(v === '' ? 1 : Number(v))}
                            error={createForm.formState.errors.width?.message}
                          />
                        )}
                      />
                    </Grid.Col>
                    <Grid.Col span={3}>
                      <Controller
                        name="height"
                        control={createForm.control}
                        render={({ field }) => (
                          <NumberInput
                            label={t('placements.heightMm')}
                            size="xs"
                            min={1}
                            disabled={!canEditGeometry}
                            value={field.value}
                            onChange={(v) => field.onChange(v === '' ? 1 : Number(v))}
                            error={createForm.formState.errors.height?.message}
                          />
                        )}
                      />
                    </Grid.Col>
                    <Grid.Col span={3}>
                      <Controller
                        name="pos_left"
                        control={createForm.control}
                        render={({ field }) => (
                          <NumberInput
                            label={t('placements.posLeftMm')}
                            size="xs"
                            min={0}
                            disabled={!canEditGeometry}
                            value={field.value}
                            onChange={(v) => field.onChange(v === '' ? 0 : Number(v))}
                            error={createForm.formState.errors.pos_left?.message}
                          />
                        )}
                      />
                    </Grid.Col>
                    <Grid.Col span={3}>
                      <Controller
                        name="pos_top"
                        control={createForm.control}
                        render={({ field }) => (
                          <NumberInput
                            label={t('placements.posTopMm')}
                            size="xs"
                            min={0}
                            disabled={!canEditGeometry}
                            value={field.value}
                            onChange={(v) => field.onChange(v === '' ? 0 : Number(v))}
                            error={createForm.formState.errors.pos_top?.message}
                          />
                        )}
                      />
                    </Grid.Col>
                    <Grid.Col span={4}>
                      <Controller
                        name="columns_count"
                        control={createForm.control}
                        render={({ field }) => (
                          <NumberInput
                            label={t('placements.columnsCount')}
                            size="xs"
                            min={1}
                            disabled={!canEditGeometry}
                            value={field.value}
                            onChange={(v) => field.onChange(v === '' ? 1 : Number(v))}
                          />
                        )}
                      />
                    </Grid.Col>
                    <Grid.Col span={4}>
                      <Controller
                        name="frame_order"
                        control={createForm.control}
                        render={({ field }) => (
                          <NumberInput
                            label={t('placements.frameOrder')}
                            size="xs"
                            min={0}
                            disabled={!canEditGeometry}
                            value={field.value}
                            onChange={(v) => field.onChange(v === '' ? 0 : Number(v))}
                          />
                        )}
                      />
                    </Grid.Col>
                    <Grid.Col span={4}>
                      <Controller
                        name="char_capacity"
                        control={createForm.control}
                        render={({ field }) => (
                          <NumberInput
                            label={t('placements.charCapacity')}
                            size="xs"
                            min={0}
                            disabled={!canEditGeometry}
                            value={field.value ?? ''}
                            onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                          />
                        )}
                      />
                    </Grid.Col>
                  </Grid>

                  {activePlacementType === 'article_frame' ? (
                    <>
                      <Divider label={t('placements.compositionTitle')} labelPosition="left" />
                      <Grid gap="xs">
                        <Grid.Col span={4}>
                          <Controller
                            name="article_field"
                            control={createForm.control}
                            render={({ field }) => (
                              <Select
                                label={t('placements.articleField')}
                                size="xs"
                                clearable
                                disabled={!canEditGeometry}
                                data={ARTICLE_BLOCK_KEYS.map((k) => ({ value: k, label: k }))}
                                value={field.value ?? null}
                                onChange={field.onChange}
                              />
                            )}
                          />
                        </Grid.Col>
                        <Grid.Col span={4}>
                          <Controller
                            name="style_role"
                            control={createForm.control}
                            render={({ field }) => (
                              <Select
                                label={t('placements.styleRole')}
                                size="xs"
                                clearable
                                disabled={!canEditGeometry}
                                data={PARAGRAPH_STYLE_ROLES.map((r) => ({ value: r, label: r }))}
                                value={field.value ?? null}
                                onChange={field.onChange}
                              />
                            )}
                          />
                        </Grid.Col>
                        <Grid.Col span={4}>
                          <Controller
                            name="style_variant"
                            control={createForm.control}
                            render={({ field }) => (
                              <TextInput
                                label={t('placements.styleVariant')}
                                size="xs"
                                placeholder="default"
                                disabled={!canEditGeometry}
                                value={field.value ?? ''}
                                onChange={(e) =>
                                  field.onChange(
                                    e.currentTarget.value ? e.currentTarget.value : null,
                                  )
                                }
                              />
                            )}
                          />
                        </Grid.Col>
                        <Grid.Col span={4}>
                          <Controller
                            name="gutter_mm"
                            control={createForm.control}
                            render={({ field }) => (
                              <NumberInput
                                label={t('placements.gutterMm')}
                                size="xs"
                                min={0}
                                disabled={!canEditGeometry}
                                value={field.value ?? ''}
                                onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                              />
                            )}
                          />
                        </Grid.Col>
                        <Grid.Col span={4}>
                          <Controller
                            name="pinned_major_version"
                            control={createForm.control}
                            render={({ field }) => (
                              <NumberInput
                                label={t('placements.pinnedMajor')}
                                size="xs"
                                min={0}
                                disabled={!canEditGeometry}
                                value={field.value ?? ''}
                                onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                              />
                            )}
                          />
                        </Grid.Col>
                        <Grid.Col span={4}>
                          <Controller
                            name="pinned_minor_version"
                            control={createForm.control}
                            render={({ field }) => (
                              <NumberInput
                                label={t('placements.pinnedMinor')}
                                size="xs"
                                min={0}
                                disabled={!canEditGeometry}
                                value={field.value ?? ''}
                                onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                                error={createForm.formState.errors.pinned_minor_version?.message}
                              />
                            )}
                          />
                        </Grid.Col>
                        <Grid.Col span={3}>
                          <Controller
                            name="override_size_pt"
                            control={createForm.control}
                            render={({ field }) => (
                              <NumberInput
                                label={t('placements.overrideSizePt')}
                                size="xs"
                                min={1}
                                step={0.5}
                                disabled={!canEditGeometry}
                                value={field.value ?? ''}
                                onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                              />
                            )}
                          />
                        </Grid.Col>
                        <Grid.Col span={3}>
                          <Controller
                            name="override_leading_pt"
                            control={createForm.control}
                            render={({ field }) => (
                              <NumberInput
                                label={t('placements.overrideLeadingPt')}
                                size="xs"
                                min={1}
                                step={0.5}
                                disabled={!canEditGeometry}
                                value={field.value ?? ''}
                                onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                              />
                            )}
                          />
                        </Grid.Col>
                        <Grid.Col span={3}>
                          <Controller
                            name="override_tracking"
                            control={createForm.control}
                            render={({ field }) => (
                              <NumberInput
                                label={t('placements.overrideTracking')}
                                size="xs"
                                disabled={!canEditGeometry}
                                value={field.value ?? ''}
                                onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                              />
                            )}
                          />
                        </Grid.Col>
                        <Grid.Col span={3}>
                          <Controller
                            name="override_horizontal_scale"
                            control={createForm.control}
                            render={({ field }) => (
                              <NumberInput
                                label={t('placements.overrideHorizontalScale')}
                                size="xs"
                                min={1}
                                disabled={!canEditGeometry}
                                value={field.value ?? ''}
                                onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                              />
                            )}
                          />
                        </Grid.Col>
                      </Grid>
                    </>
                  ) : null}

                  <Group justify="flex-end">
                    <Button
                      type="submit"
                      size="xs"
                      leftSection={<IconPlus size={14} />}
                      disabled={!canEditGeometry}
                      loading={createMut.isPending}
                    >
                      {t('placements.newPlacement')}
                    </Button>
                  </Group>
                </Stack>
              </form>
            </Paper>

            <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
              {placementsQuery.isPending ? (
                <Skeleton height={48} />
              ) : placementsQuery.isError ? (
                <ProblemAlert
                  error={placementsQuery.error}
                  onRetry={() => void placementsQuery.refetch()}
                />
              ) : placements.length === 0 ? (
                <Text size="xs" c="dimmed">
                  {t('placements.empty')}
                </Text>
              ) : (
                <Stack gap="xs">
                  {placements.map((p) => (
                    <Group
                      key={p.id}
                      justify="space-between"
                      p="xs"
                      style={{
                        border:
                          p.id === selectedPlacementId
                            ? '1.5px solid var(--mp-primary)'
                            : '1px solid var(--mp-border)',
                        borderRadius: 'var(--mantine-radius-sm)',
                      }}
                    >
                      <Box
                        component="button"
                        type="button"
                        onClick={() => setSelectedPlacementId(p.id)}
                        onDoubleClick={() => {
                          if (
                            p.placement_type === 'article_frame' &&
                            p.placed_asset_id !== null &&
                            onOpenInRedaccion
                          ) {
                            onOpenInRedaccion(p.placed_asset_id);
                          }
                        }}
                        style={{
                          background: 'transparent',
                          border: 0,
                          padding: 0,
                          textAlign: 'left',
                          cursor: 'pointer',
                          flex: 1,
                        }}
                      >
                        <Group gap="xs" wrap="wrap">
                          <Badge size="xs" variant="light" color="conecta">
                            {t(`placements.types.${p.placement_type}`, {
                              defaultValue: p.placement_type,
                            })}
                          </Badge>
                          {p.article_field ? (
                            <Badge size="xs" variant="outline" color="gray" className="mp-mono">
                              {p.article_field}
                            </Badge>
                          ) : null}
                          {p.style_role ? (
                            <Badge size="xs" variant="outline" color="conecta" className="mp-mono">
                              {p.style_role}
                              {p.style_variant ? `:${p.style_variant}` : ''}
                            </Badge>
                          ) : null}
                          <Text size="xs" fw={600} className="mp-tabular">
                            #{p.id} · ({p.pos_left}, {p.pos_top}) {p.width}×{p.height} mm
                          </Text>
                          <Text size="xs" c="dimmed" className="mp-tabular">
                            {t('placements.capacityInfo', {
                              cap: p.char_capacity,
                              overset: p.overset_chars,
                            })}
                          </Text>
                        </Group>
                      </Box>

                      <Group gap={4} wrap="nowrap">
                        {p.placement_type === 'article_frame' &&
                        p.placed_asset_id !== null &&
                        onOpenInRedaccion ? (
                          <Tooltip label={t('redaccion.openInRedaccion')}>
                            <ActionIcon
                              size="sm"
                              variant="light"
                              color="conecta"
                              aria-label={t('redaccion.openArticleLabel', {
                                name: p.element_name || `#${p.placed_asset_id}`,
                              })}
                              onClick={() => onOpenInRedaccion(p.placed_asset_id!)}
                            >
                              <IconEdit size={14} />
                            </ActionIcon>
                          </Tooltip>
                        ) : null}

                        <Tooltip label={t('common.delete')}>
                          <ActionIcon
                            size="sm"
                            variant="subtle"
                            color="alerta"
                            disabled={!canEditGeometry}
                            aria-label={t('placements.deleteLabel', { id: p.id })}
                            onClick={() => deleteMut.mutate({ path: { placement_id: p.id } })}
                          >
                            <IconTrash size={14} />
                          </ActionIcon>
                        </Tooltip>
                      </Group>
                    </Group>
                  ))}
                </Stack>
              )}
            </Paper>

            {selectedPlacement ? (
              <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
                <form onSubmit={onEditSubmit} noValidate>
                  <Stack gap="xs">
                    <Text size="xs" fw={600}>
                      #{selectedPlacement.id} — {t('placements.savePlacement')}
                    </Text>

                    <Grid gap="xs">
                      <Grid.Col span={4}>
                        <Controller
                          name="issue_page_id"
                          control={editForm.control}
                          render={({ field }) => (
                            <Select
                              label={t('placements.moveToPage')}
                              size="xs"
                              disabled={!canEditGeometry}
                              data={pageOptions}
                              value={field.value}
                              onChange={(val) => field.onChange(val ?? String(page.id))}
                            />
                          )}
                        />
                      </Grid.Col>
                      <Grid.Col span={2}>
                        <Controller
                          name="width"
                          control={editForm.control}
                          render={({ field }) => (
                            <NumberInput
                              label={t('placements.editWidthMm')}
                              size="xs"
                              min={1}
                              disabled={!canEditGeometry}
                              value={field.value}
                              onChange={(v) => field.onChange(v === '' ? 1 : Number(v))}
                              error={editForm.formState.errors.width?.message}
                            />
                          )}
                        />
                      </Grid.Col>
                      <Grid.Col span={2}>
                        <Controller
                          name="height"
                          control={editForm.control}
                          render={({ field }) => (
                            <NumberInput
                              label={t('placements.editHeightMm')}
                              size="xs"
                              min={1}
                              disabled={!canEditGeometry}
                              value={field.value}
                              onChange={(v) => field.onChange(v === '' ? 1 : Number(v))}
                              error={editForm.formState.errors.height?.message}
                            />
                          )}
                        />
                      </Grid.Col>
                      <Grid.Col span={2}>
                        <Controller
                          name="pos_left"
                          control={editForm.control}
                          render={({ field }) => (
                            <NumberInput
                              label={t('placements.editPosLeftMm')}
                              size="xs"
                              min={0}
                              disabled={!canEditGeometry}
                              value={field.value}
                              onChange={(v) => field.onChange(v === '' ? 0 : Number(v))}
                              error={editForm.formState.errors.pos_left?.message}
                            />
                          )}
                        />
                      </Grid.Col>
                      <Grid.Col span={2}>
                        <Controller
                          name="pos_top"
                          control={editForm.control}
                          render={({ field }) => (
                            <NumberInput
                              label={t('placements.editPosTopMm')}
                              size="xs"
                              min={0}
                              disabled={!canEditGeometry}
                              value={field.value}
                              onChange={(v) => field.onChange(v === '' ? 0 : Number(v))}
                              error={editForm.formState.errors.pos_top?.message}
                            />
                          )}
                        />
                      </Grid.Col>
                    </Grid>

                    {selectedPlacement.placement_type === 'article_frame' ? (
                      <>
                        <Divider label={t('placements.compositionTitle')} labelPosition="left" />
                        <Grid gap="xs">
                          <Grid.Col span={4}>
                            <Controller
                              name="article_field"
                              control={editForm.control}
                              render={({ field }) => (
                                <Select
                                  label={t('placements.articleField')}
                                  size="xs"
                                  clearable
                                  disabled={!canEditGeometry}
                                  data={ARTICLE_BLOCK_KEYS.map((k) => ({ value: k, label: k }))}
                                  value={field.value ?? null}
                                  onChange={field.onChange}
                                />
                              )}
                            />
                          </Grid.Col>
                          <Grid.Col span={4}>
                            <Controller
                              name="style_role"
                              control={editForm.control}
                              render={({ field }) => (
                                <Select
                                  label={t('placements.styleRole')}
                                  size="xs"
                                  clearable
                                  disabled={!canEditGeometry}
                                  data={PARAGRAPH_STYLE_ROLES.map((r) => ({ value: r, label: r }))}
                                  value={field.value ?? null}
                                  onChange={field.onChange}
                                />
                              )}
                            />
                          </Grid.Col>
                          <Grid.Col span={4}>
                            <Controller
                              name="style_variant"
                              control={editForm.control}
                              render={({ field }) => (
                                <TextInput
                                  label={t('placements.styleVariant')}
                                  size="xs"
                                  placeholder="default"
                                  disabled={!canEditGeometry}
                                  value={field.value ?? ''}
                                  onChange={(e) =>
                                    field.onChange(
                                      e.currentTarget.value ? e.currentTarget.value : null,
                                    )
                                  }
                                />
                              )}
                            />
                          </Grid.Col>
                          <Grid.Col span={4}>
                            <Controller
                              name="gutter_mm"
                              control={editForm.control}
                              render={({ field }) => (
                                <NumberInput
                                  label={t('placements.gutterMm')}
                                  size="xs"
                                  min={0}
                                  disabled={!canEditGeometry}
                                  value={field.value ?? ''}
                                  onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                                />
                              )}
                            />
                          </Grid.Col>
                          <Grid.Col span={4}>
                            <Controller
                              name="pinned_major_version"
                              control={editForm.control}
                              render={({ field }) => (
                                <NumberInput
                                  label={t('placements.pinnedMajor')}
                                  size="xs"
                                  min={0}
                                  disabled={!canEditGeometry}
                                  value={field.value ?? ''}
                                  onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                                />
                              )}
                            />
                          </Grid.Col>
                          <Grid.Col span={4}>
                            <Controller
                              name="pinned_minor_version"
                              control={editForm.control}
                              render={({ field }) => (
                                <NumberInput
                                  label={t('placements.pinnedMinor')}
                                  size="xs"
                                  min={0}
                                  disabled={!canEditGeometry}
                                  value={field.value ?? ''}
                                  onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                                  error={editForm.formState.errors.pinned_minor_version?.message}
                                />
                              )}
                            />
                          </Grid.Col>
                          <Grid.Col span={3}>
                            <Controller
                              name="override_size_pt"
                              control={editForm.control}
                              render={({ field }) => (
                                <NumberInput
                                  label={t('placements.overrideSizePt')}
                                  size="xs"
                                  min={1}
                                  step={0.5}
                                  disabled={!canEditGeometry}
                                  value={field.value ?? ''}
                                  onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                                />
                              )}
                            />
                          </Grid.Col>
                          <Grid.Col span={3}>
                            <Controller
                              name="override_leading_pt"
                              control={editForm.control}
                              render={({ field }) => (
                                <NumberInput
                                  label={t('placements.overrideLeadingPt')}
                                  size="xs"
                                  min={1}
                                  step={0.5}
                                  disabled={!canEditGeometry}
                                  value={field.value ?? ''}
                                  onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                                />
                              )}
                            />
                          </Grid.Col>
                          <Grid.Col span={3}>
                            <Controller
                              name="override_tracking"
                              control={editForm.control}
                              render={({ field }) => (
                                <NumberInput
                                  label={t('placements.overrideTracking')}
                                  size="xs"
                                  disabled={!canEditGeometry}
                                  value={field.value ?? ''}
                                  onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                                />
                              )}
                            />
                          </Grid.Col>
                          <Grid.Col span={3}>
                            <Controller
                              name="override_horizontal_scale"
                              control={editForm.control}
                              render={({ field }) => (
                                <NumberInput
                                  label={t('placements.overrideHorizontalScale')}
                                  size="xs"
                                  min={1}
                                  disabled={!canEditGeometry}
                                  value={field.value ?? ''}
                                  onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                                />
                              )}
                            />
                          </Grid.Col>
                        </Grid>
                      </>
                    ) : null}

                    <Group justify="flex-end">
                      <Button
                        type="submit"
                        size="xs"
                        disabled={!canEditGeometry}
                        loading={updateMut.isPending}
                      >
                        {t('placements.savePlacement')}
                      </Button>
                    </Group>
                  </Stack>
                </form>
              </Paper>
            ) : null}
          </Stack>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
