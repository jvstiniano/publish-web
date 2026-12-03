import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Grid,
  Group,
  Modal,
  MultiSelect,
  NumberInput,
  Paper,
  SegmentedControl,
  Select,
  Skeleton,
  Stack,
  Switch,
  Table,
  Text,
  Textarea,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconBookmarkPlus,
  IconEdit,
  IconPlayerPlay,
  IconSearch,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useActiveEditorialScope } from '@/app/context/useActiveEditorialScope';
import { AssetTypeIcon } from '@/features/assets/components/AssetTypeIcon';
import { ASSET_TYPES, type AssetType } from '@/features/assets/constants';
import type { SavedQueryRead, SearchFilters } from '@/shared/api/generated';
import {
  createSavedQueryMutation,
  deleteSavedQueryMutation,
  executeSavedQueryOptions,
  listBrandSectionsOptions,
  listBrandStatesOptions,
  listGroupsOptions,
  listSavedQueriesOptions,
  searchAssetsOptions,
  updateSavedQueryMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { useIsAdmin, useSession } from '@/shared/auth/sessionStore';
import { PaginationFooter } from '@/shared/ui/PaginationFooter';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

const PAGE_LIMIT = 50;

/** Strips empty values and guarantees `limit`/`offset` are never stored in `filter_definition`. */
function buildCleanSearchFilters(filters: SearchFilters): SearchFilters {
  const clean: SearchFilters = {};

  if (typeof filters.brand_id === 'number' && Number.isFinite(filters.brand_id)) {
    clean.brand_id = filters.brand_id;
  }
  if (typeof filters.issue_id === 'number' && Number.isFinite(filters.issue_id)) {
    clean.issue_id = filters.issue_id;
  }
  if (typeof filters.section_id === 'number' && Number.isFinite(filters.section_id)) {
    clean.section_id = filters.section_id;
  }
  if (typeof filters.state_id === 'number' && Number.isFinite(filters.state_id)) {
    clean.state_id = filters.state_id;
  }
  if (filters.asset_type) {
    clean.asset_type = filters.asset_type;
  }
  if (
    typeof filters.routed_to_user_id === 'number' &&
    Number.isFinite(filters.routed_to_user_id) &&
    filters.routed_to_user_id > 0
  ) {
    clean.routed_to_user_id = filters.routed_to_user_id;
  }
  if (filters.advertiser_name && filters.advertiser_name.trim().length > 0) {
    clean.advertiser_name = filters.advertiser_name.trim();
  }
  if (filters.publication_date_from && filters.publication_date_from.trim().length > 0) {
    clean.publication_date_from = filters.publication_date_from.trim();
  }
  if (filters.publication_date_to && filters.publication_date_to.trim().length > 0) {
    clean.publication_date_to = filters.publication_date_to.trim();
  }
  if (filters.q && filters.q.trim().length > 0) {
    clean.q = filters.q.trim();
  }
  if (filters.inbox === 'mine' || filters.inbox === 'my_group') {
    clean.inbox = filters.inbox;
  }

  return clean;
}

function parseSearchFiltersRecord(raw: Record<string, unknown>): SearchFilters {
  return buildCleanSearchFilters({
    brand_id: typeof raw.brand_id === 'number' ? raw.brand_id : null,
    issue_id: typeof raw.issue_id === 'number' ? raw.issue_id : null,
    section_id: typeof raw.section_id === 'number' ? raw.section_id : null,
    state_id: typeof raw.state_id === 'number' ? raw.state_id : null,
    asset_type:
      typeof raw.asset_type === 'string' && ASSET_TYPES.includes(raw.asset_type as AssetType)
        ? (raw.asset_type as AssetType)
        : null,
    routed_to_user_id: typeof raw.routed_to_user_id === 'number' ? raw.routed_to_user_id : null,
    advertiser_name: typeof raw.advertiser_name === 'string' ? raw.advertiser_name : null,
    publication_date_from:
      typeof raw.publication_date_from === 'string' ? raw.publication_date_from : null,
    publication_date_to:
      typeof raw.publication_date_to === 'string' ? raw.publication_date_to : null,
    q: typeof raw.q === 'string' ? raw.q : null,
    inbox: raw.inbox === 'mine' || raw.inbox === 'my_group' ? raw.inbox : null,
  });
}

export interface SearchPageProps {
  onOpenInRedaccion?: (assetId: number) => void;
}

/** F18 Search, relative inboxes (`mine` / `my_group`), and saved queries workspace. */
export function SearchPage({ onOpenInRedaccion }: SearchPageProps = {}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { claims } = useSession();
  const isAdmin = useIsAdmin();
  const currentUserId = claims?.sub ? Number(claims.sub) : null;

  const { brands, issues, effectiveBrandId } = useActiveEditorialScope();

  const [filters, setFilters] = useState<SearchFilters>({});
  const [offset, setOffset] = useState(0);
  const [activeSavedQuery, setActiveSavedQuery] = useState<SavedQueryRead | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);

  const [queryModalOpened, setQueryModalOpened] = useState(false);
  const [editingQuery, setEditingQuery] = useState<SavedQueryRead | null>(null);
  const [queryName, setQueryName] = useState('');
  const [queryDescription, setQueryDescription] = useState('');
  const [queryIsGlobal, setQueryIsGlobal] = useState(false);
  const [queryGroupIds, setQueryGroupIds] = useState<Array<string>>([]);

  const filterBrandId = filters.brand_id ?? effectiveBrandId ?? null;

  const sectionsQuery = useQuery({
    ...listBrandSectionsOptions({ path: { brand_id: filterBrandId ?? 0 } }),
    enabled: Boolean(filterBrandId),
  });

  const statesQuery = useQuery({
    ...listBrandStatesOptions({ path: { brand_id: filterBrandId ?? 0 } }),
    enabled: Boolean(filterBrandId),
  });

  const groupsQuery = useQuery({
    ...listGroupsOptions({ query: { limit: 100, offset: 0 } }),
    enabled: isAdmin,
  });

  const cleanFilters = useMemo(() => buildCleanSearchFilters(filters), [filters]);

  const searchQuery = useQuery({
    ...searchAssetsOptions({
      query: {
        ...cleanFilters,
        limit: PAGE_LIMIT,
        offset,
      },
    }),
    enabled: !activeSavedQuery,
    staleTime: 0,
  });

  const executeQuery = useQuery({
    ...executeSavedQueryOptions({
      path: { query_id: activeSavedQuery?.id ?? 0 },
      query: { limit: PAGE_LIMIT, offset },
    }),
    enabled: Boolean(activeSavedQuery),
    staleTime: 0,
  });

  const savedQueriesQuery = useQuery(
    listSavedQueriesOptions({ query: { limit: 50, offset: 0 } }),
  );

  const createQueryMut = useMutation({
    ...createSavedQueryMutation(),
    onSuccess: async () => {
      setActionError(null);
      setQueryModalOpened(false);
      await invalidateQueryById(queryClient, 'listSavedQueries');
      notifications.show({ color: 'globo', message: t('search.queryCreatedToast') });
    },
    onError: (err) => setActionError(err),
  });

  const updateQueryMut = useMutation({
    ...updateSavedQueryMutation(),
    onSuccess: async (updated) => {
      setActionError(null);
      setQueryModalOpened(false);
      if (activeSavedQuery?.id === updated.id) {
        setActiveSavedQuery(updated);
      }
      await Promise.all([
        invalidateQueryById(queryClient, 'listSavedQueries'),
        invalidateQueryById(queryClient, 'executeSavedQuery'),
      ]);
      notifications.show({ color: 'globo', message: t('search.queryUpdatedToast') });
    },
    onError: (err) => setActionError(err),
  });

  const deleteQueryMut = useMutation({
    ...deleteSavedQueryMutation(),
    onSuccess: async (_res, vars) => {
      setActionError(null);
      if (activeSavedQuery?.id === vars.path.query_id) {
        setActiveSavedQuery(null);
        setOffset(0);
      }
      await invalidateQueryById(queryClient, 'listSavedQueries');
      notifications.show({ color: 'globo', message: t('search.queryDeletedToast') });
    },
    onError: (err) => setActionError(err),
  });

  const updateFilter = (patch: Partial<SearchFilters>) => {
    setActiveSavedQuery(null);
    setOffset(0);
    setFilters((prev) => ({ ...prev, ...patch }));
  };

  const handleClearFilters = () => {
    setActiveSavedQuery(null);
    setOffset(0);
    setFilters({});
  };

  const canManageQuery = (query: SavedQueryRead): boolean => {
    if (query.is_global) {
      return isAdmin;
    }
    return currentUserId !== null && query.owner_user_id === currentUserId;
  };

  const openCreateModal = () => {
    setEditingQuery(null);
    setQueryName('');
    setQueryDescription('');
    setQueryIsGlobal(false);
    setQueryGroupIds([]);
    setActionError(null);
    setQueryModalOpened(true);
  };

  const openEditModal = (query: SavedQueryRead) => {
    setEditingQuery(query);
    setQueryName(query.name);
    setQueryDescription(query.description ?? '');
    setQueryIsGlobal(query.is_global);
    setQueryGroupIds(query.shared_with_group_ids.map(String));
    setActionError(null);
    setQueryModalOpened(true);
  };

  const handleExecuteSavedQuery = (query: SavedQueryRead) => {
    setFilters(parseSearchFiltersRecord(query.filter_definition));
    setOffset(0);
    setActiveSavedQuery(query);
  };

  const handleSubmitQueryModal = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = queryName.trim();
    if (!trimmedName) return;

    const groupIds = queryGroupIds
      .map((id) => Number(id))
      .filter((id) => Number.isInteger(id) && id > 0);

    if (editingQuery) {
      updateQueryMut.mutate({
        path: { query_id: editingQuery.id },
        body: {
          name: trimmedName,
          description: queryDescription.trim() || null,
          filter_definition: cleanFilters,
          shared_with_group_ids: groupIds,
        },
      });
    } else {
      createQueryMut.mutate({
        body: {
          name: trimmedName,
          description: queryDescription.trim() || null,
          is_global: isAdmin ? queryIsGlobal : false,
          filter_definition: cleanFilters,
          shared_with_group_ids: groupIds,
        },
      });
    }
  };

  const groupShareOptions = useMemo(() => {
    if (isAdmin && (groupsQuery.data?.items ?? []).length > 0) {
      return (groupsQuery.data?.items ?? []).map((g) => ({
        value: String(g.id),
        label: g.name,
      }));
    }
    return (claims?.grp ?? []).map((gid) => ({
      value: String(gid),
      label: t('search.groupFallback', { id: gid }),
    }));
  }, [claims?.grp, groupsQuery.data?.items, isAdmin, t]);

  const activeResultsQuery = activeSavedQuery ? executeQuery : searchQuery;
  const items = activeResultsQuery.data?.items ?? [];
  const total = activeResultsQuery.data?.total ?? 0;

  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-end" wrap="wrap">
        <Box>
          <Title order={2}>{t('search.title')}</Title>
          <Text size="sm" c="dimmed">
            {t('search.subtitle')}
          </Text>
        </Box>

        <Group gap="xs">
          <Button variant="default" size="xs" onClick={handleClearFilters}>
            {t('search.clearFilters')}
          </Button>
          <Button
            size="xs"
            leftSection={<IconBookmarkPlus size={14} />}
            onClick={openCreateModal}
          >
            {t('search.saveQueryAction')}
          </Button>
        </Group>
      </Group>

      {actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Stack gap="sm">
          <Group justify="space-between" align="center" wrap="wrap">
            <SegmentedControl
              size="xs"
              value={filters.inbox ?? 'all'}
              onChange={(val) =>
                updateFilter({
                  inbox: val === 'mine' || val === 'my_group' ? val : null,
                })
              }
              data={[
                { value: 'all', label: t('search.inboxAll') },
                { value: 'mine', label: t('search.inboxMine') },
                { value: 'my_group', label: t('search.inboxMyGroup') },
              ]}
            />
          </Group>

          <Grid gap="xs">
            <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
              <TextInput
                label={t('search.qLabel')}
                placeholder={t('search.qPlaceholder')}
                size="xs"
                leftSection={<IconSearch size={14} />}
                value={filters.q ?? ''}
                onChange={(e) => updateFilter({ q: e.currentTarget.value || null })}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
              <TextInput
                label={t('search.advertiserLabel')}
                placeholder={t('search.advertiserPlaceholder')}
                size="xs"
                value={filters.advertiser_name ?? ''}
                onChange={(e) => updateFilter({ advertiser_name: e.currentTarget.value || null })}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 4, md: 2 }}>
              <Select
                label={t('search.typeFilter')}
                size="xs"
                clearable
                data={ASSET_TYPES.map((type) => ({
                  value: type,
                  label: t(`workflow.assetTypes.${type}`),
                }))}
                value={filters.asset_type ?? null}
                onChange={(val) => updateFilter({ asset_type: (val as AssetType | null) ?? null })}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 4, md: 2 }}>
              <Select
                label={t('search.brandFilter')}
                size="xs"
                clearable
                data={brands.map((b) => ({ value: String(b.id), label: b.name }))}
                value={filters.brand_id ? String(filters.brand_id) : null}
                onChange={(val) =>
                  updateFilter({
                    brand_id: val ? Number(val) : null,
                    section_id: null,
                    state_id: null,
                  })
                }
              />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 4, md: 2 }}>
              <Select
                label={t('search.issueFilter')}
                size="xs"
                clearable
                data={issues.map((i) => ({ value: String(i.id), label: i.name }))}
                value={filters.issue_id ? String(filters.issue_id) : null}
                onChange={(val) => updateFilter({ issue_id: val ? Number(val) : null })}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 4, md: 2 }}>
              <Select
                label={t('search.sectionFilter')}
                size="xs"
                clearable
                data={(sectionsQuery.data ?? []).map((s) => ({
                  value: String(s.id),
                  label: s.name,
                }))}
                value={filters.section_id ? String(filters.section_id) : null}
                onChange={(val) => updateFilter({ section_id: val ? Number(val) : null })}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 4, md: 2 }}>
              <Select
                label={t('search.stateFilter')}
                size="xs"
                clearable
                data={(statesQuery.data ?? []).map((s) => ({
                  value: String(s.id),
                  label: `${s.name} (${s.asset_type})`,
                }))}
                value={filters.state_id ? String(filters.state_id) : null}
                onChange={(val) => updateFilter({ state_id: val ? Number(val) : null })}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 4, md: 2 }}>
              <NumberInput
                label={t('search.routedUserFilter')}
                size="xs"
                min={1}
                allowDecimal={false}
                value={filters.routed_to_user_id ?? ''}
                onChange={(val) =>
                  updateFilter({
                    routed_to_user_id: typeof val === 'number' && val > 0 ? val : null,
                  })
                }
              />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 4, md: 3 }}>
              <TextInput
                label={t('search.dateFrom')}
                type="date"
                size="xs"
                value={filters.publication_date_from ?? ''}
                onChange={(e) =>
                  updateFilter({ publication_date_from: e.currentTarget.value || null })
                }
              />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 4, md: 3 }}>
              <TextInput
                label={t('search.dateTo')}
                type="date"
                size="xs"
                value={filters.publication_date_to ?? ''}
                onChange={(e) =>
                  updateFilter({ publication_date_to: e.currentTarget.value || null })
                }
              />
            </Grid.Col>
          </Grid>
        </Stack>
      </Paper>

      <Grid gap="md" align="flex-start">
        <Grid.Col span={{ base: 12, md: 4 }}>
          <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
            <Stack gap="xs">
              <Text fw={600} size="sm">
                {t('search.savedQueriesTitle')}
              </Text>

              {savedQueriesQuery.isPending ? (
                <Stack gap="xs">
                  <Skeleton height={44} />
                  <Skeleton height={44} />
                </Stack>
              ) : savedQueriesQuery.isError ? (
                <ProblemAlert
                  error={savedQueriesQuery.error}
                  onRetry={() => void savedQueriesQuery.refetch()}
                />
              ) : (savedQueriesQuery.data?.items ?? []).length === 0 ? (
                <Text size="sm" c="dimmed">
                  {t('search.noSavedQueries')}
                </Text>
              ) : (
                <Stack gap="xs">
                  {(savedQueriesQuery.data?.items ?? []).map((qItem) => {
                    const isActive = activeSavedQuery?.id === qItem.id;
                    const manageable = canManageQuery(qItem);
                    return (
                      <Box
                        key={qItem.id}
                        p="xs"
                        style={{
                          border: isActive
                            ? '1.5px solid var(--mp-primary)'
                            : '1px solid var(--mp-border)',
                          borderRadius: 'var(--mantine-radius-sm)',
                          background: isActive ? 'var(--mp-surface-raised)' : 'transparent',
                        }}
                      >
                        <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs">
                          <Box style={{ minWidth: 0 }}>
                            <Text size="sm" fw={600} truncate>
                              {qItem.name}
                            </Text>
                            {qItem.description ? (
                              <Text size="xs" c="dimmed" truncate>
                                {qItem.description}
                              </Text>
                            ) : null}
                            <Group gap={4} mt={4}>
                              <Badge
                                size="xs"
                                variant="light"
                                color={qItem.is_global ? 'conecta' : manageable ? 'globo' : 'gray'}
                              >
                                {qItem.is_global
                                  ? t('search.globalBadge')
                                  : manageable
                                    ? t('search.ownBadge')
                                    : t('search.sharedBadge')}
                              </Badge>
                            </Group>
                          </Box>

                          <Group gap={2} wrap="nowrap">
                            <ActionIcon
                              size="sm"
                              variant={isActive ? 'filled' : 'subtle'}
                              color="conecta"
                              aria-label={t('search.executeAria', { name: qItem.name })}
                              onClick={() => handleExecuteSavedQuery(qItem)}
                            >
                              <IconPlayerPlay size={14} />
                            </ActionIcon>

                            {manageable ? (
                              <>
                                <ActionIcon
                                  size="sm"
                                  variant="subtle"
                                  aria-label={t('search.editAria', { name: qItem.name })}
                                  onClick={() => openEditModal(qItem)}
                                >
                                  <IconEdit size={14} />
                                </ActionIcon>
                                <ActionIcon
                                  size="sm"
                                  variant="subtle"
                                  color="alerta"
                                  aria-label={t('search.deleteAria', { name: qItem.name })}
                                  onClick={() =>
                                    deleteQueryMut.mutate({ path: { query_id: qItem.id } })
                                  }
                                >
                                  <IconTrash size={14} />
                                </ActionIcon>
                              </>
                            ) : null}
                          </Group>
                        </Group>
                      </Box>
                    );
                  })}
                </Stack>
              )}
            </Stack>
          </Paper>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 8 }}>
          <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
            <Stack gap="sm">
              {activeSavedQuery ? (
                <Alert
                  color="conecta"
                  icon={<IconPlayerPlay size={16} />}
                  withCloseButton={false}
                >
                  <Group justify="space-between" align="center" wrap="wrap">
                    <Text size="sm" fw={500}>
                      {t('search.activeQueryBanner', { name: activeSavedQuery.name })}
                    </Text>
                    <Button
                      size="xs"
                      variant="subtle"
                      leftSection={<IconX size={13} />}
                      onClick={() => {
                        setActiveSavedQuery(null);
                        setOffset(0);
                      }}
                    >
                      {t('search.returnToAdhoc')}
                    </Button>
                  </Group>
                </Alert>
              ) : null}

              {activeResultsQuery.isPending ? (
                <Stack gap="xs">
                  <Skeleton height={44} />
                  <Skeleton height={44} />
                  <Skeleton height={44} />
                </Stack>
              ) : activeResultsQuery.isError ? (
                <ProblemAlert
                  error={activeResultsQuery.error}
                  onRetry={() => void activeResultsQuery.refetch()}
                />
              ) : items.length === 0 ? (
                <Text size="sm" c="dimmed">
                  {t('search.noResults')}
                </Text>
              ) : (
                <Table striped highlightOnHover withTableBorder>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>{t('common.name')}</Table.Th>
                      <Table.Th>{t('assets.assetType')}</Table.Th>
                      <Table.Th>{t('assets.slugline')}</Table.Th>
                      <Table.Th>{t('common.status')}</Table.Th>
                      {onOpenInRedaccion ? <Table.Th>{t('redaccion.columns.actions')}</Table.Th> : null}
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {items.map((item) => {
                      const canOpenRedaccion = item.asset_type === 'article' && Boolean(onOpenInRedaccion);
                      return (
                        <Table.Tr
                          key={item.id}
                          tabIndex={canOpenRedaccion ? 0 : undefined}
                          style={canOpenRedaccion ? { cursor: 'pointer' } : undefined}
                          onDoubleClick={() => {
                            if (canOpenRedaccion) {
                              onOpenInRedaccion?.(item.id);
                            }
                          }}
                          onKeyDown={(event) => {
                            if (
                              canOpenRedaccion &&
                              event.key === 'Enter' &&
                              event.target === event.currentTarget
                            ) {
                              event.preventDefault();
                              onOpenInRedaccion?.(item.id);
                            }
                          }}
                        >
                          <Table.Td>
                            <Group gap="xs" wrap="nowrap">
                              <AssetTypeIcon assetType={item.asset_type} size={16} />
                              <Text size="sm" fw={500}>
                                {item.name}
                              </Text>
                            </Group>
                          </Table.Td>
                          <Table.Td>{t(`workflow.assetTypes.${item.asset_type}`)}</Table.Td>
                          <Table.Td className="mp-mono">{item.slugline || item.public_uid}</Table.Td>
                          <Table.Td className="mp-tabular">
                            {t('assets.versionBadge', {
                              major: item.major_version,
                              minor: item.minor_version,
                            })}
                            {item.placed_page_range ? ` · P. ${item.placed_page_range}` : ''}
                          </Table.Td>
                          {onOpenInRedaccion ? (
                            <Table.Td>
                              {item.asset_type === 'article' ? (
                                <Tooltip label={t('redaccion.openInRedaccion')}>
                                  <ActionIcon
                                    size="sm"
                                    variant="light"
                                    color="conecta"
                                    aria-label={t('redaccion.openArticleLabel', { name: item.name })}
                                    onClick={() => onOpenInRedaccion(item.id)}
                                  >
                                    <IconEdit size={14} />
                                  </ActionIcon>
                                </Tooltip>
                              ) : null}
                            </Table.Td>
                          ) : null}
                        </Table.Tr>
                      );
                    })}
                  </Table.Tbody>
                </Table>
              )}

              <PaginationFooter
                total={total}
                limit={PAGE_LIMIT}
                offset={offset}
                onChangeOffset={setOffset}
              />
            </Stack>
          </Paper>
        </Grid.Col>
      </Grid>

      <Modal
        opened={queryModalOpened}
        onClose={() => setQueryModalOpened(false)}
        title={editingQuery ? t('search.editModalTitle') : t('search.createModalTitle')}
      >
        <form onSubmit={handleSubmitQueryModal} noValidate>
          <Stack gap="sm">
            <TextInput
              label={t('search.queryNameLabel')}
              required
              value={queryName}
              onChange={(e) => setQueryName(e.currentTarget.value)}
            />
            <Textarea
              label={t('search.queryDescriptionLabel')}
              rows={2}
              value={queryDescription}
              onChange={(e) => setQueryDescription(e.currentTarget.value)}
            />

            {!editingQuery && isAdmin ? (
              <Switch
                label={t('search.isGlobalLabel')}
                checked={queryIsGlobal}
                onChange={(e) => setQueryIsGlobal(e.currentTarget.checked)}
              />
            ) : null}

            <Group align="flex-end" gap="xs">
              <MultiSelect
                label={t('search.sharedGroupsLabel')}
                style={{ flex: 1 }}
                data={groupShareOptions}
                value={queryGroupIds}
                onChange={setQueryGroupIds}
              />
              <Button
                type="button"
                size="xs"
                variant="subtle"
                onClick={() => setQueryGroupIds([])}
              >
                {t('search.unshareAllAction')}
              </Button>
            </Group>

            <Group justify="flex-end" mt="xs">
              <Button type="button" variant="default" onClick={() => setQueryModalOpened(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                disabled={!queryName.trim()}
                loading={createQueryMut.isPending || updateQueryMut.isPending}
              >
                {editingQuery ? t('search.saveQuerySubmit') : t('search.createQuerySubmit')}
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>
    </Stack>
  );
}
