import {
  Alert,
  Badge,
  Box,
  Button,
  Group,
  Paper,
  Skeleton,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import { IconDownload, IconFileTypePdf, IconLock, IconPlus } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ApprovedAdRef, PageRead, RenditionRead } from '@/shared/api/generated';
import {
  listRenditionsOptions,
  readContentOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { readRenditionContent } from '@/shared/api/generated/sdk.gen';
import { usePermissions } from '@/shared/permissions/usePermissions';
import { PaginationFooter } from '@/shared/ui/PaginationFooter';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

const DOSSIERS_PAGE_SIZE = 20;

function extensionForAdMime(mime: string): string {
  switch (mime) {
    case 'application/pdf':
      return 'pdf';
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/tiff':
      return 'tiff';
    case 'image/webp':
      return 'webp';
    default:
      return 'bin';
  }
}

interface ApprovedAdItemProps {
  ad: ApprovedAdRef;
  onQuickAddAd?: (ad: ApprovedAdRef) => void;
}

function ApprovedAdItem({ ad, onQuickAddAd }: ApprovedAdItemProps) {
  const { t } = useTranslation();
  const [downloadError, setDownloadError] = useState<unknown>(null);

  const renditionsQuery = useQuery({
    ...listRenditionsOptions({
      path: { asset_id: ad.artwork_asset_id },
      query: { major: ad.major_version, minor: ad.minor_version },
    }),
    retry: false,
  });

  const renditions = useMemo(() => renditionsQuery.data ?? [], [renditionsQuery.data]);
  const isPdf = ad.file_format === 'application/pdf';

  const previewTarget: RenditionRead | null = useMemo(() => {
    if (isPdf) return null;
    const thumb = renditions.find((r) => r.rendition_type === 'thumb');
    if (thumb) return thumb;
    const preview = renditions.find((r) => r.rendition_type === 'preview');
    if (preview) return preview;
    const native = renditions.find((r) => r.rendition_type === 'native');
    if (native && native.file_format.startsWith('image/')) return native;
    return null;
  }, [isPdf, renditions]);

  const nativeTarget = useMemo(
    () => renditions.find((r) => r.rendition_type === 'native') ?? renditions[0] ?? null,
    [renditions],
  );

  const previewBlobQuery = useQuery({
    queryKey: [
      'f24ApprovedAdPreviewBlob',
      ad.artwork_asset_id,
      ad.major_version,
      ad.minor_version,
      previewTarget?.id ?? 0,
    ],
    enabled: Boolean(previewTarget),
    retry: false,
    queryFn: async ({ signal }) => {
      if (!previewTarget) return null;
      const { data } = await readRenditionContent({
        path: { asset_id: ad.artwork_asset_id, rendition_id: previewTarget.id },
        parseAs: 'blob',
        signal,
        throwOnError: true,
      });
      return data instanceof Blob
        ? data
        : new Blob([data as unknown as BlobPart], { type: previewTarget.file_format });
    },
  });

  const previewObjectUrl = useMemo(
    () => (previewBlobQuery.data ? URL.createObjectURL(previewBlobQuery.data) : null),
    [previewBlobQuery.data],
  );

  useEffect(() => {
    return () => {
      if (previewObjectUrl) {
        URL.revokeObjectURL(previewObjectUrl);
      }
    };
  }, [previewObjectUrl]);

  const downloadMut = useMutation({
    mutationFn: async (target: RenditionRead) => {
      const { data } = await readRenditionContent({
        path: { asset_id: ad.artwork_asset_id, rendition_id: target.id },
        parseAs: 'blob',
        throwOnError: true,
      });
      const blob =
        data instanceof Blob
          ? data
          : new Blob([data as unknown as BlobPart], { type: target.file_format });
      const url = URL.createObjectURL(blob);
      try {
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `ad-booking-${ad.booking_id}-v${ad.major_version}.${ad.minor_version}.${extensionForAdMime(target.file_format)}`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      } finally {
        URL.revokeObjectURL(url);
      }
    },
    onSuccess: () => setDownloadError(null),
    onError: (err) => setDownloadError(err),
  });

  return (
    <Paper
      p="xs"
      withBorder
      data-testid={`catalog-ad-${ad.booking_id}`}
      style={{ borderColor: 'var(--mp-border)' }}
    >
      <Group justify="space-between" align="center" wrap="nowrap" gap="sm">
        <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
          {isPdf ? (
            <Box
              w={48}
              h={48}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 4,
                backgroundColor: 'var(--mp-surface-sunken)',
                border: '1px solid var(--mp-border)',
                flexShrink: 0,
              }}
            >
              <IconFileTypePdf size={22} />
            </Box>
          ) : previewObjectUrl ? (
            <Box
              component="img"
              src={previewObjectUrl}
              alt={t('layoutConnector.catalog.bookingLabel', { id: ad.booking_id })}
              w={48}
              h={48}
              style={{
                objectFit: 'cover',
                borderRadius: 4,
                border: '1px solid var(--mp-border)',
                flexShrink: 0,
              }}
            />
          ) : (
            <Skeleton w={48} h={48} radius="sm" animate={previewBlobQuery.isFetching} />
          )}

          <Stack gap={2} style={{ minWidth: 0 }}>
            <Group gap={6} wrap="wrap">
              <Text size="xs" fw={600}>
                {t('layoutConnector.catalog.bookingLabel', { id: ad.booking_id })}
              </Text>
              <Badge size="xs" variant="light">
                {t('layoutConnector.catalog.artworkVersion', {
                  assetId: ad.artwork_asset_id,
                  major: ad.major_version,
                  minor: ad.minor_version,
                })}
              </Badge>
              <Badge size="xs" variant="outline" color={isPdf ? 'sol' : 'gray'}>
                {isPdf ? t('layoutConnector.catalog.pdfBadge') : ad.file_format}
              </Badge>
            </Group>
            <Text size="xs" c="dimmed" className="mp-tabular">
              {t('layoutConnector.catalog.gridPlacement', {
                col: ad.grid_col_start ?? '—',
                row: ad.grid_row_start ?? '—',
                cols: ad.columns_width,
                mods: ad.modules_height,
              })}
            </Text>
          </Stack>
        </Group>

        <Group gap="xs" wrap="nowrap">
          {nativeTarget ? (
            <Button
              size="xs"
              variant="default"
              leftSection={<IconDownload size={14} />}
              loading={downloadMut.isPending}
              onClick={() => downloadMut.mutate(nativeTarget)}
            >
              {t('layoutConnector.catalog.downloadAdArt')}
            </Button>
          ) : null}

          {onQuickAddAd ? (
            <Button
              size="xs"
              variant="light"
              leftSection={<IconPlus size={14} />}
              onClick={() => onQuickAddAd(ad)}
            >
              {t('layoutConnector.catalog.addToSync')}
            </Button>
          ) : null}
        </Group>
      </Group>
      {downloadError ? (
        <Box mt="xs">
          <ProblemAlert error={downloadError} />
        </Box>
      ) : null}
    </Paper>
  );
}

interface PageLayoutCatalogSectionProps {
  issueId: number;
  brandId: number | null;
  page: PageRead;
  onQuickAddAd?: (ad: ApprovedAdRef) => void;
}

/**
 * F24 page content catalog (`GET /issue-pages/{page_id}/layout/content`):
 * displays paginated section dossiers (`limit`/`offset`) and placed approved ads with F16 renditions.
 */
export function PageLayoutCatalogSection({
  issueId,
  brandId,
  page,
  onQuickAddAd,
}: PageLayoutCatalogSectionProps) {
  const { t } = useTranslation();
  const [pagination, setPagination] = useState<{ pageId: number; offset: number }>({
    pageId: page.id,
    offset: 0,
  });
  const offset = pagination.pageId === page.id ? pagination.offset : 0;

  const permissions = usePermissions({
    brandId,
    issueId,
    sectionId: page.section_id,
    stateId: page.state_id,
  });
  const canRead = permissions.has('read');

  const contentQuery = useQuery({
    ...readContentOptions({
      path: { page_id: page.id },
      query: { limit: DOSSIERS_PAGE_SIZE, offset },
    }),
    enabled: canRead,
    retry: false,
  });

  if (permissions.isLoading) {
    return (
      <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Stack gap="xs">
          <Skeleton height={20} width="40%" />
          <Skeleton height={90} />
        </Stack>
      </Paper>
    );
  }

  if (!canRead) {
    return (
      <Alert color="sol" variant="light" icon={<IconLock size={16} />} role="alert">
        {t('layoutConnector.missingReadPermission')}
      </Alert>
    );
  }

  const dossiers = contentQuery.data?.dossiers;
  const approvedAds = contentQuery.data?.approved_ads ?? [];

  return (
    <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }} data-testid="f24-catalog-section">
      <Stack gap="md">
        <Text fw={600} size="sm">
          {t('layoutConnector.catalog.title')}
        </Text>

        {contentQuery.isError ? <ProblemAlert error={contentQuery.error} /> : null}

        {contentQuery.isLoading ? (
          <Stack gap="xs">
            <Skeleton height={28} />
            <Skeleton height={64} />
          </Stack>
        ) : (
          <>
            <Stack gap="xs">
              <Group justify="space-between">
                <Text size="xs" fw={600} c="dimmed">
                  {t('layoutConnector.catalog.dossiersTitle')}
                </Text>
                {dossiers ? (
                  <Badge size="xs" variant="light">
                    {dossiers.total}
                  </Badge>
                ) : null}
              </Group>

              {!dossiers || dossiers.items.length === 0 ? (
                <Text size="xs" c="dimmed">
                  {t('layoutConnector.catalog.dossiersEmpty')}
                </Text>
              ) : (
                <>
                  <Table striped highlightOnHover withTableBorder>
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>ID</Table.Th>
                        <Table.Th>{t('common.name')}</Table.Th>
                        <Table.Th>{t('layoutConnector.catalog.dossierSlugline')}</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {dossiers.items.map((dossier) => (
                        <Table.Tr key={dossier.id}>
                          <Table.Td className="mp-tabular">#{dossier.id}</Table.Td>
                          <Table.Td>{dossier.name}</Table.Td>
                          <Table.Td className="mp-mono">
                            <Text size="xs" c="dimmed">
                              {dossier.slugline}
                            </Text>
                          </Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                  <PaginationFooter
                    total={dossiers.total}
                    limit={dossiers.limit}
                    offset={dossiers.offset}
                    onChangeOffset={(nextOffset) =>
                      setPagination({ pageId: page.id, offset: nextOffset })
                    }
                  />
                </>
              )}
            </Stack>

            <Stack gap="xs">
              <Group justify="space-between">
                <Text size="xs" fw={600} c="dimmed">
                  {t('layoutConnector.catalog.adsTitle')}
                </Text>
                <Badge size="xs" variant="light">
                  {approvedAds.length}
                </Badge>
              </Group>
              <Text size="xs" c="dimmed">
                {t('layoutConnector.catalog.adsHelp')}
              </Text>

              {approvedAds.length === 0 ? (
                <Text size="xs" c="dimmed">
                  {t('layoutConnector.catalog.adsEmpty')}
                </Text>
              ) : (
                <Stack gap="xs">
                  {approvedAds.map((ad) => (
                    <ApprovedAdItem key={ad.booking_id} ad={ad} onQuickAddAd={onQuickAddAd} />
                  ))}
                </Stack>
              )}
            </Stack>
          </>
        )}
      </Stack>
    </Paper>
  );
}
