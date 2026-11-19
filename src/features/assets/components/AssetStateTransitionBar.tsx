import {
  Badge,
  Box,
  Button,
  Group,
  Select,
  Stack,
  Text,
  TextInput,
  useComputedColorScheme,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconArrowRight } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AssetDetail, StateRead } from '@/shared/api/generated';
import {
  changeAssetStateMutation,
  listTransitionsOptions,
  readAssetQueryKey,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { getProblemCode, normalizeProblem } from '@/shared/api/problem';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { DEFAULT_WORKFLOW_STATE_COLOR, ensureVisible, tint } from '@/shared/ui/theme/color';

interface AssetStateTransitionBarProps {
  asset: AssetDetail;
  states: Array<StateRead>;
  canForward: boolean;
  canBackward: boolean;
}

interface TransitionChoice {
  state: StateRead;
  direction: 'forward' | 'backward';
}

/** Displays current F12 state chip, routing/closed indicators, and valid state transitions. */
export function AssetStateTransitionBar({
  asset,
  states,
  canForward,
  canBackward,
}: AssetStateTransitionBarProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const colorScheme = useComputedColorScheme('light');
  const [selectedStateState, setSelectedStateState] = useState<{
    assetKey: string;
    stateId: string | null;
  } | null>(null);
  const [comment, setComment] = useState('');
  const [actionError, setActionError] = useState<unknown>(null);

  const assetKey = `${asset.id}:${asset.state_id}`;
  const stateById = useMemo(() => new Map(states.map((s) => [s.id, s])), [states]);
  const currentState = stateById.get(asset.state_id) ?? null;

  const transitionsQuery = useQuery(
    listTransitionsOptions({
      path: { state_id: asset.state_id },
    }),
  );

  const validTargets = useMemo<Array<TransitionChoice>>(() => {
    const map = new Map<number, TransitionChoice>();

    for (const tr of transitionsQuery.data ?? []) {
      const target = stateById.get(tr.to_state_id);
      if (!target) continue;
      const dir = tr.direction === 'backward' ? 'backward' : 'forward';
      map.set(target.id, { state: target, direction: dir });
    }

    if (currentState?.next_state_id && !map.has(currentState.next_state_id)) {
      const nextState = stateById.get(currentState.next_state_id);
      if (nextState) {
        map.set(nextState.id, { state: nextState, direction: 'forward' });
      }
    }

    return Array.from(map.values()).filter((choice) =>
      choice.direction === 'forward' ? canForward : canBackward,
    );
  }, [canBackward, canForward, currentState, stateById, transitionsQuery.data]);

  const selectedTargetId =
    selectedStateState?.assetKey === assetKey
      ? selectedStateState.stateId
      : validTargets[0]
        ? String(validTargets[0].state.id)
        : null;

  const changeStateMut = useMutation({
    ...changeAssetStateMutation(),
    onSuccess: async (updatedAsset) => {
      setActionError(null);
      setComment('');
      setSelectedStateState(null);
      queryClient.setQueryData(
        readAssetQueryKey({ path: { asset_id: updatedAsset.id } }),
        updatedAsset,
      );
      await Promise.all([
        invalidateQueryById(queryClient, 'readAsset'),
        invalidateQueryById(queryClient, 'listVersions'),
        invalidateQueryById(queryClient, 'listAssets'),
        invalidateQueryById(queryClient, 'listTransitions'),
        invalidateQueryById(queryClient, 'listAnnotations'),
      ]);
      const finalStateName =
        stateById.get(updatedAsset.state_id)?.name ?? `#${updatedAsset.state_id}`;
      notifications.show({
        color: 'globo',
        message: t('assets.state.changed', { state: finalStateName }),
      });
    },
    onError: async (err) => {
      setActionError(err);
      const problem = normalizeProblem(err);
      if (problem.status === 409 && getProblemCode(problem) === 'invalid_transition') {
        await Promise.all([
          invalidateQueryById(queryClient, 'readAsset'),
          invalidateQueryById(queryClient, 'listTransitions'),
          invalidateQueryById(queryClient, 'listAssets'),
        ]);
      }
    },
  });

  const stateColor = currentState?.color || DEFAULT_WORKFLOW_STATE_COLOR;
  const selectData = validTargets.map((choice) => ({
    value: String(choice.state.id),
    label: `${choice.state.name} (${choice.direction === 'forward' ? t('workflow.forward') : t('workflow.backward')})`,
  }));

  return (
    <Box
      p="xs"
      style={{
        border: '1px solid var(--mp-border)',
        borderRadius: 'var(--mantine-radius-sm)',
        background: 'var(--mp-surface-sunken)',
      }}
    >
      <Stack gap="xs">
        <Group justify="space-between" align="center" wrap="wrap" gap="xs">
          <Group gap="xs" wrap="wrap">
            <Text size="xs" fw={600} c="dimmed">
              {t('assets.state.title')}:
            </Text>
            <Box
              px="xs"
              py={3}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                borderRadius: 'var(--mantine-radius-sm)',
                background: tint(stateColor, colorScheme),
                border: ensureVisible(stateColor, colorScheme) ?? '1px solid var(--mp-border)',
              }}
            >
              <Box
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: stateColor,
                }}
              />
              <Text size="xs" fw={600} style={{ color: 'var(--mp-text)' }}>
                {currentState?.name ?? `#${asset.state_id}`}
              </Text>
            </Box>

            {asset.is_closed ? (
              <Badge color="gray" variant="filled" size="xs">
                {t('assets.state.closedBadge')}
              </Badge>
            ) : null}

            {asset.routed_to_user_id ? (
              <Badge color="cielo" variant="light" size="xs">
                {t('assets.state.routedUser', { id: asset.routed_to_user_id })}
              </Badge>
            ) : null}

            {asset.routed_to_group_id ? (
              <Badge color="cielo" variant="light" size="xs">
                {t('assets.state.routedGroup', { id: asset.routed_to_group_id })}
              </Badge>
            ) : null}
          </Group>

          <Group gap="xs" align="flex-end" wrap="wrap">
            <Select
              aria-label={t('assets.state.targetLabel')}
              placeholder={
                selectData.length === 0
                  ? t('assets.state.noTransitions')
                  : t('assets.state.targetPlaceholder')
              }
              allowDeselect={false}
              size="xs"
              w={220}
              disabled={selectData.length === 0}
              data={selectData}
              value={selectedTargetId}
              onChange={(val) => setSelectedStateState({ assetKey, stateId: val })}
            />

            <TextInput
              aria-label={t('assets.state.commentLabel')}
              placeholder={t('assets.state.commentPlaceholder')}
              size="xs"
              w={210}
              maxLength={255}
              disabled={selectData.length === 0}
              value={comment}
              onChange={(e) => setComment(e.currentTarget.value)}
            />

            <Button
              size="xs"
              variant="light"
              rightSection={<IconArrowRight size={14} />}
              disabled={!selectedTargetId || selectData.length === 0}
              loading={changeStateMut.isPending}
              onClick={() => {
                if (!selectedTargetId) return;
                changeStateMut.mutate({
                  path: { asset_id: asset.id },
                  body: {
                    state_id: Number(selectedTargetId),
                    comment: comment.trim() || null,
                  },
                });
              }}
            >
              {t('assets.state.applyAction')}
            </Button>
          </Group>
        </Group>

        {actionError ? <ProblemAlert error={actionError} /> : null}
      </Stack>
    </Box>
  );
}
