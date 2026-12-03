import { useEffect, useMemo, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Group,
  Paper,
  Select,
  Skeleton,
  Stack,
  Table,
  Tabs,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { IconEdit, IconSearch, IconX } from '@tabler/icons-react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useActiveEditorialScope } from '@/app/context/useActiveEditorialScope';
import {
  listAssetsOptions,
  listBrandSectionsOptions,
  listBrandStatesOptions,
  readAssetFitOptions,
  searchAssetsOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import type { AssetSummary, FitRead } from '@/shared/api/generated';
import { usePermissions } from '@/shared/permissions/usePermissions';
import { PaginationFooter } from '@/shared/ui/PaginationFooter';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { formatDisplayDateTime } from '@/shared/utils/dateTime';

type InboxTab = 'mine' | 'my_group' | 'section';

const PAGE_LIMIT = 20;

export interface RedaccionInboxPageProps {
  onOpenArticle?: (assetId: number) => void;
}

export function RedaccionInboxPage({ onOpenArticle }: RedaccionInboxPageProps) {
  const { t } = useTranslation();
  const { effectiveBrandId: brandId, effectiveIssueId: issueId } = useActiveEditorialScope();
  const { has } = usePermissions({ brandId, issueId });
  const canList = has('listed');

  const [activeTab, setActiveTab] = useState<InboxTab>('mine');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    document.title = `${t('redaccion.title')} | ${t('app.name')}`;
  }, [t]);

  const sectionsQuery = useQuery({
    ...listBrandSectionsOptions({ path: { brand_id: brandId ?? 0 } }),
    enabled: Boolean(brandId),
  });

  const statesQuery = useQuery({
    ...listBrandStatesOptions({
      path: { brand_id: brandId ?? 0 },
      query: { asset_type: 'article' },
    }),
    enabled: Boolean(brandId),
  });

  const trimmedQuery = searchQuery.trim();
  const parsedSectionId = selectedSectionId ? Number(selectedSectionId) : undefined;
  const useSearchEndpoint = activeTab !== 'section' || trimmedQuery.length > 0;

  const inboxSearchQuery = useQuery({
    ...searchAssetsOptions({
      query: {
        brand_id: brandId ?? undefined,
        issue_id: issueId ?? undefined,
        asset_type: 'article',
        inbox: activeTab === 'section' ? undefined : activeTab,
        section_id: activeTab === 'section' ? parsedSectionId : undefined,
        q: trimmedQuery || undefined,
        limit: PAGE_LIMIT,
        offset,
      },
    }),
    enabled: Boolean(brandId) && canList && useSearchEndpoint,
  });

  const sectionListQuery = useQuery({
    ...listAssetsOptions({
      query: {
        brand_id: brandId ?? undefined,
        issue_id: issueId ?? undefined,
        asset_type: 'article',
        section_id: parsedSectionId,
        limit: PAGE_LIMIT,
        offset,
      },
    }),
    enabled: Boolean(brandId) && canList && !useSearchEndpoint,
  });

  const activeQuery = useSearchEndpoint ? inboxSearchQuery : sectionListQuery;
  const items: AssetSummary[] = activeQuery.data?.items ?? [];
  const total = activeQuery.data?.total ?? 0;

  // Non-blocking fit column queried only for currently visible rows (§4.1)
  const visibleFitQueries = useQueries({
    queries: items.map((item) => ({
      ...readAssetFitOptions({ path: { asset_id: item.id } }),
      enabled: Boolean(brandId) && canList,
      retry: false,
    })),
  });

  const fitByAssetId = useMemo(() => {
    const map = new Map<number, { data?: FitRead; isPending: boolean }>();
    items.forEach((item, index) => {
      const q = visibleFitQueries[index];
      map.set(item.id, { data: q?.data, isPending: Boolean(q?.isPending) });
    });
    return map;
  }, [items, visibleFitQueries]);

  const sectionById = useMemo(
    () => new Map((sectionsQuery.data ?? []).map((sec) => [sec.id, sec.name])),
    [sectionsQuery.data],
  );

  const stateById = useMemo(
    () => new Map((statesQuery.data ?? []).map((st) => [st.id, st])),
    [statesQuery.data],
  );

  const sectionOptions = useMemo(
    () =>
      (sectionsQuery.data ?? []).map((sec) => ({
        value: String(sec.id),
        label: sec.name,
      })),
    [sectionsQuery.data],
  );

  const handleOpenArticle = (assetId: number) => {
    onOpenArticle?.(assetId);
  };

  const handleTabChange = (next: string | null) => {
    if (next === 'mine' || next === 'my_group' || next === 'section') {
      setActiveTab(next);
      setOffset(0);
    }
  };

  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-end" wrap="wrap">
        <div>
          <Title order={2} id="redaccion-inbox-heading" className="mp-editorial-heading">
            {t('redaccion.title')}
          </Title>
          <Text size="sm" c="dimmed">
            {t('redaccion.subtitle')}
          </Text>
        </div>
      </Group>

      {!brandId ? (
        <Alert color="conecta" variant="light">
          {t('redaccion.noBrandSelected')}
        </Alert>
      ) : !canList ? (
        <Alert color="alerta" variant="light">
          {t('redaccion.noPermissionListed')}
        </Alert>
      ) : (
        <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
          <Stack gap="md">
            <Group justify="space-between" align="flex-end" wrap="wrap" gap="sm">
              <Tabs value={activeTab} onChange={handleTabChange}>
                <Tabs.List>
                  <Tabs.Tab value="mine">{t('redaccion.tabs.mine')}</Tabs.Tab>
                  <Tabs.Tab value="my_group">{t('redaccion.tabs.myGroup')}</Tabs.Tab>
                  <Tabs.Tab value="section">{t('redaccion.tabs.section')}</Tabs.Tab>
                </Tabs.List>
              </Tabs>

              <Group gap="sm" wrap="wrap">
                {activeTab === 'section' ? (
                  <Select
                    aria-label={t('redaccion.filters.sectionLabel')}
                    placeholder={t('redaccion.filters.allSections')}
                    size="xs"
                    w={200}
                    clearable
                    data={sectionOptions}
                    value={selectedSectionId}
                    onChange={(val) => {
                      setSelectedSectionId(val);
                      setOffset(0);
                    }}
                  />
                ) : null}

                <TextInput
                  aria-label={t('redaccion.filters.searchLabel')}
                  placeholder={t('redaccion.filters.searchPlaceholder')}
                  size="xs"
                  w={260}
                  leftSection={<IconSearch size={14} />}
                  rightSection={
                    searchQuery ? (
                      <ActionIcon
                        size="xs"
                        variant="subtle"
                        aria-label={t('common.cancel')}
                        onClick={() => {
                          setSearchQuery('');
                          setOffset(0);
                        }}
                      >
                        <IconX size={12} />
                      </ActionIcon>
                    ) : null
                  }
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.currentTarget.value);
                    setOffset(0);
                  }}
                />
              </Group>
            </Group>

            {activeQuery.isPending ? (
              <Stack gap="xs">
                <Skeleton height={36} />
                <Skeleton height={36} />
                <Skeleton height={36} />
              </Stack>
            ) : activeQuery.isError ? (
              <ProblemAlert
                error={activeQuery.error}
                onRetry={() => void activeQuery.refetch()}
              />
            ) : items.length === 0 ? (
              <Text size="sm" c="dimmed" py="lg" ta="center">
                {t('redaccion.empty')}
              </Text>
            ) : (
              <Box
                tabIndex={0}
                role="region"
                aria-labelledby="redaccion-inbox-heading"
                style={{ overflowX: 'auto', maxWidth: '100%' }}
              >
                <Table striped highlightOnHover withTableBorder>
                  <Table.Caption style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)' }}>
                    {t('redaccion.tableCaption')}
                  </Table.Caption>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th scope="col">{t('redaccion.columns.title')}</Table.Th>
                      <Table.Th scope="col">{t('redaccion.columns.section')}</Table.Th>
                      <Table.Th scope="col">{t('redaccion.columns.pages')}</Table.Th>
                      <Table.Th scope="col">{t('redaccion.columns.state')}</Table.Th>
                      <Table.Th scope="col">{t('redaccion.columns.lockedBy')}</Table.Th>
                      <Table.Th scope="col">{t('redaccion.columns.fit')}</Table.Th>
                      <Table.Th scope="col">{t('redaccion.columns.deadline')}</Table.Th>
                      <Table.Th scope="col">{t('redaccion.columns.actions')}</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {items.map((item) => {
                      const stateObj = stateById.get(item.state_id);
                      const sectionName = item.section_id
                        ? sectionById.get(item.section_id) ?? `#${item.section_id}`
                        : '—';
                      return (
                        <Table.Tr
                          key={item.id}
                          tabIndex={0}
                          style={{ cursor: 'pointer' }}
                          onDoubleClick={() => handleOpenArticle(item.id)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' && event.target === event.currentTarget) {
                              event.preventDefault();
                              handleOpenArticle(item.id);
                            }
                          }}
                        >
                          <Table.Td>
                            <Stack gap={2}>
                              <Text size="sm" fw={600}>
                                {item.name}
                              </Text>
                              <Text size="xs" c="dimmed" className="mp-mono">
                                {item.slugline || item.public_uid}
                              </Text>
                            </Stack>
                          </Table.Td>
                          <Table.Td>{sectionName}</Table.Td>
                          <Table.Td className="mp-tabular">
                            {item.placed_page_range ? `P. ${item.placed_page_range}` : '—'}
                          </Table.Td>
                          <Table.Td>
                            <Badge size="xs" variant="light" color="conecta">
                              {stateObj?.name ?? `#${item.state_id}`}
                            </Badge>
                          </Table.Td>
                          <Table.Td>—</Table.Td>
                          <Table.Td className="mp-tabular" data-testid={`redaccion-inbox-fit-${item.id}`}>
                            {(() => {
                              const entry = fitByAssetId.get(item.id);
                              if (!entry || entry.isPending) {
                                return <Skeleton height={16} width={48} />;
                              }
                              const fit = entry.data;
                              if (!fit || !fit.status) {
                                return '—';
                              }
                              const color =
                                fit.status === 'overset'
                                  ? 'alerta'
                                  : fit.status === 'short'
                                    ? 'sol'
                                    : 'gray';
                              if (fit.method === 'engine' && fit.delta_lines !== null && fit.delta_lines !== undefined) {
                                const signed =
                                  fit.delta_lines > 0 ? `+${fit.delta_lines}` : String(fit.delta_lines);
                                return (
                                  <Badge size="xs" variant="light" color={color} className="mp-tabular">
                                    ΔL {signed}
                                  </Badge>
                                );
                              }
                              if (fit.difference !== null && fit.difference !== undefined) {
                                const signed =
                                  fit.difference > 0 ? `+${fit.difference}` : String(fit.difference);
                                return (
                                  <Badge size="xs" variant="light" color={color} className="mp-tabular">
                                    {signed} car.
                                  </Badge>
                                );
                              }
                              return '—';
                            })()}
                          </Table.Td>
                          <Table.Td className="mp-tabular">
                            {item.deadline ? formatDisplayDateTime(item.deadline) : '—'}
                          </Table.Td>
                          <Table.Td>
                            <Tooltip label={t('redaccion.openInRedaccion')}>
                              <ActionIcon
                                variant="light"
                                color="conecta"
                                size="sm"
                                aria-label={t('redaccion.openArticleLabel', { name: item.name })}
                                onClick={() => handleOpenArticle(item.id)}
                              >
                                <IconEdit size={15} />
                              </ActionIcon>
                            </Tooltip>
                          </Table.Td>
                        </Table.Tr>
                      );
                    })}
                  </Table.Tbody>
                </Table>
              </Box>
            )}

            <PaginationFooter
              total={total}
              limit={PAGE_LIMIT}
              offset={offset}
              onChangeOffset={setOffset}
            />
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}
