import { Anchor, Badge, Group, Loader, Stack, Text } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { ARTICLE_FIELD_LABELS, buildMaquetacionPath } from '@/features/maquetacion/constants';
import { readAssetUsageOptions } from '@/shared/api/generated/@tanstack/react-query.gen';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

export interface AssetUsagePanelProps {
  assetId: number;
  brandId: number | null;
}

/** Displays pages and dossiers where an asset is currently used (`GET /assets/{id}/usage`, API-10). */
export function AssetUsagePanel({ assetId, brandId }: AssetUsagePanelProps) {
  const usageQuery = useQuery({
    ...readAssetUsageOptions({ path: { asset_id: assetId } }),
    enabled: assetId > 0,
    retry: false,
  });

  if (usageQuery.isLoading) {
    return <Loader size="xs" color="conecta" />;
  }

  if (usageQuery.isError) {
    return <ProblemAlert error={usageQuery.error} onRetry={() => void usageQuery.refetch()} />;
  }

  const pages = usageQuery.data?.pages ?? [];
  const dossiers = usageQuery.data?.dossiers ?? [];

  return (
    <Stack gap="sm" data-testid="asset-usage-panel">
      <Stack gap={6}>
        <Text size="xs" fw={600} c="dimmed">
          Páginas ({pages.length})
        </Text>
        {pages.length === 0 ? (
          <Text size="xs" c="dimmed">
            No está colocado en ninguna página.
          </Text>
        ) : (
          pages.map((page) => {
            const fields = Array.from(
              new Set(
                page.placements
                  .map((p) => p.article_field)
                  .filter((f): f is string => Boolean(f)),
              ),
            );
            const href = buildMaquetacionPath(page.issue_page_id, page.issue_id, brandId);
            return (
              <Group key={page.issue_page_id} gap="xs" wrap="wrap" align="center">
                <Anchor
                  component="a"
                  size="xs"
                  fw={600}
                  href={href}
                  data-testid={`asset-usage-page-link-${page.issue_page_id}`}
                >
                  Pág. {page.page_number}
                </Anchor>
                {fields.map((field) => (
                  <Badge key={`${page.issue_page_id}-${field}`} size="xs" variant="light" color="gray">
                    {ARTICLE_FIELD_LABELS[field] ?? field}
                  </Badge>
                ))}
              </Group>
            );
          })
        )}
      </Stack>

      <Stack gap={6}>
        <Text size="xs" fw={600} c="dimmed">
          Dossiers ({dossiers.length})
        </Text>
        {dossiers.length === 0 ? (
          <Text size="xs" c="dimmed">
            No pertenece a ningún dossier.
          </Text>
        ) : (
          <Group gap={6} wrap="wrap">
            {dossiers.map((dossier) => (
              <Badge key={dossier.id} size="xs" variant="light" color="cielo">
                {dossier.name}
              </Badge>
            ))}
          </Group>
        )}
      </Stack>
    </Stack>
  );
}
