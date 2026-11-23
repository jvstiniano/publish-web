import {
  Alert,
  Badge,
  Button,
  Grid,
  Group,
  NumberInput,
  Paper,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconAlertTriangle, IconLock, IconPlus, IconRefresh } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { isReadOnlyChangeStateCode } from '@/features/flatplan/utils/webCanvas';
import type {
  CanvasAdRead,
  LinkedAssetRead,
  StateRead,
} from '@/shared/api/generated';
import { placeCanvasAssetMutation } from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

interface WebCanvasContentSidebarProps {
  pageId: number;
  revision: string;
  reservationId: string | null;
  canEditCanvas: boolean;
  linkedAssets: ReadonlyArray<LinkedAssetRead>;
  ads: ReadonlyArray<CanvasAdRead>;
  linkedAssetStateByAssetId: ReadonlyMap<number, StateRead | null>;
  selectedPlacementId: number | null;
  onSelectPlacement: (placementId: number) => void;
}

function generateDefaultElementGuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `web-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `web-${Date.now().toString(36)}`;
}

/**
 * F25 web canvas sidebar:
 * renders ordered linked assets with character-fit overflow and `IM_Cambio`/`IF_Cambio` read-only markers,
 * provides the `POST /canvas/placements` form for placing articles/images,
 * and lists approved read-only ads (`GET /canvas/ads`).
 */
export function WebCanvasContentSidebar({
  pageId,
  revision,
  reservationId,
  canEditCanvas,
  linkedAssets,
  ads,
  linkedAssetStateByAssetId,
  selectedPlacementId,
  onSelectPlacement,
}: WebCanvasContentSidebarProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const [assetId, setAssetId] = useState<number | ''>('');
  const [elementGuid, setElementGuid] = useState<string>(() => generateDefaultElementGuid());
  const [posLeft, setPosLeft] = useState<number>(10);
  const [posTop, setPosTop] = useState<number>(20);
  const [width, setWidth] = useState<number>(100);
  const [height, setHeight] = useState<number>(70);
  const [frameOrder, setFrameOrder] = useState<number>(0);
  const [columnsCount, setColumnsCount] = useState<number>(1);
  const [charCapacity, setCharCapacity] = useState<number | ''>('');
  const [placeError, setPlaceError] = useState<unknown>(null);

  const placeMut = useMutation({
    ...placeCanvasAssetMutation(),
    onSuccess: async (created) => {
      setPlaceError(null);
      setElementGuid(generateDefaultElementGuid());
      const invalidations: Array<Promise<void>> = [
        invalidateQueryById(queryClient, 'listPlacements'),
        invalidateQueryById(queryClient, 'readCanvasLinkedAssets'),
      ];
      if (created.placement_type === 'image_frame') {
        invalidations.push(
          invalidateQueryById(queryClient, 'readAsset'),
          invalidateQueryById(queryClient, 'listAssets'),
        );
      }
      await Promise.all(invalidations);
      onSelectPlacement(created.id);
      notifications.show({ color: 'globo', message: t('webCanvas.content.placedToast') });
    },
    onError: (err) => {
      setPlaceError(err);
    },
  });

  const handlePlaceSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!canEditCanvas || !reservationId || assetId === '' || Number(assetId) <= 0) {
      return;
    }
    const trimmedGuid = elementGuid.trim();
    if (!trimmedGuid) return;
    setPlaceError(null);
    placeMut.mutate({
      path: { page_id: pageId },
      body: {
        revision,
        reservation_id: reservationId,
        asset_id: Number(assetId),
        element_guid: trimmedGuid,
        pos_left: posLeft,
        pos_top: posTop,
        width,
        height,
        frame_order: frameOrder,
        columns_count: columnsCount,
        char_capacity: charCapacity === '' ? null : Number(charCapacity),
      },
    });
  };

  return (
    <Stack gap="md">
      {/* Linked assets */}
      <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Stack gap="xs">
          <Text size="sm" fw={600}>
            {t('webCanvas.content.linkedTitle')}
          </Text>

          {linkedAssets.length === 0 ? (
            <Text size="xs" c="dimmed">
              {t('webCanvas.content.linkedEmpty')}
            </Text>
          ) : (
            <Stack gap="xs">
              {linkedAssets.map((item) => {
                const state = linkedAssetStateByAssetId.get(item.asset_id) ?? null;
                const changeCode =
                  state?.code && isReadOnlyChangeStateCode(state.code) ? state.code : null;
                const hasOverset = Boolean(item.fit && item.fit.overset_chars > 0);
                const isSelected = selectedPlacementId === item.placement_id;

                return (
                  <Paper
                    key={item.placement_id}
                    p="xs"
                    withBorder
                    data-testid={`linked-asset-row-${item.placement_id}`}
                    onClick={() => onSelectPlacement(item.placement_id)}
                    style={{
                      cursor: 'pointer',
                      borderColor: isSelected ? 'var(--mp-primary)' : 'var(--mp-border)',
                      backgroundColor: isSelected
                        ? 'var(--mantine-color-conecta-light)'
                        : undefined,
                    }}
                  >
                    <Stack gap={4}>
                      <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                        <Group gap="xs">
                          <Badge size="xs" variant="light">
                            {item.asset_type}
                          </Badge>
                          <Text size="xs" fw={600}>
                            #{item.asset_id}
                          </Text>
                          <Text size="xs" c="dimmed" className="mp-mono">
                            {t('webCanvas.content.versionLabel', {
                              major: item.major_version,
                              minor: item.minor_version,
                            })}
                          </Text>
                        </Group>
                        {changeCode ? (
                          <Badge
                            size="xs"
                            color="sol"
                            variant="light"
                            leftSection={<IconLock size={11} />}
                            data-testid={`linked-asset-readonly-${item.asset_id}`}
                          >
                            {t('webCanvas.surface.readOnlyChangeBadge', { code: changeCode })}
                          </Badge>
                        ) : null}
                      </Group>

                      {item.fit ? (
                        <Group gap="xs" align="center">
                          <Text
                            size="xs"
                            c={hasOverset ? 'alerta' : 'dimmed'}
                            fw={hasOverset ? 600 : 400}
                            className="mp-tabular"
                          >
                            {t('webCanvas.content.fitInfo', {
                              cap: item.fit.char_capacity ?? '—',
                              overset: item.fit.overset_chars,
                            })}
                          </Text>
                          {hasOverset ? (
                            <Badge
                              size="xs"
                              color="alerta"
                              variant="light"
                              leftSection={<IconAlertTriangle size={11} />}
                            >
                              {t('webCanvas.surface.oversetBadge', {
                                chars: item.fit.overset_chars,
                              })}
                            </Badge>
                          ) : null}
                        </Group>
                      ) : null}

                      {changeCode ? (
                        <Alert color="sol" variant="light" p={6}>
                          <Text size="xs">
                            {t('webCanvas.content.readOnlyChangeNotice', { code: changeCode })}
                          </Text>
                        </Alert>
                      ) : null}
                    </Stack>
                  </Paper>
                );
              })}
            </Stack>
          )}
        </Stack>
      </Paper>

      {/* Place article or image */}
      <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <form onSubmit={handlePlaceSubmit} noValidate>
          <Stack gap="xs">
            <Text size="sm" fw={600}>
              {t('webCanvas.content.placeTitle')}
            </Text>

            {placeError ? <ProblemAlert error={placeError} /> : null}

            <Grid gap="xs">
              <Grid.Col span={6}>
                <NumberInput
                  size="xs"
                  label={t('webCanvas.content.placeAssetId')}
                  min={1}
                  disabled={!canEditCanvas}
                  value={assetId}
                  onChange={(val) => setAssetId(val === '' ? '' : Number(val))}
                />
              </Grid.Col>
              <Grid.Col span={6}>
                <TextInput
                  size="xs"
                  label={t('webCanvas.content.placeGuid')}
                  disabled={!canEditCanvas}
                  classNames={{ input: 'mp-mono' }}
                  value={elementGuid}
                  onChange={(e) => setElementGuid(e.currentTarget.value)}
                  rightSection={
                    <Button
                      size="compact-xs"
                      variant="subtle"
                      aria-label={t('webCanvas.content.generateGuid')}
                      disabled={!canEditCanvas}
                      onClick={() => setElementGuid(generateDefaultElementGuid())}
                    >
                      <IconRefresh size={12} />
                    </Button>
                  }
                />
              </Grid.Col>
              <Grid.Col span={3}>
                <NumberInput
                  size="xs"
                  label={t('webCanvas.content.placeLeft')}
                  min={0}
                  disabled={!canEditCanvas}
                  value={posLeft}
                  onChange={(val) => setPosLeft(val === '' ? 0 : Number(val))}
                />
              </Grid.Col>
              <Grid.Col span={3}>
                <NumberInput
                  size="xs"
                  label={t('webCanvas.content.placeTop')}
                  min={0}
                  disabled={!canEditCanvas}
                  value={posTop}
                  onChange={(val) => setPosTop(val === '' ? 0 : Number(val))}
                />
              </Grid.Col>
              <Grid.Col span={3}>
                <NumberInput
                  size="xs"
                  label={t('webCanvas.content.placeWidth')}
                  min={1}
                  disabled={!canEditCanvas}
                  value={width}
                  onChange={(val) => setWidth(val === '' ? 1 : Number(val))}
                />
              </Grid.Col>
              <Grid.Col span={3}>
                <NumberInput
                  size="xs"
                  label={t('webCanvas.content.placeHeight')}
                  min={1}
                  disabled={!canEditCanvas}
                  value={height}
                  onChange={(val) => setHeight(val === '' ? 1 : Number(val))}
                />
              </Grid.Col>
              <Grid.Col span={4}>
                <NumberInput
                  size="xs"
                  label={t('webCanvas.content.placeOrder')}
                  min={0}
                  disabled={!canEditCanvas}
                  value={frameOrder}
                  onChange={(val) => setFrameOrder(val === '' ? 0 : Number(val))}
                />
              </Grid.Col>
              <Grid.Col span={4}>
                <NumberInput
                  size="xs"
                  label={t('webCanvas.content.placeColumns')}
                  min={1}
                  disabled={!canEditCanvas}
                  value={columnsCount}
                  onChange={(val) => setColumnsCount(val === '' ? 1 : Number(val))}
                />
              </Grid.Col>
              <Grid.Col span={4}>
                <NumberInput
                  size="xs"
                  label={t('webCanvas.content.placeCharCapacity')}
                  min={0}
                  disabled={!canEditCanvas}
                  value={charCapacity}
                  onChange={(val) => setCharCapacity(val === '' ? '' : Number(val))}
                />
              </Grid.Col>
            </Grid>

            <Group justify="flex-end">
              <Button
                type="submit"
                size="xs"
                leftSection={<IconPlus size={14} />}
                loading={placeMut.isPending}
                disabled={!canEditCanvas || assetId === '' || Number(assetId) <= 0}
              >
                {t('webCanvas.content.placeSubmit')}
              </Button>
            </Group>
          </Stack>
        </form>
      </Paper>

      {/* Approved ads (read-only) */}
      <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Stack gap="xs">
          <Text size="sm" fw={600}>
            {t('webCanvas.content.adsTitle')}
          </Text>

          {ads.length === 0 ? (
            <Text size="xs" c="dimmed">
              {t('webCanvas.content.adsEmpty')}
            </Text>
          ) : (
            <Stack gap="xs">
              {ads.map((ad) => (
                <Paper
                  key={ad.booking_id}
                  p="xs"
                  withBorder
                  data-testid={`canvas-ad-row-${ad.booking_id}`}
                  style={{
                    borderColor: 'var(--mp-border)',
                    backgroundColor: 'var(--mp-surface-sunken)',
                  }}
                >
                  <Stack gap={2}>
                    <Group justify="space-between" align="center">
                      <Badge size="xs" color="sol" variant="light" leftSection={<IconLock size={11} />}>
                        {t('webCanvas.surface.adBadge', { id: ad.booking_id })}
                      </Badge>
                      <Text size="xs" c="dimmed" className="mp-mono">
                        #{ad.artwork_asset_id} ·{' '}
                        {t('webCanvas.content.versionLabel', {
                          major: ad.major_version,
                          minor: ad.minor_version,
                        })}
                      </Text>
                    </Group>
                    <Text size="xs" c="dimmed" className="mp-tabular">
                      {t('webCanvas.content.adCoords', {
                        left: ad.pos_left,
                        top: ad.pos_top,
                        width: ad.width,
                        height: ad.height,
                      })}
                    </Text>
                  </Stack>
                </Paper>
              ))}
            </Stack>
          )}
        </Stack>
      </Paper>
    </Stack>
  );
}
