import { Badge, Button, Card, Group, Loader, Stack, Text } from '@mantine/core';
import { IconAlertTriangle, IconExternalLink, IconRefresh } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import type { ComposeFitRead, DocumentPlacement } from '@/shared/api/generated';
import { readCanvasLinkedAssetsOptions } from '@/shared/api/generated/@tanstack/react-query.gen';

export interface MaquetacionLinksPanelProps {
  pageId: number;
  placements: DocumentPlacement[];
  fitByAssetId: Record<number, ComposeFitRead>;
  canEdit: boolean;
  onUpdateLink: (placement: DocumentPlacement) => void;
  onSelectPlacement: (placementId: number) => void;
  onOpenInRedaccion?: (assetId: number) => void;
}

/**
 * Panel Vínculos (§4.6):
 * - Lists placed assets with version, pinned status (`content_version.pinned`), and ΔL fit readout.
 * - Flags outdated pinned links with warning and **Actualizar vínculo** action (unpins to latest).
 */
export function MaquetacionLinksPanel({
  pageId,
  placements,
  fitByAssetId,
  canEdit,
  onUpdateLink,
  onSelectPlacement,
  onOpenInRedaccion,
}: MaquetacionLinksPanelProps) {
  const linkedQuery = useQuery({
    ...readCanvasLinkedAssetsOptions({ path: { page_id: pageId } }),
    retry: false,
  });

  if (linkedQuery.isLoading) {
    return <Loader size="xs" color="conecta" />;
  }

  const linkedList = linkedQuery.data ?? [];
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
          const fieldFit = fit?.fields?.find((f) => f.placement_ids.includes(link.placement_id)) ?? fit?.fields?.[0];
          const deltaLines = fieldFit?.delta_lines ?? null;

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
                  <Text size="xs" fw={600} truncate>
                    {placement?.element_name ?? `Activo #${link.asset_id}`}
                  </Text>
                  <Badge size="xs" variant="light" color="gray">
                    {link.asset_type === 'article' ? 'Artículo' : 'Imagen'}
                  </Badge>
                </Group>

                <Group gap={6} wrap="wrap">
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
                  {deltaLines != null && (
                    <Badge
                      size="xs"
                      variant="light"
                      color={deltaLines > 0 ? 'alerta' : 'globo'}
                      data-testid={`mq-link-delta-${link.placement_id}`}
                    >
                      ΔL {deltaLines > 0 ? `+${deltaLines}` : deltaLines}
                    </Badge>
                  )}
                </Group>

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
