import {
  Alert,
  Badge,
  Box,
  Button,
  Group,
  Loader,
  Paper,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
} from '@mantine/core';
import {
  IconAlertCircle,
  IconDownload,
  IconExternalLink,
  IconFileTypePdf,
  IconLock,
  IconPhoto,
  IconRefresh,
} from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatArtifactBytes } from '@/features/flatplan/utils/layoutArtifacts';
import {
  downloadWebPdfBlob,
  fetchWebPdfBlob,
  isWebPdfCurrentForDocument,
} from '@/features/flatplan/utils/webCanvas';
import type { OutputRead, PageRead, RenditionRead, StateRead } from '@/shared/api/generated';
import {
  listBrandStatesOptions,
  listIssueStatesOptions,
  listRenditionsOptions,
  listVersionsOptions,
  listWebPdfsOptions,
  readAssetOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { readRenditionContent } from '@/shared/api/generated/sdk.gen';
import { normalizeProblem } from '@/shared/api/problem';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

interface PageInDesignDocumentPanelProps {
  issueId: number;
  brandId: number | null;
  page: PageRead;
}

function versionKey(major: number, minor: number): string {
  return `${major}.${minor}`;
}

function RenditionPreviewCard({
  assetId,
  rendition,
  index,
}: {
  assetId: number;
  rendition: RenditionRead;
  index: number;
}) {
  const { t } = useTranslation();

  const blobQuery = useQuery({
    queryKey: ['f25IndesignPreviewBlob', assetId, rendition.id],
    enabled: Boolean(assetId && rendition.id),
    retry: false,
    queryFn: async ({ signal }) => {
      const { data } = await readRenditionContent({
        path: { asset_id: assetId, rendition_id: rendition.id },
        parseAs: 'blob',
        signal,
        throwOnError: true,
      });
      return data instanceof Blob
        ? data
        : new Blob([data as unknown as BlobPart], { type: rendition.file_format });
    },
  });

  const previewUrl = useMemo(
    () => (blobQuery.data ? URL.createObjectURL(blobQuery.data) : null),
    [blobQuery.data],
  );

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  return (
    <Paper p="xs" withBorder style={{ borderColor: 'var(--mp-border)' }}>
      <Stack gap={6}>
        <Group justify="space-between" align="center">
          <Text size="xs" fw={600}>
            #{index + 1}
          </Text>
          <Badge size="xs" variant="light" className="mp-tabular">
            {formatArtifactBytes(rendition.file_size_bytes)}
          </Badge>
        </Group>

        {blobQuery.isLoading ? (
          <Skeleton height={120} />
        ) : blobQuery.isError ? (
          <ProblemAlert error={blobQuery.error} />
        ) : previewUrl ? (
          <Box
            style={{
              background: 'var(--mp-surface-sunken)',
              border: '1px solid var(--mp-border)',
              borderRadius: 4,
              padding: 4,
              display: 'flex',
              justifyContent: 'center',
            }}
          >
            <Box
              component="img"
              src={previewUrl}
              data-testid={`indesign-preview-img-${rendition.id}`}
              alt={t('indesignDoc.previewAlt', {
                index: index + 1,
                major: rendition.major_version,
                minor: rendition.minor_version,
              })}
              style={{ maxWidth: '100%', maxHeight: 180, objectFit: 'contain' }}
            />
          </Box>
        ) : (
          <Box p="sm" style={{ textAlign: 'center' }}>
            <IconPhoto size={20} opacity={0.5} />
          </Box>
        )}
      </Stack>
    </Paper>
  );
}

function SiblingWebPdfStatusBadge({ status }: { status: OutputRead['status'] }) {
  const color =
    status === 'ready'
      ? 'globo'
      : status === 'failed'
        ? 'peligro'
        : status === 'pending'
          ? 'sol'
          : 'neutral';
  return (
    <Badge size="xs" variant="light" color={color}>
      {status}
    </Badge>
  );
}

function LinkedInDesignDocumentPanel({
  issueId,
  brandId,
  page,
  layoutAssetId,
}: PageInDesignDocumentPanelProps & { layoutAssetId: number }) {
  const { t } = useTranslation();
  const [selectedVersionKey, setSelectedVersionKey] = useState<string | null>(null);
  const [pdfActionError, setPdfActionError] = useState<unknown>(null);

  const assetQuery = useQuery({
    ...readAssetOptions({ path: { asset_id: layoutAssetId } }),
    retry: false,
  });

  const versionsQuery = useQuery({
    ...listVersionsOptions({
      path: { asset_id: layoutAssetId },
      query: { limit: 50, offset: 0 },
    }),
    retry: false,
  });

  const effectiveBrandId = brandId ?? assetQuery.data?.brand_id ?? null;

  const brandStatesQuery = useQuery({
    ...listBrandStatesOptions({
      path: { brand_id: effectiveBrandId ?? 0 },
      query: { asset_type: 'layout' },
    }),
    enabled: Boolean(effectiveBrandId),
    retry: false,
  });

  const issueStatesQuery = useQuery({
    ...listIssueStatesOptions({
      path: { issue_id: issueId },
      query: { asset_type: 'layout' },
    }),
    enabled: Boolean(issueId),
    retry: false,
  });

  const sortedVersions = useMemo(() => {
    const items = versionsQuery.data?.items ?? [];
    return [...items].sort(
      (a, b) => b.major_version - a.major_version || b.minor_version - a.minor_version,
    );
  }, [versionsQuery.data?.items]);

  const latestVersion = useMemo(() => {
    if (assetQuery.data) {
      return {
        major_version: assetQuery.data.major_version,
        minor_version: assetQuery.data.minor_version,
      };
    }
    return sortedVersions[0] ?? null;
  }, [assetQuery.data, sortedVersions]);

  const selectedVersion = useMemo(() => {
    if (selectedVersionKey) {
      const matched = sortedVersions.find(
        (v) => versionKey(v.major_version, v.minor_version) === selectedVersionKey,
      );
      if (matched) return matched;
    }
    return sortedVersions[0] ?? latestVersion;
  }, [latestVersion, selectedVersionKey, sortedVersions]);

  const stateById = useMemo(() => {
    const map = new Map<number, StateRead>();
    for (const st of brandStatesQuery.data ?? []) {
      map.set(st.id, st);
    }
    for (const st of issueStatesQuery.data ?? []) {
      map.set(st.id, st);
    }
    return map;
  }, [brandStatesQuery.data, issueStatesQuery.data]);

  const effectiveStateId = assetQuery.data?.state_id ?? page.state_id ?? null;
  const currentState = effectiveStateId ? (stateById.get(effectiveStateId) ?? null) : null;
  const statesSettled =
    (!effectiveBrandId || !brandStatesQuery.isLoading) && (!issueId || !issueStatesQuery.isLoading);

  const renditionsQuery = useQuery({
    ...listRenditionsOptions({
      path: { asset_id: layoutAssetId },
      query: selectedVersion
        ? { major: selectedVersion.major_version, minor: selectedVersion.minor_version }
        : undefined,
    }),
    enabled: Boolean(selectedVersion),
    retry: false,
  });

  const webPdfsQuery = useQuery({
    ...listWebPdfsOptions({
      path: {
        asset_id: layoutAssetId,
        major: selectedVersion?.major_version ?? 0,
        minor: selectedVersion?.minor_version ?? 0,
      },
    }),
    enabled: Boolean(selectedVersion),
    retry: false,
    refetchInterval: (query) =>
      query.state.data?.some((item) => item.status === 'pending') ? 5000 : false,
  });

  const downloadMut = useMutation({
    mutationFn: async (mode: 'download' | 'open') => {
      if (!selectedVersion) {
        throw new Error('Missing selected version');
      }
      const blob = await fetchWebPdfBlob(
        layoutAssetId,
        selectedVersion.major_version,
        selectedVersion.minor_version,
        page.id,
      );
      if (mode === 'download') {
        downloadWebPdfBlob(
          page.id,
          selectedVersion.major_version,
          selectedVersion.minor_version,
          blob,
        );
      } else {
        const objectUrl = URL.createObjectURL(blob);
        window.open(objectUrl, '_blank', 'noopener,noreferrer');
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
      }
    },
    onSuccess: () => setPdfActionError(null),
    onError: (err) => setPdfActionError(err),
  });

  const previewRenditions = useMemo(() => {
    const list = renditionsQuery.data ?? [];
    const previews = list.filter((r) => r.rendition_type === 'preview');
    if (previews.length > 0) return previews;
    return list.filter((r) => r.rendition_type === 'thumb');
  }, [renditionsQuery.data]);

  const webPdfRows = useMemo(() => webPdfsQuery.data ?? [], [webPdfsQuery.data]);
  const pageWebPdf = useMemo(
    () => webPdfRows.find((row) => row.page_id === page.id) ?? null,
    [page.id, webPdfRows],
  );
  const siblingWebPdfs = useMemo(
    () => webPdfRows.filter((row) => row.page_id !== page.id),
    [page.id, webPdfRows],
  );

  const isLatestVersion = Boolean(
    selectedVersion &&
      latestVersion &&
      selectedVersion.major_version === latestVersion.major_version &&
      selectedVersion.minor_version === latestVersion.minor_version,
  );

  const isCurrentWebPdf =
    effectiveBrandId || issueId
      ? isWebPdfCurrentForDocument({
          selectedVersion,
          latestVersion,
          currentStateIsOutputTrigger: Boolean(currentState?.is_output_trigger),
        })
      : isLatestVersion;

  const versionSelectData = useMemo(() => {
    if (sortedVersions.length > 0) {
      return sortedVersions.map((v) => ({
        value: versionKey(v.major_version, v.minor_version),
        label: `${t('indesignDoc.versionLabel', {
          major: v.major_version,
          minor: v.minor_version,
        })}${v.is_permanent ? ` · ${t('indesignDoc.permanentBadge')}` : ''}`,
      }));
    }
    if (latestVersion) {
      return [
        {
          value: versionKey(latestVersion.major_version, latestVersion.minor_version),
          label: t('indesignDoc.versionLabel', {
            major: latestVersion.major_version,
            minor: latestVersion.minor_version,
          }),
        },
      ];
    }
    return [];
  }, [latestVersion, sortedVersions, t]);

  const renditionsProblem = renditionsQuery.isError ? normalizeProblem(renditionsQuery.error) : null;
  const webPdfsProblem = webPdfsQuery.isError ? normalizeProblem(webPdfsQuery.error) : null;

  return (
    <Stack gap="md" data-testid="indesign-document-panel">
      {/* Document summary header */}
      <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Stack gap="xs">
          {assetQuery.isLoading ? (
            <Skeleton height={36} />
          ) : assetQuery.isError ? (
            <ProblemAlert error={assetQuery.error} />
          ) : assetQuery.data ? (
            <Group justify="space-between" align="center" wrap="wrap">
              <Stack gap={2}>
                <Text size="sm" fw={600}>
                  {t('indesignDoc.documentHeader', {
                    id: assetQuery.data.id,
                    name: assetQuery.data.name,
                  })}
                </Text>
                <Group gap="xs" wrap="wrap">
                  <Badge size="xs" variant="light" className="mp-mono">
                    {t('indesignDoc.currentVersionBadge', {
                      major: assetQuery.data.major_version,
                      minor: assetQuery.data.minor_version,
                    })}
                  </Badge>
                  {currentState ? (
                    <Badge
                      size="xs"
                      variant="light"
                      style={{
                        borderColor: currentState.color,
                        color: currentState.color,
                      }}
                    >
                      {t('indesignDoc.stateLabel')}: {currentState.name}
                    </Badge>
                  ) : null}
                  {currentState?.is_output_trigger ? (
                    <Badge size="xs" color="globo" variant="light">
                      {t('indesignDoc.outputTriggerBadge')}
                    </Badge>
                  ) : null}
                </Group>
              </Stack>
            </Group>
          ) : null}

          {versionSelectData.length > 0 && selectedVersion ? (
            <Select
              size="xs"
              label={t('indesignDoc.versionSelector')}
              data={versionSelectData}
              value={versionKey(selectedVersion.major_version, selectedVersion.minor_version)}
              onChange={(val) => setSelectedVersionKey(val)}
            />
          ) : null}
        </Stack>
      </Paper>

      {/* Web PDF status block */}
      <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Stack gap="xs">
          <Group justify="space-between" align="center">
            <Text size="sm" fw={600}>
              {t('indesignDoc.webPdfTitle')}
            </Text>
            <Button
              size="xs"
              variant="subtle"
              leftSection={<IconRefresh size={14} />}
              loading={webPdfsQuery.isFetching}
              onClick={() => void webPdfsQuery.refetch()}
            >
              {t('indesignDoc.refreshStatus')}
            </Button>
          </Group>

          {pdfActionError ? <ProblemAlert error={pdfActionError} /> : null}

          {webPdfsQuery.isLoading || !statesSettled ? (
            <Skeleton height={64} />
          ) : webPdfsProblem ? (
            webPdfsProblem.status === 403 ? (
              <Alert
                color="sol"
                variant="light"
                icon={<IconLock size={16} />}
                role="alert"
                data-testid="indesign-web-pdf-forbidden"
              >
                {t('indesignDoc.webPdfForbidden')}
              </Alert>
            ) : (
              <ProblemAlert error={webPdfsQuery.error} />
            )
          ) : !pageWebPdf ? (
            <Text size="xs" c="dimmed" data-testid="indesign-web-pdf-empty">
              {t('indesignDoc.webPdfEmpty')}
            </Text>
          ) : pageWebPdf.status === 'not_required' ? null : pageWebPdf.status === 'pending' ? (
            <Paper
              p="sm"
              withBorder
              data-testid="indesign-web-pdf-pending"
              style={{
                borderColor: 'var(--mp-border)',
                backgroundColor: 'var(--mp-surface-sunken)',
              }}
            >
              <Group gap="xs" align="center">
                <Loader size="xs" />
                <Stack gap={2}>
                  <Text size="xs" fw={600}>
                    {t('indesignDoc.webPdfPending')}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {t('indesignDoc.webPdfPendingHint')}
                  </Text>
                </Stack>
              </Group>
            </Paper>
          ) : pageWebPdf.status === 'failed' ? (
            <Alert
              color="peligro"
              variant="light"
              icon={<IconAlertCircle size={18} />}
              role="alert"
              data-testid="indesign-web-pdf-failed"
            >
              <Stack gap={4}>
                <Text size="xs" fw={600}>
                  {t('indesignDoc.webPdfFailed')}
                </Text>
                {pageWebPdf.failure_code ? (
                  <Text size="xs" className="mp-mono">
                    {t('indesignDoc.webPdfFailureCode', { code: pageWebPdf.failure_code })}
                  </Text>
                ) : null}
                {pageWebPdf.failure_message ? (
                  <Text size="xs">{pageWebPdf.failure_message}</Text>
                ) : null}
                <Text size="xs" c="dimmed">
                  {t('indesignDoc.webPdfRetryHint')}
                </Text>
              </Stack>
            </Alert>
          ) : !isCurrentWebPdf ? (
            <Alert
              color="alerta"
              variant="light"
              icon={<IconAlertCircle size={18} />}
              role="alert"
              data-testid="indesign-web-pdf-not-current"
            >
              <Stack gap={4}>
                <Text size="xs" fw={600}>
                  {t('indesignDoc.webPdfNotCurrentWarning')}
                </Text>
                {pageWebPdf.size_bytes != null ? (
                  <Text size="xs" c="dimmed" className="mp-tabular">
                    {formatArtifactBytes(pageWebPdf.size_bytes)}
                  </Text>
                ) : null}
              </Stack>
            </Alert>
          ) : (
            <Paper
              p="sm"
              withBorder
              data-testid="indesign-web-pdf-ready"
              style={{
                borderColor: 'var(--mp-border)',
                backgroundColor: 'var(--mp-surface-sunken)',
              }}
            >
              <Stack gap="xs">
                <Group justify="space-between" align="center" wrap="wrap">
                  <Group gap="xs">
                    <IconFileTypePdf size={20} />
                    <Text size="xs" fw={600}>
                      {t('indesignDoc.webPdfReady')}
                    </Text>
                    <Badge size="xs" color="globo" variant="light">
                      {t('indesignDoc.webPdfCurrentBadge')}
                    </Badge>
                  </Group>
                  {pageWebPdf.size_bytes != null ? (
                    <Badge size="xs" variant="light" className="mp-tabular">
                      {formatArtifactBytes(pageWebPdf.size_bytes)}
                    </Badge>
                  ) : null}
                </Group>
                <Group gap="xs">
                  <Button
                    size="xs"
                    variant="default"
                    leftSection={<IconDownload size={14} />}
                    loading={downloadMut.isPending}
                    onClick={() => downloadMut.mutate('download')}
                  >
                    {t('indesignDoc.downloadWebPdf')}
                  </Button>
                  <Button
                    size="xs"
                    variant="subtle"
                    leftSection={<IconExternalLink size={14} />}
                    loading={downloadMut.isPending}
                    onClick={() => downloadMut.mutate('open')}
                  >
                    {t('indesignDoc.openWebPdf')}
                  </Button>
                </Group>
              </Stack>
            </Paper>
          )}

          {siblingWebPdfs.length > 0 ? (
            <Stack gap={4}>
              <Text size="xs" fw={600} c="dimmed">
                {t('indesignDoc.siblingPagesTitle')}
              </Text>
              <Group gap="xs" wrap="wrap">
                {siblingWebPdfs.map((row) => (
                  <Group key={row.page_id} gap={4}>
                    <Text size="xs">{t('indesignDoc.pageStatusRow', { folio: row.page_number })}</Text>
                    <SiblingWebPdfStatusBadge status={row.status} />
                  </Group>
                ))}
              </Group>
            </Stack>
          ) : null}
        </Stack>
      </Paper>

      {/* Page previews block */}
      <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Stack gap="xs">
          <Text size="sm" fw={600}>
            {t('indesignDoc.previewsTitle')}
          </Text>

          {renditionsQuery.isLoading ? (
            <Skeleton height={120} />
          ) : renditionsProblem ? (
            renditionsProblem.status === 403 ? (
              <Alert
                color="sol"
                variant="light"
                icon={<IconLock size={16} />}
                role="alert"
                data-testid="indesign-previews-forbidden"
              >
                {t('indesignDoc.previewPermissionNote')}
              </Alert>
            ) : (
              <ProblemAlert error={renditionsQuery.error} />
            )
          ) : previewRenditions.length === 0 ? (
            <Text size="xs" c="dimmed" data-testid="indesign-previews-empty">
              {t('indesignDoc.previewEmpty')}
            </Text>
          ) : (
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
              {previewRenditions.map((rendition, index) => (
                <RenditionPreviewCard
                  key={rendition.id}
                  assetId={layoutAssetId}
                  rendition={rendition}
                  index={index}
                />
              ))}
            </SimpleGrid>
          )}
        </Stack>
      </Paper>
    </Stack>
  );
}

/**
 * F25 viewer for `layout_engine = indesign` pages:
 * displays synchronized layout document state, version history, page previews (with Gap B6 403 fallback),
 * and per-version web PDF status/download guarded against stale versions or exited output states (Gap B8).
 */
export function PageInDesignDocumentPanel({
  issueId,
  brandId,
  page,
}: PageInDesignDocumentPanelProps) {
  const { t } = useTranslation();

  if (!page.layout_asset_id) {
    return (
      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }} data-testid="indesign-unlinked">
        <Stack gap={4}>
          <Text size="sm" fw={600}>
            {t('indesignDoc.unlinkedTitle')}
          </Text>
          <Text size="xs" c="dimmed">
            {t('indesignDoc.unlinkedHint')}
          </Text>
        </Stack>
      </Paper>
    );
  }

  return (
    <LinkedInDesignDocumentPanel
      issueId={issueId}
      brandId={brandId}
      page={page}
      layoutAssetId={page.layout_asset_id}
    />
  );
}
