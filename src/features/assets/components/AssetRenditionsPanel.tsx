import {
  Alert,
  Badge,
  Box,
  Button,
  FileButton,
  Group,
  Paper,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Table,
  Text,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconDownload, IconPhoto, IconUpload } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { executeWithCheckoutRetry } from '@/features/assets/hooks/useAssetLock';
import type { AssetDetail, RenditionRead } from '@/shared/api/generated';
import {
  listRenditionsOptions,
  listVersionsOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { listRenditions, readRenditionContent, uploadAssetFile } from '@/shared/api/generated/sdk.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

interface ImageCredits {
  creator?: string | null;
  copyright?: string | null;
  credit?: string | null;
  caption?: string | null;
}

interface ImageTechnicalMetadata {
  width?: number | null;
  height?: number | null;
  dpi?: number | null;
  color_space?: string | null;
  credits?: ImageCredits | null;
}

function parseTechnicalMetadata(metadata: Record<string, unknown> | undefined): ImageTechnicalMetadata | null {
  if (!metadata || typeof metadata.image !== 'object' || metadata.image === null) {
    return null;
  }
  const raw = metadata.image as Record<string, unknown>;
  const rawCredits =
    typeof raw.credits === 'object' && raw.credits !== null
      ? (raw.credits as Record<string, unknown>)
      : null;

  return {
    width: typeof raw.width === 'number' ? raw.width : null,
    height: typeof raw.height === 'number' ? raw.height : null,
    dpi: typeof raw.dpi === 'number' ? raw.dpi : null,
    color_space: typeof raw.color_space === 'string' ? raw.color_space : null,
    credits: rawCredits
      ? {
          creator: typeof rawCredits.creator === 'string' ? rawCredits.creator : null,
          copyright: typeof rawCredits.copyright === 'string' ? rawCredits.copyright : null,
          credit: typeof rawCredits.credit === 'string' ? rawCredits.credit : null,
          caption: typeof rawCredits.caption === 'string' ? rawCredits.caption : null,
        }
      : null,
  };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function extensionForMime(mime: string): string {
  switch (mime) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/tiff':
      return 'tiff';
    case 'image/webp':
      return 'webp';
    case 'application/pdf':
      return 'pdf';
    default:
      return 'bin';
  }
}

/** Downloads a single rendition using authenticated fetch and triggers a browser file download. */
export async function downloadRenditionBlob(
  assetId: number,
  assetSluglineOrName: string,
  rendition: RenditionRead,
): Promise<void> {
  const { data } = await readRenditionContent({
    path: { asset_id: assetId, rendition_id: rendition.id },
    parseAs: 'blob',
    throwOnError: true,
  });
  const blob = data instanceof Blob ? data : new Blob([data as unknown as BlobPart], { type: rendition.file_format });
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    const baseName = assetSluglineOrName || `asset-${assetId}`;
    anchor.download = `${baseName}-v${rendition.major_version}.${rendition.minor_version}-${rendition.rendition_type}.${extensionForMime(rendition.file_format)}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Downloads the current native rendition for an asset via `listRenditions` + `readRenditionContent`. */
export async function downloadOriginalNativeRendition(asset: AssetDetail): Promise<boolean> {
  const { data: renditions } = await listRenditions({
    path: { asset_id: asset.id },
    throwOnError: true,
  });
  const nativeRendition = renditions.find((r) => r.rendition_type === 'native');
  if (!nativeRendition) {
    return false;
  }
  await downloadRenditionBlob(asset.id, asset.slugline || asset.name, nativeRendition);
  return true;
}

interface AssetRenditionsPanelProps {
  asset: AssetDetail;
  canEdit: boolean;
  canDownload: boolean;
  ensureCheckout?: () => Promise<unknown>;
}

/** F16 panel: file upload with checkout retry, async rendition polling, authenticated blob preview, historical versions, and read-only technical metadata. */
export function AssetRenditionsPanel({
  asset,
  canEdit,
  canDownload,
  ensureCheckout,
}: AssetRenditionsPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const resetFileRef = useRef<(() => void) | null>(null);

  const [selectedVersionKey, setSelectedVersionKey] = useState<string>('current');
  const [uploadError, setUploadError] = useState<unknown>(null);
  const [downloadError, setDownloadError] = useState<unknown>(null);
  const [pendingUploadState, setPendingUploadState] = useState<{
    assetId: number;
    major: number;
    minor: number;
    jobId: number;
  } | null>(null);
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);

  const versionsQuery = useQuery(
    listVersionsOptions({
      path: { asset_id: asset.id },
      query: { limit: 50, offset: 0 },
    }),
  );

  const parsedVersionQuery = useMemo(() => {
    if (selectedVersionKey === 'current') {
      return undefined;
    }
    const [majorStr, minorStr] = selectedVersionKey.split('.');
    const major = Number(majorStr);
    const minor = Number(minorStr);
    if (Number.isNaN(major) || Number.isNaN(minor)) {
      return undefined;
    }
    return { major, minor };
  }, [selectedVersionKey]);

  const isViewingCurrent =
    selectedVersionKey === 'current' ||
    (parsedVersionQuery?.major === asset.major_version &&
      parsedVersionQuery?.minor === asset.minor_version);

  const renditionsQuery = useQuery({
    ...listRenditionsOptions({
      path: { asset_id: asset.id },
      query: parsedVersionQuery,
    }),
    refetchInterval: (query) => {
      if (!isViewingCurrent) return false;
      const list = query.state.data ?? [];
      const native = list.find((r) => r.rendition_type === 'native');
      const hasDerived = list.some(
        (r) => r.rendition_type === 'thumb' || r.rendition_type === 'preview',
      );
      const isPendingForThisAsset = pendingUploadState?.assetId === asset.id;

      // PDF ad assets complete native-only without image previews.
      if (native?.file_format === 'application/pdf') {
        return false;
      }

      if (isPendingForThisAsset && (!native || native.width === null || !hasDerived)) {
        return 400;
      }

      if (
        asset.asset_type === 'image' &&
        native &&
        (native.width === null || !hasDerived)
      ) {
        return 800;
      }

      return false;
    },
  });

  const renditions = useMemo(() => renditionsQuery.data ?? [], [renditionsQuery.data]);
  const nativeRendition = renditions.find((r) => r.rendition_type === 'native') ?? null;
  const hasThumbOrPreview = renditions.some(
    (r) => r.rendition_type === 'thumb' || r.rendition_type === 'preview',
  );

  const isExpectingDerivedRenditions =
    isViewingCurrent &&
    nativeRendition?.file_format !== 'application/pdf' &&
    ((pendingUploadState?.assetId === asset.id &&
      (!nativeRendition || nativeRendition.width === null || !hasThumbOrPreview)) ||
      (asset.asset_type === 'image' &&
        Boolean(nativeRendition) &&
        (nativeRendition?.width === null || !hasThumbOrPreview)));

  // Refresh asset detail once image_rendition populates native dimensions / metadata.image.
  useEffect(() => {
    if (
      pendingUploadState?.assetId === asset.id &&
      nativeRendition &&
      nativeRendition.width !== null &&
      (nativeRendition.file_format === 'application/pdf' || hasThumbOrPreview)
    ) {
      setPendingUploadState(null);
      void invalidateQueryById(queryClient, 'readAsset');
    }
  }, [asset.id, hasThumbOrPreview, nativeRendition, pendingUploadState, queryClient]);

  const previewTarget = useMemo(() => {
    const preview = renditions.find((r) => r.rendition_type === 'preview');
    if (preview) return preview;
    const thumb = renditions.find((r) => r.rendition_type === 'thumb');
    if (thumb) return thumb;
    if (nativeRendition && nativeRendition.file_format.startsWith('image/')) {
      return nativeRendition;
    }
    return null;
  }, [nativeRendition, renditions]);

  const previewContentQuery = useQuery({
    queryKey: ['assetRenditionPreviewBlob', asset.id, previewTarget?.id ?? 0],
    enabled: Boolean(previewTarget),
    queryFn: async ({ signal }) => {
      if (!previewTarget) return null;
      const { data } = await readRenditionContent({
        path: { asset_id: asset.id, rendition_id: previewTarget.id },
        parseAs: 'blob',
        signal,
        throwOnError: true,
      });
      return data instanceof Blob
        ? data
        : new Blob([data as unknown as BlobPart], { type: previewTarget.file_format });
    },
  });

  useEffect(() => {
    const blob = previewContentQuery.data;
    if (!blob) {
      setPreviewObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(blob);
    setPreviewObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [previewContentQuery.data]);

  const uploadMut = useMutation({
    mutationFn: (file: File) =>
      executeWithCheckoutRetry(ensureCheckout, async () => {
        const { data } = await uploadAssetFile({
          path: { asset_id: asset.id },
          body: { file },
          throwOnError: true,
        });
        return data;
      }),
    onSuccess: async (accepted) => {
      setUploadError(null);
      setSelectedVersionKey('current');
      setPendingUploadState({
        assetId: asset.id,
        major: accepted.version.major_version,
        minor: accepted.version.minor_version,
        jobId: accepted.job_id,
      });
      await Promise.all([
        invalidateQueryById(queryClient, 'readAsset'),
        invalidateQueryById(queryClient, 'listAssets'),
        invalidateQueryById(queryClient, 'listVersions'),
        invalidateQueryById(queryClient, 'listRenditions'),
      ]);
      notifications.show({
        color: 'globo',
        message: t('assets.renditions.uploadSuccess', {
          major: accepted.version.major_version,
          minor: accepted.version.minor_version,
        }),
      });
      resetFileRef.current?.();
    },
    onError: (err) => {
      setUploadError(err);
      resetFileRef.current?.();
    },
  });

  const downloadMut = useMutation({
    mutationFn: (rendition: RenditionRead) =>
      downloadRenditionBlob(asset.id, asset.slugline || asset.name, rendition),
    onError: (err) => setDownloadError(err),
  });

  const technicalMeta = useMemo(
    () => (isViewingCurrent ? parseTechnicalMetadata(asset.metadata) : null),
    [asset.metadata, isViewingCurrent],
  );

  const versionOptions = useMemo(() => {
    const currentOpt = {
      value: 'current',
      label: t('assets.renditions.currentVersionOption', {
        major: asset.major_version,
        minor: asset.minor_version,
      }),
    };
    const historical = (versionsQuery.data?.items ?? [])
      .filter(
        (v) => !(v.major_version === asset.major_version && v.minor_version === asset.minor_version),
      )
      .map((v) => ({
        value: `${v.major_version}.${v.minor_version}`,
        label: t('assets.versionBadge', {
          major: v.major_version,
          minor: v.minor_version,
        }),
      }));
    return [currentOpt, ...historical];
  }, [asset.major_version, asset.minor_version, t, versionsQuery.data?.items]);

  const acceptMime =
    asset.asset_type === 'ad'
      ? 'image/jpeg,image/png,image/tiff,image/webp,application/pdf'
      : 'image/jpeg,image/png,image/tiff,image/webp';

  return (
    <Stack gap="md">
      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Stack gap="sm">
          <Group justify="space-between" align="flex-end" wrap="wrap">
            <Box>
              <Text fw={600} size="sm">
                {t('assets.renditions.title')}
              </Text>
              <Text size="xs" c="dimmed">
                {t('assets.renditions.uploadHint')}
              </Text>
            </Box>

            <Group gap="xs" wrap="wrap">
              <Select
                aria-label={t('assets.renditions.versionSelect')}
                size="xs"
                w={200}
                data={versionOptions}
                value={selectedVersionKey}
                onChange={(val) => setSelectedVersionKey(val ?? 'current')}
              />

              <Tooltip label={t('assets.noPermEdit')} disabled={canEdit}>
                <span>
                  <FileButton
                    resetRef={resetFileRef}
                    accept={acceptMime}
                    disabled={!canEdit || uploadMut.isPending}
                    inputProps={{
                      'data-testid': 'rendition-file-input',
                      'aria-label': t('assets.renditions.uploadAction'),
                    }}
                    onChange={(file) => {
                      if (file) {
                        uploadMut.mutate(file);
                      }
                    }}
                  >
                    {(props) => (
                      <Button
                        {...props}
                        size="xs"
                        leftSection={<IconUpload size={14} />}
                        disabled={!canEdit}
                        loading={uploadMut.isPending}
                      >
                        {t('assets.renditions.uploadAction')}
                      </Button>
                    )}
                  </FileButton>
                </span>
              </Tooltip>
            </Group>
          </Group>

          {uploadError ? <ProblemAlert error={uploadError} /> : null}
          {downloadError ? <ProblemAlert error={downloadError} /> : null}

          {isExpectingDerivedRenditions ? (
            <Alert color="sol" icon={<IconPhoto size={16} />}>
              <Text size="sm">{t('assets.renditions.processing')}</Text>
            </Alert>
          ) : null}

          {renditionsQuery.isPending ? (
            <Skeleton height={180} />
          ) : renditionsQuery.isError ? (
            <ProblemAlert
              error={renditionsQuery.error}
              onRetry={() => void renditionsQuery.refetch()}
            />
          ) : renditions.length === 0 ? (
            <Text size="sm" c="dimmed">
              {t('assets.renditions.noFileYet')}
            </Text>
          ) : (
            <Stack gap="md">
              {previewTarget ? (
                <Box
                  p="xs"
                  style={{
                    border: '1px solid var(--mp-border)',
                    borderRadius: 'var(--mantine-radius-sm)',
                    background: 'var(--mp-surface-sunken)',
                    textAlign: 'center',
                  }}
                >
                  {previewContentQuery.isPending ? (
                    <Skeleton height={220} />
                  ) : previewObjectUrl ? (
                    <img
                      src={previewObjectUrl}
                      alt={t('assets.renditions.previewAlt', { name: asset.name })}
                      style={{
                        maxWidth: '100%',
                        maxHeight: 340,
                        objectFit: 'contain',
                        borderRadius: 'var(--mantine-radius-xs)',
                      }}
                    />
                  ) : (
                    <Text size="xs" c="dimmed">
                      {t('assets.renditions.noPreviewAvailable')}
                    </Text>
                  )}
                </Box>
              ) : (
                <Text size="xs" c="dimmed">
                  {t('assets.renditions.noPreviewAvailable')}
                </Text>
              )}

              <Table striped highlightOnHover withTableBorder>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{t('common.name')}</Table.Th>
                    <Table.Th>MIME</Table.Th>
                    <Table.Th>{t('assets.renditions.dimensions')}</Table.Th>
                    <Table.Th>{t('assets.renditions.dpi')}</Table.Th>
                    <Table.Th>Bytes</Table.Th>
                    <Table.Th>{t('common.actions')}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {renditions.map((r) => {
                    const isNative = r.rendition_type === 'native';
                    const downloadAllowed = isNative ? canDownload : true;
                    const typeLabel =
                      r.rendition_type === 'native' ||
                      r.rendition_type === 'thumb' ||
                      r.rendition_type === 'preview'
                        ? t(`assets.renditions.types.${r.rendition_type}`)
                        : r.rendition_type;
                    return (
                      <Table.Tr key={r.id}>
                        <Table.Td>
                          <Badge
                            size="xs"
                            variant={isNative ? 'filled' : 'light'}
                            color={isNative ? 'conecta' : 'gray'}
                          >
                            {typeLabel}
                          </Badge>
                        </Table.Td>
                        <Table.Td className="mp-mono">{r.file_format}</Table.Td>
                        <Table.Td className="mp-tabular">
                          {r.width !== null && r.height !== null ? `${r.width} × ${r.height}` : '—'}
                        </Table.Td>
                        <Table.Td className="mp-tabular">
                          {r.dpi !== null ? `${r.dpi} dpi` : '—'}
                        </Table.Td>
                        <Table.Td className="mp-tabular">{formatBytes(r.file_size_bytes)}</Table.Td>
                        <Table.Td>
                          <Tooltip label={t('assets.noPermDownload')} disabled={downloadAllowed}>
                            <span>
                              <Button
                                size="xs"
                                variant="subtle"
                                leftSection={<IconDownload size={14} />}
                                disabled={!downloadAllowed}
                                loading={downloadMut.isPending}
                                onClick={() => downloadMut.mutate(r)}
                              >
                                {t('assets.renditions.downloadAction')}
                              </Button>
                            </span>
                          </Tooltip>
                        </Table.Td>
                      </Table.Tr>
                    );
                  })}
                </Table.Tbody>
              </Table>
            </Stack>
          )}
        </Stack>
      </Paper>

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Stack gap="xs">
          <Text fw={600} size="sm">
            {t('assets.renditions.technicalTitle')}
          </Text>

          {!technicalMeta ? (
            <Text size="sm" c="dimmed">
              {t('assets.renditions.noTechnicalData')}
            </Text>
          ) : (
            <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
              <Box>
                <Text size="xs" c="dimmed">
                  {t('assets.renditions.dimensions')}
                </Text>
                <Text size="sm" fw={500} className="mp-tabular">
                  {technicalMeta.width !== null && technicalMeta.height !== null
                    ? `${technicalMeta.width} × ${technicalMeta.height} px`
                    : '—'}
                </Text>
              </Box>
              <Box>
                <Text size="xs" c="dimmed">
                  {t('assets.renditions.dpi')}
                </Text>
                <Text size="sm" fw={500} className="mp-tabular">
                  {technicalMeta.dpi !== null && technicalMeta.dpi !== undefined
                    ? `${technicalMeta.dpi} dpi`
                    : '—'}
                </Text>
              </Box>
              <Box>
                <Text size="xs" c="dimmed">
                  {t('assets.renditions.colorSpace')}
                </Text>
                <Text size="sm" fw={500}>
                  {technicalMeta.color_space ?? '—'}
                </Text>
              </Box>

              {technicalMeta.credits?.creator ? (
                <Box>
                  <Text size="xs" c="dimmed">
                    {t('assets.renditions.creditsCreator')}
                  </Text>
                  <Text size="sm">{technicalMeta.credits.creator}</Text>
                </Box>
              ) : null}
              {technicalMeta.credits?.copyright ? (
                <Box>
                  <Text size="xs" c="dimmed">
                    {t('assets.renditions.creditsCopyright')}
                  </Text>
                  <Text size="sm">{technicalMeta.credits.copyright}</Text>
                </Box>
              ) : null}
              {technicalMeta.credits?.credit ? (
                <Box>
                  <Text size="xs" c="dimmed">
                    {t('assets.renditions.creditsCredit')}
                  </Text>
                  <Text size="sm">{technicalMeta.credits.credit}</Text>
                </Box>
              ) : null}
              {technicalMeta.credits?.caption ? (
                <Box style={{ gridColumn: '1 / -1' }}>
                  <Text size="xs" c="dimmed">
                    {t('assets.renditions.creditsCaption')}
                  </Text>
                  <Text size="sm">{technicalMeta.credits.caption}</Text>
                </Box>
              ) : null}
            </SimpleGrid>
          )}
        </Stack>
      </Paper>
    </Stack>
  );
}
