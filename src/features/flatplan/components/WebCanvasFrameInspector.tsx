import {
  Alert,
  Button,
  Grid,
  Group,
  NumberInput,
  Paper,
  Stack,
  Text,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconDeviceFloppy, IconLock } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { PlacementRead } from '@/shared/api/generated';
import { updateCanvasPlacementMutation } from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

interface WebCanvasFrameInspectorProps {
  pageId: number;
  revision: string;
  reservationId: string | null;
  canEditCanvas: boolean;
  placement: PlacementRead | null;
  changeStateCode: string | null;
}

function FrameInspectorForm({
  pageId,
  revision,
  reservationId,
  canEditCanvas,
  placement,
  changeStateCode,
}: Omit<WebCanvasFrameInspectorProps, 'placement'> & { placement: PlacementRead }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const [posLeft, setPosLeft] = useState<number>(placement.pos_left);
  const [posTop, setPosTop] = useState<number>(placement.pos_top);
  const [width, setWidth] = useState<number>(placement.width);
  const [height, setHeight] = useState<number>(placement.height);
  const [columnsCount, setColumnsCount] = useState<number>(placement.columns_count);
  const [frameOrder, setFrameOrder] = useState<number>(placement.frame_order);
  const [contentDx, setContentDx] = useState<number>(placement.content_dx);
  const [contentDy, setContentDy] = useState<number>(placement.content_dy);
  const [scaleX, setScaleX] = useState<number>(placement.scale_x);
  const [scaleY, setScaleY] = useState<number>(placement.scale_y);
  const [charCapacity, setCharCapacity] = useState<number | ''>(
    placement.char_capacity ?? '',
  );
  const [updateError, setUpdateError] = useState<unknown>(null);

  const isAdSlot = placement.placement_type === 'ad_slot';
  const isEditorialFrame =
    placement.placement_type === 'article_frame' || placement.placement_type === 'image_frame';
  const isInChangeState = Boolean(changeStateCode);
  const isReadOnly = !canEditCanvas || !isEditorialFrame || isInChangeState;

  const updateMut = useMutation({
    ...updateCanvasPlacementMutation(),
    onSuccess: async () => {
      setUpdateError(null);
      await Promise.all([
        invalidateQueryById(queryClient, 'listPlacements'),
        invalidateQueryById(queryClient, 'readCanvasLinkedAssets'),
      ]);
      notifications.show({ color: 'globo', message: t('webCanvas.inspector.frameSavedToast') });
    },
    onError: (err) => {
      setUpdateError(err);
    },
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (isReadOnly || !reservationId) return;
    setUpdateError(null);
    updateMut.mutate({
      path: { page_id: pageId, placement_id: placement.id },
      body: {
        revision,
        reservation_id: reservationId,
        updated_at: placement.updated_at,
        pos_left: posLeft,
        pos_top: posTop,
        width,
        height,
        columns_count: columnsCount,
        frame_order: frameOrder,
        content_dx: contentDx,
        content_dy: contentDy,
        scale_x: scaleX,
        scale_y: scaleY,
        char_capacity:
          placement.placement_type === 'article_frame'
            ? charCapacity === ''
              ? null
              : Number(charCapacity)
            : undefined,
      },
    });
  };

  return (
    <form onSubmit={handleSubmit} noValidate data-testid="web-canvas-frame-inspector">
      <Stack gap="xs">
        <Text size="sm" fw={600}>
          {t('webCanvas.inspector.title', { id: placement.id })}
        </Text>

        {isAdSlot ? (
          <Alert
            color="sol"
            variant="light"
            icon={<IconLock size={16} />}
            data-testid="inspector-ad-readonly"
          >
            {t('webCanvas.inspector.adReadOnlyAlert')}
          </Alert>
        ) : null}

        {isInChangeState && changeStateCode ? (
          <Alert
            color="sol"
            variant="light"
            icon={<IconLock size={16} />}
            data-testid="inspector-change-readonly"
          >
            {t('webCanvas.inspector.assetChangeReadOnlyAlert', { code: changeStateCode })}
          </Alert>
        ) : null}

        {updateError ? <ProblemAlert error={updateError} /> : null}

        <Grid gap="xs">
          <Grid.Col span={3}>
            <NumberInput
              size="xs"
              label={t('placements.editPosLeftMm')}
              min={0}
              disabled={isReadOnly}
              value={posLeft}
              onChange={(val) => setPosLeft(val === '' ? 0 : Number(val))}
            />
          </Grid.Col>
          <Grid.Col span={3}>
            <NumberInput
              size="xs"
              label={t('placements.editPosTopMm')}
              min={0}
              disabled={isReadOnly}
              value={posTop}
              onChange={(val) => setPosTop(val === '' ? 0 : Number(val))}
            />
          </Grid.Col>
          <Grid.Col span={3}>
            <NumberInput
              size="xs"
              label={t('placements.editWidthMm')}
              min={1}
              disabled={isReadOnly}
              value={width}
              onChange={(val) => setWidth(val === '' ? 1 : Number(val))}
            />
          </Grid.Col>
          <Grid.Col span={3}>
            <NumberInput
              size="xs"
              label={t('placements.editHeightMm')}
              min={1}
              disabled={isReadOnly}
              value={height}
              onChange={(val) => setHeight(val === '' ? 1 : Number(val))}
            />
          </Grid.Col>
          <Grid.Col span={4}>
            <NumberInput
              size="xs"
              label={t('placements.columnsCount')}
              min={1}
              disabled={isReadOnly}
              value={columnsCount}
              onChange={(val) => setColumnsCount(val === '' ? 1 : Number(val))}
            />
          </Grid.Col>
          <Grid.Col span={4}>
            <NumberInput
              size="xs"
              label={t('placements.frameOrder')}
              min={0}
              disabled={isReadOnly}
              value={frameOrder}
              onChange={(val) => setFrameOrder(val === '' ? 0 : Number(val))}
            />
          </Grid.Col>
          {placement.placement_type === 'article_frame' ? (
            <Grid.Col span={4}>
              <NumberInput
                size="xs"
                label={t('placements.charCapacity')}
                min={0}
                disabled={isReadOnly}
                value={charCapacity}
                onChange={(val) => setCharCapacity(val === '' ? '' : Number(val))}
              />
            </Grid.Col>
          ) : null}
          <Grid.Col span={3}>
            <NumberInput
              size="xs"
              label={t('webCanvas.inspector.contentDx')}
              disabled={isReadOnly}
              value={contentDx}
              onChange={(val) => setContentDx(val === '' ? 0 : Number(val))}
            />
          </Grid.Col>
          <Grid.Col span={3}>
            <NumberInput
              size="xs"
              label={t('webCanvas.inspector.contentDy')}
              disabled={isReadOnly}
              value={contentDy}
              onChange={(val) => setContentDy(val === '' ? 0 : Number(val))}
            />
          </Grid.Col>
          <Grid.Col span={3}>
            <NumberInput
              size="xs"
              label={t('webCanvas.inspector.scaleX')}
              step={0.1}
              disabled={isReadOnly}
              value={scaleX}
              onChange={(val) => setScaleX(val === '' ? 1 : Number(val))}
            />
          </Grid.Col>
          <Grid.Col span={3}>
            <NumberInput
              size="xs"
              label={t('webCanvas.inspector.scaleY')}
              step={0.1}
              disabled={isReadOnly}
              value={scaleY}
              onChange={(val) => setScaleY(val === '' ? 1 : Number(val))}
            />
          </Grid.Col>
        </Grid>

        <Group justify="flex-end">
          <Button
            type="submit"
            size="xs"
            leftSection={<IconDeviceFloppy size={14} />}
            loading={updateMut.isPending}
            disabled={isReadOnly}
          >
            {t('webCanvas.inspector.saveFrame')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

/**
 * F25 web canvas frame inspector (`PATCH /issue-pages/{page_id}/layout/canvas/placements/{placement_id}`):
 * enforces read-only protection for `ad_slot` frames, `IM_Cambio`/`IF_Cambio` assets, and unreserved sessions.
 */
export function WebCanvasFrameInspector(props: WebCanvasFrameInspectorProps) {
  const { t } = useTranslation();

  return (
    <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
      {!props.placement ? (
        <Text size="xs" c="dimmed">
          {t('webCanvas.inspector.selectHint')}
        </Text>
      ) : (
        <FrameInspectorForm
          key={`${props.placement.id}-${props.placement.updated_at}`}
          pageId={props.pageId}
          revision={props.revision}
          reservationId={props.reservationId}
          canEditCanvas={props.canEditCanvas}
          placement={props.placement}
          changeStateCode={props.changeStateCode}
        />
      )}
    </Paper>
  );
}
