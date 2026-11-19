import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActionIcon,
  Badge,
  Button,
  Grid,
  Group,
  NumberInput,
  Paper,
  Select,
  Skeleton,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconCheck, IconEdit, IconPlus, IconRotate, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type { AnnotationCreate, AnnotationRead, AnnotationUpdate } from '@/shared/api/generated';
import {
  createAnnotationMutation,
  deleteAnnotationMutation,
  listAnnotationsOptions,
  reopenAnnotationMutation,
  resolveAnnotationMutation,
  updateAnnotationMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { useSession } from '@/shared/auth/sessionStore';
import { useIsBrandAdmin } from '@/shared/permissions/usePermissions';
import { PaginationFooter } from '@/shared/ui/PaginationFooter';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

const PAGE_LIMIT = 50;

const createAnnotationSchema = z.object({
  annotation_type: z.enum(['sticky_note', 'user_message']),
  severity: z.enum(['info', 'warning', 'error']),
  message: z.string().min(1, 'Campo obligatorio'),
  recipient_user_id: z.number().int().min(1).nullable().optional(),
  asset_id: z.number().int().min(1).nullable().optional(),
  issue_page_id: z.number().int().min(1).nullable().optional(),
  ad_booking_id: z.number().int().min(1).nullable().optional(),
  color: z.string().optional(),
  anchor_y: z.number().min(0),
  anchor_x: z.number().min(0),
  expires_at: z.string().optional(),
});

type CreateAnnotationValues = z.infer<typeof createAnnotationSchema>;

export type AnnotationsMode = 'target' | 'inbox' | 'sent' | 'all';

interface AnnotationsPanelProps {
  assetId?: number;
  assetParagraphCount?: number;
  issuePageId?: number;
  pageWidthMm?: number | null;
  pageHeightMm?: number | null;
  adBookingId?: number;
  brandId?: number | null;
  mode?: AnnotationsMode;
}

function getSeverityColor(severity: string): 'cielo' | 'sol' | 'alerta' {
  if (severity === 'error') return 'alerta';
  if (severity === 'warning') return 'sol';
  return 'cielo';
}

function isSystemDeadlineAlert(note: AnnotationRead): boolean {
  return note.annotation_type === 'deadline_alert';
}

/** Displays, creates, edits, resolves, and filters F14 sticky notes and user messages. */
export function AnnotationsPanel({
  assetId,
  assetParagraphCount,
  issuePageId,
  pageWidthMm,
  pageHeightMm,
  adBookingId,
  brandId = null,
  mode = 'target',
}: AnnotationsPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { claims } = useSession();
  const currentUserId = claims?.sub ? Number(claims.sub) : null;
  const isBrandAdmin = useIsBrandAdmin(brandId);

  const [offset, setOffset] = useState(0);
  const [filterResolved, setFilterResolved] = useState<'all' | 'open' | 'resolved'>('all');
  const [hideExpired, setHideExpired] = useState(true);
  const [selectedType, setSelectedType] = useState<'sticky_note' | 'user_message'>('sticky_note');
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [editMessage, setEditMessage] = useState('');
  const [editSeverity, setEditSeverity] = useState<'info' | 'warning' | 'error'>('info');
  const [actionError, setActionError] = useState<unknown>(null);
  const [referenceTimeMs] = useState(() => Date.now());

  const hasFixedTarget = Boolean(assetId || issuePageId || adBookingId);

  const annotationsQuery = useQuery(
    listAnnotationsOptions({
      query: {
        asset_id: assetId ?? undefined,
        issue_page_id: issuePageId ?? undefined,
        ad_booking_id: adBookingId ?? undefined,
        recipient: mode === 'inbox' ? 'me' : undefined,
        author: mode === 'sent' ? 'me' : undefined,
        is_resolved:
          filterResolved === 'all' ? undefined : filterResolved === 'resolved',
        limit: PAGE_LIMIT,
        offset,
      },
    }),
  );

  const createForm = useForm<CreateAnnotationValues>({
    resolver: zodResolver(createAnnotationSchema),
    defaultValues: {
      annotation_type: 'sticky_note',
      severity: 'info',
      message: '',
      recipient_user_id: null,
      asset_id: assetId ?? null,
      issue_page_id: issuePageId ?? null,
      ad_booking_id: adBookingId ?? null,
      color: '',
      anchor_y: 0,
      anchor_x: 0,
      expires_at: '',
    },
  });

  const invalidateAnnotations = () => invalidateQueryById(queryClient, 'listAnnotations');

  const createMut = useMutation({
    ...createAnnotationMutation(),
    onSuccess: async () => {
      setActionError(null);
      createForm.reset({
        annotation_type: selectedType,
        severity: 'info',
        message: '',
        recipient_user_id: null,
        asset_id: assetId ?? null,
        issue_page_id: issuePageId ?? null,
        ad_booking_id: adBookingId ?? null,
        color: '',
        anchor_y: 0,
        anchor_x: 0,
        expires_at: '',
      });
      await invalidateAnnotations();
      notifications.show({ color: 'globo', message: t('annotations.created') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, createForm.setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const updateMut = useMutation({
    ...updateAnnotationMutation(),
    onSuccess: async () => {
      setActionError(null);
      setEditingNoteId(null);
      await invalidateAnnotations();
      notifications.show({ color: 'globo', message: t('annotations.updated') });
    },
    onError: (err) => setActionError(err),
  });

  const deleteMut = useMutation({
    ...deleteAnnotationMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateAnnotations();
      notifications.show({ color: 'globo', message: t('annotations.deleted') });
    },
    onError: (err) => setActionError(err),
  });

  const resolveMut = useMutation({
    ...resolveAnnotationMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateAnnotations();
      notifications.show({ color: 'globo', message: t('annotations.resolvedToast') });
    },
    onError: (err) => setActionError(err),
  });

  const reopenMut = useMutation({
    ...reopenAnnotationMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateAnnotations();
      notifications.show({ color: 'globo', message: t('annotations.reopenedToast') });
    },
    onError: (err) => setActionError(err),
  });

  const onCreateSubmit = createForm.handleSubmit((values) => {
    const trimmedColor = values.color?.trim() || null;
    const trimmedExpires = values.expires_at?.trim()
      ? new Date(values.expires_at.trim()).toISOString()
      : null;

    const body: AnnotationCreate = {
      asset_id: assetId ?? values.asset_id ?? null,
      issue_page_id: issuePageId ?? values.issue_page_id ?? null,
      ad_booking_id: adBookingId ?? values.ad_booking_id ?? null,
      annotation_type: values.annotation_type,
      severity: values.severity,
      message: values.message.trim(),
      recipient_user_id:
        values.annotation_type === 'user_message' ? (values.recipient_user_id ?? null) : null,
      color: trimmedColor,
      anchor_y: values.anchor_y,
      anchor_x: values.anchor_x,
      expires_at: trimmedExpires,
    };

    createMut.mutate({ body });
  });

  const rawItems = useMemo(() => annotationsQuery.data?.items ?? [], [annotationsQuery.data?.items]);
  const total = annotationsQuery.data?.total ?? 0;

  const visibleItems = useMemo(() => {
    const scoped =
      mode === 'inbox' ? rawItems.filter((item) => !isSystemDeadlineAlert(item)) : rawItems;
    if (!hideExpired) {
      return scoped;
    }
    return scoped.filter((item) => {
      if (!item.expires_at) return true;
      const exp = new Date(item.expires_at).getTime();
      return Number.isNaN(exp) || exp >= referenceTimeMs;
    });
  }, [hideExpired, mode, rawItems, referenceTimeMs]);

  const startEditing = (note: AnnotationRead) => {
    setEditingNoteId(note.id);
    setEditMessage(note.message);
    setEditSeverity(
      note.severity === 'error' || note.severity === 'warning' ? note.severity : 'info',
    );
  };

  return (
    <Stack gap="md">
      {actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <form onSubmit={onCreateSubmit} noValidate>
          <Stack gap="xs">
            <Grid gap="xs">
              <Grid.Col span={{ base: 12, sm: 4 }}>
                <Controller
                  name="annotation_type"
                  control={createForm.control}
                  render={({ field }) => (
                    <Select
                      label={t('annotations.type')}
                      size="xs"
                      allowDeselect={false}
                      data={[
                        { value: 'sticky_note', label: t('annotations.types.sticky_note') },
                        { value: 'user_message', label: t('annotations.types.user_message') },
                      ]}
                      value={field.value}
                      onChange={(val) => {
                        const next = val === 'user_message' ? 'user_message' : 'sticky_note';
                        setSelectedType(next);
                        field.onChange(next);
                      }}
                    />
                  )}
                />
              </Grid.Col>
              <Grid.Col span={{ base: 12, sm: 4 }}>
                <Controller
                  name="severity"
                  control={createForm.control}
                  render={({ field }) => (
                    <Select
                      label={t('annotations.severity')}
                      size="xs"
                      allowDeselect={false}
                      data={[
                        { value: 'info', label: t('annotations.severities.info') },
                        { value: 'warning', label: t('annotations.severities.warning') },
                        { value: 'error', label: t('annotations.severities.error') },
                      ]}
                      value={field.value}
                      onChange={(val) =>
                        field.onChange(val === 'error' || val === 'warning' ? val : 'info')
                      }
                    />
                  )}
                />
              </Grid.Col>
              {selectedType === 'user_message' ? (
                <Grid.Col span={{ base: 12, sm: 4 }}>
                  <Controller
                    name="recipient_user_id"
                    control={createForm.control}
                    render={({ field }) => (
                      <NumberInput
                        label={t('annotations.recipientUserId')}
                        size="xs"
                        min={1}
                        value={field.value ?? ''}
                        onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                        error={createForm.formState.errors.recipient_user_id?.message}
                      />
                    )}
                  />
                </Grid.Col>
              ) : (
                <Grid.Col span={{ base: 12, sm: 4 }}>
                  <TextInput
                    label={t('annotations.color')}
                    size="xs"
                    placeholder="#RRGGBB"
                    {...createForm.register('color')}
                    error={createForm.formState.errors.color?.message}
                  />
                </Grid.Col>
              )}

              {!hasFixedTarget ? (
                <>
                  <Grid.Col span={4}>
                    <Controller
                      name="asset_id"
                      control={createForm.control}
                      render={({ field }) => (
                        <NumberInput
                          label={t('annotations.targetAssetId')}
                          size="xs"
                          min={1}
                          value={field.value ?? ''}
                          onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                        />
                      )}
                    />
                  </Grid.Col>
                  <Grid.Col span={4}>
                    <Controller
                      name="issue_page_id"
                      control={createForm.control}
                      render={({ field }) => (
                        <NumberInput
                          label={t('annotations.targetPageId')}
                          size="xs"
                          min={1}
                          value={field.value ?? ''}
                          onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                        />
                      )}
                    />
                  </Grid.Col>
                  <Grid.Col span={4}>
                    <Controller
                      name="ad_booking_id"
                      control={createForm.control}
                      render={({ field }) => (
                        <NumberInput
                          label={t('annotations.targetBookingId')}
                          size="xs"
                          min={1}
                          value={field.value ?? ''}
                          onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                        />
                      )}
                    />
                  </Grid.Col>
                </>
              ) : null}

              <Grid.Col span={{ base: 6, sm: 4 }}>
                <Controller
                  name="anchor_y"
                  control={createForm.control}
                  render={({ field }) => (
                    <NumberInput
                      label={t('annotations.anchorY')}
                      size="xs"
                      min={0}
                      max={
                        issuePageId && pageHeightMm
                          ? pageHeightMm
                          : assetId && assetParagraphCount
                            ? Math.max(0, assetParagraphCount - 1)
                            : undefined
                      }
                      value={field.value}
                      onChange={(v) => field.onChange(v === '' ? 0 : Number(v))}
                      error={createForm.formState.errors.anchor_y?.message}
                    />
                  )}
                />
              </Grid.Col>
              <Grid.Col span={{ base: 6, sm: 4 }}>
                <Controller
                  name="anchor_x"
                  control={createForm.control}
                  render={({ field }) => (
                    <NumberInput
                      label={t('annotations.anchorX')}
                      size="xs"
                      min={0}
                      max={issuePageId && pageWidthMm ? pageWidthMm : undefined}
                      value={field.value}
                      onChange={(v) => field.onChange(v === '' ? 0 : Number(v))}
                      error={createForm.formState.errors.anchor_x?.message}
                    />
                  )}
                />
              </Grid.Col>
              <Grid.Col span={{ base: 12, sm: 4 }}>
                <TextInput
                  label={t('annotations.expiresAt')}
                  size="xs"
                  type="datetime-local"
                  {...createForm.register('expires_at')}
                />
              </Grid.Col>
            </Grid>

            <Textarea
              label={t('annotations.message')}
              required
              minRows={2}
              {...createForm.register('message')}
              error={createForm.formState.errors.message?.message}
            />

            <Group justify="flex-end">
              <Button
                type="submit"
                size="xs"
                leftSection={<IconPlus size={14} />}
                loading={createMut.isPending}
              >
                {t('annotations.newAnnotation')}
              </Button>
            </Group>
          </Stack>
        </form>
      </Paper>

      <Group justify="space-between" align="center" wrap="wrap" gap="xs">
        <Select
          aria-label={t('annotations.filterStatus')}
          size="xs"
          w={160}
          allowDeselect={false}
          data={[
            { value: 'all', label: t('annotations.all') },
            { value: 'open', label: t('annotations.openOnly') },
            { value: 'resolved', label: t('annotations.resolvedOnly') },
          ]}
          value={filterResolved}
          onChange={(val) => {
            setFilterResolved(val === 'open' || val === 'resolved' ? val : 'all');
            setOffset(0);
          }}
        />

        <Switch
          label={t('annotations.hideExpired')}
          size="xs"
          checked={hideExpired}
          onChange={(e) => setHideExpired(e.currentTarget.checked)}
        />
      </Group>

      <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {annotationsQuery.isPending ? (
          <Stack gap="xs">
            <Skeleton height={54} />
            <Skeleton height={54} />
          </Stack>
        ) : annotationsQuery.isError ? (
          <ProblemAlert
            error={annotationsQuery.error}
            onRetry={() => void annotationsQuery.refetch()}
          />
        ) : visibleItems.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('annotations.empty')}
          </Text>
        ) : (
          <Stack gap="xs">
            {visibleItems.map((note) => {
              const isSystemAlert = isSystemDeadlineAlert(note);
              const canMutate =
                !isSystemAlert &&
                ((currentUserId !== null && note.author_user_id === currentUserId) ||
                  isBrandAdmin);
              const authorLabel =
                note.author_user_id === null
                  ? t('annotations.systemAuthor')
                  : `#${note.author_user_id}`;
              const isExpired = Boolean(
                note.expires_at && new Date(note.expires_at).getTime() < referenceTimeMs,
              );
              const targetSummary = [
                note.asset_id ? `Asset #${note.asset_id}` : null,
                note.issue_page_id
                  ? `Pág. ${note.page_number ?? `#${note.issue_page_id}`}`
                  : null,
                note.ad_booking_id ? `Reserva #${note.ad_booking_id}` : null,
              ]
                .filter(Boolean)
                .join(' · ');

              return (
                <Paper
                  key={note.id}
                  data-testid={`annotation-card-${note.id}`}
                  p="xs"
                  withBorder
                  style={{
                    borderColor: note.color || 'var(--mp-border)',
                    borderLeftWidth: note.color ? '4px' : undefined,
                  }}
                >
                  <Stack gap={6}>
                    <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                      <Group gap={6} wrap="wrap">
                        <Badge size="xs" color={getSeverityColor(note.severity)} variant="light">
                          {t(`annotations.severities.${note.severity}`, {
                            defaultValue: note.severity,
                          })}
                        </Badge>
                        <Badge size="xs" variant="outline" color="gray">
                          {t(`annotations.types.${note.annotation_type}`, {
                            defaultValue: note.annotation_type,
                          })}
                        </Badge>
                        {!isSystemAlert ? (
                          <Badge
                            size="xs"
                            variant="light"
                            color={note.is_resolved ? 'globo' : 'conecta'}
                          >
                            {note.is_resolved
                              ? t('annotations.resolvedBadge')
                              : t('annotations.openBadge')}
                          </Badge>
                        ) : null}
                        {isExpired ? (
                          <Badge size="xs" variant="light" color="gray">
                            {t('annotations.expiredBadge')}
                          </Badge>
                        ) : null}
                        {targetSummary ? (
                          <Text size="xs" c="dimmed">
                            {targetSummary}
                          </Text>
                        ) : null}
                      </Group>

                      <Group gap={4} wrap="nowrap">
                        {!isSystemAlert ? (
                          note.is_resolved ? (
                            <Button
                              size="xs"
                              variant="subtle"
                              leftSection={<IconRotate size={13} />}
                              loading={reopenMut.isPending}
                              onClick={() =>
                                reopenMut.mutate({ path: { annotation_id: note.id } })
                              }
                            >
                              {t('annotations.reopen')}
                            </Button>
                          ) : (
                            <Button
                              size="xs"
                              variant="subtle"
                              color="globo"
                              leftSection={<IconCheck size={13} />}
                              loading={resolveMut.isPending}
                              onClick={() =>
                                resolveMut.mutate({ path: { annotation_id: note.id } })
                              }
                            >
                              {t('annotations.resolve')}
                            </Button>
                          )
                        ) : null}

                        {canMutate ? (
                          <>
                            <Tooltip label={t('common.edit')}>
                              <ActionIcon
                                size="sm"
                                variant="subtle"
                                color="gray"
                                aria-label={`${t('common.edit')} ${note.id}`}
                                onClick={() => startEditing(note)}
                              >
                                <IconEdit size={14} />
                              </ActionIcon>
                            </Tooltip>
                            <Tooltip label={t('common.delete')}>
                              <ActionIcon
                                size="sm"
                                variant="subtle"
                                color="alerta"
                                aria-label={`${t('common.delete')} ${note.id}`}
                                onClick={() =>
                                  deleteMut.mutate({ path: { annotation_id: note.id } })
                                }
                              >
                                <IconTrash size={14} />
                              </ActionIcon>
                            </Tooltip>
                          </>
                        ) : null}
                      </Group>
                    </Group>

                    {editingNoteId === note.id ? (
                      <Stack gap="xs">
                        <Select
                          label={t('annotations.severity')}
                          size="xs"
                          allowDeselect={false}
                          data={[
                            { value: 'info', label: t('annotations.severities.info') },
                            { value: 'warning', label: t('annotations.severities.warning') },
                            { value: 'error', label: t('annotations.severities.error') },
                          ]}
                          value={editSeverity}
                          onChange={(val) =>
                            setEditSeverity(
                              val === 'error' || val === 'warning' ? val : 'info',
                            )
                          }
                        />
                        <Textarea
                          minRows={2}
                          value={editMessage}
                          onChange={(e) => setEditMessage(e.currentTarget.value)}
                        />
                        <Group justify="flex-end" gap="xs">
                          <Button
                            size="xs"
                            variant="default"
                            onClick={() => setEditingNoteId(null)}
                          >
                            {t('common.cancel')}
                          </Button>
                          <Button
                            size="xs"
                            loading={updateMut.isPending}
                            disabled={!editMessage.trim()}
                            onClick={() => {
                              const body: AnnotationUpdate = {
                                message: editMessage.trim(),
                                severity: editSeverity,
                              };
                              updateMut.mutate({
                                path: { annotation_id: note.id },
                                body,
                              });
                            }}
                          >
                            {t('common.save')}
                          </Button>
                        </Group>
                      </Stack>
                    ) : (
                      <Text size="sm">{note.message}</Text>
                    )}

                    <Text size="xs" c="dimmed" className="mp-tabular">
                      {authorLabel} · ({note.anchor_x}, {note.anchor_y}) ·{' '}
                      {new Date(note.created_at).toLocaleString()}
                    </Text>
                  </Stack>
                </Paper>
              );
            })}

            <PaginationFooter
              total={total}
              limit={PAGE_LIMIT}
              offset={offset}
              onChangeOffset={setOffset}
            />
          </Stack>
        )}
      </Paper>
    </Stack>
  );
}
