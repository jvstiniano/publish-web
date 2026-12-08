import { Badge, Button, Card, Group, Loader, Stack, Text } from '@mantine/core';
import { IconAlertTriangle, IconExternalLink, IconLock, IconRefresh } from '@tabler/icons-react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { ARTICLE_FIELD_LABELS } from '@/features/maquetacion/constants';
import type { ComposeFitRead, DocumentPlacement, LockRead } from '@/shared/api/generated';
import {
  readAssetOptions,
  readCanvasLinkedAssetsOptions,
  readLockOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';

export interface MaquetacionLinksPanelProps {
  pageId: number;
  placements: DocumentPlacement[];
  fitByAssetId: Record<number, ComposeFitRead>;
  canEdit: boolean;
  updatedAssetIds?: ReadonlySet<number>;
  onUpdateLink: (placement: DocumentPlacement) => void;
  onSelectPlacement: (placementId: number) => void;
  onOpenInRedaccion?: (assetId: number) => void;
  onRefreshAssetPreview?: (assetId: number) => void;
}

/**
 * Panel Elementos / Vínculos (§4.5):
 * - Lists placed assets with resolved name, article field, version, pinned status,
 *   ΔL/overset summary, live lock status, and SSE content_changed preview refresh.
 */
export function MaquetacionLinksPanel({
  pageId,
  placements,
  fitByAssetId,
  canEdit,
  updatedAssetIds,
  onUpdateLink,
  onSelectPlacement,
  onOpenInRedaccion,
  onRefreshAssetPreview,
}: MaquetacionLinksPanelProps) {
  const linkedQuery = useQuery({
    ...readCanvasLinkedAssetsOptions({ path: { page_id: pageId } }),
    retry: false,
  });

  const linkedList = useMemo(() => linkedQuery.data ?? [], [linkedQuery.data]);

  const uniqueAssetIds = useMemo(
    () => Array.from(new Set(linkedList.map((link) => link.asset_id))),
    [linkedList],
  );

  const assetQueries = useQueries({
    queries: uniqueAssetIds.map((assetId) => ({
      ...readAssetOptions({ path: { asset_id: assetId } }),
      retry: false,
      staleTime: 60_000,
    })),
  });

  const lockQueries = useQueries({
    queries: uniqueAssetIds.map((assetId) => ({
      ...readLockOptions({ path: { asset_id: assetId } }),
      retry: false,
      staleTime: 10_000,
    })),
  });

  const assetNameById = useMemo(() => {
    const map = new Map<number, string>();
    uniqueAssetIds.forEach((assetId, idx) => {
      const name = assetQueries[idx]?.data?.name;
      if (name) {
        map.set(assetId, name);
      }
    });
    return map;
  }, [assetQueries, uniqueAssetIds]);

  const lockByAssetId = useMemo(() => {
    const map = new Map<number, LockRead>();
    uniqueAssetIds.forEach((assetId, idx) => {
      const lock = lockQueries[idx]?.data;
      if (lock) {
        map.set(assetId, lock);
      }
    });
    return map;
  }, [lockQueries, uniqueAssetIds]);

  if (linkedQuery.isLoading) {
    return <Loader size="xs" color="conecta" />;
  }

  const placementById = new Map(placements.map((p) => [p.id, p]));

  return (
    <Stack gap="xs" data-testid="mq-links-panel">
      <Text fw={600} size="sm">
        Vínculos ({linkedList.length})
      </Text>

      {linkedList.length === 0 ? (
        <Text size="xs" c="dimmed">
          No hay activos colocados en esta página.
        </Text>
      ) : (
        linkedList.map((link) => {
          const placement = placementById.get(link.placement_id);
          const cv = placement?.content_version ?? null;
          const isPinned = Boolean(cv?.pinned || placement?.pinned_major_version != null);

          const pinnedMajor = cv?.major ?? placement?.pinned_major_version ?? link.major_version;
          const pinnedMinor = cv?.minor ?? placement?.pinned_minor_version ?? link.minor_version;

          const isOutdated =
            isPinned &&
            (pinnedMajor < link.major_version ||
              (pinnedMajor === link.major_version && pinnedMinor < link.minor_version));

          const fit = fitByAssetId[link.asset_id];
          const fieldFit =
            fit?.fields?.find((f) => f.placement_ids.includes(link.placement_id)) ?? fit?.fields?.[0];
          const deltaLines = fieldFit?.delta_lines ?? null;
          const oversetLines = placement?.overset_lines ?? 0;
          const displayName =
            assetNameById.get(link.asset_id) ||
            placement?.element_name ||
            `Activo #${link.asset_id}`;
          const activeLock = lockByAssetId.get(link.asset_id);
          const hasUpdatedContent = Boolean(updatedAssetIds?.has(link.asset_id));

          return (
            <Card
              key={link.placement_id}
              withBorder
              padding="xs"
              radius="sm"
              data-testid={`mq-link-item-${link.placement_id}`}
              style={{ cursor: 'pointer' }}
              onClick={() => onSelectPlacement(link.placement_id)}
            >
              <Stack gap={6}>
                <Group justify="space-between" wrap="nowrap" gap={4}>
                  <Text size="xs" fw={600} truncate title={displayName}>
                    {displayName}
                  </Text>
                  <Badge size="xs" variant="light" color="gray">
                    {link.asset_type === 'article' ? 'Artículo' : 'Imagen'}
                  </Badge>
                </Group>

                <Group gap={6} wrap="wrap">
                  {placement?.article_field && (
                    <Badge
                      size="xs"
                      variant="outline"
                      color="conecta"
                      data-testid={`mq-link-field-${link.placement_id}`}
                    >
                      {ARTICLE_FIELD_LABELS[placement.article_field] ?? placement.article_field}
                    </Badge>
                  )}
                  <Badge size="xs" variant="outline" color="gray">
                    v{pinnedMajor}.{pinnedMinor}
                  </Badge>
                  {isPinned ? (
                    <Badge size="xs" variant="light" color={isOutdated ? 'alerta' : 'cielo'}>
                      {isOutdated
                        ? `Fijada (vigente v${link.major_version}.${link.minor_version})`
                        : 'Fijada'}
                    </Badge>
                  ) : (
                    <Badge size="xs" variant="light" color="globo">
                      Vigente
                    </Badge>
                  )}
                  {deltaLines != null ? (
                    <Badge
                      size="xs"
                      variant="light"
                      color={deltaLines > 0 ? 'alerta' : 'globo'}
                      data-testid={`mq-link-delta-${link.placement_id}`}
                    >
                      ΔL {deltaLines > 0 ? `+${deltaLines}` : deltaLines}
                    </Badge>
                  ) : oversetLines > 0 ? (
                    <Badge
                      size="xs"
                      variant="light"
                      color="alerta"
                      data-testid={`mq-link-overset-${link.placement_id}`}
                    >
                      +{oversetLines} lín. desborde
                    </Badge>
                  ) : null}
                </Group>

                {activeLock && (
                  <Badge
                    size="xs"
                    variant="light"
                    color="sol"
                    leftSection={<IconLock size={11} aria-hidden="true" />}
                    data-testid={`mq-link-lock-${link.placement_id}`}
                  >
                    Bloqueado por {activeLock.full_name || 'otro usuario'}
                  </Badge>
                )}

                {hasUpdatedContent && (
                  <Group gap={6} wrap="wrap" align="center">
                    <Badge
                      size="xs"
                      variant="filled"
                      color="cielo"
                      data-testid={`mq-link-updated-${link.placement_id}`}
                    >
                      Contenido actualizado
                    </Badge>
                    {onRefreshAssetPreview && (
                      <Button
                        size="compact-xs"
                        variant="light"
                        color="cielo"
                        leftSection={<IconRefresh size={12} />}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRefreshAssetPreview(link.asset_id);
                        }}
                        data-testid={`mq-link-refresh-preview-${link.placement_id}`}
                      >
                        Actualizar vista previa
                      </Button>
                    )}
                  </Group>
                )}

                {isOutdated && (
                  <Group gap={4} wrap="nowrap" data-testid={`mq-link-outdated-${link.placement_id}`}>
                    <IconAlertTriangle size={14} color="var(--mp-danger)" />
                    <Text size="xs" c="alerta">
                      Vínculo desactualizado
                    </Text>
                  </Group>
                )}

                <Group gap={4}>
                  {isOutdated && placement && canEdit && (
                    <Button
                      size="compact-xs"
                      variant="light"
                      color="alerta"
                      leftSection={<IconRefresh size={12} />}
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateLink(placement);
                      }}
                      data-testid={`mq-update-link-${link.placement_id}`}
                    >
                      Actualizar vínculo
                    </Button>
                  )}
                  {link.asset_type === 'article' && onOpenInRedaccion && (
                    <Button
                      size="compact-xs"
                      variant="subtle"
                      leftSection={<IconExternalLink size={12} />}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenInRedaccion(link.asset_id);
                      }}
                      data-testid={`mq-link-open-redaccion-${link.placement_id}`}
                    >
                      Redacción
                    </Button>
                  )}
                </Group>
              </Stack>
            </Card>
          );
        })
      )}
    </Stack>
  );
}
