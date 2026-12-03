import {
  Badge,
  Button,
  Card,
  Divider,
  Group,
  Loader,
  Select,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { IconPhoto, IconPlus, IconQuote, IconSearch, IconTypography } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import type { CanvasSlotView } from '@/features/maquetacion/components/MaquetacionCanvas';
import {
  listAssetsOptions,
  readContentOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';

export interface PlaceAssetRequest {
  assetId: number;
  slotId?: string | null;
  articleField?: string | null;
  styleRole?: string | null;
  leftMm?: number;
  topMm?: number;
}

export interface MaquetacionContentPanelProps {
  pageId: number;
  issueId: number | null;
  canEdit: boolean;
  slots: CanvasSlotView[];
  isPlacing: boolean;
  onPlaceAsset: (req: PlaceAssetRequest) => void;
}

/**
 * Panel Contenido (§4.4):
 * - Eligible page dossiers & approved ads from `GET .../layout/content`
 * - Searchable articles & images from the issue
 * - Drag onto canvas/slot, quick Colocar, and Destacado (`article_field = highlights`, `style_role = pull_quote`)
 */
export function MaquetacionContentPanel({
  pageId,
  issueId,
  canEdit,
  slots,
  isPlacing,
  onPlaceAsset,
}: MaquetacionContentPanelProps) {
  const [search, setSearch] = useState('');
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);

  const contentQuery = useQuery({
    ...readContentOptions({ path: { page_id: pageId } }),
    retry: false,
  });

  const assetsQuery = useQuery({
    ...listAssetsOptions({
      query: {
        issue_id: issueId ?? undefined,
        limit: 50,
      },
    }),
    enabled: Boolean(issueId),
    retry: false,
  });

  const assets = useMemo(() => {
    const items = assetsQuery.data?.items ?? [];
    const filtered = items.filter(
      (a) => a.asset_type === 'article' || a.asset_type === 'image',
    );
    if (!search.trim()) return filtered;
    const term = search.trim().toLowerCase();
    return filtered.filter(
      (a) =>
        a.name.toLowerCase().includes(term) ||
        String(a.id).includes(term),
    );
  }, [assetsQuery.data?.items, search]);

  const dossiers = contentQuery.data?.dossiers?.items ?? [];
  const approvedAds = contentQuery.data?.approved_ads ?? [];

  return (
    <Stack gap="xs" data-testid="mq-content-panel">
      <Text fw={600} size="sm">
        Contenido elegible
      </Text>

      <TextInput
        size="xs"
        placeholder="Buscar artículos o imágenes..."
        leftSection={<IconSearch size={14} />}
        value={search}
        onChange={(e) => setSearch(e.currentTarget.value)}
        data-testid="mq-content-search"
      />

      {slots.length > 0 && (
        <Select
          size="xs"
          clearable
          label="Hueco destino (opcional)"
          placeholder="Colocar libre en el lienzo"
          value={selectedSlotId}
          onChange={setSelectedSlotId}
          data={slots.map((s) => ({
            value: s.id,
            label: s.role ? `${s.role} (${s.id})` : s.id,
          }))}
          data-testid="mq-slot-select"
        />
      )}

      {dossiers.length > 0 && (
        <Stack gap={4}>
          <Text size="xs" fw={600} c="dimmed">
            Dossiers de la página ({dossiers.length})
          </Text>
          <Group gap={4}>
            {dossiers.map((d) => (
              <Badge key={d.id} size="xs" variant="light" color="cielo">
                {d.name}
              </Badge>
            ))}
          </Group>
        </Stack>
      )}

      <Divider label="Artículos e imágenes" labelPosition="left" />

      {assetsQuery.isLoading ? (
        <Loader size="xs" color="conecta" />
      ) : assets.length === 0 ? (
        <Text size="xs" c="dimmed">
          No hay artículos o imágenes disponibles con ese filtro.
        </Text>
      ) : (
        assets.map((asset) => {
          const isArticle = asset.asset_type === 'article';
          return (
            <Card
              key={asset.id}
              withBorder
              padding="xs"
              radius="sm"
              draggable={canEdit}
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-mypublish-asset-id', String(asset.id));
                e.dataTransfer.effectAllowed = 'copy';
              }}
              data-testid={`mq-content-asset-${asset.id}`}
            >
              <Stack gap={6}>
                <Group justify="space-between" wrap="nowrap" gap={4}>
                  <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
                    {isArticle ? (
                      <IconTypography size={14} aria-hidden="true" />
                    ) : (
                      <IconPhoto size={14} aria-hidden="true" />
                    )}
                    <Text size="xs" fw={600} truncate>
                      {asset.name}
                    </Text>
                  </Group>
                  <Badge size="xs" variant="outline" color="gray">
                    #{asset.id}
                  </Badge>
                </Group>

                <Group gap={4}>
                  <Button
                    size="compact-xs"
                    variant="light"
                    leftSection={<IconPlus size={12} />}
                    disabled={!canEdit}
                    loading={isPlacing}
                    onClick={() =>
                      onPlaceAsset({
                        assetId: asset.id,
                        slotId: selectedSlotId,
                      })
                    }
                    data-testid={`mq-place-asset-${asset.id}`}
                  >
                    {selectedSlotId ? 'Colocar en hueco' : 'Colocar'}
                  </Button>
                  {isArticle && (
                    <Button
                      size="compact-xs"
                      variant="subtle"
                      leftSection={<IconQuote size={12} />}
                      disabled={!canEdit}
                      loading={isPlacing}
                      onClick={() =>
                        onPlaceAsset({
                          assetId: asset.id,
                          articleField: 'highlights',
                          styleRole: 'pull_quote',
                        })
                      }
                      data-testid={`mq-place-highlight-${asset.id}`}
                    >
                      Destacado
                    </Button>
                  )}
                </Group>
              </Stack>
            </Card>
          );
        })
      )}

      {approvedAds.length > 0 && (
        <>
          <Divider label={`Avisos aprobados (${approvedAds.length})`} labelPosition="left" />
          {approvedAds.map((ad) => (
            <Card key={ad.booking_id} withBorder padding="xs" radius="sm">
              <Group justify="space-between">
                <Text size="xs" fw={600}>
                  Aviso #{ad.booking_id}
                </Text>
                <Badge size="xs" color="gray" variant="light">
                  {ad.file_format} · solo lectura
                </Badge>
              </Group>
            </Card>
          ))}
        </>
      )}
    </Stack>
  );
}
