import {
  Alert,
  Badge,
  Box,
  Button,
  Divider,
  Group,
  Modal,
  Select,
  Skeleton,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconAlertTriangle, IconCheck, IconLink, IconMailForward } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { BookingRead } from '@/shared/api/generated';
import {
  approvalStatusOptions,
  attachArtworkMutation,
  listAssetsOptions,
  listRenditionsOptions,
  readArtworkOptions,
  requestApprovalMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { normalizeProblem } from '@/shared/api/problem';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

interface BookingArtworkModalProps {
  booking: BookingRead | null;
  brandId: number | null;
  opened: boolean;
  onClose: () => void;
}

function formatVersionLabel(record: Record<string, unknown>): string | null {
  if (typeof record.version === 'string' && record.version.length > 0) {
    return record.version;
  }
  if (typeof record.major_version === 'number' && typeof record.minor_version === 'number') {
    return `v${record.major_version}.${record.minor_version}`;
  }
  return null;
}

function parseArtworkVersion(
  record: Record<string, unknown> | null,
): { major: number; minor: number } | undefined {
  if (!record) return undefined;
  if (typeof record.major_version === 'number' && typeof record.minor_version === 'number') {
    return { major: record.major_version, minor: record.minor_version };
  }
  if (typeof record.version === 'string') {
    const match = /^v?(\d+)\.(\d+)$/.exec(record.version.trim());
    if (match) {
      return { major: Number(match[1]), minor: Number(match[2]) };
    }
  }
  return undefined;
}

function extractValidationErrorNote(record: Record<string, unknown>): string | null {
  const rawNote = record.ad_approval_note;
  if (typeof rawNote === 'string' && rawNote.length > 0) {
    return rawNote;
  }
  if (typeof rawNote === 'object' && rawNote !== null && 'message' in rawNote) {
    const msg = (rawNote as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.length > 0) {
      return msg;
    }
  }
  for (const key of ['validation_error', 'error_message', 'message', 'detail']) {
    if (typeof record[key] === 'string' && (record[key] as string).length > 0) {
      return record[key] as string;
    }
  }
  if (Array.isArray(record.errors) && record.errors.length > 0) {
    return record.errors.map((e) => String(e)).join(' ');
  }
  return null;
}

/** F17 modal for linking `ad` asset artwork to a booking, viewing proportional validation, and requesting optional external approval. */
export function BookingArtworkModal({
  booking,
  brandId,
  opened,
  onClose,
}: BookingArtworkModalProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [attachError, setAttachError] = useState<unknown>(null);
  const [approvalError, setApprovalError] = useState<unknown>(null);

  const bookingId = booking?.id ?? 0;

  const adAssetsQuery = useQuery({
    ...listAssetsOptions({
      query: {
        brand_id: brandId ?? undefined,
        asset_type: 'ad',
        limit: 100,
        offset: 0,
      },
    }),
    enabled: opened && Boolean(brandId),
  });

  const artworkQuery = useQuery({
    ...readArtworkOptions({ path: { booking_id: bookingId } }),
    enabled: opened && Boolean(booking?.id),
    retry: false,
  });

  const approvalQuery = useQuery({
    ...approvalStatusOptions({ path: { booking_id: bookingId } }),
    enabled: opened && Boolean(booking?.id),
    retry: false,
  });

  const attachMut = useMutation({
    ...attachArtworkMutation(),
    onSuccess: async () => {
      setAttachError(null);
      await Promise.all([
        invalidateQueryById(queryClient, 'readArtwork'),
        invalidateQueryById(queryClient, 'listBookings'),
        invalidateQueryById(queryClient, 'readBooking'),
        invalidateQueryById(queryClient, 'readAdSpace'),
        invalidateQueryById(queryClient, 'readFlatplanAlerts'),
      ]);
      notifications.show({ color: 'globo', message: t('advertising.artwork.attachedToast') });
    },
    onError: (err) => setAttachError(err),
  });

  const requestApprovalMut = useMutation({
    ...requestApprovalMutation(),
    onSuccess: async () => {
      setApprovalError(null);
      await Promise.all([
        invalidateQueryById(queryClient, 'approvalStatus'),
        invalidateQueryById(queryClient, 'listBookings'),
        invalidateQueryById(queryClient, 'readFlatplanAlerts'),
      ]);
      notifications.show({
        color: 'globo',
        message: t('advertising.artwork.approvalRequestedToast'),
      });
    },
    onError: (err) => setApprovalError(err),
  });

  const adAssetOptions = useMemo(
    () =>
      (adAssetsQuery.data?.items ?? []).map((asset) => ({
        value: String(asset.id),
        label: `${asset.name} (${asset.slugline || asset.public_uid} · v${asset.major_version}.${asset.minor_version})`,
      })),
    [adAssetsQuery.data?.items],
  );

  const effectiveAssetId =
    selectedAssetId ?? (booking?.ad_asset_id ? String(booking.ad_asset_id) : null);

  const artworkNotFound =
    artworkQuery.isError && normalizeProblem(artworkQuery.error).status === 404;
  const approvalNotFound =
    approvalQuery.isError && normalizeProblem(approvalQuery.error).status === 404;

  const artworkRecord =
    artworkQuery.data && typeof artworkQuery.data === 'object'
      ? (artworkQuery.data as Record<string, unknown>)
      : null;
  const approvalRecord =
    approvalQuery.data && typeof approvalQuery.data === 'object'
      ? (approvalQuery.data as Record<string, unknown>)
      : null;

  const resolvedAssetId =
    booking?.ad_asset_id ??
    (typeof artworkRecord?.ad_asset_id === 'number' ? artworkRecord.ad_asset_id : null);
  const isApprovedBooking =
    booking?.status === 'approved' || artworkRecord?.status === 'approved';
  const parsedArtworkVersion = parseArtworkVersion(artworkRecord);

  const renditionsQuery = useQuery({
    ...listRenditionsOptions({
      path: { asset_id: resolvedAssetId ?? 0 },
      query: parsedArtworkVersion,
    }),
    enabled: opened && Boolean(resolvedAssetId) && isApprovedBooking,
    retry: false,
  });

  const printRendition =
    (renditionsQuery.data ?? []).find((r) => r.rendition_type === 'print') ?? null;

  const artworkVersion = artworkRecord ? formatVersionLabel(artworkRecord) : null;
  const artworkNote = artworkRecord ? extractValidationErrorNote(artworkRecord) : null;
  const artworkIsValid = artworkRecord
    ? artworkRecord.is_valid === true ||
      artworkRecord.valid === true ||
      artworkRecord.fit_valid === true ||
      (artworkRecord.is_valid !== false &&
        artworkRecord.valid !== false &&
        artworkRecord.fit_valid !== false &&
        artworkRecord.status !== 'in_review' &&
        !artworkNote)
    : null;

  const publicUid =
    (typeof approvalRecord?.public_approval_uid === 'string'
      ? approvalRecord.public_approval_uid
      : null) ?? booking?.public_approval_uid ?? null;

  const recordedDecision =
    typeof approvalRecord?.decision === 'string'
      ? approvalRecord.decision
      : typeof approvalRecord?.status === 'string'
        ? approvalRecord.status
        : null;

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      size="lg"
      title={
        booking
          ? t('advertising.artwork.modalTitle', { advertiser: booking.advertiser_name })
          : t('advertising.artwork.manageButton')
      }
    >
      {booking ? (
        <Stack gap="md">
          <Stack gap="xs">
            <Group gap="xs" align="flex-end" wrap="wrap">
              <Select
                label={t('advertising.artwork.assetSelectLabel')}
                placeholder={t('advertising.artwork.assetSelectLabel')}
                style={{ flex: 1, minWidth: 220 }}
                searchable
                data={adAssetOptions}
                value={effectiveAssetId}
                onChange={setSelectedAssetId}
              />
              <Button
                leftSection={<IconLink size={15} />}
                disabled={!effectiveAssetId}
                loading={attachMut.isPending}
                onClick={() => {
                  if (!effectiveAssetId) return;
                  attachMut.mutate({
                    path: { booking_id: booking.id },
                    body: { asset_id: Number(effectiveAssetId) },
                  });
                }}
              >
                {t('advertising.artwork.attachAction')}
              </Button>
            </Group>

            {attachError ? <ProblemAlert error={attachError} /> : null}

            {artworkQuery.isPending ? (
              <Skeleton height={54} />
            ) : artworkNotFound ? (
              <Text size="sm" c="dimmed">
                {t('advertising.artwork.noArtworkYet')}
              </Text>
            ) : artworkQuery.isError ? (
              <ProblemAlert
                error={artworkQuery.error}
                onRetry={() => void artworkQuery.refetch()}
              />
            ) : artworkRecord ? (
              <Box
                p="sm"
                style={{
                  border: '1px solid var(--mp-border)',
                  borderRadius: 'var(--mantine-radius-sm)',
                }}
              >
                <Stack gap="xs">
                  <Group justify="space-between" wrap="wrap">
                    <Group gap="xs">
                      {artworkVersion ? (
                        <Badge variant="outline" color="conecta" className="mp-tabular">
                          {t('advertising.artwork.deliveredVersion', { version: artworkVersion })}
                        </Badge>
                      ) : null}
                      {artworkIsValid !== null ? (
                        <Badge
                          color={artworkIsValid ? 'globo' : 'alerta'}
                          variant="light"
                          leftSection={
                            artworkIsValid ? <IconCheck size={12} /> : <IconAlertTriangle size={12} />
                          }
                        >
                          {artworkIsValid
                            ? t('advertising.artwork.fitValidBadge')
                            : t('advertising.artwork.fitInvalidBadge')}
                        </Badge>
                      ) : null}
                    </Group>
                    {typeof artworkRecord.status === 'string' ? (
                      <Badge size="xs" variant="light">
                        {artworkRecord.status}
                      </Badge>
                    ) : null}
                  </Group>

                  {artworkNote ? (
                    <Alert color="alerta" icon={<IconAlertTriangle size={16} />}>
                      <Text size="sm">{artworkNote}</Text>
                    </Alert>
                  ) : null}

                  {isApprovedBooking && resolvedAssetId ? (
                    renditionsQuery.isPending ? (
                      <Skeleton height={22} />
                    ) : renditionsQuery.isSuccess ? (
                      printRendition ? (
                        <Group>
                          <Badge
                            color="globo"
                            variant="light"
                            leftSection={<IconCheck size={12} />}
                          >
                            {t('advertising.artwork.printRenditionReady', {
                              format: printRendition.file_format,
                            })}
                          </Badge>
                        </Group>
                      ) : (
                        <Alert
                          color="sol"
                          variant="light"
                          icon={<IconAlertTriangle size={16} />}
                          py="xs"
                        >
                          <Text size="xs" fw={600}>
                            {t('advertising.artwork.printRenditionMissingTitle')}
                          </Text>
                          <Text size="xs">
                            {t('advertising.artwork.printRenditionMissingDetail')}
                          </Text>
                        </Alert>
                      )
                    ) : null
                  ) : null}
                </Stack>
              </Box>
            ) : null}
          </Stack>

          <Divider />

          <Stack gap="xs">
            <Text fw={600} size="sm">
              {t('advertising.artwork.approvalSectionTitle')}
            </Text>

            <Group gap="xs" align="flex-end" wrap="wrap">
              <TextInput
                label={t('advertising.artwork.contactName')}
                style={{ flex: 1, minWidth: 180 }}
                value={contactName}
                onChange={(e) => setContactName(e.currentTarget.value)}
              />
              <TextInput
                label={t('advertising.artwork.contactEmail')}
                type="email"
                style={{ flex: 1, minWidth: 200 }}
                value={contactEmail}
                onChange={(e) => setContactEmail(e.currentTarget.value)}
              />
              <Button
                variant="light"
                leftSection={<IconMailForward size={15} />}
                disabled={!contactName.trim() || !contactEmail.trim()}
                loading={requestApprovalMut.isPending}
                onClick={() =>
                  requestApprovalMut.mutate({
                    path: { booking_id: booking.id },
                    body: {
                      contact_name: contactName.trim(),
                      contact_email: contactEmail.trim(),
                    },
                  })
                }
              >
                {t('advertising.artwork.requestApprovalAction')}
              </Button>
            </Group>

            {approvalError ? <ProblemAlert error={approvalError} /> : null}

            {approvalQuery.isPending ? (
              <Skeleton height={54} />
            ) : approvalNotFound ? (
              <Text size="sm" c="dimmed">
                {t('advertising.artwork.noApprovalYet')}
              </Text>
            ) : approvalQuery.isError ? (
              <ProblemAlert
                error={approvalQuery.error}
                onRetry={() => void approvalQuery.refetch()}
              />
            ) : approvalRecord ? (
              <Box
                p="sm"
                style={{
                  border: '1px solid var(--mp-border)',
                  borderRadius: 'var(--mantine-radius-sm)',
                }}
              >
                <Stack gap={4}>
                  {typeof approvalRecord.contact_name === 'string' &&
                  typeof approvalRecord.contact_email === 'string' ? (
                    <Text size="sm" fw={500}>
                      {t('advertising.artwork.recordedContact', {
                        name: approvalRecord.contact_name,
                        email: approvalRecord.contact_email,
                      })}
                    </Text>
                  ) : null}

                  {recordedDecision ? (
                    <Text size="sm">
                      {t('advertising.artwork.recordedDecision', { decision: recordedDecision })}
                    </Text>
                  ) : null}

                  {typeof approvalRecord.comment === 'string' && approvalRecord.comment ? (
                    <Text size="xs" c="dimmed">
                      {t('advertising.artwork.recordedComment', {
                        comment: approvalRecord.comment,
                      })}
                    </Text>
                  ) : null}

                  {publicUid ? (
                    <Text size="xs" className="mp-mono" c="dimmed">
                      {`${t('advertising.artwork.publicUrlLabel')}: /ad-approvals/${publicUid}`}
                    </Text>
                  ) : null}
                </Stack>
              </Box>
            ) : null}
          </Stack>
        </Stack>
      ) : null}
    </Modal>
  );
}
