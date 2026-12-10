import {
  Badge,
  Button,
  Divider,
  Group,
  NumberInput,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
} from '@mantine/core';
import type { KeyboardEvent } from 'react';
import { IconExternalLink, IconLink, IconLock, IconRefresh, IconTrash } from '@tabler/icons-react';
import {
  ARTICLE_FIELD_LABELS,
  ARTICLE_FIELD_OPTIONS,
  ELEMENT_LABEL_OPTIONS,
  getBoxElementLabel,
  resolveDefaultStyleRole,
  resolveDefaultStyleVariant,
} from '@/features/maquetacion/constants';
import type { BrandGridSpec, RectMm } from '@/features/maquetacion/utils/canvasGeometry';
import type {
  CanvasFrame,
  ColorRead,
  DocumentPlacement,
  Exclusion,
  FitJumpChain,
  StyleRead,
} from '@/shared/api/generated';

export interface MaquetacionInspectorPanelProps {
  canEdit: boolean;
  brandGrid: BrandGridSpec;
  brandColors?: ColorRead[];
  selectedPlacement: DocumentPlacement | null;
  selectedPlacementAssetName?: string | null;
  selectedFrame: CanvasFrame | null;
  selectedExclusion: Exclusion | null;
  chains: number[][];
  assetJumps?: FitJumpChain[];
  currentPageId?: number;
  styleRoles?: string[];
  brandStyles?: StyleRead[];
  onUpdatePlacementGeometry: (placement: DocumentPlacement, nextRect: RectMm) => void;
  onUpdatePlacementProps: (
    placement: DocumentPlacement,
    patch: {
      columns_count?: number;
      gutter_mm?: number | null;
      article_field?: string | null;
      style_role?: string | null;
      style_variant?: string | null;
      content_dx?: number;
      content_dy?: number;
      scale_x?: number;
      scale_y?: number;
      text_override?: string | null;
    },
  ) => void;
  onResetSmartImageText?: (placement: DocumentPlacement) => void;
  onOpenJumpModal?: (placement: DocumentPlacement) => void;
  onDeleteJump?: (assetId: number, jumpId: number) => void;
  onReflowJumps?: (assetId: number) => void;
  onPlaceJumpLine?: (placement: DocumentPlacement, smartRole: 'jump_to' | 'jump_from') => void;
  onConvertJumpLineToStatic?: (placement: DocumentPlacement) => void;
  onDeletePlacement: (placement: DocumentPlacement) => void;
  onUpdateFrame: (frame: CanvasFrame) => void;
  onDeleteFrame: (frameId: string) => void;
  onUpdateExclusion: (exclusion: Exclusion) => void;
  onDeleteExclusion: (exclusionId: string) => void;
  onOpenInRedaccion?: (assetId: number) => void;
  onStartLinkChain?: (placement: DocumentPlacement) => void;
  onQuickImageFit?: (placement: DocumentPlacement, mode: 'fill' | 'fit' | 'reset') => void;
}

function blurOnEnter(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === 'Enter') {
    event.preventDefault();
    event.currentTarget.blur();
  }
}

/** Right-side Geometry & Properties Inspector for placements, frames, and exclusions (mm). */
export function MaquetacionInspectorPanel({
  canEdit,
  brandGrid,
  brandColors = [],
  selectedPlacement,
  selectedPlacementAssetName = null,
  selectedFrame,
  selectedExclusion,
  chains,
  assetJumps = [],
  currentPageId,
  styleRoles = ['headline', 'subhead', 'body', 'caption', 'pull_quote', 'byline', 'folio'],
  brandStyles = [],
  onUpdatePlacementGeometry,
  onUpdatePlacementProps,
  onResetSmartImageText,
  onOpenJumpModal,
  onDeleteJump,
  onReflowJumps,
  onPlaceJumpLine,
  onConvertJumpLineToStatic,
  onDeletePlacement,
  onUpdateFrame,
  onDeleteFrame,
  onUpdateExclusion,
  onDeleteExclusion,
  onOpenInRedaccion,
  onStartLinkChain,
  onQuickImageFit,
}: MaquetacionInspectorPanelProps) {
  if (selectedPlacement) {
    const isAd = selectedPlacement.placement_type === 'ad_slot' || Boolean(selectedPlacement.ad_booking_id);
    const isImage = selectedPlacement.placement_type === 'image_frame';
    const isSmartImageText =
      selectedPlacement.article_field === 'image_caption' ||
      selectedPlacement.article_field === 'image_credit';
    const isJumpLine = selectedPlacement.article_field === 'jump_line';
    const isArticle =
      selectedPlacement.placement_type === 'article_frame' && !isSmartImageText && !isJumpLine;
    const placementChain = chains.find((c) => c.includes(selectedPlacement.id));
    const displayAssetName =
      selectedPlacement.placed_asset_id != null
        ? (selectedPlacement.placed_asset_name ?? selectedPlacementAssetName ?? 'Activo sin acceso')
        : (selectedPlacementAssetName ?? selectedPlacement.element_name ?? null);
    const lockedByName = selectedPlacement.placed_asset_locked_by_name ?? null;
    const isAssetLocked =
      lockedByName != null || selectedPlacement.placed_asset_locked_by_user_id != null;

    return (
      <Stack gap="xs" data-testid="mq-placement-inspector">
        <Group justify="space-between" align="center">
          <Text fw={600} size="sm">
            Caja #{selectedPlacement.id}
          </Text>
          <Badge size="xs" variant="light">
            {selectedPlacement.placement_type}
          </Badge>
        </Group>

        {(displayAssetName || selectedPlacement.article_field) && (
          <Group
            justify="space-between"
            align="center"
            gap="xs"
            wrap="nowrap"
            data-testid="mq-placement-asset-info"
          >
            <Text size="xs" fw={500} truncate title={displayAssetName ?? undefined}>
              {displayAssetName}
            </Text>
            {selectedPlacement.article_field && (
              <Badge
                size="xs"
                variant="outline"
                color="gray"
                data-testid="mq-placement-article-field"
              >
                {ARTICLE_FIELD_LABELS[selectedPlacement.article_field] ??
                  selectedPlacement.article_field}
              </Badge>
            )}
          </Group>
        )}

        {isAssetLocked && (
          <Badge
            size="xs"
            variant="light"
            color="sol"
            leftSection={<IconLock size={11} aria-hidden="true" />}
            data-testid="mq-placement-lock-badge"
          >
            Bloqueado por {lockedByName || 'otro usuario'}
          </Badge>
        )}

        {isAd && (
          <Text size="xs" c="dimmed">
            Los avisos aprobados son de solo lectura en Maquetación.
          </Text>
        )}

        <Group grow gap="xs">
          <NumberInput
            label="X (mm)"
            size="xs"
            value={selectedPlacement.pos_left}
            readOnly={!canEdit || isAd}
            onKeyDown={blurOnEnter}
            onBlur={(e) => {
              const val = Number(e.currentTarget.value);
              if (Number.isFinite(val) && val !== selectedPlacement.pos_left) {
                onUpdatePlacementGeometry(selectedPlacement, {
                  left: val,
                  top: selectedPlacement.pos_top,
                  width: selectedPlacement.width,
                  height: selectedPlacement.height,
                });
              }
            }}
          />
          <NumberInput
            label="Y (mm)"
            size="xs"
            value={selectedPlacement.pos_top}
            readOnly={!canEdit || isAd}
            onKeyDown={blurOnEnter}
            onBlur={(e) => {
              const val = Number(e.currentTarget.value);
              if (Number.isFinite(val) && val !== selectedPlacement.pos_top) {
                onUpdatePlacementGeometry(selectedPlacement, {
                  left: selectedPlacement.pos_left,
                  top: val,
                  width: selectedPlacement.width,
                  height: selectedPlacement.height,
                });
              }
            }}
          />
        </Group>

        <Group grow gap="xs">
          <NumberInput
            label="Ancho (mm)"
            size="xs"
            min={4}
            value={selectedPlacement.width}
            readOnly={!canEdit || isAd}
            onKeyDown={blurOnEnter}
            onBlur={(e) => {
              const val = Number(e.currentTarget.value);
              if (Number.isFinite(val) && val >= 4 && val !== selectedPlacement.width) {
                onUpdatePlacementGeometry(selectedPlacement, {
                  left: selectedPlacement.pos_left,
                  top: selectedPlacement.pos_top,
                  width: val,
                  height: selectedPlacement.height,
                });
              }
            }}
          />
          <NumberInput
            label="Alto (mm)"
            size="xs"
            min={4}
            value={selectedPlacement.height}
            readOnly={!canEdit || isAd}
            onKeyDown={blurOnEnter}
            onBlur={(e) => {
              const val = Number(e.currentTarget.value);
              if (Number.isFinite(val) && val >= 4 && val !== selectedPlacement.height) {
                onUpdatePlacementGeometry(selectedPlacement, {
                  left: selectedPlacement.pos_left,
                  top: selectedPlacement.pos_top,
                  width: selectedPlacement.width,
                  height: val,
                });
              }
            }}
          />
        </Group>

        {isSmartImageText && !isAd && (
          <>
            <Divider
              label={
                selectedPlacement.article_field === 'image_caption'
                  ? 'Epígrafe de imagen'
                  : 'Crédito de imagen'
              }
              labelPosition="left"
            />
            <TextInput
              key={`smart-img-text-${selectedPlacement.id}-${selectedPlacement.updated_at}-${selectedPlacement.text_override ?? ''}`}
              label="Texto en página (opcional)"
              size="xs"
              placeholder="Usa metadatos de la imagen"
              defaultValue={selectedPlacement.text_override ?? ''}
              readOnly={!canEdit}
              onKeyDown={blurOnEnter}
              onBlur={(e) => {
                const raw = e.currentTarget.value.trim();
                const next = raw.length > 0 ? raw : null;
                if (next !== (selectedPlacement.text_override ?? null)) {
                  onUpdatePlacementProps(selectedPlacement, { text_override: next });
                }
              }}
              data-testid="mq-smart-image-text-override"
            />
            {canEdit && onResetSmartImageText && (
              <Button
                size="xs"
                variant="light"
                leftSection={<IconRefresh size={14} />}
                onClick={() => onResetSmartImageText(selectedPlacement)}
                data-testid="mq-smart-image-reset-btn"
              >
                Restaurar desde metadatos de imagen
              </Button>
            )}
          </>
        )}

        {isJumpLine && !isAd && (() => {
          const hasMatchingJump =
            currentPageId == null || !selectedPlacement.smart_role
              ? false
              : assetJumps.some((chain) => {
                  const idx = chain.issue_page_ids.indexOf(currentPageId);
                  if (idx < 0) return false;
                  return selectedPlacement.smart_role === 'jump_to'
                    ? idx < chain.issue_page_ids.length - 1
                    : idx > 0;
                });

          return (
            <>
              <Divider label="Cintillo de salto" labelPosition="left" />
              <Group gap="xs" align="center">
                <Badge size="xs" variant="light" color="conecta" data-testid="mq-jump-line-role">
                  {selectedPlacement.smart_role === 'jump_to'
                    ? 'Continúa en…'
                    : selectedPlacement.smart_role === 'jump_from'
                      ? 'Viene de…'
                      : 'Texto estático'}
                </Badge>
              </Group>
              {selectedPlacement.smart_role != null && !hasMatchingJump && (
                <Text size="xs" c="dimmed" data-testid="mq-jump-line-no-jump">
                  Sin salto vinculado en esta página
                </Text>
              )}
              <TextInput
                key={`jump-text-${selectedPlacement.id}-${selectedPlacement.updated_at}-${selectedPlacement.text_override ?? ''}`}
                label="Plantilla / texto en página"
                description="Usa {jump.to_page} o {jump.from_page}"
                size="xs"
                placeholder={
                  selectedPlacement.smart_role === 'jump_to'
                    ? 'Continúa en pág. {jump.to_page}'
                    : 'Viene de pág. {jump.from_page}'
                }
                defaultValue={selectedPlacement.text_override ?? ''}
                readOnly={!canEdit}
                onKeyDown={blurOnEnter}
                onBlur={(e) => {
                  const raw = e.currentTarget.value.trim();
                  const next = raw.length > 0 ? raw : null;
                  if (next !== (selectedPlacement.text_override ?? null)) {
                    onUpdatePlacementProps(selectedPlacement, { text_override: next });
                  }
                }}
                data-testid="mq-jump-line-text-override"
              />
              {selectedPlacement.smart_role != null && canEdit && onConvertJumpLineToStatic && (
                <Button
                  size="xs"
                  variant="light"
                  onClick={() => onConvertJumpLineToStatic(selectedPlacement)}
                  data-testid="mq-jump-convert-static-btn"
                >
                  Convertir a texto estático
                </Button>
              )}
            </>
          );
        })()}

        {isArticle && !isAd && (
          <>
            <Divider label="Composición" labelPosition="left" />
            <Select
              label="Campo"
              size="xs"
              disabled={!canEdit}
              placeholder="Sin campo"
              comboboxProps={{ withinPortal: false }}
              value={selectedPlacement.article_field ?? null}
              data={
                selectedPlacement.article_field &&
                !ARTICLE_FIELD_OPTIONS.some((o) => o.value === selectedPlacement.article_field)
                  ? [
                      ...ARTICLE_FIELD_OPTIONS,
                      {
                        value: selectedPlacement.article_field,
                        label: selectedPlacement.article_field,
                      },
                    ]
                  : ARTICLE_FIELD_OPTIONS
              }
              onChange={(val) => {
                if (!val || val === selectedPlacement.article_field) return;
                const prevDefaultRole = resolveDefaultStyleRole(
                  selectedPlacement.article_field,
                  styleRoles,
                );
                const nextDefaultRole = resolveDefaultStyleRole(val, styleRoles);
                const shouldSuggestStyle =
                  !selectedPlacement.style_role || selectedPlacement.style_role === prevDefaultRole;
                if (shouldSuggestStyle) {
                  const nextVariant = resolveDefaultStyleVariant(brandStyles, nextDefaultRole);
                  onUpdatePlacementProps(selectedPlacement, {
                    article_field: val,
                    style_role: nextDefaultRole,
                    style_variant: nextVariant ?? null,
                  });
                } else {
                  onUpdatePlacementProps(selectedPlacement, { article_field: val });
                }
              }}
              data-testid="mq-placement-field-select"
            />
            <Group grow gap="xs">
              <NumberInput
                label="Columnas"
                size="xs"
                min={1}
                max={12}
                value={selectedPlacement.columns_count}
                readOnly={!canEdit}
                onKeyDown={blurOnEnter}
                onBlur={(e) => {
                  const val = Math.max(1, Math.round(Number(e.currentTarget.value)));
                  if (Number.isFinite(val) && val !== selectedPlacement.columns_count) {
                    onUpdatePlacementProps(selectedPlacement, { columns_count: val });
                  }
                }}
              />
              <NumberInput
                label="Medianil (mm)"
                size="xs"
                min={0}
                value={selectedPlacement.gutter_mm ?? brandGrid.gutterMm}
                readOnly={!canEdit}
                onKeyDown={blurOnEnter}
                onBlur={(e) => {
                  const val = Number(e.currentTarget.value);
                  if (Number.isFinite(val) && val >= 0) {
                    onUpdatePlacementProps(selectedPlacement, { gutter_mm: val });
                  }
                }}
              />
            </Group>

            <Select
              label="Estilo de párrafo"
              size="xs"
              clearable
              disabled={!canEdit}
              value={selectedPlacement.style_role}
              data={
                selectedPlacement.style_role && !styleRoles.includes(selectedPlacement.style_role)
                  ? [...styleRoles, selectedPlacement.style_role]
                  : styleRoles
              }
              onChange={(val) => {
                const nextRole = val ?? null;
                if (!nextRole) {
                  onUpdatePlacementProps(selectedPlacement, { style_role: null, style_variant: null });
                  return;
                }
                const roleStyles = brandStyles.filter((s) => s.role === nextRole);
                const currentVariantValid =
                  selectedPlacement.style_variant != null &&
                  roleStyles.some((s) => s.variant === selectedPlacement.style_variant);
                if (roleStyles.length > 0 && !currentVariantValid) {
                  const defaultOrFirst =
                    roleStyles.find((s) => s.variant === 'default')?.variant ?? roleStyles[0].variant;
                  onUpdatePlacementProps(selectedPlacement, {
                    style_role: nextRole,
                    style_variant: defaultOrFirst === 'default' ? null : defaultOrFirst,
                  });
                } else {
                  onUpdatePlacementProps(selectedPlacement, { style_role: nextRole });
                }
              }}
            />

            {(() => {
              const roleStyles = brandStyles.filter(
                (s) => s.role === (selectedPlacement.style_role ?? ''),
              );
              if (roleStyles.length > 0) {
                const options = Array.from(
                  new Map(
                    roleStyles.map((s) => [
                      s.variant,
                      {
                        value: s.variant,
                        label: `${s.variant} (${s.size_pt} pt)`,
                      },
                    ]),
                  ).values(),
                );
                if (
                  selectedPlacement.style_variant &&
                  !options.some((o) => o.value === selectedPlacement.style_variant)
                ) {
                  options.push({
                    value: selectedPlacement.style_variant,
                    label: selectedPlacement.style_variant,
                  });
                }
                return (
                  <Select
                    label="Variante de estilo"
                    size="xs"
                    searchable
                    clearable
                    disabled={!canEdit}
                    placeholder="Selecciona variante…"
                    value={selectedPlacement.style_variant ?? null}
                    data={options}
                    onChange={(val) =>
                      onUpdatePlacementProps(selectedPlacement, {
                        style_variant: val ?? null,
                      })
                    }
                  />
                );
              }
              return (
                <TextInput
                  label="Variante de estilo"
                  size="xs"
                  disabled={!canEdit}
                  defaultValue={selectedPlacement.style_variant ?? ''}
                  onKeyDown={blurOnEnter}
                  onBlur={(e) => {
                    const next = e.currentTarget.value.trim() || null;
                    if (next !== selectedPlacement.style_variant) {
                      onUpdatePlacementProps(selectedPlacement, { style_variant: next });
                    }
                  }}
                />
              );
            })()}

            {placementChain && (
              <Text size="xs" c="dimmed" data-testid="mq-chain-info">
                Cadena de texto: {placementChain.map((id) => `#${id}`).join(' → ')}
              </Text>
            )}

            <Group gap="xs">
              {canEdit && onStartLinkChain && (
                <Button
                  size="xs"
                  variant="light"
                  leftSection={<IconLink size={14} />}
                  onClick={() => onStartLinkChain(selectedPlacement)}
                  data-testid="mq-start-chain-btn"
                >
                  Enlazar caja
                </Button>
              )}
              {selectedPlacement.placed_asset_id && onOpenInRedaccion && (
                <Button
                  size="xs"
                  variant="light"
                  leftSection={<IconExternalLink size={14} />}
                  onClick={() => onOpenInRedaccion(selectedPlacement.placed_asset_id!)}
                  data-testid="mq-open-redaccion-btn"
                >
                  Abrir en Redacción
                </Button>
              )}
            </Group>

            {selectedPlacement.placed_asset_id != null && (
              <>
                <Divider label="Saltos entre páginas (Smart Jump)" labelPosition="left" />
                {assetJumps
                  .filter((chain) => chain.placement_ids.includes(selectedPlacement.id))
                  .map((chain, chainIdx) => (
                    <Stack key={`jump-chain-${chainIdx}`} gap={4} data-testid={`mq-jump-chain-${chainIdx}`}>
                      <Group justify="space-between" gap="xs" wrap="nowrap">
                        <Text size="xs" fw={500}>
                          {chain.page_numbers.map((n) => `Pág. ${n}`).join(' → ')}
                        </Text>
                        {chain.overset_lines != null && chain.overset_lines > 0 && (
                          <Badge size="xs" color="alerta" variant="light">
                            +{chain.overset_lines} lín.
                          </Badge>
                        )}
                      </Group>
                      {canEdit && onDeleteJump && (
                        <Group gap={4} wrap="wrap">
                          {chain.jump_ids.map((jumpId) => (
                            <Button
                              key={jumpId}
                              size="compact-xs"
                              variant="subtle"
                              color="alerta"
                              onClick={() =>
                                onDeleteJump(selectedPlacement.placed_asset_id!, jumpId)
                              }
                              data-testid={`mq-jump-delete-${jumpId}`}
                            >
                              Desvincular salto #{jumpId}
                            </Button>
                          ))}
                        </Group>
                      )}
                    </Stack>
                  ))}

                <Group gap="xs" wrap="wrap">
                  {onOpenJumpModal && (
                    <Button
                      size="xs"
                      variant="light"
                      onClick={() => onOpenJumpModal(selectedPlacement)}
                      data-testid="mq-open-jump-modal-btn"
                    >
                      Continuar en otra página…
                    </Button>
                  )}
                  {assetJumps.length > 0 && onReflowJumps && (
                    <Button
                      size="xs"
                      variant="subtle"
                      leftSection={<IconRefresh size={14} />}
                      onClick={() => onReflowJumps(selectedPlacement.placed_asset_id!)}
                      data-testid="mq-jump-reflow-btn"
                    >
                      Redistribuir salto
                    </Button>
                  )}
                </Group>

                {canEdit && onPlaceJumpLine && (
                  <Group gap="xs" wrap="wrap">
                    <Button
                      size="compact-xs"
                      variant="default"
                      onClick={() => onPlaceJumpLine(selectedPlacement, 'jump_to')}
                      data-testid="mq-place-jump-to-btn"
                    >
                      Insertar «Continúa en…»
                    </Button>
                    <Button
                      size="compact-xs"
                      variant="default"
                      onClick={() => onPlaceJumpLine(selectedPlacement, 'jump_from')}
                      data-testid="mq-place-jump-from-btn"
                    >
                      Insertar «Viene de…»
                    </Button>
                  </Group>
                )}
              </>
            )}
          </>
        )}

        {isImage && !isAd && (
          <>
            <Divider label="Recorte y escala (Selección directa A)" labelPosition="left" />
            <Group grow gap="xs">
              <NumberInput
                label="Despl. X (mm)"
                size="xs"
                value={selectedPlacement.content_dx}
                readOnly={!canEdit}
                onKeyDown={blurOnEnter}
                onBlur={(e) => {
                  const val = Number(e.currentTarget.value);
                  if (Number.isFinite(val) && val !== selectedPlacement.content_dx) {
                    onUpdatePlacementProps(selectedPlacement, { content_dx: val });
                  }
                }}
              />
              <NumberInput
                label="Despl. Y (mm)"
                size="xs"
                value={selectedPlacement.content_dy}
                readOnly={!canEdit}
                onKeyDown={blurOnEnter}
                onBlur={(e) => {
                  const val = Number(e.currentTarget.value);
                  if (Number.isFinite(val) && val !== selectedPlacement.content_dy) {
                    onUpdatePlacementProps(selectedPlacement, { content_dy: val });
                  }
                }}
              />
            </Group>
            <Group grow gap="xs">
              <NumberInput
                label="Escala X"
                size="xs"
                step={0.1}
                min={0.1}
                value={selectedPlacement.scale_x}
                readOnly={!canEdit}
                onKeyDown={blurOnEnter}
                onBlur={(e) => {
                  const val = Number(e.currentTarget.value);
                  if (Number.isFinite(val) && val > 0 && val !== selectedPlacement.scale_x) {
                    onUpdatePlacementProps(selectedPlacement, { scale_x: val });
                  }
                }}
              />
              <NumberInput
                label="Escala Y"
                size="xs"
                step={0.1}
                min={0.1}
                value={selectedPlacement.scale_y}
                readOnly={!canEdit}
                onKeyDown={blurOnEnter}
                onBlur={(e) => {
                  const val = Number(e.currentTarget.value);
                  if (Number.isFinite(val) && val > 0 && val !== selectedPlacement.scale_y) {
                    onUpdatePlacementProps(selectedPlacement, { scale_y: val });
                  }
                }}
              />
            </Group>
            {canEdit && (
              <Group gap={4} grow>
                <Button
                  size="compact-xs"
                  variant="light"
                  onClick={() =>
                    onQuickImageFit
                      ? onQuickImageFit(selectedPlacement, 'fill')
                      : onUpdatePlacementProps(selectedPlacement, {
                          content_dx: 0,
                          content_dy: 0,
                          scale_x: 1,
                          scale_y: 1,
                        })
                  }
                  data-testid="mq-image-fill-btn"
                >
                  Llenar marco
                </Button>
                <Button
                  size="compact-xs"
                  variant="light"
                  onClick={() =>
                    onQuickImageFit
                      ? onQuickImageFit(selectedPlacement, 'fit')
                      : onUpdatePlacementProps(selectedPlacement, {
                          content_dx: 0,
                          content_dy: 0,
                          scale_x: 0.9,
                          scale_y: 0.9,
                        })
                  }
                  data-testid="mq-image-fit-btn"
                >
                  Encajar
                </Button>
                <Button
                  size="compact-xs"
                  variant="subtle"
                  onClick={() =>
                    onQuickImageFit
                      ? onQuickImageFit(selectedPlacement, 'reset')
                      : onUpdatePlacementProps(selectedPlacement, {
                          content_dx: 0,
                          content_dy: 0,
                          scale_x: 1,
                          scale_y: 1,
                        })
                  }
                  data-testid="mq-image-reset-btn"
                >
                  Restablecer
                </Button>
              </Group>
            )}
          </>
        )}

        {canEdit && !isAd && (
          <Button
            size="xs"
            color="alerta"
            variant="light"
            leftSection={<IconTrash size={14} />}
            onClick={() => onDeletePlacement(selectedPlacement)}
            data-testid="mq-delete-placement-btn"
          >
            Quitar caja
          </Button>
        )}
      </Stack>
    );
  }

  if (selectedFrame) {
    const frameProps = (selectedFrame.properties ?? {}) as Record<string, unknown>;
    const strokeWeightPt =
      typeof frameProps.stroke_weight_pt === 'number' ? frameProps.stroke_weight_pt : 0.5;
    const strokeColorId =
      typeof frameProps.stroke_color_id === 'number' ? frameProps.stroke_color_id : null;
    const fillColorId =
      typeof frameProps.fill_color_id === 'number' ? frameProps.fill_color_id : null;
    const fillTintPct =
      typeof frameProps.fill_tint_pct === 'number' ? frameProps.fill_tint_pct : 100;

    const updateFrameProps = (patch: Record<string, unknown>) => {
      onUpdateFrame({
        ...selectedFrame,
        properties: {
          ...(selectedFrame.properties ?? {}),
          ...patch,
        },
      });
    };

    const strokeColorData = [
      { value: '', label: 'Negro por defecto' },
      ...brandColors.map((c) => ({ value: String(c.id), label: c.name })),
    ];
    const fillColorData = [
      { value: '', label: 'Sin relleno' },
      ...brandColors.map((c) => ({ value: String(c.id), label: c.name })),
    ];

    return (
      <Stack gap="xs" data-testid="mq-frame-inspector">
        <Group justify="space-between" align="center">
          <Text fw={600} size="sm">
            Marco ({selectedFrame.type})
          </Text>
          <Badge size="xs" variant="light">
            {selectedFrame.id}
          </Badge>
        </Group>

        <Group grow gap="xs">
          <NumberInput
            label="X (mm)"
            size="xs"
            value={selectedFrame.left}
            readOnly={!canEdit}
            onChange={(val) => {
              if (typeof val === 'number') {
                onUpdateFrame({ ...selectedFrame, left: val });
              }
            }}
          />
          <NumberInput
            label="Y (mm)"
            size="xs"
            value={selectedFrame.top}
            readOnly={!canEdit}
            onChange={(val) => {
              if (typeof val === 'number') {
                onUpdateFrame({ ...selectedFrame, top: val });
              }
            }}
          />
        </Group>

        <Group grow gap="xs">
          <NumberInput
            label="Ancho (mm)"
            size="xs"
            min={1}
            value={selectedFrame.width}
            readOnly={!canEdit}
            onChange={(val) => {
              if (typeof val === 'number' && val >= 1) {
                onUpdateFrame({ ...selectedFrame, width: val });
              }
            }}
          />
          <NumberInput
            label="Alto (mm)"
            size="xs"
            min={0.25}
            step={0.5}
            value={selectedFrame.height}
            readOnly={!canEdit}
            onChange={(val) => {
              if (typeof val === 'number' && val > 0) {
                onUpdateFrame({ ...selectedFrame, height: val });
              }
            }}
          />
        </Group>

        {(selectedFrame.type === 'rule' || selectedFrame.type === 'box') && (
          <>
            <Divider label="Estilo gráfico" labelPosition="left" />
            <Group grow gap="xs">
              <NumberInput
                label="Grosor de trazo (pt)"
                size="xs"
                min={0}
                max={72}
                step={0.25}
                decimalScale={2}
                value={strokeWeightPt}
                readOnly={!canEdit}
                onKeyDown={blurOnEnter}
                onBlur={(e) => {
                  const val = Number(e.currentTarget.value);
                  if (Number.isFinite(val) && val >= 0 && val !== strokeWeightPt) {
                    updateFrameProps({ stroke_weight_pt: val });
                  }
                }}
                data-testid="mq-frame-stroke-weight"
              />
              <Select
                label="Color de trazo"
                size="xs"
                disabled={!canEdit}
                data={strokeColorData}
                value={strokeColorId != null ? String(strokeColorId) : ''}
                comboboxProps={{ withinPortal: false }}
                onChange={(val) => updateFrameProps({ stroke_color_id: val ? Number(val) : null })}
                data-testid="mq-frame-stroke-color"
              />
            </Group>
          </>
        )}

        {selectedFrame.type === 'box' && (
          <>
            <Select
              label="Rol del marco"
              size="xs"
              clearable
              disabled={!canEdit}
              placeholder="Sin rol"
              data={ELEMENT_LABEL_OPTIONS}
              value={getBoxElementLabel(selectedFrame)}
              comboboxProps={{ withinPortal: false }}
              onChange={(val) => updateFrameProps({ element_label: val ?? null })}
              data-testid="mq-frame-element-label"
            />
            <Group grow gap="xs">
              <Select
                label="Color de relleno"
                size="xs"
                disabled={!canEdit}
                data={fillColorData}
                value={fillColorId != null ? String(fillColorId) : ''}
                comboboxProps={{ withinPortal: false }}
                onChange={(val) => updateFrameProps({ fill_color_id: val ? Number(val) : null })}
                data-testid="mq-frame-fill-color"
              />
              <NumberInput
                label="Tinte de relleno (%)"
                size="xs"
                min={0}
                max={100}
                step={5}
                value={fillTintPct}
                readOnly={!canEdit}
                disabled={fillColorId == null}
                onKeyDown={blurOnEnter}
                onBlur={(e) => {
                  const val = Number(e.currentTarget.value);
                  if (Number.isFinite(val) && val >= 0 && val <= 100 && val !== fillTintPct) {
                    updateFrameProps({ fill_tint_pct: val });
                  }
                }}
                data-testid="mq-frame-fill-tint"
              />
            </Group>
            <Switch
              size="xs"
              label="Ceñir texto (excluye texto)"
              disabled={!canEdit}
              checked={Boolean(selectedFrame.excludes_text)}
              onChange={(e) =>
                onUpdateFrame({ ...selectedFrame, excludes_text: e.currentTarget.checked })
              }
              data-testid="mq-frame-excludes-text"
            />
          </>
        )}

        {canEdit && (
          <Button
            size="xs"
            color="alerta"
            variant="light"
            leftSection={<IconTrash size={14} />}
            onClick={() => onDeleteFrame(selectedFrame.id)}
            data-testid="mq-delete-frame-btn"
          >
            Eliminar marco
          </Button>
        )}
      </Stack>
    );
  }

  if (selectedExclusion) {
    return (
      <Stack gap="xs" data-testid="mq-exclusion-inspector">
        <Text fw={600} size="sm">
          Exclusión de texto
        </Text>
        <Group grow gap="xs">
          <NumberInput
            label="X (mm)"
            size="xs"
            value={selectedExclusion.left}
            readOnly={!canEdit}
            onChange={(val) => {
              if (typeof val === 'number') {
                onUpdateExclusion({ ...selectedExclusion, left: val });
              }
            }}
          />
          <NumberInput
            label="Y (mm)"
            size="xs"
            value={selectedExclusion.top}
            readOnly={!canEdit}
            onChange={(val) => {
              if (typeof val === 'number') {
                onUpdateExclusion({ ...selectedExclusion, top: val });
              }
            }}
          />
        </Group>
        <Group grow gap="xs">
          <NumberInput
            label="Ancho (mm)"
            size="xs"
            min={4}
            value={selectedExclusion.width}
            readOnly={!canEdit}
            onChange={(val) => {
              if (typeof val === 'number' && val >= 4) {
                onUpdateExclusion({ ...selectedExclusion, width: val });
              }
            }}
          />
          <NumberInput
            label="Alto (mm)"
            size="xs"
            min={4}
            value={selectedExclusion.height}
            readOnly={!canEdit}
            onChange={(val) => {
              if (typeof val === 'number' && val >= 4) {
                onUpdateExclusion({ ...selectedExclusion, height: val });
              }
            }}
          />
        </Group>
        {canEdit && (
          <Button
            size="xs"
            color="alerta"
            variant="light"
            leftSection={<IconTrash size={14} />}
            onClick={() => onDeleteExclusion(selectedExclusion.id)}
            data-testid="mq-delete-exclusion-btn"
          >
            Eliminar exclusión
          </Button>
        )}
      </Stack>
    );
  }

  return (
    <Stack gap="xs">
      <Text fw={600} size="sm">
        Propiedades (mm)
      </Text>
      <Text size="xs" c="dimmed">
        Selecciona una caja, marco o exclusión en el lienzo. Retícula: {brandGrid.columns} columnas,
        medianil {brandGrid.gutterMm} mm.
      </Text>
      {chains.length > 0 && (
        <Text size="xs" c="dimmed">
          Cadenas activas: {chains.length}
        </Text>
      )}
    </Stack>
  );
}
