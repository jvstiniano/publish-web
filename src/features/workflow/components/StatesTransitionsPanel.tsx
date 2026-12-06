import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Checkbox,
  ColorInput,
  Divider,
  Drawer,
  Group,
  NumberInput,
  Paper,
  SegmentedControl,
  Select,
  Skeleton,
  Stack,
  Table,
  Text,
  TextInput,
  Tooltip,
  useComputedColorScheme,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import {
  IconAd2,
  IconArrowBackUp,
  IconArrowRight,
  IconArticle,
  IconChecklist,
  IconEdit,
  IconFolders,
  IconLayout,
  IconPhoto,
  IconPlus,
  IconTemplate,
  IconTrash,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type { StateCreate, StateRead, TransitionRead } from '@/shared/api/generated';
import {
  createBrandStateMutation,
  createIssueStateMutation,
  createTransitionMutation,
  deleteStateMutation,
  deleteTransitionMutation,
  listBrandStatesOptions,
  listIssueStatesOptions,
  listTransitionsOptions,
  updateStateMutation,
  updateTransitionMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { DEFAULT_WORKFLOW_STATE_COLOR, ensureVisible, tint } from '@/shared/ui/theme/color';

type AssetType = StateCreate['asset_type'];

const ASSET_TYPES: Array<{ value: AssetType; icon: typeof IconArticle }> = [
  { value: 'article', icon: IconArticle },
  { value: 'dossier', icon: IconFolders },
  { value: 'image', icon: IconPhoto },
  { value: 'layout', icon: IconLayout },
  { value: 'ad', icon: IconAd2 },
  { value: 'task', icon: IconChecklist },
  { value: 'template', icon: IconTemplate },
];

const stateSchema = z.object({
  name: z.string().trim().min(1, 'Campo obligatorio').max(120),
  code: z.string().max(32).optional().or(z.literal('')),
  color: z.string().trim().min(1, 'Campo obligatorio'),
  sort_order: z.number().int(),
  next_state_id: z.string().nullable().optional(),
  relative_deadline_mins: z.number().int(),
  is_output_trigger: z.boolean(),
  create_permanent_version: z.boolean(),
  remove_intermediate_versions: z.boolean(),
  auto_send_to_next: z.boolean(),
  advance_on_first_placement: z.boolean(),
});

type StateFormValues = z.infer<typeof stateSchema>;

interface StatesTransitionsPanelProps {
  brandId: number | null;
  issueId: number | null;
}

export function StatesTransitionsPanel({ brandId, issueId }: StatesTransitionsPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const colorScheme = useComputedColorScheme('light');
  const [assetType, setAssetType] = useState<AssetType>('article');
  const [scope, setScope] = useState<'brand' | 'issue'>('brand');
  const [selectedStateId, setSelectedStateId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [drawerOpened, { open: openDrawer, close: closeDrawer }] = useDisclosure(false);
  const [editingState, setEditingState] = useState<StateRead | null>(null);
  const [toStateId, setToStateId] = useState<string | null>(null);
  const [direction, setDirection] = useState<'forward' | 'backward'>('forward');

  const effectiveScope = scope === 'issue' && issueId ? 'issue' : 'brand';

  const brandStatesQuery = useQuery({
    ...listBrandStatesOptions({
      path: { brand_id: brandId ?? 0 },
      query: { asset_type: assetType },
    }),
    enabled: effectiveScope === 'brand' && Boolean(brandId),
  });

  const issueStatesQuery = useQuery({
    ...listIssueStatesOptions({
      path: { issue_id: issueId ?? 0 },
      query: { asset_type: assetType },
    }),
    enabled: effectiveScope === 'issue' && Boolean(issueId),
  });

  const activeQuery = effectiveScope === 'issue' ? issueStatesQuery : brandStatesQuery;

  const states = useMemo(() => {
    const raw = activeQuery.data ?? [];
    return [...raw].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  }, [activeQuery.data]);

  const activeState = useMemo(
    () => states.find((item) => item.id === selectedStateId) ?? states[0] ?? null,
    [states, selectedStateId],
  );

  const transitionsQuery = useQuery({
    ...listTransitionsOptions({ path: { state_id: activeState?.id ?? 0 } }),
    enabled: Boolean(activeState),
  });

  const transitions = transitionsQuery.data ?? [];

  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<StateFormValues>({
    resolver: zodResolver(stateSchema),
    defaultValues: {
      name: '',
      code: '',
      color: DEFAULT_WORKFLOW_STATE_COLOR,
      sort_order: 1,
      next_state_id: null,
      relative_deadline_mins: 0,
      is_output_trigger: false,
      create_permanent_version: false,
      remove_intermediate_versions: false,
      auto_send_to_next: false,
      advance_on_first_placement: false,
    },
  });

  const invalidateStates = async () => {
    await invalidateQueryById(queryClient, 'listBrandStates');
    await invalidateQueryById(queryClient, 'listIssueStates');
    await invalidateQueryById(queryClient, 'listDeadlines');
    await invalidateQueryById(queryClient, 'listAssets');
    await invalidateQueryById(queryClient, 'readAsset');
    await invalidateQueryById(queryClient, 'listAnnotations');
  };

  const invalidateTransitions = async () => {
    await invalidateQueryById(queryClient, 'listTransitions');
  };

  const createBrandMut = useMutation({
    ...createBrandStateMutation(),
    onSuccess: async (created) => {
      setActionError(null);
      await invalidateStates();
      setSelectedStateId(created.id);
      closeDrawer();
      notifications.show({ color: 'globo', message: t('workflow.stateSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const createIssueMut = useMutation({
    ...createIssueStateMutation(),
    onSuccess: async (created) => {
      setActionError(null);
      await invalidateStates();
      setSelectedStateId(created.id);
      closeDrawer();
      notifications.show({ color: 'globo', message: t('workflow.stateSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const updateStateMut = useMutation({
    ...updateStateMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateStates();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('workflow.stateSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const deleteStateMut = useMutation({
    ...deleteStateMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateStates();
      notifications.show({ color: 'globo', message: t('workflow.stateDeleted') });
    },
    onError: (err) => setActionError(err),
  });

  const createTransitionMut = useMutation({
    ...createTransitionMutation(),
    onSuccess: async () => {
      setActionError(null);
      setToStateId(null);
      await invalidateTransitions();
      notifications.show({ color: 'globo', message: t('workflow.transitionSaved') });
    },
    onError: (err) => setActionError(err),
  });

  const updateTransitionMut = useMutation({
    ...updateTransitionMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateTransitions();
      notifications.show({ color: 'globo', message: t('workflow.transitionSaved') });
    },
    onError: (err) => setActionError(err),
  });

  const deleteTransitionMut = useMutation({
    ...deleteTransitionMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateTransitions();
      notifications.show({ color: 'globo', message: t('workflow.transitionDeleted') });
    },
    onError: (err) => setActionError(err),
  });

  const handleOpenCreate = () => {
    setActionError(null);
    setEditingState(null);
    const nextOrder = states.length > 0 ? Math.max(...states.map((s) => s.sort_order)) + 1 : 1;
    reset({
      name: '',
      code: '',
      color: DEFAULT_WORKFLOW_STATE_COLOR,
      sort_order: nextOrder,
      next_state_id: null,
      relative_deadline_mins: 0,
      is_output_trigger: false,
      create_permanent_version: false,
      remove_intermediate_versions: false,
      auto_send_to_next: false,
      advance_on_first_placement: false,
    });
    openDrawer();
  };

  const handleOpenEdit = (state: StateRead) => {
    setActionError(null);
    setEditingState(state);
    reset({
      name: state.name,
      code: state.code ?? '',
      color: state.color || DEFAULT_WORKFLOW_STATE_COLOR,
      sort_order: state.sort_order,
      next_state_id: state.next_state_id ? String(state.next_state_id) : null,
      relative_deadline_mins: state.relative_deadline_mins,
      is_output_trigger: state.is_output_trigger,
      create_permanent_version: state.create_permanent_version,
      remove_intermediate_versions: state.remove_intermediate_versions,
      auto_send_to_next: state.auto_send_to_next,
      advance_on_first_placement: state.advance_on_first_placement ?? false,
    });
    openDrawer();
  };

  const onSubmit = handleSubmit((values) => {
    const commonPayload = {
      name: values.name,
      code: values.code || null,
      color: values.color || DEFAULT_WORKFLOW_STATE_COLOR,
      sort_order: values.sort_order,
      next_state_id: values.next_state_id ? Number(values.next_state_id) : null,
      relative_deadline_mins: values.relative_deadline_mins,
      is_output_trigger: values.is_output_trigger,
      create_permanent_version: values.create_permanent_version,
      remove_intermediate_versions: values.remove_intermediate_versions,
      auto_send_to_next: values.auto_send_to_next,
      advance_on_first_placement: values.advance_on_first_placement,
    };

    if (editingState) {
      updateStateMut.mutate({ path: { state_id: editingState.id }, body: commonPayload });
      return;
    }

    const createBody: StateCreate = {
      asset_type: assetType,
      ...commonPayload,
    };

    if (effectiveScope === 'issue' && issueId) {
      createIssueMut.mutate({ path: { issue_id: issueId }, body: createBody });
      return;
    }

    if (brandId) {
      createBrandMut.mutate({ path: { brand_id: brandId }, body: createBody });
    }
  });

  const handleAddTransition = () => {
    if (!activeState || !toStateId) {
      return;
    }
    createTransitionMut.mutate({
      path: { state_id: activeState.id },
      body: {
        to_state_id: Number(toStateId),
        direction,
      },
    });
  };

  const handleToggleDirection = (transition: TransitionRead) => {
    const nextDirection = transition.direction === 'forward' ? 'backward' : 'forward';
    updateTransitionMut.mutate({
      path: { transition_id: transition.id },
      body: { direction: nextDirection },
    });
  };

  const stateById = useMemo(() => new Map(states.map((s) => [s.id, s])), [states]);

  const forwardTransitions = transitions.filter((item) => item.direction === 'forward');
  const backwardTransitions = transitions.filter((item) => item.direction === 'backward');
  const targetOptions = states
    .filter((item) => item.id !== activeState?.id)
    .map((item) => ({ value: String(item.id), label: item.name }));

  const ActiveTypeIcon = ASSET_TYPES.find((item) => item.value === assetType)?.icon ?? IconArticle;

  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="wrap">
        <Group gap="sm" wrap="wrap">
          <Select
            aria-label={t('workflow.assetType')}
            size="sm"
            w={200}
            leftSection={<ActiveTypeIcon size={16} stroke={1.6} />}
            value={assetType}
            onChange={(val) => {
              if (val) {
                setAssetType(val as AssetType);
                setSelectedStateId(null);
              }
            }}
            data={ASSET_TYPES.map((item) => ({
              value: item.value,
              label: t(`workflow.assetTypes.${item.value}`),
            }))}
          />
          <SegmentedControl
            value={effectiveScope}
            onChange={(val) => {
              setScope(val === 'issue' ? 'issue' : 'brand');
              setSelectedStateId(null);
            }}
            data={[
              { value: 'brand', label: t('workflow.scopeBrand') },
              {
                value: 'issue',
                label: t('workflow.scopeIssue'),
                disabled: !issueId,
              },
            ]}
          />
        </Group>

        <Button
          leftSection={<IconPlus size={16} />}
          onClick={handleOpenCreate}
          disabled={effectiveScope === 'brand' ? !brandId : !issueId}
        >
          {t('workflow.newState')}
        </Button>
      </Group>

      {actionError ? <ProblemAlert error={actionError} /> : null}

      {/* Visual thread ("El hilo") */}
      <Paper
        p="md"
        withBorder
        data-testid="workflow-thread-diagram"
        style={{ borderColor: 'var(--mp-border)' }}
      >
        <Stack gap="sm">
          <Group justify="space-between">
            <Text size="xs" fw={600} tt="uppercase" c="dimmed" style={{ letterSpacing: '0.06em' }}>
              {t('workflow.threadTitle')}
            </Text>
            {activeState && (
              <Group gap="xs">
                <Text size="xs" c="dimmed">
                  {t('workflow.forward')}: —
                </Text>
                <Text size="xs" c="dimmed">
                  {t('workflow.backward')}: ---
                </Text>
              </Group>
            )}
          </Group>

          {activeQuery.isPending ? (
            <Skeleton height={56} />
          ) : states.length === 0 ? (
            <Text size="sm" c="dimmed">
              {t('workflow.threadEmpty')}
            </Text>
          ) : (
            <Stack gap="xs">
              {forwardTransitions.length > 0 && (
                <Group gap="xs" wrap="wrap">
                  {forwardTransitions.map((tr) => {
                    const target = stateById.get(tr.to_state_id);
                    return (
                      <Badge
                        key={tr.id}
                        size="xs"
                        variant="outline"
                        color="conecta"
                        leftSection={<IconArrowRight size={12} />}
                      >
                        {activeState?.name} → {target?.name ?? `#${tr.to_state_id}`}
                      </Badge>
                    );
                  })}
                </Group>
              )}

              <Box style={{ overflowX: 'auto', paddingBlock: '6px' }}>
                <Group gap={0} wrap="nowrap" align="center">
                  {states.map((state, index) => {
                    const isSelected = activeState?.id === state.id;
                    const chipBg = tint(state.color || DEFAULT_WORKFLOW_STATE_COLOR, colorScheme);
                    const dotBorder = ensureVisible(
                      state.color || DEFAULT_WORKFLOW_STATE_COLOR,
                      colorScheme,
                    );
                    return (
                      <Group key={state.id} gap={0} wrap="nowrap" align="center">
                        <Button
                          variant="unstyled"
                          size="xs"
                          onClick={() => setSelectedStateId(state.id)}
                          aria-pressed={isSelected}
                          style={{
                            padding: '6px 12px',
                            borderRadius: 'var(--mantine-radius-md)',
                            backgroundColor: chipBg,
                            border: isSelected
                              ? '2px solid var(--mp-primary)'
                              : '1px solid var(--mp-border)',
                            color: 'var(--mp-text)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '8px',
                            height: 'auto',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <Box
                            style={{
                              width: '8px',
                              height: '8px',
                              borderRadius: '999px',
                              backgroundColor: state.color || DEFAULT_WORKFLOW_STATE_COLOR,
                              border: dotBorder,
                              flexShrink: 0,
                            }}
                          />
                          <Text size="sm" fw={isSelected ? 600 : 500} component="span">
                            {state.name}
                          </Text>
                        </Button>
                        {index < states.length - 1 && (
                          <Box
                            aria-hidden="true"
                            style={{
                              width: '28px',
                              height: '1.5px',
                              backgroundColor: isSelected
                                ? 'var(--mp-primary)'
                                : 'var(--mp-border-strong)',
                              flexShrink: 0,
                            }}
                          />
                        )}
                      </Group>
                    );
                  })}
                </Group>
              </Box>

              {backwardTransitions.length > 0 && (
                <Group gap="xs" wrap="wrap">
                  {backwardTransitions.map((tr) => {
                    const target = stateById.get(tr.to_state_id);
                    return (
                      <Badge
                        key={tr.id}
                        size="xs"
                        variant="outline"
                        color="sol"
                        style={{ borderStyle: 'dashed' }}
                        leftSection={<IconArrowBackUp size={12} />}
                      >
                        {activeState?.name} ↩ {target?.name ?? `#${tr.to_state_id}`}
                      </Badge>
                    );
                  })}
                </Group>
              )}
            </Stack>
          )}
        </Stack>
      </Paper>

      {/* States table */}
      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {activeQuery.isPending ? (
          <Stack gap="xs">
            <Skeleton height={36} />
            <Skeleton height={36} />
          </Stack>
        ) : activeQuery.isError ? (
          <ProblemAlert error={activeQuery.error} onRetry={() => void activeQuery.refetch()} />
        ) : states.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('common.empty')}
          </Text>
        ) : (
          <Table highlightOnHover verticalSpacing="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('workflow.sortOrder')}</Table.Th>
                <Table.Th>{t('workflow.stateName')}</Table.Th>
                <Table.Th>{t('workflow.stateCode')}</Table.Th>
                <Table.Th>{t('workflow.relativeDeadlineMins')}</Table.Th>
                <Table.Th ta="right">{t('common.actions')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {states.map((state) => {
                const stateColor = state.color || DEFAULT_WORKFLOW_STATE_COLOR;
                const dotBorder = ensureVisible(stateColor, colorScheme);
                const isSelected = activeState?.id === state.id;
                return (
                  <Table.Tr
                    key={state.id}
                    onClick={() => setSelectedStateId(state.id)}
                    style={{
                      cursor: 'pointer',
                      backgroundColor: isSelected ? tint(stateColor, colorScheme) : undefined,
                    }}
                  >
                    <Table.Td className="mp-tabular">{state.sort_order}</Table.Td>
                    <Table.Td>
                      <Group gap={8}>
                        <Box
                          style={{
                            width: '8px',
                            height: '8px',
                            borderRadius: '999px',
                            backgroundColor: stateColor,
                            border: dotBorder,
                          }}
                        />
                        <Text size="sm" fw={500}>
                          {state.name}
                        </Text>
                        {state.is_output_trigger && (
                          <Badge size="xs" color="globo" variant="light">
                            Output
                          </Badge>
                        )}
                      </Group>
                    </Table.Td>
                    <Table.Td className="mp-mono">{state.code ?? '—'}</Table.Td>
                    <Table.Td className="mp-tabular">{state.relative_deadline_mins}</Table.Td>
                    <Table.Td onClick={(e) => e.stopPropagation()}>
                      <Group gap={4} justify="flex-end">
                        <Tooltip label={t('common.edit')}>
                          <ActionIcon
                            variant="subtle"
                            color="gray"
                            aria-label={`${t('common.edit')} ${state.name}`}
                            onClick={() => handleOpenEdit(state)}
                          >
                            <IconEdit size={16} />
                          </ActionIcon>
                        </Tooltip>
                        <Tooltip label={t('common.delete')}>
                          <ActionIcon
                            variant="subtle"
                            color="alerta"
                            aria-label={`${t('common.delete')} ${state.name}`}
                            onClick={() => deleteStateMut.mutate({ path: { state_id: state.id } })}
                          >
                            <IconTrash size={16} />
                          </ActionIcon>
                        </Tooltip>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        )}
      </Paper>

      {/* Selected state transitions */}
      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Stack gap="sm">
          <Text fw={600} size="sm">
            {activeState
              ? t('workflow.transitionsFor', { name: activeState.name })
              : t('workflow.selectStateHint')}
          </Text>

          {activeState && (
            <>
              <Group align="flex-end" wrap="wrap">
                <Select
                  label={t('workflow.toState')}
                  placeholder={t('workflow.toState')}
                  w={240}
                  value={toStateId}
                  onChange={setToStateId}
                  data={targetOptions}
                />
                <Box>
                  <Text size="xs" fw={500} mb={4}>
                    {t('workflow.direction')}
                  </Text>
                  <SegmentedControl
                    value={direction}
                    onChange={(val) => setDirection(val === 'backward' ? 'backward' : 'forward')}
                    data={[
                      { value: 'forward', label: t('workflow.forward') },
                      { value: 'backward', label: t('workflow.backward') },
                    ]}
                  />
                </Box>
                <Button
                  leftSection={<IconPlus size={16} />}
                  disabled={!toStateId}
                  loading={createTransitionMut.isPending}
                  onClick={handleAddTransition}
                >
                  {t('workflow.addTransition')}
                </Button>
              </Group>

              <Divider />

              {transitionsQuery.isPending ? (
                <Skeleton height={32} />
              ) : transitions.length === 0 ? (
                <Text size="sm" c="dimmed">
                  {t('workflow.noTransitions')}
                </Text>
              ) : (
                <Table verticalSpacing="xs">
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>{t('workflow.toState')}</Table.Th>
                      <Table.Th>{t('workflow.direction')}</Table.Th>
                      <Table.Th ta="right">{t('common.actions')}</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {transitions.map((tr) => {
                      const target = stateById.get(tr.to_state_id);
                      const isForward = tr.direction === 'forward';
                      return (
                        <Table.Tr key={tr.id}>
                          <Table.Td>{target?.name ?? `#${tr.to_state_id}`}</Table.Td>
                          <Table.Td>
                            <Badge
                              variant="outline"
                              color={isForward ? 'conecta' : 'sol'}
                              style={isForward ? undefined : { borderStyle: 'dashed' }}
                            >
                              {isForward ? t('workflow.forward') : t('workflow.backward')}
                            </Badge>
                          </Table.Td>
                          <Table.Td>
                            <Group gap={4} justify="flex-end">
                              <Button
                                size="xs"
                                variant="subtle"
                                onClick={() => handleToggleDirection(tr)}
                              >
                                {isForward ? t('workflow.backward') : t('workflow.forward')}
                              </Button>
                              <ActionIcon
                                variant="subtle"
                                color="alerta"
                                aria-label={`${t('common.delete')} transition ${tr.id}`}
                                onClick={() =>
                                  deleteTransitionMut.mutate({ path: { transition_id: tr.id } })
                                }
                              >
                                <IconTrash size={16} />
                              </ActionIcon>
                            </Group>
                          </Table.Td>
                        </Table.Tr>
                      );
                    })}
                  </Table.Tbody>
                </Table>
              )}
            </>
          )}
        </Stack>
      </Paper>

      <Drawer
        opened={drawerOpened}
        onClose={closeDrawer}
        position="right"
        size="md"
        title={editingState ? t('workflow.editState') : t('workflow.newState')}
      >
        <form onSubmit={onSubmit} noValidate>
          <Stack gap="sm">
            <Controller
              name="name"
              control={control}
              render={({ field }) => (
                <TextInput
                  {...field}
                  label={t('workflow.stateName')}
                  required
                  error={errors.name?.message}
                />
              )}
            />
            <Group grow>
              <Controller
                name="code"
                control={control}
                render={({ field }) => (
                  <TextInput {...field} label={t('workflow.stateCode')} error={errors.code?.message} />
                )}
              />
              <Controller
                name="sort_order"
                control={control}
                render={({ field }) => (
                  <NumberInput
                    label={t('workflow.sortOrder')}
                    value={field.value}
                    onChange={(val) => field.onChange(val === '' ? 0 : Number(val))}
                    error={errors.sort_order?.message}
                  />
                )}
              />
            </Group>
            <Controller
              name="color"
              control={control}
              render={({ field }) => (
                <ColorInput
                  label={t('workflow.stateColor')}
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.color?.message}
                />
              )}
            />
            <Group grow>
              <Controller
                name="next_state_id"
                control={control}
                render={({ field }) => (
                  <Select
                    label={t('workflow.nextState')}
                    clearable
                    value={field.value ?? null}
                    onChange={field.onChange}
                    data={states
                      .filter((s) => s.id !== editingState?.id)
                      .map((s) => ({ value: String(s.id), label: s.name }))}
                    error={errors.next_state_id?.message}
                  />
                )}
              />
              <Controller
                name="relative_deadline_mins"
                control={control}
                render={({ field }) => (
                  <NumberInput
                    label={t('workflow.relativeDeadlineMins')}
                    value={field.value}
                    onChange={(val) => field.onChange(val === '' ? 0 : Number(val))}
                    error={errors.relative_deadline_mins?.message}
                  />
                )}
              />
            </Group>
            <Controller
              name="is_output_trigger"
              control={control}
              render={({ field }) => (
                <Checkbox
                  label={t('workflow.isOutputTrigger')}
                  checked={field.value}
                  onChange={(e) => field.onChange(e.currentTarget.checked)}
                />
              )}
            />
            <Controller
              name="create_permanent_version"
              control={control}
              render={({ field }) => (
                <Checkbox
                  label={t('workflow.createPermanentVersion')}
                  checked={field.value}
                  onChange={(e) => field.onChange(e.currentTarget.checked)}
                />
              )}
            />
            <Controller
              name="remove_intermediate_versions"
              control={control}
              render={({ field }) => (
                <Checkbox
                  label={t('workflow.removeIntermediateVersions')}
                  checked={field.value}
                  onChange={(e) => field.onChange(e.currentTarget.checked)}
                />
              )}
            />
            <Controller
              name="auto_send_to_next"
              control={control}
              render={({ field }) => (
                <Checkbox
                  label={t('workflow.autoSendToNext')}
                  checked={field.value}
                  onChange={(e) => field.onChange(e.currentTarget.checked)}
                />
              )}
            />
            <Controller
              name="advance_on_first_placement"
              control={control}
              render={({ field }) => (
                <Checkbox
                  label={t(
                    'workflow.advanceOnFirstPlacement',
                    'Permitir avanzar al colocar por primera vez',
                  )}
                  description={t(
                    'workflow.advanceOnFirstPlacementHint',
                    'Permite colocar imágenes en este estado y avanzar automáticamente en la primera colocación',
                  )}
                  checked={field.value}
                  onChange={(e) => field.onChange(e.currentTarget.checked)}
                />
              )}
            />
            <Group justify="flex-end" mt="md">
              <Button variant="default" onClick={closeDrawer}>
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                loading={
                  createBrandMut.isPending || createIssueMut.isPending || updateStateMut.isPending
                }
              >
                {t('common.save')}
              </Button>
            </Group>
          </Stack>
        </form>
      </Drawer>
    </Stack>
  );
}
