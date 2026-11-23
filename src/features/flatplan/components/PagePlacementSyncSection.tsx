import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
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
import {
  IconDownload,
  IconInfoCircle,
  IconLock,
  IconPlus,
  IconRefresh,
  IconTrash,
  IconUpload,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type Dispatch, type SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createDraftFrameFromPlacement,
  createEmptyDraftFrame,
  serializeDraftFrames,
  type DraftConnectorFrame,
  type SyncPlacementType,
} from '@/features/flatplan/utils/placementSync';
import type { PageRead, PlacementSync } from '@/shared/api/generated';
import {
  listPlacementsOptions,
  putGeometryMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { normalizeProblem } from '@/shared/api/problem';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { usePermissions } from '@/shared/permissions/usePermissions';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

interface PagePlacementSyncSectionProps {
  issueId: number;
  brandId: number | null;
  page: PageRead;
  frames?: Array<DraftConnectorFrame>;
  onFramesChange?: Dispatch<SetStateAction<Array<DraftConnectorFrame>>>;
}

/**
 * F24 atomic batch placement synchronization (`PUT /issue-pages/{page_id}/layout/placements`):
 * upserts 1..200 frames by stable `element_guid` without check-out, preserves omitted frames,
 * and allows safe idempotent retry on network failure.
 */
export function PagePlacementSyncSection({
  issueId,
  brandId,
  page,
  frames: controlledFrames,
  onFramesChange,
}: PagePlacementSyncSectionProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [internalFrames, setInternalFrames] = useState<Array<DraftConnectorFrame>>([]);
  const frames = controlledFrames ?? internalFrames;
  const setFrames = onFramesChange ?? setInternalFrames;

  const [validationError, setValidationError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<unknown>(null);
  const [lastFailedPayload, setLastFailedPayload] = useState<PlacementSync | null>(null);
  const [isLoadingCurrent, setIsLoadingCurrent] = useState(false);

  const permissions = usePermissions({
    brandId,
    issueId,
    sectionId: page.section_id,
    stateId: page.state_id,
  });
  const canRead = permissions.has('read');
  const canEditGeometry = permissions.has('edit_geometry');

  const placementsQuery = useQuery({
    ...listPlacementsOptions({ path: { page_id: page.id } }),
    enabled: canRead,
    retry: false,
  });

  const syncMut = useMutation({
    ...putGeometryMutation(),
    onSuccess: async (synced) => {
      setSyncError(null);
      setValidationError(null);
      setLastFailedPayload(null);
      await Promise.all([
        invalidateQueryById(queryClient, 'listPlacements'),
        invalidateQueryById(queryClient, 'readAssetFit'),
        invalidateQueryById(queryClient, 'readAsset'),
        invalidateQueryById(queryClient, 'listAssets'),
        invalidateQueryById(queryClient, 'readPage'),
      ]);
      notifications.show({
        color: 'globo',
        message: t('layoutConnector.sync.success', { count: synced.length }),
      });
    },
    onError: (err, variables) => {
      setSyncError(err);
      setLastFailedPayload(variables.body);
    },
  });

  const handleLoadCurrent = async () => {
    setValidationError(null);
    setSyncError(null);
    setIsLoadingCurrent(true);
    try {
      const result = await placementsQuery.refetch();
      const existing = result.data ?? placementsQuery.data ?? [];
      setFrames(existing.map(createDraftFrameFromPlacement));
    } finally {
      setIsLoadingCurrent(false);
    }
  };

  const handleAddFrame = () => {
    setValidationError(null);
    setFrames((prev) => [...prev, createEmptyDraftFrame(prev.length)]);
  };

  const updateRow = (draftKey: string, patch: Partial<DraftConnectorFrame>) => {
    setValidationError(null);
    setFrames((prev) => prev.map((row) => (row.draftKey === draftKey ? { ...row, ...patch } : row)));
  };

  const removeRow = (draftKey: string) => {
    setValidationError(null);
    setFrames((prev) => prev.filter((row) => row.draftKey !== draftKey));
  };

  const handleSubmit = () => {
    if (!canEditGeometry) return;
    setSyncError(null);
    const { payload, validationError: err } = serializeDraftFrames(frames, t);
    if (!payload || err) {
      setValidationError(err);
      return;
    }
    setValidationError(null);
    setLastFailedPayload(payload);
    syncMut.mutate({
      path: { page_id: page.id },
      body: payload,
    });
  };

  const handleRetry = () => {
    if (!canEditGeometry || !lastFailedPayload) return;
    setSyncError(null);
    syncMut.mutate({
      path: { page_id: page.id },
      body: lastFailedPayload,
    });
  };

  if (permissions.isLoading) {
    return (
      <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Stack gap="xs">
          <Skeleton height={20} width="50%" />
          <Skeleton height={90} />
        </Stack>
      </Paper>
    );
  }

  const normalizedSyncError = syncError ? normalizeProblem(syncError) : null;

  return (
    <Paper
      p="sm"
      withBorder
      style={{ borderColor: 'var(--mp-border)' }}
      data-testid="f24-placement-sync-section"
    >
      <Stack gap="sm">
        <Group justify="space-between" align="center" wrap="wrap">
          <Group gap="xs">
            <Text fw={600} size="sm">
              {t('layoutConnector.sync.title')}
            </Text>
            <Badge size="xs" variant="light" className="mp-tabular">
              {frames.length}/200
            </Badge>
          </Group>

          {!canEditGeometry ? (
            <Badge size="xs" color="sol" variant="light" leftSection={<IconLock size={12} />}>
              {t('layoutConnector.sync.noEditPermission')}
            </Badge>
          ) : null}
        </Group>

        <Alert color="cielo" variant="light" icon={<IconInfoCircle size={16} />} role="note">
          <Text size="xs">{t('layoutConnector.sync.atomicNotice')}</Text>
        </Alert>

        <Group gap="xs" wrap="wrap">
          <Button
            size="xs"
            variant="default"
            leftSection={<IconDownload size={14} />}
            loading={isLoadingCurrent}
            disabled={!canRead}
            onClick={() => void handleLoadCurrent()}
          >
            {t('layoutConnector.sync.loadCurrent')}
          </Button>
          <Button
            size="xs"
            variant="light"
            leftSection={<IconPlus size={14} />}
            disabled={!canEditGeometry || frames.length >= 200}
            onClick={handleAddFrame}
          >
            {t('layoutConnector.sync.addFrame')}
          </Button>
        </Group>

        {validationError ? (
          <Alert color="alerta" variant="light" role="alert">
            <Text size="xs">{validationError}</Text>
          </Alert>
        ) : null}

        {syncError ? (
          <Stack gap="xs">
            <ProblemAlert error={syncError} />
            {normalizedSyncError?.status === 409 ? (
              <Text size="xs" c="dimmed">
                {t('layoutConnector.sync.conflictHint')}
              </Text>
            ) : null}
            {lastFailedPayload ? (
              <Group>
                <Button
                  size="xs"
                  variant="light"
                  color="sol"
                  leftSection={<IconRefresh size={14} />}
                  loading={syncMut.isPending}
                  disabled={!canEditGeometry}
                  onClick={handleRetry}
                >
                  {t('layoutConnector.sync.retry')}
                </Button>
              </Group>
            ) : null}
          </Stack>
        ) : null}

        {frames.length === 0 ? (
          <Text size="xs" c="dimmed">
            {t('layoutConnector.sync.emptyBatch')}
          </Text>
        ) : (
          <Stack gap="xs">
            {frames.map((row, idx) => (
              <Paper
                key={row.draftKey}
                p="xs"
                withBorder
                data-testid={`sync-frame-row-${idx}`}
                style={{ borderColor: 'var(--mp-border)' }}
              >
                <Stack gap="xs">
                  <Group justify="space-between" align="center">
                    <Text size="xs" fw={600} className="mp-tabular">
                      #{idx + 1} · {row.element_guid || '—'}
                    </Text>
                    <Tooltip label={t('layoutConnector.sync.removeDraft')}>
                      <ActionIcon
                        size="sm"
                        variant="subtle"
                        color="alerta"
                        aria-label={`${t('layoutConnector.sync.removeDraft')} ${idx + 1}`}
                        disabled={!canEditGeometry}
                        onClick={() => removeRow(row.draftKey)}
                      >
                        <IconTrash size={14} />
                      </ActionIcon>
                    </Tooltip>
                  </Group>

                  <Grid gap="xs">
                    <Grid.Col span={{ base: 12, sm: 4 }}>
                      <TextInput
                        size="xs"
                        label={`${t('layoutConnector.sync.elementGuid')} #${idx + 1}`}
                        required
                        disabled={!canEditGeometry}
                        value={row.element_guid}
                        onChange={(e) =>
                          updateRow(row.draftKey, { element_guid: e.currentTarget.value })
                        }
                      />
                    </Grid.Col>
                    <Grid.Col span={{ base: 12, sm: 4 }}>
                      <Select
                        size="xs"
                        label={`${t('layoutConnector.sync.placementType')} #${idx + 1}`}
                        disabled={!canEditGeometry}
                        value={row.placement_type}
                        onChange={(val) => {
                          const nextType: SyncPlacementType =
                            val === 'image_frame' || val === 'ad_slot' || val === 'graphic_rule'
                              ? val
                              : 'article_frame';
                          updateRow(row.draftKey, {
                            placement_type: nextType,
                            placed_asset_id:
                              nextType === 'article_frame' || nextType === 'image_frame'
                                ? row.placed_asset_id
                                : null,
                            ad_booking_id: nextType === 'ad_slot' ? row.ad_booking_id : null,
                          });
                        }}
                        data={[
                          { value: 'article_frame', label: t('placements.types.article_frame') },
                          { value: 'image_frame', label: t('placements.types.image_frame') },
                          { value: 'ad_slot', label: t('placements.types.ad_slot') },
                          { value: 'graphic_rule', label: t('placements.types.graphic_rule') },
                        ]}
                      />
                    </Grid.Col>
                    <Grid.Col span={{ base: 12, sm: 4 }}>
                      {row.placement_type === 'article_frame' ||
                      row.placement_type === 'image_frame' ? (
                        <NumberInput
                          size="xs"
                          label={`${t('layoutConnector.sync.placedAssetId')} #${idx + 1}`}
                          min={1}
                          required
                          disabled={!canEditGeometry}
                          value={row.placed_asset_id ?? ''}
                          onChange={(val) =>
                            updateRow(row.draftKey, {
                              placed_asset_id: val === '' ? null : Number(val),
                            })
                          }
                        />
                      ) : row.placement_type === 'ad_slot' ? (
                        <NumberInput
                          size="xs"
                          label={`${t('layoutConnector.sync.adBookingId')} #${idx + 1}`}
                          min={1}
                          required
                          disabled={!canEditGeometry}
                          value={row.ad_booking_id ?? ''}
                          onChange={(val) =>
                            updateRow(row.draftKey, {
                              ad_booking_id: val === '' ? null : Number(val),
                            })
                          }
                        />
                      ) : (
                        <TextInput
                          size="xs"
                          label={`${t('layoutConnector.sync.elementName')} #${idx + 1}`}
                          disabled={!canEditGeometry}
                          value={row.element_name}
                          onChange={(e) =>
                            updateRow(row.draftKey, { element_name: e.currentTarget.value })
                          }
                        />
                      )}
                    </Grid.Col>
                  </Grid>

                  <Grid gap="xs">
                    <Grid.Col span={3}>
                      <NumberInput
                        size="xs"
                        label={`${t('layoutConnector.sync.posLeft')} #${idx + 1}`}
                        min={0}
                        disabled={!canEditGeometry}
                        value={row.pos_left}
                        onChange={(val) =>
                          updateRow(row.draftKey, { pos_left: val === '' ? 0 : Number(val) })
                        }
                      />
                    </Grid.Col>
                    <Grid.Col span={3}>
                      <NumberInput
                        size="xs"
                        label={`${t('layoutConnector.sync.posTop')} #${idx + 1}`}
                        min={0}
                        disabled={!canEditGeometry}
                        value={row.pos_top}
                        onChange={(val) =>
                          updateRow(row.draftKey, { pos_top: val === '' ? 0 : Number(val) })
                        }
                      />
                    </Grid.Col>
                    <Grid.Col span={3}>
                      <NumberInput
                        size="xs"
                        label={`${t('layoutConnector.sync.width')} #${idx + 1}`}
                        min={1}
                        disabled={!canEditGeometry}
                        value={row.width}
                        onChange={(val) =>
                          updateRow(row.draftKey, { width: val === '' ? 0 : Number(val) })
                        }
                      />
                    </Grid.Col>
                    <Grid.Col span={3}>
                      <NumberInput
                        size="xs"
                        label={`${t('layoutConnector.sync.height')} #${idx + 1}`}
                        min={1}
                        disabled={!canEditGeometry}
                        value={row.height}
                        onChange={(val) =>
                          updateRow(row.draftKey, { height: val === '' ? 0 : Number(val) })
                        }
                      />
                    </Grid.Col>
                  </Grid>

                  <Grid gap="xs">
                    <Grid.Col span={4}>
                      <NumberInput
                        size="xs"
                        label={`${t('layoutConnector.sync.columnsCount')} #${idx + 1}`}
                        min={1}
                        disabled={!canEditGeometry}
                        value={row.columns_count}
                        onChange={(val) =>
                          updateRow(row.draftKey, {
                            columns_count: val === '' ? 1 : Number(val),
                          })
                        }
                      />
                    </Grid.Col>
                    <Grid.Col span={4}>
                      <NumberInput
                        size="xs"
                        label={`${t('layoutConnector.sync.frameOrder')} #${idx + 1}`}
                        min={0}
                        disabled={!canEditGeometry}
                        value={row.frame_order}
                        onChange={(val) =>
                          updateRow(row.draftKey, { frame_order: val === '' ? 0 : Number(val) })
                        }
                      />
                    </Grid.Col>
                    <Grid.Col span={4}>
                      <NumberInput
                        size="xs"
                        label={`${t('layoutConnector.sync.charCapacity')} #${idx + 1}`}
                        min={0}
                        disabled={!canEditGeometry}
                        value={row.char_capacity ?? ''}
                        onChange={(val) =>
                          updateRow(row.draftKey, {
                            char_capacity: val === '' ? null : Number(val),
                          })
                        }
                      />
                    </Grid.Col>
                  </Grid>
                </Stack>
              </Paper>
            ))}
          </Stack>
        )}

        <Box>
          <Button
            size="xs"
            leftSection={<IconUpload size={14} />}
            loading={syncMut.isPending}
            disabled={!canEditGeometry || frames.length === 0}
            onClick={handleSubmit}
          >
            {t('layoutConnector.sync.submit', { count: frames.length })}
          </Button>
        </Box>
      </Stack>
    </Paper>
  );
}
