import {
  Alert,
  Badge,
  Box,
  Button,
  Center,
  Container,
  Group,
  Paper,
  Skeleton,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { IconAlertTriangle, IconCheck, IconDownload, IconKey, IconX } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  content as fetchPublicApprovalContent,
  decide as submitPublicApprovalDecision,
  read as readPublicApproval,
  verify as verifyPublicApprovalCode,
} from '@/shared/api/generated/sdk.gen';
import { normalizeProblem } from '@/shared/api/problem';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

interface PublicAdApprovalPageProps {
  uid: string;
}

function extractVerifyToken(data: unknown): string | null {
  if (typeof data === 'string' && data.length > 0) {
    return data;
  }
  if (typeof data === 'object' && data !== null) {
    const rec = data as Record<string, unknown>;
    for (const key of ['access_token', 'token', 'bearer_token']) {
      if (typeof rec[key] === 'string' && (rec[key] as string).length > 0) {
        return rec[key] as string;
      }
    }
  }
  return null;
}

/** Public external customer artwork review portal (`/ad-approvals/$uid`, no internal account required). */
export function PublicAdApprovalPage({ uid }: PublicAdApprovalPageProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const [code, setCode] = useState('');
  const [verifyToken, setVerifyToken] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<unknown>(null);
  const [comment, setComment] = useState('');
  const [decisionError, setDecisionError] = useState<unknown>(null);
  const [decidedResult, setDecidedResult] = useState<Record<string, unknown> | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState<string | null>(null);

  const authHeaders = verifyToken ? { authorization: `Bearer ${verifyToken}` } : undefined;

  const verifyMut = useMutation({
    mutationFn: async (verificationCode: string) => {
      const { data } = await verifyPublicApprovalCode({
        path: { uid },
        body: { code: verificationCode.trim() },
        throwOnError: true,
      });
      const token = extractVerifyToken(data);
      if (!token) {
        throw new Error('Verification token missing in server response');
      }
      return token;
    },
    onSuccess: (token) => {
      setVerifyError(null);
      setVerifyToken(token);
    },
    onError: (err) => setVerifyError(err),
  });

  const detailQuery = useQuery({
    queryKey: ['publicAdApproval', uid, verifyToken],
    enabled: Boolean(verifyToken),
    retry: false,
    queryFn: async ({ signal }) => {
      const { data } = await readPublicApproval({
        path: { uid },
        headers: authHeaders,
        signal,
        throwOnError: true,
      });
      return data;
    },
  });

  const contentQuery = useQuery({
    queryKey: ['publicAdApprovalContent', uid, verifyToken],
    enabled: Boolean(verifyToken),
    retry: false,
    queryFn: async ({ signal }) => {
      const { data, response } = await fetchPublicApprovalContent({
        path: { uid },
        headers: authHeaders,
        parseAs: 'blob',
        signal,
        throwOnError: true,
      });
      const mime =
        response?.headers.get('content-type') ??
        (data instanceof Blob ? data.type : '') ??
        'application/octet-stream';
      const blob =
        data instanceof Blob ? data : new Blob([data as unknown as BlobPart], { type: mime });
      return { blob, mime };
    },
  });

  useEffect(() => {
    const payload = contentQuery.data;
    if (!payload) {
      setPreviewUrl(null);
      setPreviewMime(null);
      return;
    }
    const url = URL.createObjectURL(payload.blob);
    setPreviewUrl(url);
    setPreviewMime(payload.mime);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [contentQuery.data]);

  const decideMut = useMutation({
    mutationFn: async (decision: 'approved' | 'rejected') => {
      const { data } = await submitPublicApprovalDecision({
        path: { uid },
        headers: authHeaders,
        body: {
          decision,
          comment: comment.trim() || null,
        },
        throwOnError: true,
      });
      return data;
    },
    onSuccess: async (data) => {
      setDecisionError(null);
      setDecidedResult(
        data && typeof data === 'object' ? (data as Record<string, unknown>) : { decision: 'saved' },
      );
      await queryClient.invalidateQueries({ queryKey: ['publicAdApproval', uid] });
    },
    onError: (err) => setDecisionError(err),
  });

  const detailRecord =
    detailQuery.data && typeof detailQuery.data === 'object'
      ? (detailQuery.data as Record<string, unknown>)
      : null;

  const isTokenUnauthorized =
    (detailQuery.isError && normalizeProblem(detailQuery.error).status === 401) ||
    (decisionError !== null && normalizeProblem(decisionError).status === 401);

  const effectiveDecision =
    (typeof decidedResult?.decision === 'string' ? decidedResult.decision : null) ??
    (typeof detailRecord?.decision === 'string' ? detailRecord.decision : null);

  const advertiserName =
    typeof detailRecord?.advertiser_name === 'string' ? detailRecord.advertiser_name : uid;
  const versionLabel =
    typeof detailRecord?.version === 'string'
      ? detailRecord.version
      : typeof detailRecord?.major_version === 'number' &&
          typeof detailRecord?.minor_version === 'number'
        ? `v${detailRecord.major_version}.${detailRecord.minor_version}`
        : null;
  const isTechnicallyInvalid = detailRecord?.is_valid === false;

  const handleDownloadContent = () => {
    if (!contentQuery.data) return;
    const url = URL.createObjectURL(contentQuery.data.blob);
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = `ad-approval-${uid}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  return (
    <Center mih="100vh" p="md" style={{ background: 'var(--mp-surface-sunken)' }}>
      <Container size="sm" w="100%">
        <Paper p="xl" withBorder style={{ borderColor: 'var(--mp-border)' }}>
          <Stack gap="md">
            <Box>
              <Title order={2}>{t('advertising.publicApproval.title')}</Title>
              <Text size="xs" c="dimmed" className="mp-mono">
                {t('advertising.publicApproval.subtitle', { uid })}
              </Text>
            </Box>

            {!verifyToken ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!code.trim()) return;
                  verifyMut.mutate(code);
                }}
                noValidate
              >
                <Stack gap="sm">
                  <Text size="sm">{t('advertising.publicApproval.codePrompt')}</Text>
                  <TextInput
                    label={t('advertising.publicApproval.codeLabel')}
                    placeholder="000000"
                    maxLength={12}
                    value={code}
                    onChange={(e) => setCode(e.currentTarget.value)}
                  />
                  {verifyError ? <ProblemAlert error={verifyError} /> : null}
                  <Group justify="flex-end">
                    <Button
                      type="submit"
                      leftSection={<IconKey size={15} />}
                      loading={verifyMut.isPending}
                      disabled={!code.trim()}
                    >
                      {t('advertising.publicApproval.verifyAction')}
                    </Button>
                  </Group>
                </Stack>
              </form>
            ) : isTokenUnauthorized ? (
              <Stack gap="sm">
                <Alert color="alerta" icon={<IconAlertTriangle size={16} />}>
                  <Text size="sm">{t('advertising.publicApproval.tokenExpired')}</Text>
                </Alert>
                <Button
                  variant="light"
                  onClick={() => {
                    setVerifyToken(null);
                    setDecisionError(null);
                  }}
                >
                  {t('advertising.publicApproval.reverifyAction')}
                </Button>
              </Stack>
            ) : detailQuery.isPending ? (
              <Skeleton height={160} />
            ) : detailQuery.isError ? (
              <ProblemAlert
                error={detailQuery.error}
                onRetry={() => void detailQuery.refetch()}
              />
            ) : (
              <Stack gap="md">
                <Group justify="space-between" wrap="wrap">
                  <Text fw={600} size="lg">
                    {advertiserName}
                  </Text>
                  {versionLabel ? (
                    <Badge color="conecta" variant="light" className="mp-tabular">
                      {versionLabel}
                    </Badge>
                  ) : null}
                </Group>

                {isTechnicallyInvalid ? (
                  <Alert color="alerta" icon={<IconAlertTriangle size={16} />}>
                    <Text size="sm">{t('advertising.publicApproval.technicalInvalidWarning')}</Text>
                  </Alert>
                ) : null}

                <Box
                  p="sm"
                  style={{
                    border: '1px solid var(--mp-border)',
                    borderRadius: 'var(--mantine-radius-sm)',
                    background: 'var(--mp-surface-sunken)',
                    textAlign: 'center',
                  }}
                >
                  {contentQuery.isPending ? (
                    <Skeleton height={180} />
                  ) : previewUrl && previewMime?.startsWith('image/') ? (
                    <img
                      src={previewUrl}
                      alt={t('advertising.publicApproval.previewAlt', {
                        advertiser: advertiserName,
                      })}
                      style={{ maxWidth: '100%', maxHeight: 360, objectFit: 'contain' }}
                    />
                  ) : null}

                  <Group justify="center" mt="xs">
                    <Button
                      size="xs"
                      variant="default"
                      leftSection={<IconDownload size={14} />}
                      disabled={!contentQuery.data}
                      onClick={handleDownloadContent}
                    >
                      {t('advertising.publicApproval.downloadAction')}
                    </Button>
                  </Group>
                </Box>

                {effectiveDecision ? (
                  <Alert
                    color={effectiveDecision === 'approved' ? 'globo' : 'alerta'}
                    icon={effectiveDecision === 'approved' ? <IconCheck size={16} /> : <IconX size={16} />}
                  >
                    <Stack gap={4}>
                      <Text size="sm" fw={600}>
                        {t('advertising.publicApproval.decisionRecorded', {
                          decision: effectiveDecision,
                        })}
                      </Text>
                      {typeof (decidedResult?.comment ?? detailRecord?.comment) === 'string' &&
                      (decidedResult?.comment ?? detailRecord?.comment) ? (
                        <Text size="xs">
                          {String(decidedResult?.comment ?? detailRecord?.comment)}
                        </Text>
                      ) : null}
                    </Stack>
                  </Alert>
                ) : (
                  <Stack gap="sm">
                    <Textarea
                      label={t('advertising.publicApproval.commentLabel')}
                      rows={3}
                      value={comment}
                      onChange={(e) => setComment(e.currentTarget.value)}
                    />
                    {decisionError ? <ProblemAlert error={decisionError} /> : null}
                    <Group justify="flex-end">
                      <Button
                        color="alerta"
                        variant="light"
                        leftSection={<IconX size={15} />}
                        loading={decideMut.isPending}
                        onClick={() => decideMut.mutate('rejected')}
                      >
                        {t('advertising.publicApproval.rejectAction')}
                      </Button>
                      <Button
                        color="globo"
                        leftSection={<IconCheck size={15} />}
                        loading={decideMut.isPending}
                        onClick={() => decideMut.mutate('approved')}
                      >
                        {t('advertising.publicApproval.approveAction')}
                      </Button>
                    </Group>
                  </Stack>
                )}
              </Stack>
            )}
          </Stack>
        </Paper>
      </Container>
    </Center>
  );
}
