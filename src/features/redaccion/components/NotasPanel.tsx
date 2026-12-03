import { useEffect, useState } from 'react';
import {
  ActionIcon,
  Badge,
  Button,
  Group,
  NumberInput,
  Paper,
  Stack,
  Text,
  Textarea,
  Tooltip,
} from '@mantine/core';
import {
  IconCheck,
  IconEdit,
  IconMessagePlus,
  IconRefresh,
  IconRotateClockwise,
  IconTrash,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  createAnnotationMutation,
  deleteAnnotationMutation,
  listAnnotationsOptions,
  listAnnotationsQueryKey,
  reopenAnnotationMutation,
  resolveAnnotationMutation,
  updateAnnotationMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { formatDisplayDateTime } from '@/shared/utils/dateTime';

export interface NotasPanelProps {
  assetId: number;
  currentUserId: number | null;
  isAdmin: boolean;
  /** Total paragraph count across the article, used to detect shifted anchors (§4.9). */
  totalParagraphs: number;
}

/**
 * Editorial notes panel (§4.9):
 * - Queries `GET /annotations?asset_id=…`, creates anchored `sticky_note` annotations,
 *   edits/deletes (author or admin only), and resolves/reopens notes.
 * - Refreshes automatically on tab focus / visibilitychange (no live SSE event for notes).
 * - Preserves notes gracefully when paragraph anchors shift after edits.
 */
export function NotasPanel({
  assetId,
  currentUserId,
  isAdmin,
  totalParagraphs,
}: NotasPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const [newMessage, setNewMessage] = useState('');
  const [paragraphIndex, setParagraphIndex] = useState<number>(1);
  const [charOffset, setCharOffset] = useState<number>(0);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingText, setEditingText] = useState('');
  const [actionError, setActionError] = useState<unknown>(null);

  const annotationsQuery = useQuery({
    ...listAnnotationsOptions({ query: { asset_id: assetId } }),
    enabled: assetId > 0,
  });

  // Refresh notes when returning to the browser tab (§4.9)
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') {
        void queryClient.invalidateQueries({
          queryKey: listAnnotationsQueryKey({ query: { asset_id: assetId } }),
        });
      }
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [assetId, queryClient]);

  const invalidateNotes = () =>
    queryClient.invalidateQueries({
      queryKey: listAnnotationsQueryKey({ query: { asset_id: assetId } }),
    });

  const createMut = useMutation({
    ...createAnnotationMutation(),
    onSuccess: () => {
      setNewMessage('');
      setActionError(null);
      void invalidateNotes();
    },
    onError: (err) => setActionError(err),
  });

  const updateMut = useMutation({
    ...updateAnnotationMutation(),
    onSuccess: () => {
      setEditingId(null);
      setEditingText('');
      setActionError(null);
      void invalidateNotes();
    },
    onError: (err) => setActionError(err),
  });

  const deleteMut = useMutation({
    ...deleteAnnotationMutation(),
    onSuccess: () => {
      setActionError(null);
      void invalidateNotes();
    },
    onError: (err) => setActionError(err),
  });

  const resolveMut = useMutation({
    ...resolveAnnotationMutation(),
    onSuccess: () => {
      setActionError(null);
      void invalidateNotes();
    },
    onError: (err) => setActionError(err),
  });

  const reopenMut = useMutation({
    ...reopenAnnotationMutation(),
    onSuccess: () => {
      setActionError(null);
      void invalidateNotes();
    },
    onError: (err) => setActionError(err),
  });

  const notes = annotationsQuery.data?.items ?? [];

  const handleCreate = () => {
    const trimmed = newMessage.trim();
    if (!trimmed) return;
    createMut.mutate({
      body: {
        asset_id: assetId,
        annotation_type: 'sticky_note',
        message: trimmed,
        anchor_y: Math.max(1, paragraphIndex),
        anchor_x: Math.max(0, charOffset),
      },
    });
  };

  return (
    <Stack gap="sm" data-testid="redaccion-notas-panel">
      <Paper p="xs" withBorder style={{ backgroundColor: 'var(--mp-surface)' }}>
        <Stack gap="xs">
          <Textarea
            size="xs"
            rows={2}
            label={t('redaccion.notas.newNoteLabel')}
            placeholder={t('redaccion.notas.newNotePlaceholder')}
            value={newMessage}
            onChange={(e) => setNewMessage(e.currentTarget.value)}
            data-testid="redaccion-nota-input"
          />
          <Group grow gap="xs">
            <NumberInput
              size="xs"
              min={1}
              label={t('redaccion.notas.paragraphLabel')}
              value={paragraphIndex}
              onChange={(val) => setParagraphIndex(Number(val) || 1)}
            />
            <NumberInput
              size="xs"
              min={0}
              label={t('redaccion.notas.offsetLabel')}
              value={charOffset}
              onChange={(val) => setCharOffset(Number(val) || 0)}
            />
          </Group>
          <Group justify="space-between">
            <ActionIcon
              size="sm"
              variant="subtle"
              aria-label={t('redaccion.notas.refreshAction')}
              onClick={() => void annotationsQuery.refetch()}
            >
              <IconRefresh size={14} />
            </ActionIcon>
            <Button
              size="compact-xs"
              color="conecta"
              leftSection={<IconMessagePlus size={13} />}
              loading={createMut.isPending}
              disabled={!newMessage.trim()}
              onClick={handleCreate}
              data-testid="redaccion-nota-create"
            >
              {t('redaccion.notas.createAction')}
            </Button>
          </Group>
        </Stack>
      </Paper>

      {actionError ? <ProblemAlert error={actionError} /> : null}
      {annotationsQuery.isError ? (
        <ProblemAlert error={annotationsQuery.error} onRetry={() => void annotationsQuery.refetch()} />
      ) : null}

      {notes.length === 0 && !annotationsQuery.isPending ? (
        <Text size="xs" c="dimmed" ta="center" py="md" data-testid="redaccion-notas-empty">
          {t('redaccion.notas.empty')}
        </Text>
      ) : (
        <Stack gap="xs">
          {notes.map((note) => {
            const canModify =
              isAdmin || (currentUserId !== null && note.author_user_id === currentUserId);
            const isAnchorStale = note.anchor_y > 0 && totalParagraphs > 0 && note.anchor_y > totalParagraphs;
            const isEditing = editingId === note.id;

            return (
              <Paper
                key={note.id}
                p="xs"
                withBorder
                data-testid={`redaccion-nota-${note.id}`}
                style={{
                  backgroundColor: 'var(--mp-surface)',
                  opacity: note.is_resolved ? 0.72 : 1,
                }}
              >
                <Group justify="space-between" align="center" mb={4} wrap="wrap" gap={4}>
                  <Group gap={4}>
                    {note.anchor_y > 0 ? (
                      <Badge
                        size="xs"
                        variant="light"
                        color={isAnchorStale ? 'sol' : 'gray'}
                      >
                        {isAnchorStale
                          ? t('redaccion.notas.staleAnchor')
                          : t('redaccion.notas.anchorBadge', {
                              paragraph: note.anchor_y,
                              offset: note.anchor_x,
                            })}
                      </Badge>
                    ) : null}
                    <Badge
                      size="xs"
                      variant="light"
                      color={note.is_resolved ? 'globo' : 'conecta'}
                    >
                      {note.is_resolved
                        ? t('redaccion.notas.statusResolved')
                        : t('redaccion.notas.statusOpen')}
                    </Badge>
                  </Group>

                  <Group gap={4}>
                    {note.is_resolved ? (
                      <Tooltip label={t('redaccion.notas.reopenAction')}>
                        <ActionIcon
                          size="xs"
                          variant="subtle"
                          aria-label={t('redaccion.notas.reopenAction')}
                          loading={reopenMut.isPending}
                          onClick={() => reopenMut.mutate({ path: { annotation_id: note.id } })}
                        >
                          <IconRotateClockwise size={13} />
                        </ActionIcon>
                      </Tooltip>
                    ) : (
                      <Tooltip label={t('redaccion.notas.resolveAction')}>
                        <ActionIcon
                          size="xs"
                          variant="subtle"
                          color="globo"
                          aria-label={t('redaccion.notas.resolveAction')}
                          loading={resolveMut.isPending}
                          onClick={() => resolveMut.mutate({ path: { annotation_id: note.id } })}
                        >
                          <IconCheck size={13} />
                        </ActionIcon>
                      </Tooltip>
                    )}

                    {canModify ? (
                      <>
                        <Tooltip label={t('redaccion.notas.editAction')}>
                          <ActionIcon
                            size="xs"
                            variant="subtle"
                            aria-label={t('redaccion.notas.editAction')}
                            onClick={() => {
                              setEditingId(note.id);
                              setEditingText(note.message);
                            }}
                          >
                            <IconEdit size={13} />
                          </ActionIcon>
                        </Tooltip>
                        <Tooltip label={t('redaccion.notas.deleteAction')}>
                          <ActionIcon
                            size="xs"
                            variant="subtle"
                            color="alerta"
                            aria-label={t('redaccion.notas.deleteAction')}
                            loading={deleteMut.isPending}
                            onClick={() => deleteMut.mutate({ path: { annotation_id: note.id } })}
                          >
                            <IconTrash size={13} />
                          </ActionIcon>
                        </Tooltip>
                      </>
                    ) : null}
                  </Group>
                </Group>

                {isEditing ? (
                  <Stack gap="xs" mt={4}>
                    <Textarea
                      size="xs"
                      rows={2}
                      value={editingText}
                      onChange={(e) => setEditingText(e.currentTarget.value)}
                    />
                    <Group justify="flex-end" gap={4}>
                      <Button
                        size="compact-xs"
                        variant="default"
                        onClick={() => {
                          setEditingId(null);
                          setEditingText('');
                        }}
                      >
                        {t('common.cancel')}
                      </Button>
                      <Button
                        size="compact-xs"
                        color="conecta"
                        loading={updateMut.isPending}
                        disabled={!editingText.trim()}
                        onClick={() =>
                          updateMut.mutate({
                            path: { annotation_id: note.id },
                            body: { message: editingText.trim() },
                          })
                        }
                      >
                        {t('redaccion.notas.saveEditAction')}
                      </Button>
                    </Group>
                  </Stack>
                ) : (
                  <Text size="xs" mb={4} style={{ whiteSpace: 'pre-wrap' }}>
                    {note.message}
                  </Text>
                )}

                <Group justify="space-between" gap="xs">
                  <Text size="xs" c="dimmed">
                    {note.author_user_id
                      ? t('redaccion.cambios.authorUser', { id: note.author_user_id })
                      : t('redaccion.notas.systemAuthor')}
                  </Text>
                  <Text size="xs" c="dimmed" className="mp-tabular">
                    {formatDisplayDateTime(note.created_at)}
                  </Text>
                </Group>
              </Paper>
            );
          })}
        </Stack>
      )}
    </Stack>
  );
}
