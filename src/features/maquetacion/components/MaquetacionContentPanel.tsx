import {
  Badge,
  Button,
  Card,
  Checkbox,
  Divider,
  Group,
  Loader,
  Menu,
  Select,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import {
  IconChevronDown,
  IconPhoto,
  IconPlus,
  IconQuote,
  IconSearch,
  IconTypography,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import type { CanvasSlotView } from '@/features/maquetacion/components/MaquetacionCanvas';
import { getBoxElementLabel } from '@/features/maquetacion/constants';
import type { CanvasFrame, StateRead } from '@/shared/api/generated';
import {
  listAssetsOptions,
  listIssueStatesOptions,
  readContentOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';

export interface SmartImagePlacementConfig {
  caption: boolean;
  credit: boolean;
  position?: 'below' | 'above';
  gap_mm?: number;
}

export interface PlaceAssetRequest {
  assetId: number;
  assetType?: string | null;
  slotId?: string | null;
  articleField?: string | null;
  styleRole?: string | null;
  leftMm?: number;
  topMm?: number;
  widthMm?: number;
  heightMm?: number;
  smartImage?: SmartImagePlacementConfig;
}

const ARTICLE_PLACEMENT_FIELDS = [
  { field: 'headline', label: 'Título', styleRole: 'headline' },
  { field: 'standfirst', label: 'Bajada', styleRole: 'subhead' },
  { field: 'byline', label: 'Firma', styleRole: 'byline' },
  { field: 'body', label: 'Cuerpo', styleRole: 'body' },
  { field: 'captions', label: 'Epígrafes', styleRole: 'caption' },
  { field: 'highlights', label: 'Destacados', styleRole: 'pull_quote' },
  { field: 'kicker', label: 'Volanta', styleRole: 'subhead' },
] as const;

export interface MaquetacionContentPanelProps {
  pageId: number;
  issueId: number | null;
  canEdit: boolean;
  slots: CanvasSlotView[];
  workflowStates?: StateRead[];
  selectedBoxFrame?: CanvasFrame | null;
  isPlacing: boolean;
  onPlaceAsset: (req: PlaceAssetRequest) => void;
  onPlaceImageInBox?: (
    assetId: number,
    frame: CanvasFrame,
    smartImage?: SmartImagePlacementConfig,
  ) => void;
  onPlaceArticleInBox?: (assetId: number, frame: CanvasFrame) => void;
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
  workflowStates,
  selectedBoxFrame = null,
  isPlacing,
  onPlaceAsset,
  onPlaceImageInBox,
  onPlaceArticleInBox,
}: MaquetacionContentPanelProps) {
  const [search, setSearch] = useState('');
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [smartCaption, setSmartCaption] = useState(false);
  const [smartCredit, setSmartCredit] = useState(false);

  const activeSmartImage: SmartImagePlacementConfig | undefined =
    smartCaption || smartCredit
      ? { caption: smartCaption, credit: smartCredit, position: 'below', gap_mm: 2 }
      : undefined;

  const contentQuery = useQuery({
    ...readContentOptions({ path: { page_id: pageId } }),
    retry: false,
  });

  const issueStatesQuery = useQuery({
    ...listIssueStatesOptions({ path: { issue_id: issueId ?? 0 } }),
    enabled: workflowStates === undefined && Boolean(issueId),
    retry: false,
  });

  const statesById = useMemo(() => {
    const list = workflowStates ?? issueStatesQuery.data ?? [];
    return new Map(list.map((st) => [st.id, st]));
  }, [issueStatesQuery.data, workflowStates]);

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

      <Group gap="sm" wrap="wrap">
        <Checkbox
          size="xs"
          label="Generar epígrafe"
          checked={smartCaption}
          onChange={(e) => setSmartCaption(e.currentTarget.checked)}
          data-testid="mq-smart-image-caption"
        />
        <Checkbox
          size="xs"
          label="Generar crédito"
          checked={smartCredit}
          onChange={(e) => setSmartCredit(e.currentTarget.checked)}
          data-testid="mq-smart-image-credit"
        />
      </Group>

      {assetsQuery.isLoading ? (
        <Loader size="xs" color="conecta" />
      ) : assets.length === 0 ? (
        <Text size="xs" c="dimmed">
          No hay artículos o imágenes disponibles con ese filtro.
        </Text>
      ) : (
        assets.map((asset) => {
          const isArticle = asset.asset_type === 'article';
          const assetState = asset.state_id != null ? statesById.get(asset.state_id) : undefined;
          const blockedByWorkflow =
            asset.asset_type === 'image' &&
            assetState != null &&
            assetState.advance_on_first_placement === false;
          const placeDisabled = !canEdit || blockedByWorkflow;
          const disabledReason = !canEdit
            ? 'Reserva la página para colocar contenido'
            : blockedByWorkflow
              ? 'El estado actual no permite colocar esta imagen por primera vez. Habilítalo en Flujos y cierres o cambia su estado.'
              : null;

          const wrapWithDisabledTooltip = (node: React.ReactNode, reason: string | null) =>
            reason ? (
              <Tooltip label={reason} multiline w={240} withinPortal>
                <span>{node}</span>
              </Tooltip>
            ) : (
              node
            );

          const selectedBoxLabel = getBoxElementLabel(selectedBoxFrame);
          const canPlaceImageInSelectedBox =
            !isArticle && selectedBoxFrame != null && onPlaceImageInBox != null;
          const canPlaceArticleInSelectedBox =
            isArticle &&
            selectedBoxFrame != null &&
            selectedBoxLabel !== 'image' &&
            onPlaceArticleInBox != null;
          const canPlaceInSelectedBox =
            canPlaceImageInSelectedBox || canPlaceArticleInSelectedBox;

          const placeButton = (
            <Button
              size="compact-xs"
              variant="light"
              leftSection={<IconPlus size={12} />}
              disabled={placeDisabled}
              loading={isPlacing}
              onClick={() => {
                if (canPlaceImageInSelectedBox && selectedBoxFrame) {
                  onPlaceImageInBox(asset.id, selectedBoxFrame, activeSmartImage);
                  return;
                }
                if (canPlaceArticleInSelectedBox && selectedBoxFrame) {
                  onPlaceArticleInBox(asset.id, selectedBoxFrame);
                  return;
                }
                onPlaceAsset({
                  assetId: asset.id,
                  assetType: asset.asset_type,
                  slotId: selectedSlotId,
                  smartImage: !isArticle ? activeSmartImage : undefined,
                });
              }}
              data-testid={`mq-place-asset-${asset.id}`}
            >
              {canPlaceInSelectedBox
                ? 'Colocar en recuadro'
                : selectedSlotId
                  ? 'Colocar en hueco'
                  : 'Colocar'}
            </Button>
          );

          const fieldMenuButton = isArticle ? (
            <Menu withinPortal position="bottom-start">
              <Menu.Target>
                <Button
                  size="compact-xs"
                  variant="default"
                  rightSection={<IconChevronDown size={12} />}
                  disabled={!canEdit}
                  loading={isPlacing}
                  data-testid={`mq-place-field-menu-${asset.id}`}
                >
                  Colocar campo…
                </Button>
              </Menu.Target>
              <Menu.Dropdown>
                {ARTICLE_PLACEMENT_FIELDS.map((item) => (
                  <Menu.Item
                    key={item.field}
                    onClick={() =>
                      onPlaceAsset({
                        assetId: asset.id,
                        assetType: asset.asset_type,
                        slotId: selectedSlotId,
                        articleField: item.field,
                        styleRole: item.styleRole,
                      })
                    }
                    data-testid={`mq-place-field-${asset.id}-${item.field}`}
                  >
                    {item.label}
                  </Menu.Item>
                ))}
              </Menu.Dropdown>
            </Menu>
          ) : null;

          const highlightButton = isArticle ? (
            <Button
              size="compact-xs"
              variant="subtle"
              leftSection={<IconQuote size={12} />}
              disabled={!canEdit}
              loading={isPlacing}
              onClick={() =>
                onPlaceAsset({
                  assetId: asset.id,
                  assetType: asset.asset_type,
                  articleField: 'highlights',
                  styleRole: 'pull_quote',
                })
              }
              data-testid={`mq-place-highlight-${asset.id}`}
            >
              Destacado
            </Button>
          ) : null;

          return (
            <Card
              key={asset.id}
              withBorder
              padding="xs"
              radius="sm"
              draggable={canEdit && !blockedByWorkflow}
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-mypublish-asset-id', String(asset.id));
                e.dataTransfer.setData('application/x-mypublish-asset-type', asset.asset_type);
                if (!isArticle && activeSmartImage) {
                  e.dataTransfer.setData(
                    'application/x-mypublish-smart-image',
                    JSON.stringify(activeSmartImage),
                  );
                }
                e.dataTransfer.effectAllowed = 'copy';
              }}
              data-testid={`mq-content-asset-${asset.id}`}
            >
              <Stack gap={6}>
                <Group justify="space-between" wrap="nowrap" gap={4}>
                  <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
                    {isArticle ? (
                      <IconTypography size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
                    ) : (
                      <IconPhoto size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
                    )}
                    <Text size="xs" fw={600} truncate>
                      {asset.name}
                    </Text>
                  </Group>
                  <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
                    {assetState && (
                      <Badge
                        size="xs"
                        variant="light"
                        color="gray"
                        data-testid={`mq-content-asset-state-${asset.id}`}
                      >
                        {assetState.name}
                      </Badge>
                    )}
                    <Badge
                      size="xs"
                      variant="outline"
                      color="gray"
                      style={{ flexShrink: 0 }}
                      data-testid={`mq-content-asset-id-${asset.id}`}
                    >
                      #{asset.id}
                    </Badge>
                  </Group>
                </Group>

                <Group gap={4} wrap="wrap">
                  {wrapWithDisabledTooltip(placeButton, disabledReason)}
                  {fieldMenuButton
                    ? wrapWithDisabledTooltip(
                        fieldMenuButton,
                        !canEdit ? 'Reserva la página para colocar contenido' : null,
                      )
                    : null}
                  {highlightButton
                    ? wrapWithDisabledTooltip(
                        highlightButton,
                        !canEdit ? 'Reserva la página para colocar contenido' : null,
                      )
                    : null}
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
