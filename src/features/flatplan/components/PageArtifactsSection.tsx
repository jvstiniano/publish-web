import {
  Alert,
  Badge,
  Box,
  Button,
  FileButton,
  Group,
  Paper,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconAlertCircle,
  IconDownload,
  IconExternalLink,
  IconFileTypePdf,
  IconLock,
  IconPhoto,
  IconUpload,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type InputHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import {
  downloadPagePdfBlob,
  fetchPageArtifact,
  formatArtifactBytes,
  pageArtifactQueryKey,
  type LayoutArtifactKind,
} from '@/features/flatplan/utils/layoutArtifacts';
import type { PageRead } from '@/shared/api/generated';
import { putArtifactMutation } from '@/shared/api/generated/@tanstack/react-query.gen';
import { normalizeProblem } from '@/shared/api/problem';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { usePermissions } from '@/shared/permissions/usePermissions';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

function ArtifactUploadErrorAlert({ error }: { error: unknown }) {
  const { t } = useTranslation();
  if (!error) return null;

  const problem = normalizeProblem(error);
  if (problem.status === 413) {
    return (
      <Alert color="alerta" variant="light" icon={<IconAlertCircle size={18} />} role="alert">
        <Stack gap={4}>
          <Text size="xs" fw={600}>
            {t('layoutConnector.artifacts.fileTooLarge')}
          </Text>
          {problem.detail ? (
            <Text size="xs" c="dimmed" className="mp-mono">
              {problem.detail}
            </Text>
          ) : null}
        </Stack>
      </Alert>
    );
  }

  if (problem.status === 422) {
    return (
      <Alert color="alerta" variant="light" icon={<IconAlertCircle size={18} />} role="alert">
        <Stack gap={4}>
          <Text size="xs" fw={600}>
            {t('layoutConnector.artifacts.invalidArtifact')}
          </Text>
          {problem.detail ? (
            <Text size="xs" c="dimmed" className="mp-mono">
              {problem.detail}
            </Text>
          ) : null}
        </Stack>
      </Alert>
    );
  }

  return <ProblemAlert error={error} />;
}

interface PageArtifactsSectionProps {
  issueId: number;
  brandId: number | null;
  page: PageRead;
}

/**
 * F24 page deliverables (`GET`/`PUT /issue-pages/{page_id}/layout/artifacts/{kind}`):
 * displays authenticated preview image and PDF download/open actions, treating 404 as empty placeholder.
 */
export function PageArtifactsSection({ issueId, brandId, page }: PageArtifactsSectionProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const resetPreviewRef = useRef<(() => void) | null>(null);
  const resetPdfRef = useRef<(() => void) | null>(null);
  const [uploadError, setUploadError] = useState<unknown>(null);

  const permissions = usePermissions({
    brandId,
    issueId,
    sectionId: page.section_id,
    stateId: page.state_id,
  });
  const canRead = permissions.has('read');
  const canEditGeometry = permissions.has('edit_geometry');

  const previewQuery = useQuery({
    queryKey: pageArtifactQueryKey(page.id, 'preview'),
    queryFn: ({ signal }) => fetchPageArtifact(page.id, 'preview', signal),
    enabled: canRead,
    retry: false,
  });

  const pdfQuery = useQuery({
    queryKey: pageArtifactQueryKey(page.id, 'pdf'),
    queryFn: ({ signal }) => fetchPageArtifact(page.id, 'pdf', signal),
    enabled: canRead,
    retry: false,
  });

  const previewObjectUrl = useMemo(() => {
    if (previewQuery.data?.status !== 'found') return null;
    return URL.createObjectURL(previewQuery.data.blob);
  }, [previewQuery.data]);

  const pdfObjectUrl = useMemo(() => {
    if (pdfQuery.data?.status !== 'found') return null;
    return URL.createObjectURL(pdfQuery.data.blob);
  }, [pdfQuery.data]);

  useEffect(() => {
    return () => {
      if (previewObjectUrl) {
        URL.revokeObjectURL(previewObjectUrl);
      }
    };
  }, [previewObjectUrl]);

  useEffect(() => {
    return () => {
      if (pdfObjectUrl) {
        URL.revokeObjectURL(pdfObjectUrl);
      }
    };
  }, [pdfObjectUrl]);

  const uploadMut = useMutation({
    ...putArtifactMutation(),
    onSuccess: async (artifact, variables) => {
      setUploadError(null);
      if (variables.path.kind === 'preview') {
        resetPreviewRef.current?.();
      } else {
        resetPdfRef.current?.();
      }
      await Promise.all([
        invalidateQueryById(queryClient, 'readArtifact'),
        invalidateQueryById(queryClient, 'readPage'),
        invalidateQueryById(queryClient, 'readFlatplan'),
      ]);
      notifications.show({
        color: 'globo',
        message:
          artifact.kind === 'preview'
            ? t('layoutConnector.artifacts.previewUploaded')
            : t('layoutConnector.artifacts.pdfUploaded'),
      });
    },
    onError: (err, variables) => {
      setUploadError(err);
      if (variables.path.kind === 'preview') {
        resetPreviewRef.current?.();
      } else {
        resetPdfRef.current?.();
      }
    },
  });

  const handleUpload = (kind: LayoutArtifactKind, file: File | null) => {
    if (!file || !canEditGeometry) return;
    setUploadError(null);
    uploadMut.mutate({
      path: { page_id: page.id, kind },
      body: { file },
    });
  };

  if (permissions.isLoading) {
    return (
      <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Stack gap="xs">
          <Skeleton height={20} width="45%" />
          <Skeleton height={120} />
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

  const hasPreview = previewQuery.data?.status === 'found';
  const hasPdf = pdfQuery.data?.status === 'found';

  return (
    <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }} data-testid="f24-artifacts-section">
      <Stack gap="sm">
        <Group justify="space-between" align="center" wrap="wrap">
          <Text fw={600} size="sm">
            {t('layoutConnector.artifacts.title')}
          </Text>
          {!canEditGeometry ? (
            <Badge size="xs" color="sol" variant="light" leftSection={<IconLock size={12} />}>
              {t('layoutConnector.artifacts.noEditPermission')}
            </Badge>
          ) : null}
        </Group>

        <Text size="xs" c="dimmed">
          {t('layoutConnector.artifacts.workflowNote')}
        </Text>

        {uploadError ? <ArtifactUploadErrorAlert error={uploadError} /> : null}

        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          {/* Preview card */}
          <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
            <Stack gap="xs">
              <Group justify="space-between" align="center">
                <Text size="xs" fw={600}>
                  {t('layoutConnector.artifacts.previewTitle')}
                </Text>
                {previewQuery.data?.status === 'found' ? (
                  <Badge size="xs" variant="light" className="mp-tabular">
                    {formatArtifactBytes(previewQuery.data.sizeBytes)}
                  </Badge>
                ) : null}
              </Group>

              {previewQuery.isLoading ? (
                <Skeleton height={140} />
              ) : previewQuery.isError ? (
                <ProblemAlert error={previewQuery.error} />
              ) : hasPreview && previewObjectUrl ? (
                <Box
                  style={{
                    background: 'var(--mp-surface-sunken)',
                    border: '1px solid var(--mp-border)',
                    borderRadius: 4,
                    padding: 6,
                    display: 'flex',
                    justifyContent: 'center',
                  }}
                >
                  <Box
                    component="img"
                    src={previewObjectUrl}
                    alt={t('layoutConnector.artifacts.previewAlt', { folio: page.page_number })}
                    style={{ maxWidth: '100%', maxHeight: 200, objectFit: 'contain' }}
                  />
                </Box>
              ) : (
                <Box
                  p="md"
                  data-testid="artifact-preview-empty"
                  style={{
                    border: '1px dashed var(--mp-border-strong)',
                    borderRadius: 4,
                    background: 'var(--mp-surface-sunken)',
                    textAlign: 'center',
                  }}
                >
                  <Stack align="center" gap={6}>
                    <IconPhoto size={24} opacity={0.6} />
                    <Text size="xs" c="dimmed">
                      {t('layoutConnector.artifacts.previewEmpty')}
                    </Text>
                  </Stack>
                </Box>
              )}

              <Tooltip label={t('layoutConnector.artifacts.noEditPermission')} disabled={canEditGeometry}>
                <span>
                  <FileButton
                    resetRef={resetPreviewRef}
                    accept="image/jpeg,image/png,image/webp"
                    disabled={!canEditGeometry || uploadMut.isPending}
                    inputProps={
                      {
                        'data-testid': 'artifact-preview-input',
                        'aria-label': hasPreview
                          ? t('layoutConnector.artifacts.replacePreview')
                          : t('layoutConnector.artifacts.uploadPreview'),
                      } as InputHTMLAttributes<HTMLInputElement>
                    }
                    onChange={(file) => handleUpload('preview', file)}
                  >
                    {(props) => (
                      <Button
                        {...props}
                        size="xs"
                        variant="light"
                        leftSection={<IconUpload size={14} />}
                        loading={
                          uploadMut.isPending && uploadMut.variables?.path.kind === 'preview'
                        }
                        disabled={!canEditGeometry || uploadMut.isPending}
                        fullWidth
                      >
                        {hasPreview
                          ? t('layoutConnector.artifacts.replacePreview')
                          : t('layoutConnector.artifacts.uploadPreview')}
                      </Button>
                    )}
                  </FileButton>
                </span>
              </Tooltip>
            </Stack>
          </Paper>

          {/* PDF card */}
          <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
            <Stack gap="xs">
              <Group justify="space-between" align="center">
                <Text size="xs" fw={600}>
                  {t('layoutConnector.artifacts.pdfTitle')}
                </Text>
                {pdfQuery.data?.status === 'found' ? (
                  <Badge size="xs" variant="light" className="mp-tabular">
                    {formatArtifactBytes(pdfQuery.data.sizeBytes)}
                  </Badge>
                ) : null}
              </Group>

              {pdfQuery.isLoading ? (
                <Skeleton height={140} />
              ) : pdfQuery.isError ? (
                <ProblemAlert error={pdfQuery.error} />
              ) : pdfQuery.data?.status === 'found' ? (
                <Box
                  p="sm"
                  data-testid="artifact-pdf-ready"
                  style={{
                    border: '1px solid var(--mp-border)',
                    borderRadius: 4,
                    background: 'var(--mp-surface-sunken)',
                  }}
                >
                  <Stack gap="xs">
                    <Group gap="xs">
                      <IconFileTypePdf size={22} />
                      <Stack gap={0}>
                        <Text size="xs" fw={600} className="mp-mono">
                          page-{page.id}.pdf
                        </Text>
                        <Text size="xs" c="dimmed">
                          {pdfQuery.data.mediaType} · {formatArtifactBytes(pdfQuery.data.sizeBytes)}
                        </Text>
                      </Stack>
                    </Group>

                    <Group gap="xs">
                      <Button
                        size="xs"
                        variant="default"
                        leftSection={<IconDownload size={14} />}
                        onClick={() => {
                          if (pdfQuery.data?.status === 'found') {
                            downloadPagePdfBlob(page.id, pdfQuery.data.blob);
                          }
                        }}
                      >
                        {t('layoutConnector.artifacts.downloadPdf')}
                      </Button>
                      {pdfObjectUrl ? (
                        <Button
                          size="xs"
                          variant="subtle"
                          leftSection={<IconExternalLink size={14} />}
                          onClick={() =>
                            window.open(pdfObjectUrl, '_blank', 'noopener,noreferrer')
                          }
                        >
                          {t('layoutConnector.artifacts.openPdf')}
                        </Button>
                      ) : null}
                    </Group>
                  </Stack>
                </Box>
              ) : (
                <Box
                  p="md"
                  data-testid="artifact-pdf-empty"
                  style={{
                    border: '1px dashed var(--mp-border-strong)',
                    borderRadius: 4,
                    background: 'var(--mp-surface-sunken)',
                    textAlign: 'center',
                  }}
                >
                  <Stack align="center" gap={6}>
                    <IconFileTypePdf size={24} opacity={0.6} />
                    <Text size="xs" c="dimmed">
                      {t('layoutConnector.artifacts.pdfEmpty')}
                    </Text>
                  </Stack>
                </Box>
              )}

              <Tooltip label={t('layoutConnector.artifacts.noEditPermission')} disabled={canEditGeometry}>
                <span>
                  <FileButton
                    resetRef={resetPdfRef}
                    accept="application/pdf"
                    disabled={!canEditGeometry || uploadMut.isPending}
                    inputProps={
                      {
                        'data-testid': 'artifact-pdf-input',
                        'aria-label': hasPdf
                          ? t('layoutConnector.artifacts.replacePdf')
                          : t('layoutConnector.artifacts.uploadPdf'),
                      } as InputHTMLAttributes<HTMLInputElement>
                    }
                    onChange={(file) => handleUpload('pdf', file)}
                  >
                    {(props) => (
                      <Button
                        {...props}
                        size="xs"
                        variant="light"
                        leftSection={<IconUpload size={14} />}
                        loading={uploadMut.isPending && uploadMut.variables?.path.kind === 'pdf'}
                        disabled={!canEditGeometry || uploadMut.isPending}
                        fullWidth
                      >
                        {hasPdf
                          ? t('layoutConnector.artifacts.replacePdf')
                          : t('layoutConnector.artifacts.uploadPdf')}
                      </Button>
                    )}
                  </FileButton>
                </span>
              </Tooltip>
            </Stack>
          </Paper>
        </SimpleGrid>
      </Stack>
    </Paper>
  );
}
