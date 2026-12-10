import {
  Alert,
  Badge,
  Box,
  Button,
  Group,
  Loader,
  Paper,
  SegmentedControl,
  Stack,
  Text,
} from '@mantine/core';
import { IconAlertTriangle, IconLayout, IconRefresh } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { ARTICLE_FIELDS, type ArticleField } from '@/features/redaccion/constants';
import type { ArticlePlacedPage } from '@/features/redaccion/hooks/useArticlePlacements';
import type { FramePreviewEntry } from '@/features/redaccion/hooks/useMaquetaPreview';
import type { FitJumpChain, PlacementRead } from '@/shared/api/generated';

export interface MaquetaViewProps {
  pages: ArticlePlacedPage[];
  selectedPageId: number | null;
  onSelectPage: (pageId: number) => void;
  pagePlacements: PlacementRead[];
  pageImageUrl: string | null;
  pageDimensions: { width: number; height: number } | null;
  framePreviews: FramePreviewEntry[];
  isPageLoading: boolean;
  isFramesLoading: boolean;
  isEngineUnavailable: boolean;
  geometryChanged?: boolean;
  jumps?: FitJumpChain[];
  onReflowJumps?: () => void;
  isReflowingJumps?: boolean;
  onRefresh: () => void;
  onRefreshGeometry?: () => void;
}

function isArticleField(value: string | null): value is ArticleField {
  return value !== null && (ARTICLE_FIELDS as readonly string[]).includes(value);
}

/**
 * Maqueta view (§4.6):
 * - Shows the composed full-page PNG as context (saved content) and overlays the article's
 *   composed frame PNGs with the live unsaved draft when page geometry is available.
 * - Falls back to standalone composed frame cards if the full-page preview is unavailable.
 * - Shows «Vista previa no disponible» on `503` without affecting the rest of the editor.
 */
export function MaquetaView({
  pages,
  selectedPageId,
  onSelectPage,
  pagePlacements,
  pageImageUrl,
  pageDimensions,
  framePreviews,
  isPageLoading,
  isFramesLoading,
  isEngineUnavailable,
  geometryChanged = false,
  jumps = [],
  onReflowJumps,
  isReflowingJumps = false,
  onRefresh,
  onRefreshGeometry,
}: MaquetaViewProps) {
  const { t } = useTranslation();

  if (pages.length === 0) {
    return (
      <Paper p="xl" withBorder data-testid="redaccion-maqueta-unplaced">
        <Stack align="center" gap="xs">
          <IconLayout size={28} aria-hidden="true" />
          <Text fw={600} size="sm">
            {t('redaccion.maqueta.unplacedTitle')}
          </Text>
          <Text size="xs" c="dimmed" ta="center">
            {t('redaccion.maqueta.unplacedBody')}
          </Text>
        </Stack>
      </Paper>
    );
  }

  if (isEngineUnavailable) {
    return (
      <Alert
        color="sol"
        variant="light"
        icon={<IconAlertTriangle size={16} />}
        title={t('redaccion.maqueta.unavailableTitle')}
        data-testid="redaccion-maqueta-unavailable"
      >
        <Group justify="space-between" align="center" wrap="wrap" gap="xs">
          <Text size="sm">{t('redaccion.maqueta.unavailableBody')}</Text>
          <Button
            size="xs"
            variant="light"
            color="sol"
            leftSection={<IconRefresh size={14} />}
            onClick={onRefresh}
          >
            {t('redaccion.maqueta.retryAction')}
          </Button>
        </Group>
      </Alert>
    );
  }

  const placementsById = new Map(pagePlacements.map((p) => [p.id, p]));
  const canOverlayOnPage = Boolean(
    pageImageUrl &&
      pageDimensions &&
      pageDimensions.width > 0 &&
      pageDimensions.height > 0 &&
      pagePlacements.length > 0,
  );

  return (
    <Stack gap="md" data-testid="redaccion-maqueta-view">
      {geometryChanged && (
        <Alert
          role="status"
          aria-live="polite"
          color="sol"
          variant="light"
          icon={<IconAlertTriangle size={16} />}
          data-testid="redaccion-geometry-changed-banner"
        >
          <Group justify="space-between" align="center" wrap="wrap" gap="xs">
            <Text size="sm">{t('redaccion.maqueta.geometryChangedBanner')}</Text>
            <Button
              size="xs"
              variant="light"
              color="sol"
              leftSection={<IconRefresh size={14} />}
              onClick={onRefreshGeometry ?? onRefresh}
              data-testid="redaccion-geometry-changed-refresh"
            >
              {t('redaccion.maqueta.geometryChangedAction')}
            </Button>
          </Group>
        </Alert>
      )}

      <Group justify="space-between" align="center" wrap="wrap" gap="xs">
        <Group gap="xs" align="center">
          {pages.length > 1 && selectedPageId !== null ? (
            <SegmentedControl
              size="xs"
              value={String(selectedPageId)}
              onChange={(val) => onSelectPage(Number(val))}
              data={pages.map((p) => ({
                value: String(p.issuePageId),
                label: t('redaccion.maqueta.pageLabel', { number: p.pageNumber }),
              }))}
            />
          ) : pages[0] ? (
            <Badge size="sm" variant="light" color="conecta">
              {t('redaccion.maqueta.pageLabel', { number: pages[0].pageNumber })}
            </Badge>
          ) : null}

          <Text size="xs" c="dimmed">
            {t('redaccion.maqueta.contextHint')}
          </Text>
        </Group>

        <Group gap="xs" align="center">
          {isPageLoading || isFramesLoading ? (
            <Group gap={6} data-testid="redaccion-maqueta-loading">
              <Loader size={12} />
              <Text size="xs" c="dimmed">
                {t('redaccion.maqueta.updating')}
              </Text>
            </Group>
          ) : null}

          <Button
            size="compact-xs"
            variant="subtle"
            leftSection={<IconRefresh size={13} />}
            onClick={onRefresh}
          >
            {t('redaccion.maqueta.refreshAction')}
          </Button>
        </Group>
      </Group>

      {jumps.length > 0 && (
        <Paper p="xs" withBorder data-testid="redaccion-jumps-bar">
          <Group justify="space-between" align="center" wrap="wrap" gap="xs">
            <Group gap="xs" wrap="wrap">
              <Text size="xs" fw={600} c="dimmed">
                Saltos:
              </Text>
              {jumps.map((chain, idx) => (
                <Group key={`maqueta-jump-${idx}`} gap={4}>
                  <Badge size="xs" variant="light" color="conecta">
                    {chain.page_numbers.map((n) => `Pág. ${n}`).join(' → ')}
                  </Badge>
                  {chain.overset_lines != null && chain.overset_lines > 0 && (
                    <Badge size="xs" variant="light" color="alerta">
                      +{chain.overset_lines} lín.
                    </Badge>
                  )}
                </Group>
              ))}
            </Group>
            {onReflowJumps && (
              <Button
                size="compact-xs"
                variant="light"
                leftSection={<IconRefresh size={13} />}
                loading={isReflowingJumps}
                onClick={onReflowJumps}
                data-testid="redaccion-jump-reflow-btn"
              >
                Redistribuir salto
              </Button>
            )}
          </Group>
        </Paper>
      )}

      {canOverlayOnPage && pageImageUrl && pageDimensions ? (
        <Paper
          p="md"
          withBorder
          style={{
            backgroundColor: 'var(--mp-surface)',
            display: 'flex',
            justifyContent: 'center',
          }}
        >
          <Box
            data-testid="redaccion-maqueta-page-stage"
            style={{
              position: 'relative',
              width: '100%',
              maxWidth: 720,
              aspectRatio: `${pageDimensions.width} / ${pageDimensions.height}`,
              backgroundColor: 'var(--mp-paper)',
              boxShadow: '0 4px 20px rgba(0, 0, 0, 0.12)',
              overflow: 'hidden',
            }}
          >
            <img
              src={pageImageUrl}
              alt={t('redaccion.maqueta.pagePreviewAlt')}
              data-testid="redaccion-maqueta-page-img"
              style={{
                display: 'block',
                width: '100%',
                height: '100%',
                objectFit: 'contain',
              }}
            />

            {framePreviews.map((entry) => {
              const placement = placementsById.get(entry.placementId);
              if (!placement || (!entry.blobUrl && !entry.errorReason)) {
                return null;
              }
              const leftPct = (placement.pos_left / pageDimensions.width) * 100;
              const topPct = (placement.pos_top / pageDimensions.height) * 100;
              const widthPct = (placement.width / pageDimensions.width) * 100;
              const heightPct = (placement.height / pageDimensions.height) * 100;
              const fieldName = isArticleField(entry.articleField)
                ? t(`redaccion.editor.fields.${entry.articleField}`)
                : t('redaccion.fitBar.wholeArticle');

              if (!entry.blobUrl && entry.errorReason) {
                return (
                  <Box
                    key={entry.placementId}
                    data-testid={`redaccion-maqueta-frame-error-${entry.placementId}`}
                    role="status"
                    style={{
                      position: 'absolute',
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      width: `${widthPct}%`,
                      height: `${heightPct}%`,
                      backgroundColor: 'rgba(255, 249, 219, 0.92)',
                      border: '1px dashed var(--mantine-color-sol-6)',
                      padding: 6,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      alignItems: 'center',
                      gap: 4,
                      overflow: 'hidden',
                      textAlign: 'center',
                    }}
                  >
                    <Badge
                      size="xs"
                      variant="light"
                      color="sol"
                      leftSection={<IconAlertTriangle size={11} />}
                    >
                      {fieldName}
                    </Badge>
                    <Text size="xs" c="dark" lineClamp={4} style={{ lineHeight: 1.25 }}>
                      {entry.errorReason}
                    </Text>
                  </Box>
                );
              }

              return (
                <img
                  key={entry.placementId}
                  src={entry.blobUrl ?? ''}
                  alt={t('redaccion.maqueta.framePreviewAlt', { field: fieldName })}
                  data-testid={`redaccion-maqueta-frame-${entry.placementId}`}
                  style={{
                    position: 'absolute',
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                    backgroundColor: 'var(--mp-paper)',
                    outline: '1px solid var(--mantine-color-conecta-5)',
                    objectFit: 'fill',
                  }}
                />
              );
            })}
          </Box>
        </Paper>
      ) : (
        <Stack gap="md" data-testid="redaccion-maqueta-frames-fallback">
          {pageImageUrl ? (
            <Paper p="md" withBorder style={{ backgroundColor: 'var(--mp-surface)' }}>
              <Text size="xs" fw={600} c="dimmed" mb="xs">
                {t('redaccion.maqueta.pageContextLabel')}
              </Text>
              <img
                src={pageImageUrl}
                alt={t('redaccion.maqueta.pagePreviewAlt')}
                data-testid="redaccion-maqueta-page-img"
                style={{ maxWidth: '100%', display: 'block', marginInline: 'auto' }}
              />
            </Paper>
          ) : null}

          {framePreviews.map((entry) => {
            const fieldName = isArticleField(entry.articleField)
              ? t(`redaccion.editor.fields.${entry.articleField}`)
              : t('redaccion.fitBar.wholeArticle');

            return (
              <Paper
                key={entry.placementId}
                p="md"
                withBorder
                style={{ backgroundColor: 'var(--mp-paper)' }}
              >
                <Group justify="space-between" mb="xs">
                  <Badge size="xs" variant="light" color="conecta">
                    {fieldName}
                  </Badge>
                  <Text size="xs" c="dimmed" className="mp-mono">
                    #{entry.placementId}
                  </Text>
                </Group>

                {entry.blobUrl ? (
                  <img
                    src={entry.blobUrl}
                    alt={t('redaccion.maqueta.framePreviewAlt', { field: fieldName })}
                    data-testid={`redaccion-maqueta-frame-${entry.placementId}`}
                    style={{ maxWidth: '100%', display: 'block' }}
                  />
                ) : entry.errorReason ? (
                  <Alert
                    color="sol"
                    variant="light"
                    data-testid={`redaccion-maqueta-frame-error-${entry.placementId}`}
                  >
                    {entry.errorReason}
                  </Alert>
                ) : null}
              </Paper>
            );
          })}
        </Stack>
      )}
    </Stack>
  );
}
