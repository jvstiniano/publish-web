import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Drawer,
  Grid,
  Group,
  Paper,
  Select,
  Skeleton,
  Stack,
  Tabs,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import {
  IconClock,
  IconDeviceFloppy,
  IconDownload,
  IconEdit,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { useActiveEditorialScope } from '@/app/context/useActiveEditorialScope';
import { AnnotationsPanel } from '@/features/annotations/components/AnnotationsPanel';
import { ProductionDeadlineAlerts } from '@/features/annotations/components/ProductionDeadlineAlerts';
import { AssetFitBar } from '@/features/assets/components/AssetFitBar';
import { AssetLockBar } from '@/features/assets/components/AssetLockBar';
import { AssetMetadataForm } from '@/features/assets/components/AssetMetadataForm';
import { AssetRenditionsPanel } from '@/features/assets/components/AssetRenditionsPanel';
import { downloadOriginalNativeRendition } from '@/features/assets/utils/renditionDownload';
import { AssetStateTransitionBar } from '@/features/assets/components/AssetStateTransitionBar';
import { AssetTypeIcon } from '@/features/assets/components/AssetTypeIcon';
import { AssetUsagePanel } from '@/features/assets/components/AssetUsagePanel';
import { AssetVersionsPanel } from '@/features/assets/components/AssetVersionsPanel';
import { DossierMembersTasksPanel } from '@/features/assets/components/DossierMembersTasksPanel';
import { StructuredBlockEditor } from '@/features/assets/components/StructuredBlockEditor';
import { ASSET_TYPES, type AssetType } from '@/features/assets/constants';
import { executeWithCheckoutRetry, useAssetLock } from '@/features/assets/hooks/useAssetLock';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type { AssetUpdate, SectionRead } from '@/shared/api/generated';
import { updateAsset } from '@/shared/api/generated/sdk.gen';
import {
  addAssignmentMutation,
  createAssetMutation,
  deleteAssetMutation,
  listAssetsOptions,
  listAssignmentsOptions,
  listBrandSectionsOptions,
  listBrandStatesOptions,
  listIssueSectionsOptions,
  readAssetOptions,
  readAssetQueryKey,
  removeAssignmentMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { usePermissions } from '@/shared/permissions/usePermissions';
import { PaginationFooter } from '@/shared/ui/PaginationFooter';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { formatDisplayDateTime } from '@/shared/utils/dateTime';

const PAGE_LIMIT = 50;

const createAssetSchema = z.object({
  name: z.string().min(1, 'Campo obligatorio'),
  asset_type: z.enum(['dossier', 'article', 'image', 'layout', 'ad', 'task', 'template']),
  slugline: z.string().optional(),
  section_id: z.string().nullable().optional(),
});

type CreateAssetFormValues = z.infer<typeof createAssetSchema>;

const editAssetSchema = z.object({
  name: z.string().min(1, 'Campo obligatorio'),
  slugline: z.string().optional(),
  section_id: z.string().nullable().optional(),
  caption: z.string().optional(),
  credit: z.string().optional(),
});

type EditAssetFormValues = z.infer<typeof editAssetSchema>;

interface AssetsPageProps {
  defaultAssetType?: AssetType;
  onOpenInRedaccion?: (assetId: number) => void;
}

/** Editorial assets and dossiers workspace with structured blocks, metadata, versions, and effective permissions (F08). */
export function AssetsPage({ defaultAssetType, onOpenInRedaccion }: AssetsPageProps = {}) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const {
    brands,
    channels,
    issues,
    effectiveBrandId,
    effectiveChannelId,
    effectiveIssueId,
    selectBrand,
    selectChannel,
    selectIssue,
  } = useActiveEditorialScope();

  const [offset, setOffset] = useState(0);
  const [filterType, setFilterType] = useState<string | null>(defaultAssetType ?? null);
  const [filterSectionId, setFilterSectionId] = useState<string | null>(null);
  const [filterStateId, setFilterStateId] = useState<string | null>(null);
  const [selectedAssetId, setSelectedAssetId] = useState<number | null>(null);
  const [blocksDraftState, setBlocksDraftState] = useState<{
    assetKey: string;
    value: Record<string, unknown>;
  } | null>(null);
  const [metadataDraftState, setMetadataDraftState] = useState<{
    assetKey: string;
    value: Record<string, unknown>;
  } | null>(null);
  const [additionalIssueId, setAdditionalIssueId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [createOpened, { open: openCreate, close: closeCreate }] = useDisclosure(false);

  const assetsQuery = useQuery({
    ...listAssetsOptions({
      query: {
        brand_id: effectiveBrandId ?? undefined,
        issue_id: effectiveIssueId ?? undefined,
        section_id: filterSectionId ? Number(filterSectionId) : undefined,
        state_id: filterStateId ? Number(filterStateId) : undefined,
        asset_type: (filterType as AssetType | null) ?? undefined,
        limit: PAGE_LIMIT,
        offset,
      },
    }),
    enabled: Boolean(effectiveBrandId),
  });

  const detailQuery = useQuery({
    ...readAssetOptions({ path: { asset_id: selectedAssetId ?? 0 } }),
    enabled: Boolean(selectedAssetId),
  });

  const brandSectionsQuery = useQuery({
    ...listBrandSectionsOptions({ path: { brand_id: effectiveBrandId ?? 0 } }),
    enabled: Boolean(effectiveBrandId),
  });
  const issueSectionsQuery = useQuery({
    ...listIssueSectionsOptions({ path: { issue_id: effectiveIssueId ?? 0 } }),
    enabled: Boolean(effectiveIssueId),
  });
  const statesQuery = useQuery({
    ...listBrandStatesOptions({ path: { brand_id: effectiveBrandId ?? 0 } }),
    enabled: Boolean(effectiveBrandId),
  });

  const detail = detailQuery.data ?? null;
  const assignmentsQuery = useQuery({
    ...listAssignmentsOptions({ path: { asset_id: detail?.id ?? 0 } }),
    enabled: Boolean(detail?.id),
  });

  const selectedSummary = useMemo(
    () => (assetsQuery.data?.items ?? []).find((a) => a.id === selectedAssetId) ?? null,
    [assetsQuery.data?.items, selectedAssetId],
  );

  const permissions = usePermissions({
    brandId: effectiveBrandId,
    issueId: detail?.issue_id ?? effectiveIssueId,
    sectionId:
      detail?.section_id ??
      selectedSummary?.section_id ??
      (filterSectionId ? Number(filterSectionId) : null),
    stateId:
      detail?.state_id ??
      selectedSummary?.state_id ??
      (filterStateId ? Number(filterStateId) : null),
  });

  const canEdit = permissions.has('edit');
  const canDelete = permissions.has('delete');
  const canDownload = permissions.has('download_original');
  const canChangeForward = permissions.has('change_state_forward');
  const canChangeBackward = permissions.has('change_state_backward');

  const assetLock = useAssetLock(detail, canEdit);
  const effectiveCanEdit = canEdit && assetLock.holdsLock && !assetLock.lockedByOther;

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
  const stateById = useMemo(() => new Map(states.map((s) => [s.id, s])), [states]);
  const issueById = useMemo(() => new Map(issues.map((i) => [i.id, i])), [issues]);

  const createForm = useForm<CreateAssetFormValues>({
    resolver: zodResolver(createAssetSchema),
    defaultValues: {
      name: '',
      asset_type: defaultAssetType ?? 'article',
      slugline: '',
      section_id: null,
    },
  });

  const detailKey = detail ? `${detail.id}:${detail.major_version}.${detail.minor_version}:${detail.updated_at}` : '';
  const draftBlocks =
    blocksDraftState?.assetKey === detailKey
      ? blocksDraftState.value
      : (detail?.content_blocks ?? {});
  const draftMetadata =
    metadataDraftState?.assetKey === detailKey
      ? metadataDraftState.value
      : (detail?.metadata ?? {});

  const editFormValues = useMemo<EditAssetFormValues>(
    () =>
      detail
        ? {
            name: detail.name,
            slugline: detail.slugline,
            section_id: detail.section_id ? String(detail.section_id) : null,
            caption: detail.caption ?? '',
            credit: detail.credit ?? '',
          }
        : {
            name: '',
            slugline: '',
            section_id: null,
            caption: '',
            credit: '',
          },
    [detail],
  );

  const editForm = useForm<EditAssetFormValues>({
    resolver: zodResolver(editAssetSchema),
    defaultValues: {
      name: '',
      slugline: '',
      section_id: null,
      caption: '',
      credit: '',
    },
    values: editFormValues,
  });

  const createMut = useMutation({
    ...createAssetMutation(),
    onSuccess: async (created) => {
      setActionError(null);
      await invalidateQueryById(queryClient, 'listAssets');
      setSelectedAssetId(created.id);
      closeCreate();
      notifications.show({ color: 'globo', message: t('assets.assetCreated') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, createForm.setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const updateMut = useMutation({
    mutationFn: (vars: { path: { asset_id: number }; body: AssetUpdate }) =>
      executeWithCheckoutRetry(assetLock.checkoutNow, async () => {
        const { data } = await updateAsset({ ...vars, throwOnError: true });
        return data;
      }),
    onSuccess: async (updatedAsset, vars) => {
      setActionError(null);
      setBlocksDraftState((prev) => (prev?.value === vars.body.content_blocks ? null : prev));
      setMetadataDraftState((prev) => (prev?.value === vars.body.metadata ? null : prev));
      queryClient.setQueryData(
        readAssetQueryKey({ path: { asset_id: updatedAsset.id } }),
        (prev: unknown) =>
          prev && typeof prev === 'object' && 'lock' in prev
            ? { ...updatedAsset, lock: (prev as { lock?: unknown }).lock ?? null }
            : updatedAsset,
      );
      await Promise.all([
        invalidateQueryById(queryClient, 'readAsset'),
        invalidateQueryById(queryClient, 'listAssets'),
        invalidateQueryById(queryClient, 'listVersions'),
        invalidateQueryById(queryClient, 'readAssetFit'),
      ]);
      notifications.show({ color: 'globo', message: t('assets.assetSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, editForm.setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const deleteMut = useMutation({
    ...deleteAssetMutation(),
    onSuccess: async () => {
      setActionError(null);
      setSelectedAssetId(null);
      await invalidateQueryById(queryClient, 'listAssets');
      notifications.show({ color: 'globo', message: t('assets.assetDeleted') });
    },
    onError: (err) => setActionError(err),
  });

  const addIssueMut = useMutation({
    ...addAssignmentMutation(),
    onSuccess: async () => {
      setActionError(null);
      setAdditionalIssueId(null);
      await invalidateQueryById(queryClient, 'listAssignments');
      notifications.show({ color: 'globo', message: t('assets.dossier.issueAdded') });
    },
    onError: (err) => setActionError(err),
  });

  const removeIssueMut = useMutation({
    ...removeAssignmentMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateQueryById(queryClient, 'listAssignments');
      notifications.show({ color: 'globo', message: t('assets.dossier.issueRemoved') });
    },
    onError: (err) => setActionError(err),
  });

  const downloadOriginalMut = useMutation({
    mutationFn: (asset: NonNullable<typeof detail>) => downloadOriginalNativeRendition(asset),
    onSuccess: (found) => {
      if (!found) {
        notifications.show({ color: 'sol', message: t('assets.renditions.downloadOriginalMissing') });
      }
    },
    onError: (err) => setActionError(err),
  });

  const handleOpenCreate = () => {
    setActionError(null);
    createForm.reset({
      name: '',
      asset_type: defaultAssetType ?? 'article',
      slugline: '',
      section_id: filterSectionId,
    });
    openCreate();
  };

  const onCreateSubmit = createForm.handleSubmit((values) => {
    if (!effectiveBrandId) return;
    createMut.mutate({
      body: {
        brand_id: effectiveBrandId,
        issue_id: effectiveIssueId,
        asset_type: values.asset_type,
        name: values.name,
        slugline: values.slugline?.trim() || undefined,
        section_id: values.section_id ? Number(values.section_id) : null,
      },
    });
  });

  const onSaveSubmit = editForm.handleSubmit((values) => {
    if (!detail) return;
    updateMut.mutate({
      path: { asset_id: detail.id },
      body: {
        name: values.name,
        slugline: values.slugline?.trim() || '',
        section_id: values.section_id ? Number(values.section_id) : null,
        content_blocks: draftBlocks,
        metadata: draftMetadata,
        ...(detail.asset_type === 'image'
          ? {
              caption: values.caption?.trim() || null,
              credit: values.credit?.trim() || null,
            }
          : {}),
      },
    });
  });

  const items = assetsQuery.data?.items ?? [];
  const total = assetsQuery.data?.total ?? 0;

  const sectionOptions = sections.map((s) => ({ value: String(s.id), label: s.name }));
  const stateOptions = states.map((s) => ({
    value: String(s.id),
    label: `${s.name} (${s.asset_type})`,
  }));
  const typeOptions = ASSET_TYPES.map((type) => ({
    value: type,
    label: t(`workflow.assetTypes.${type}`),
  }));

  const isDossierMode = defaultAssetType === 'dossier';

  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-end" wrap="wrap">
        <Box>
          <Title order={2}>
            {isDossierMode ? t('assets.dossiersTitle') : t('assets.title')}
          </Title>
          <Text size="sm" c="dimmed">
            {isDossierMode ? t('assets.dossiersSubtitle') : t('assets.subtitle')}
          </Text>
        </Box>

        <Group gap="xs" wrap="wrap">
          <Select
            aria-label={t('context.brand')}
            placeholder={t('context.brand')}
            size="xs"
            w={160}
            value={effectiveBrandId ? String(effectiveBrandId) : null}
            onChange={(val) => {
              if (val) selectBrand(Number(val));
            }}
            data={brands.map((b) => ({ value: String(b.id), label: b.name }))}
          />
          <Select
            aria-label={t('context.channel')}
            placeholder={t('context.channel')}
            size="xs"
            w={140}
            value={effectiveChannelId ? String(effectiveChannelId) : null}
            onChange={(val) => {
              if (val) selectChannel(Number(val));
            }}
            data={channels.map((c) => ({ value: String(c.id), label: c.name }))}
          />
          <Select
            aria-label={t('context.issue')}
            placeholder={t('context.issue')}
            size="xs"
            w={160}
            value={effectiveIssueId ? String(effectiveIssueId) : null}
            onChange={(val) => {
              if (val) selectIssue(Number(val));
            }}
            data={issues.map((i) => ({ value: String(i.id), label: i.name }))}
          />
        </Group>
      </Group>

      <Group justify="space-between" align="flex-end" wrap="wrap">
        <Group gap="xs" wrap="wrap">
          {!isDossierMode ? (
            <Select
              aria-label={t('assets.assetType')}
              placeholder={t('assets.allTypes')}
              clearable
              size="xs"
              w={160}
              data={typeOptions}
              value={filterType}
              onChange={(val) => {
                setFilterType(val);
                setOffset(0);
              }}
            />
          ) : null}
          <Select
            aria-label={t('workflow.sectionScope')}
            placeholder={t('assets.allSections')}
            clearable
            size="xs"
            w={160}
            data={sectionOptions}
            value={filterSectionId}
            onChange={(val) => {
              setFilterSectionId(val);
              setOffset(0);
            }}
          />
          <Select
            aria-label={t('workflow.stateScope')}
            placeholder={t('assets.allStates')}
            clearable
            size="xs"
            w={170}
            data={stateOptions}
            value={filterStateId}
            onChange={(val) => {
              setFilterStateId(val);
              setOffset(0);
            }}
          />
        </Group>

        <Tooltip label={t('assets.noPermCreate')} disabled={canEdit}>
          <span>
            <Button
              leftSection={<IconPlus size={16} />}
              disabled={!effectiveBrandId || !canEdit}
              onClick={handleOpenCreate}
            >
              {isDossierMode ? t('assets.newDossier') : t('assets.newAsset')}
            </Button>
          </span>
        </Tooltip>
      </Group>

      {actionError ? <ProblemAlert error={actionError} /> : null}

      <Grid gap="md" align="flex-start">
        <Grid.Col span={{ base: 12, md: 4 }}>
          <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
            {assetsQuery.isPending ? (
              <Stack gap="xs">
                <Skeleton height={44} />
                <Skeleton height={44} />
                <Skeleton height={44} />
              </Stack>
            ) : assetsQuery.isError ? (
              <ProblemAlert error={assetsQuery.error} onRetry={() => void assetsQuery.refetch()} />
            ) : items.length === 0 ? (
              <Text size="sm" c="dimmed">
                {t('assets.noAssets')}
              </Text>
            ) : (
              <Stack gap="xs">
                {items.map((item) => {
                  const selected = item.id === selectedAssetId;
                  const stateObj = stateById.get(item.state_id);
                  return (
                    <Box
                      key={item.id}
                      component="button"
                      type="button"
                      onClick={() => {
                        setActionError(null);
                        setSelectedAssetId(item.id);
                      }}
                      onDoubleClick={() => {
                        if (item.asset_type === 'article' && onOpenInRedaccion) {
                          onOpenInRedaccion(item.id);
                        }
                      }}
                      p="xs"
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        cursor: 'pointer',
                        background: selected ? 'var(--mp-surface-raised)' : 'transparent',
                        border: selected
                          ? '1.5px solid var(--mp-primary)'
                          : '1px solid var(--mp-border)',
                        borderRadius: 'var(--mantine-radius-sm)',
                      }}
                    >
                      <Group justify="space-between" wrap="nowrap" gap="xs">
                        <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
                          <AssetTypeIcon assetType={item.asset_type} size={16} />
                          <Text size="sm" fw={600} truncate>
                            {item.name}
                          </Text>
                        </Group>
                        <Badge size="xs" variant="outline" className="mp-tabular">
                          {t('assets.versionBadge', {
                            major: item.major_version,
                            minor: item.minor_version,
                          })}
                        </Badge>
                      </Group>
                      <Group justify="space-between" mt={4}>
                        <Text size="xs" c="dimmed" className="mp-mono">
                          {item.slugline || item.public_uid}
                        </Text>
                        <Group gap={4}>
                          {item.placed_page_range ? (
                            <Badge size="xs" variant="outline" color="gray" className="mp-tabular">
                              P. {item.placed_page_range}
                            </Badge>
                          ) : null}
                          {stateObj ? (
                            <Badge size="xs" variant="light" color="conecta">
                              {stateObj.name}
                            </Badge>
                          ) : null}
                        </Group>
                      </Group>
                      {item.deadline || item.deadline_soft || item.deadline_manually_changed ? (
                        <Group gap={6} mt={4} wrap="wrap">
                          {item.deadline ? (
                            <Group gap={4} wrap="nowrap">
                              <IconClock size={12} />
                              <Text size="xs" c="dimmed" className="mp-tabular">
                                {formatDisplayDateTime(item.deadline, i18n.language)}
                              </Text>
                            </Group>
                          ) : null}
                          {item.deadline_manually_changed ? (
                            <Badge size="xs" variant="light" color="sol">
                              {t('deadlines.manualBadge')}
                            </Badge>
                          ) : null}
                          {item.deadline_soft ? (
                            <Text size="xs" c="dimmed" className="mp-tabular">
                              {t('deadlines.softDeadline')}:{' '}
                              {formatDisplayDateTime(item.deadline_soft, i18n.language)}
                            </Text>
                          ) : null}
                        </Group>
                      ) : null}
                    </Box>
                  );
                })}

                <PaginationFooter
                  total={total}
                  limit={PAGE_LIMIT}
                  offset={offset}
                  onChangeOffset={setOffset}
                />
              </Stack>
            )}
          </Paper>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 8 }}>
          {!selectedAssetId ? (
            <Paper p="lg" withBorder style={{ borderColor: 'var(--mp-border)' }}>
              <Text size="sm" c="dimmed">
                {t('assets.selectPrompt')}
              </Text>
            </Paper>
          ) : detailQuery.isPending ? (
            <Paper p="lg" withBorder style={{ borderColor: 'var(--mp-border)' }}>
              <Stack gap="sm">
                <Skeleton height={36} />
                <Skeleton height={160} />
              </Stack>
            </Paper>
          ) : detailQuery.isError ? (
            <ProblemAlert error={detailQuery.error} onRetry={() => void detailQuery.refetch()} />
          ) : detail ? (
            <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
              <Stack gap="md">
                <form onSubmit={onSaveSubmit} noValidate>
                  <Stack gap="md">
                  <Group justify="space-between" align="flex-start" wrap="wrap">
                    <Group gap="xs">
                      <AssetTypeIcon assetType={detail.asset_type} size={20} />
                      <Badge variant="filled" color="conecta" className="mp-tabular">
                        {t('assets.versionBadge', {
                          major: detail.major_version,
                          minor: detail.minor_version,
                        })}
                      </Badge>
                      <Badge variant="light" color="gray">
                        {stateById.get(detail.state_id)?.name ?? `#${detail.state_id}`}
                      </Badge>
                    </Group>

                    <Group gap="xs" wrap="wrap">
                      {detail.asset_type === 'article' && onOpenInRedaccion ? (
                        <Button
                          size="xs"
                          variant="light"
                          color="conecta"
                          leftSection={<IconEdit size={14} />}
                          onClick={() => onOpenInRedaccion(detail.id)}
                        >
                          {t('redaccion.openInRedaccion')}
                        </Button>
                      ) : null}

                      <Tooltip label={t('assets.noPermDownload')} disabled={canDownload}>
                        <span>
                          <Button
                            size="xs"
                            variant="default"
                            leftSection={<IconDownload size={14} />}
                            disabled={!canDownload}
                            loading={downloadOriginalMut.isPending}
                            onClick={() => downloadOriginalMut.mutate(detail)}
                          >
                            {t('assets.downloadOriginal')}
                          </Button>
                        </span>
                      </Tooltip>

                      <Tooltip label={t('assets.noPermDelete')} disabled={canDelete}>
                        <span>
                          <Button
                            size="xs"
                            variant="light"
                            color="alerta"
                            leftSection={<IconTrash size={14} />}
                            disabled={!canDelete}
                            loading={deleteMut.isPending}
                            onClick={() => deleteMut.mutate({ path: { asset_id: detail.id } })}
                          >
                            {t('common.delete')}
                          </Button>
                        </span>
                      </Tooltip>

                      <Tooltip
                        label={
                          assetLock.lockedByOther
                            ? t('assets.lock.lockedByBanner', {
                                name: assetLock.lockedByName ?? '?',
                                since: assetLock.lockedSince
                                  ? new Date(assetLock.lockedSince).toLocaleString()
                                  : '',
                              })
                            : t('assets.noPermEdit')
                        }
                        disabled={effectiveCanEdit}
                      >
                        <span>
                          <Button
                            type="submit"
                            size="xs"
                            leftSection={<IconDeviceFloppy size={14} />}
                            disabled={!effectiveCanEdit}
                            loading={updateMut.isPending}
                          >
                            {t('common.save')}
                          </Button>
                        </span>
                      </Tooltip>
                    </Group>
                  </Group>

                  <AssetLockBar
                    key={`lock-${detail.id}`}
                    asset={detail}
                    canEdit={canEdit}
                    lockController={assetLock}
                  />

                  <AssetStateTransitionBar
                    asset={detail}
                    states={states}
                    canForward={canChangeForward}
                    canBackward={canChangeBackward}
                  />

                  <Grid gap="sm">
                    <Grid.Col span={{ base: 12, sm: 5 }}>
                      <TextInput
                        label={t('common.name')}
                        readOnly={!effectiveCanEdit}
                        {...editForm.register('name')}
                        error={editForm.formState.errors.name?.message}
                      />
                    </Grid.Col>
                    <Grid.Col span={{ base: 12, sm: 4 }}>
                      <TextInput
                        label={t('assets.slugline')}
                        readOnly={!effectiveCanEdit}
                        {...editForm.register('slugline')}
                        error={editForm.formState.errors.slugline?.message}
                      />
                    </Grid.Col>
                    <Grid.Col span={{ base: 12, sm: 3 }}>
                      <Controller
                        name="section_id"
                        control={editForm.control}
                        render={({ field }) => (
                          <Select
                            label={t('workflow.sectionScope')}
                            clearable
                            disabled={!effectiveCanEdit}
                            data={sectionOptions}
                            value={field.value ?? null}
                            onChange={(val) => field.onChange(val)}
                            error={editForm.formState.errors.section_id?.message}
                          />
                        )}
                      />
                    </Grid.Col>
                    {detail.asset_type === 'image' ? (
                      <>
                        <Grid.Col span={{ base: 12, sm: 7 }}>
                          <TextInput
                            label="Epígrafe"
                            readOnly={!effectiveCanEdit}
                            data-testid="asset-caption-input"
                            {...editForm.register('caption')}
                            error={editForm.formState.errors.caption?.message}
                          />
                        </Grid.Col>
                        <Grid.Col span={{ base: 12, sm: 5 }}>
                          <TextInput
                            label="Crédito"
                            readOnly={!effectiveCanEdit}
                            data-testid="asset-credit-input"
                            {...editForm.register('credit')}
                            error={editForm.formState.errors.credit?.message}
                          />
                        </Grid.Col>
                      </>
                    ) : null}
                  </Grid>
                  </Stack>
                </form>

                  <Text size="xs" c="dimmed" className="mp-tabular">
                    {t('assets.metricsSummary', {
                      words: detail.word_count,
                      chars: detail.char_count,
                      lines: detail.line_count,
                      paragraphs: detail.paragraph_count,
                    })}
                  </Text>

                  <AssetFitBar asset={detail} />

                  <Paper
                    p="xs"
                    withBorder
                    data-testid="asset-deadlines-strip"
                    style={{
                      borderColor: 'var(--mp-border)',
                      backgroundColor: 'var(--mp-surface-sunken)',
                    }}
                  >
                    <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                      <Group gap="xs" wrap="wrap">
                        <IconClock size={14} />
                        <Text size="xs" fw={600} c="dimmed">
                          {t('deadlines.assetSectionTitle')}
                        </Text>
                        {detail.deadline ? (
                          <Group gap={6} wrap="nowrap">
                            <Text size="xs" c="dimmed">
                              {t('deadlines.finalDeadline')}:
                            </Text>
                            <Text size="xs" fw={600} className="mp-tabular">
                              {formatDisplayDateTime(detail.deadline, i18n.language)}
                            </Text>
                            <Badge
                              size="xs"
                              variant="light"
                              color={detail.deadline_manually_changed ? 'sol' : 'gray'}
                            >
                              {detail.deadline_manually_changed
                                ? t('deadlines.manualBadge')
                                : t('deadlines.automaticBadge')}
                            </Badge>
                          </Group>
                        ) : (
                          <Text size="xs" c="dimmed">
                            {t('deadlines.noDeadline')}
                          </Text>
                        )}
                      </Group>
                      {detail.deadline_soft ? (
                        <Group gap={6} wrap="nowrap">
                          <Text size="xs" c="dimmed">
                            {t('deadlines.softDeadline')}:
                          </Text>
                          <Text size="xs" className="mp-tabular">
                            {formatDisplayDateTime(detail.deadline_soft, i18n.language)}
                          </Text>
                        </Group>
                      ) : null}
                    </Group>
                  </Paper>

                  <ProductionDeadlineAlerts assetId={detail.id} />

                  <Tabs defaultValue="content" keepMounted={false}>
                    <Tabs.List mb="sm">
                      <Tabs.Tab value="content">{t('assets.tabs.content')}</Tabs.Tab>
                      {detail.asset_type === 'image' || detail.asset_type === 'ad' ? (
                        <Tabs.Tab value="renditions">{t('assets.tabs.renditions')}</Tabs.Tab>
                      ) : null}
                      <Tabs.Tab value="metadata">{t('assets.tabs.metadata')}</Tabs.Tab>
                      <Tabs.Tab value="versions">{t('assets.tabs.versions')}</Tabs.Tab>
                      {detail.asset_type === 'dossier' ? (
                        <Tabs.Tab value="dossier">{t('assets.tabs.dossier')}</Tabs.Tab>
                      ) : null}
                      <Tabs.Tab value="issues">{t('assets.tabs.issues')}</Tabs.Tab>
                      <Tabs.Tab value="usage">Dónde se usa</Tabs.Tab>
                      <Tabs.Tab value="annotations">{t('assets.tabs.annotations')}</Tabs.Tab>
                    </Tabs.List>

                    <Tabs.Panel value="content">
                      <StructuredBlockEditor
                        assetType={detail.asset_type}
                        value={draftBlocks}
                        onChange={(next) =>
                          setBlocksDraftState({ assetKey: detailKey, value: next })
                        }
                        readOnly={!effectiveCanEdit}
                      />
                    </Tabs.Panel>

                    {detail.asset_type === 'image' || detail.asset_type === 'ad' ? (
                      <Tabs.Panel value="renditions">
                        <AssetRenditionsPanel
                          key={`renditions-${detail.id}`}
                          asset={detail}
                          canEdit={effectiveCanEdit}
                          canDownload={canDownload}
                          ensureCheckout={assetLock.checkoutNow}
                        />
                      </Tabs.Panel>
                    ) : null}

                    <Tabs.Panel value="metadata">
                      <AssetMetadataForm
                        brandId={effectiveBrandId}
                        assetType={detail.asset_type}
                        value={draftMetadata}
                        onChange={(next) =>
                          setMetadataDraftState({ assetKey: detailKey, value: next })
                        }
                        readOnly={!effectiveCanEdit}
                      />
                    </Tabs.Panel>

                    <Tabs.Panel value="versions">
                      <AssetVersionsPanel
                        key={detail.id}
                        assetId={detail.id}
                        canEdit={effectiveCanEdit}
                        ensureCheckout={assetLock.checkoutNow}
                      />
                    </Tabs.Panel>

                    {detail.asset_type === 'dossier' ? (
                      <Tabs.Panel value="dossier">
                        <DossierMembersTasksPanel
                          asset={detail}
                          brandId={effectiveBrandId}
                          canEdit={canEdit}
                        />
                      </Tabs.Panel>
                    ) : null}

                    <Tabs.Panel value="issues">
                      <Stack gap="sm">
                        <Text size="xs" c="dimmed">
                          {t('assets.dossier.primaryIssueNote', {
                            issue: detail.issue_id
                              ? (issueById.get(detail.issue_id)?.name ?? `#${detail.issue_id}`)
                              : t('accessMatrix.allScope'),
                          })}
                        </Text>

                        <Group gap="xs" align="flex-end" wrap="wrap">
                          <Select
                            aria-label={t('assets.dossier.addIssue')}
                            placeholder={t('assets.dossier.addIssue')}
                            w={220}
                            disabled={!canEdit}
                            data={issues
                              .filter((i) => i.id !== detail.issue_id)
                              .map((i) => ({ value: String(i.id), label: i.name }))}
                            value={additionalIssueId}
                            onChange={setAdditionalIssueId}
                          />
                          <Button
                            size="xs"
                            disabled={!canEdit || !additionalIssueId}
                            loading={addIssueMut.isPending}
                            onClick={() => {
                              if (!additionalIssueId) return;
                              addIssueMut.mutate({
                                path: { asset_id: detail.id },
                                body: { issue_id: Number(additionalIssueId) },
                              });
                            }}
                          >
                            {t('assets.dossier.addIssue')}
                          </Button>
                        </Group>

                        {(assignmentsQuery.data ?? []).length === 0 ? (
                          <Text size="sm" c="dimmed">
                            {t('assets.dossier.noAdditionalIssues')}
                          </Text>
                        ) : (
                          <Stack gap="xs">
                            {(assignmentsQuery.data ?? []).map((assignment) => (
                              <Group
                                key={assignment.id}
                                justify="space-between"
                                p="xs"
                                style={{
                                  border: '1px solid var(--mp-border)',
                                  borderRadius: 'var(--mantine-radius-sm)',
                                }}
                              >
                                <Text size="sm">
                                  {issueById.get(assignment.issue_id)?.name ??
                                    `#${assignment.issue_id}`}
                                </Text>
                                <ActionIcon
                                  variant="subtle"
                                  color="alerta"
                                  disabled={!canEdit}
                                  aria-label={`${t('common.delete')} ${assignment.issue_id}`}
                                  onClick={() =>
                                    removeIssueMut.mutate({
                                      path: {
                                        asset_id: detail.id,
                                        issue_id: assignment.issue_id,
                                      },
                                    })
                                  }
                                >
                                  <IconTrash size={14} />
                                </ActionIcon>
                              </Group>
                            ))}
                          </Stack>
                        )}
                      </Stack>
                    </Tabs.Panel>

                    <Tabs.Panel value="usage">
                      <AssetUsagePanel assetId={detail.id} brandId={detail.brand_id} />
                    </Tabs.Panel>

                    <Tabs.Panel value="annotations">
                      <AnnotationsPanel
                        assetId={detail.id}
                        assetParagraphCount={detail.paragraph_count}
                        brandId={detail.brand_id}
                      />
                    </Tabs.Panel>
                  </Tabs>
                </Stack>
            </Paper>
          ) : null}
        </Grid.Col>
      </Grid>

      <Drawer
        opened={createOpened}
        onClose={closeCreate}
        position="right"
        size="md"
        title={t('assets.createAssetTitle')}
      >
        <form onSubmit={onCreateSubmit} noValidate>
          <Stack gap="sm">
            <TextInput
              label={t('common.name')}
              required
              {...createForm.register('name')}
              error={createForm.formState.errors.name?.message}
            />
            <Controller
              name="asset_type"
              control={createForm.control}
              render={({ field }) => (
                <Select
                  label={t('assets.assetType')}
                  required
                  disabled={Boolean(defaultAssetType)}
                  data={typeOptions}
                  value={field.value}
                  onChange={(val) => field.onChange((val as AssetType) ?? 'article')}
                />
              )}
            />
            <TextInput
              label={t('assets.slugline')}
              {...createForm.register('slugline')}
              error={createForm.formState.errors.slugline?.message}
            />
            <Controller
              name="section_id"
              control={createForm.control}
              render={({ field }) => (
                <Select
                  label={t('workflow.sectionScope')}
                  clearable
                  data={sectionOptions}
                  value={field.value ?? null}
                  onChange={(val) => field.onChange(val)}
                />
              )}
            />

            <Group justify="flex-end" mt="md">
              <Button variant="default" onClick={closeCreate}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" loading={createMut.isPending}>
                {t('common.save')}
              </Button>
            </Group>
          </Stack>
        </form>
      </Drawer>
    </Stack>
  );
}
