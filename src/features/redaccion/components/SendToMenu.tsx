import { useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Group,
  Menu,
  Modal,
  Stack,
  Textarea,
} from '@mantine/core';
import { IconArrowBackUp, IconArrowRight, IconChevronDown, IconSend } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { AssetDetail, StateRead, TransitionRead } from '@/shared/api/generated';
import {
  changeAssetStateMutation,
  listTransitionsOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

export interface SendToMenuProps {
  asset: AssetDetail;
  states: StateRead[];
  canChangeForward: boolean;
  canChangeBackward: boolean;
  /** Saves pending local changes before calling `POST /assets/{id}/state` (§4.11). */
  onSaveBeforeTransition: () => Promise<boolean>;
  onStateChanged: (updatedAsset: AssetDetail) => void;
}

/**
 * «Enviar a…» workflow transition menu (§4.11, §6):
 * - Loads outgoing transitions from `GET /workflow-states/{state_id}/transitions`.
 * - Highlights the primary next (`forward`) destination.
 * - Saves pending changes before calling `POST /assets/{id}/state` with optional comment.
 * - Handles `409` (`invalid_transition` / foreign checkout) in context without losing local text.
 */
export function SendToMenu({
  asset,
  states,
  canChangeForward,
  canChangeBackward,
  onSaveBeforeTransition,
  onStateChanged,
}: SendToMenuProps) {
  const { t } = useTranslation();
  const [selectedTransition, setSelectedTransition] = useState<TransitionRead | null>(null);
  const [comment, setComment] = useState('');
  const [transitionError, setTransitionError] = useState<unknown>(null);
  const [isSavingFirst, setIsSavingFirst] = useState(false);

  const transitionsQuery = useQuery({
    ...listTransitionsOptions({ path: { state_id: asset.state_id } }),
    enabled: asset.state_id > 0,
  });

  const statesById = useMemo(
    () => new Map(states.map((st) => [st.id, st])),
    [states],
  );

  const allowedTransitions = useMemo(() => {
    const raw = transitionsQuery.data ?? [];
    return raw.filter((tr) => {
      if (tr.direction === 'backward') return canChangeBackward;
      return canChangeForward;
    });
  }, [canChangeBackward, canChangeForward, transitionsQuery.data]);

  const primaryForwardId = useMemo(
    () => allowedTransitions.find((tr) => tr.direction !== 'backward')?.id ?? null,
    [allowedTransitions],
  );

  const changeStateMut = useMutation({
    ...changeAssetStateMutation(),
  });

  const targetStateName = selectedTransition
    ? (statesById.get(selectedTransition.to_state_id)?.name ?? `#${selectedTransition.to_state_id}`)
    : '';

  const handleConfirmTransition = async () => {
    if (!selectedTransition) return;
    setTransitionError(null);

    setIsSavingFirst(true);
    const saved = await onSaveBeforeTransition();
    setIsSavingFirst(false);
    if (!saved) {
      return;
    }

    try {
      const updated = await changeStateMut.mutateAsync({
        path: { asset_id: asset.id },
        body: {
          state_id: selectedTransition.to_state_id,
          comment: comment.trim() || null,
        },
      });
      setSelectedTransition(null);
      setComment('');
      setTransitionError(null);
      onStateChanged(updated);
    } catch (err) {
      // Keep local text intact and show contextual 409/error alert (§4.11)
      setTransitionError(err);
    }
  };

  if (allowedTransitions.length === 0) {
    return null;
  }

  return (
    <>
      <Menu shadow="md" width={240} withinPortal={false}>
        <Menu.Target>
          <Button
            size="xs"
            variant="light"
            color="conecta"
            leftSection={<IconSend size={13} />}
            rightSection={<IconChevronDown size={13} />}
            data-testid="redaccion-send-to-button"
          >
            {t('redaccion.sendTo.button')}
          </Button>
        </Menu.Target>

        <Menu.Dropdown data-testid="redaccion-send-to-menu">
          <Menu.Label>{t('redaccion.sendTo.menuLabel')}</Menu.Label>
          {allowedTransitions.map((tr) => {
            const targetName = statesById.get(tr.to_state_id)?.name ?? `#${tr.to_state_id}`;
            const isPrimary = tr.id === primaryForwardId;
            const isBackward = tr.direction === 'backward';

            return (
              <Menu.Item
                key={tr.id}
                leftSection={
                  isBackward ? <IconArrowBackUp size={14} /> : <IconArrowRight size={14} />
                }
                rightSection={
                  isPrimary ? (
                    <Badge size="xs" variant="light" color="conecta">
                      {t('redaccion.sendTo.nextBadge')}
                    </Badge>
                  ) : null
                }
                fw={isPrimary ? 600 : 400}
                onClick={() => {
                  setTransitionError(null);
                  setComment('');
                  setSelectedTransition(tr);
                }}
                data-testid={`redaccion-send-to-option-${tr.to_state_id}`}
              >
                {targetName}
              </Menu.Item>
            );
          })}
        </Menu.Dropdown>
      </Menu>

      <Modal
        opened={Boolean(selectedTransition)}
        onClose={() => {
          setSelectedTransition(null);
          setTransitionError(null);
        }}
        title={t('redaccion.sendTo.confirmTitle', { state: targetStateName })}
        centered
      >
        <Stack gap="sm">
          {transitionError ? (
            <ProblemAlert
              error={transitionError}
              title={t('redaccion.sendTo.errorTitle')}
            />
          ) : null}

          <Textarea
            size="xs"
            rows={2}
            label={t('redaccion.sendTo.commentLabel')}
            placeholder={t('redaccion.sendTo.commentPlaceholder')}
            value={comment}
            onChange={(e) => setComment(e.currentTarget.value)}
            data-testid="redaccion-send-to-comment"
          />

          <Group justify="flex-end" gap="xs">
            <Button
              size="xs"
              variant="default"
              onClick={() => {
                setSelectedTransition(null);
                setTransitionError(null);
              }}
            >
              {t('common.cancel')}
            </Button>
            <Button
              size="xs"
              color="conecta"
              leftSection={<IconSend size={13} />}
              loading={isSavingFirst || changeStateMut.isPending}
              onClick={() => void handleConfirmTransition()}
              data-testid="redaccion-send-to-confirm"
            >
              {t('redaccion.sendTo.confirmAction')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
