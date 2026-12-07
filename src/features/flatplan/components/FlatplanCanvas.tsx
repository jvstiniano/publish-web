import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Drawer,
  Group,
  NumberInput,
  Paper,
  SegmentedControl,
  Select,
  Skeleton,
  Stack,
  Text,
  Tooltip,
  useComputedColorScheme,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import {
  IconAlertTriangle,
  IconArrowsLeftRight,
  IconEdit,
  IconEye,
  IconFileTypePdf,
  IconLayoutGrid,
  IconPlus,
  IconSection,
  IconSparkles,
  IconTrash,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { PageDetailDrawer } from '@/features/flatplan/components/PageDetailDrawer';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type {
  BrandRead,
  FlatplanAlertRead,
  FlatplanRead,
  IssueRead,
  PageRead,
  SectionRead,
  StateRead,
} from '@/shared/api/generated';
import {
  assignRangeMutation,
  deleteSpreadsMutation,
  generateFlatplanMutation,
  insertSpreadsMutation,
  listBrandSectionsOptions,
  listBrandStatesOptions,
  listIssueSectionsOptions,
  listIssueStatesOptions,
  listTemplatesOptions,
  readFlatplanAlertsOptions,
  readFlatplanOptions,
  readFlatplanQueryKey,
  reorderFlatplanMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { normalizeProblem } from '@/shared/api/problem';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { CommercialAlertBadge } from '@/shared/ui/CommercialAlertBadge';
import {
  FLATPLAN_ALERTS_POLL_INTERVAL_MS,
  getCommercialAlertKey,
} from '@/shared/ui/commercialAlertUtils';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import {
  DEFAULT_SECTION_COLOR,
  DEFAULT_WORKFLOW_STATE_COLOR,
  ensureVisible,
  readableOn,
} from '@/shared/ui/theme/color';

const HEX_COLOR_RE = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;

function resolveStateColor(color: string | null | undefined): string {
  if (color && HEX_COLOR_RE.test(color.trim())) {
    return color.trim();
  }
  return DEFAULT_WORKFLOW_STATE_COLOR;
}

type ZoomLevel = 'summary' | 'normal' | 'detail';

const insertSpreadsSchema = z.object({
  after_order: z.number().int().min(0),
  count: z.number().int().min(1),
});

const deleteSpreadsSchema = z.object({
  from_order: z.number().int().min(1),
  count: z.number().int().min(1),
});

const assignRangeSchema = z.object({
  from_order: z.number().int().min(1),
  to_order: z.number().int().min(1),
  section_id: z.string().min(1, 'Campo obligatorio'),
  folio_start: z.number().int().min(1).nullable().optional(),
});

type InsertSpreadsValues = z.infer<typeof insertSpreadsSchema>;
type DeleteSpreadsValues = z.infer<typeof deleteSpreadsSchema>;
type AssignRangeValues = z.infer<typeof assignRangeSchema>;

interface FlatplanCanvasProps {
  brandId: number | null;
  brand?: BrandRead | null;
  issue: IssueRead | null;
  alertsPollIntervalMs?: number;
  onOpenWebCanvas?: (page: PageRead, brandId: number | null) => void;
  onOpenInRedaccion?: (assetId: number) => void;
}

/** Interactive flagship flatplan canvas with paper spreads, zoom levels, DnD/keyboard reorder, and range tools. */
export function FlatplanCanvas({
  brandId,
  brand = null,
  issue,
  alertsPollIntervalMs = FLATPLAN_ALERTS_POLL_INTERVAL_MS,
  onOpenWebCanvas,
  onOpenInRedaccion,
}: FlatplanCanvasProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const colorScheme = useComputedColorScheme('light');
  const issueId = issue?.id ?? null;

  const [zoom, setZoom] = useState<ZoomLevel>('normal');
  const [actionError, setActionError] = useState<unknown>(null);
  const [editingPageId, setEditingPageId] = useState<number | null>(null);
  const [draggedPageId, setDraggedPageId] = useState<number | null>(null);
  const [grabbedPageId, setGrabbedPageId] = useState<number | null>(null);
  const [draftPageIds, setDraftPageIds] = useState<Array<number> | null>(null);
  const grabbedRef = useRef<number | null>(null);
  const draftIdsRef = useRef<Array<number> | null>(null);

  const [insertOpened, { open: openInsert, close: closeInsert }] = useDisclosure(false);
  const [deleteOpened, { open: openDelete, close: closeDelete }] = useDisclosure(false);
  const [assignOpened, { open: openAssign, close: closeAssign }] = useDisclosure(false);

  const flatplanQuery = useQuery({
    ...readFlatplanOptions({ path: { issue_id: issueId ?? 0 } }),
    enabled: Boolean(issueId),
    retry: false,
  });

  const flatplanAlertsQuery = useQuery({
    ...readFlatplanAlertsOptions({ path: { issue_id: issueId ?? 0 } }),
    enabled: Boolean(issueId),
    refetchInterval: alertsPollIntervalMs,
  });

  const brandSectionsQuery = useQuery({
    ...listBrandSectionsOptions({ path: { brand_id: brandId ?? 0 } }),
    enabled: Boolean(brandId),
  });

  const issueSectionsQuery = useQuery({
    ...listIssueSectionsOptions({ path: { issue_id: issueId ?? 0 } }),
    enabled: Boolean(issueId),
  });

  const brandStatesQuery = useQuery({
    ...listBrandStatesOptions({
      path: { brand_id: brandId ?? 0 },
      query: { asset_type: 'layout' },
    }),
    enabled: Boolean(brandId),
  });

  const issueStatesQuery = useQuery({
    ...listIssueStatesOptions({
      path: { issue_id: issueId ?? 0 },
      query: { asset_type: 'layout' },
    }),
    enabled: Boolean(issueId),
  });

  const templatesQuery = useQuery({
    ...listTemplatesOptions({
      path: { brand_id: brandId ?? 0 },
      query: { is_active: true, limit: 100, offset: 0 },
    }),
    enabled: Boolean(brandId),
  });

  const sections = useMemo(() => {
    const map = new Map<number, SectionRead>();
    for (const sec of brandSectionsQuery.data ?? []) {
      map.set(sec.id, sec);
    }
    for (const sec of issueSectionsQuery.data ?? []) {
      map.set(sec.id, sec);
    }
    return Array.from(map.values());
  }, [brandSectionsQuery.data, issueSectionsQuery.data]);

  const templates = useMemo(() => templatesQuery.data?.items ?? [], [templatesQuery.data?.items]);
  const sectionById = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);
  const templateById = useMemo(() => new Map(templates.map((tpl) => [tpl.id, tpl])), [templates]);
  const layoutStateById = useMemo(() => {
    const map = new Map<number, StateRead>();
    for (const st of brandStatesQuery.data ?? []) {
      if (st.asset_type === 'layout') {
        map.set(st.id, st);
      }
    }
    for (const st of issueStatesQuery.data ?? []) {
      if (st.asset_type === 'layout') {
        map.set(st.id, st);
      }
    }
    return map;
  }, [brandStatesQuery.data, issueStatesQuery.data]);

  const commercialAlerts = useMemo(
    () => flatplanAlertsQuery.data?.items ?? [],
    [flatplanAlertsQuery.data?.items],
  );
  const unplacedCommercialAlerts = useMemo(
    () => commercialAlerts.filter((alert) => alert.page_id === null),
    [commercialAlerts],
  );
  const commercialAlertsByPageId = useMemo(() => {
    const map = new Map<number, Array<FlatplanAlertRead>>();
    for (const alert of commercialAlerts) {
      if (alert.page_id === null) continue;
      const existing = map.get(alert.page_id);
      if (existing) {
        existing.push(alert);
      } else {
        map.set(alert.page_id, [alert]);
      }
    }
    return map;
  }, [commercialAlerts]);

  const isNotFound = flatplanQuery.isError && normalizeProblem(flatplanQuery.error).status === 404;

  const serverPages = useMemo(() => {
    const raw = flatplanQuery.data?.pages ?? [];
    return [...raw].sort((a, b) => a.page_order - b.page_order);
  }, [flatplanQuery.data?.pages]);

  const displayedPages = useMemo(() => {
    if (!draftPageIds) {
      return serverPages;
    }
    const pageById = new Map(serverPages.map((p) => [p.id, p]));
    const ordered: Array<PageRead> = [];
    for (const id of draftPageIds) {
      const found = pageById.get(id);
      if (found) {
        ordered.push(found);
      }
    }
    return ordered.length === serverPages.length ? ordered : serverPages;
  }, [draftPageIds, serverPages]);

  const updateFlatplanCache = (data: FlatplanRead) => {
    if (!issueId) {
      return;
    }
    queryClient.setQueryData(readFlatplanQueryKey({ path: { issue_id: issueId } }), data);
  };

  const invalidatePlacedAssetsAndFit = () => {
    void Promise.all([
      invalidateQueryById(queryClient, 'readAsset'),
      invalidateQueryById(queryClient, 'listAssets'),
      invalidateQueryById(queryClient, 'readAssetFit'),
      invalidateQueryById(queryClient, 'listPlacements'),
      invalidateQueryById(queryClient, 'readFlatplanAlerts'),
      invalidateQueryById(queryClient, 'listAnnotations'),
    ]);
  };

  const generateMut = useMutation({
    ...generateFlatplanMutation(),
    onSuccess: (data) => {
      setActionError(null);
      draftIdsRef.current = null;
      setDraftPageIds(null);
      updateFlatplanCache(data);
      notifications.show({ color: 'globo', message: t('flatplan.generated') });
    },
    onError: (err) => setActionError(err),
  });

  const reorderMut = useMutation({
    ...reorderFlatplanMutation(),
    onSuccess: (data) => {
      setActionError(null);
      draftIdsRef.current = null;
      setDraftPageIds(null);
      updateFlatplanCache(data);
      invalidatePlacedAssetsAndFit();
      notifications.show({ color: 'globo', message: t('flatplan.reordered') });
    },
    onError: (err) => {
      // Revert visual draft order to last committed server state on 409/422
      draftIdsRef.current = null;
      setDraftPageIds(null);
      setActionError(err);
    },
  });

  const insertForm = useForm<InsertSpreadsValues>({
    resolver: zodResolver(insertSpreadsSchema),
    defaultValues: { after_order: 2, count: 1 },
  });

  const insertMut = useMutation({
    ...insertSpreadsMutation(),
    onSuccess: (data) => {
      setActionError(null);
      updateFlatplanCache(data);
      invalidatePlacedAssetsAndFit();
      closeInsert();
      notifications.show({ color: 'globo', message: t('flatplan.spreadsInserted') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, insertForm.setError);
      if (problem.status !== 422) {
        closeInsert();
        setActionError(problem);
      }
    },
  });

  const deleteForm = useForm<DeleteSpreadsValues>({
    resolver: zodResolver(deleteSpreadsSchema),
    defaultValues: { from_order: 2, count: 1 },
  });

  const deleteMut = useMutation({
    ...deleteSpreadsMutation(),
    onSuccess: (data) => {
      setActionError(null);
      updateFlatplanCache(data);
      invalidatePlacedAssetsAndFit();
      closeDelete();
      notifications.show({ color: 'globo', message: t('flatplan.spreadsDeleted') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, deleteForm.setError);
      if (problem.status !== 422) {
        closeDelete();
        setActionError(problem);
      }
    },
  });

  const assignForm = useForm<AssignRangeValues>({
    resolver: zodResolver(assignRangeSchema),
    defaultValues: {
      from_order: 1,
      to_order: 2,
      section_id: '',
      folio_start: null,
    },
  });

  const assignMut = useMutation({
    ...assignRangeMutation(),
    onSuccess: (data) => {
      setActionError(null);
      updateFlatplanCache(data);
      invalidatePlacedAssetsAndFit();
      closeAssign();
      notifications.show({ color: 'globo', message: t('flatplan.rangeAssigned') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, assignForm.setError);
      if (problem.status !== 422) {
        closeAssign();
        setActionError(problem);
      }
    },
  });

  const updateDraftIds = (next: Array<number> | null) => {
    draftIdsRef.current = next;
    setDraftPageIds(next);
  };

  const updateGrabbed = (next: number | null) => {
    grabbedRef.current = next;
    setGrabbedPageId(next);
  };

  const commitReorder = (nextIds: Array<number>) => {
    if (!issueId) {
      return;
    }
    const serverIds = serverPages.map((p) => p.id);
    const unchanged =
      nextIds.length === serverIds.length && nextIds.every((id, idx) => id === serverIds[idx]);
    if (unchanged) {
      updateDraftIds(null);
      return;
    }

    updateDraftIds(nextIds);
    reorderMut.mutate({
      path: { issue_id: issueId },
      body: { page_ids: nextIds },
    });
  };

  const movePageByDelta = (pageId: number, delta: number) => {
    const baseIds = (draftIdsRef.current ?? serverPages.map((p) => p.id)).slice();
    const index = baseIds.indexOf(pageId);
    const targetIndex = index + delta;
    if (index === -1 || targetIndex < 0 || targetIndex >= baseIds.length) {
      return;
    }
    const [moved] = baseIds.splice(index, 1);
    baseIds.splice(targetIndex, 0, moved);
    updateDraftIds(baseIds);
  };

  const handleCardKeyDown = (event: KeyboardEvent<HTMLDivElement>, pageId: number) => {
    if (event.key === ' ' || event.key === 'Spacebar') {
      event.preventDefault();
      if (grabbedRef.current === null) {
        updateGrabbed(pageId);
        updateDraftIds(serverPages.map((p) => p.id));
        return;
      }
      if (grabbedRef.current === pageId) {
        const toCommit = draftIdsRef.current ?? serverPages.map((p) => p.id);
        updateGrabbed(null);
        commitReorder(toCommit);
        return;
      }
    }

    if (grabbedRef.current !== pageId) {
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      updateGrabbed(null);
      updateDraftIds(null);
      return;
    }

    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      movePageByDelta(pageId, 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      movePageByDelta(pageId, -1);
    }
  };

  const handleDropOnPage = (targetPageId: number) => {
    if (draggedPageId === null || draggedPageId === targetPageId) {
      setDraggedPageId(null);
      return;
    }
    const ids = serverPages.map((p) => p.id);
    const fromIdx = ids.indexOf(draggedPageId);
    const toIdx = ids.indexOf(targetPageId);
    setDraggedPageId(null);
    if (fromIdx === -1 || toIdx === -1) {
      return;
    }
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    commitReorder(ids);
  };

  const handleOpenInsert = () => {
    setActionError(null);
    insertForm.reset({
      after_order: Math.min(2, serverPages.length),
      count: 1,
    });
    openInsert();
  };

  const handleOpenDelete = () => {
    setActionError(null);
    deleteForm.reset({
      from_order: serverPages.length >= 2 ? 2 : 1,
      count: 1,
    });
    openDelete();
  };

  const handleOpenAssign = () => {
    setActionError(null);
    assignForm.reset({
      from_order: 1,
      to_order: Math.min(2, serverPages.length || 2),
      section_id: '',
      folio_start: null,
    });
    openAssign();
  };

  if (!issue || !issueId) {
    return (
      <Paper p="lg" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Text size="sm" c="dimmed">
          {t('flatplan.noIssueSelected')}
        </Text>
      </Paper>
    );
  }

  const pageCount = flatplanQuery.data?.page_count ?? displayedPages.length;
  const expectedPages = flatplanQuery.data?.expected_pages ?? issue.expected_pages;
  const selectedPage =
    editingPageId !== null ? (serverPages.find((p) => p.id === editingPageId) ?? null) : null;
  const grabbedPage =
    grabbedPageId !== null ? (displayedPages.find((p) => p.id === grabbedPageId) ?? null) : null;

  const cardWidth = zoom === 'summary' ? 104 : zoom === 'normal' ? 148 : 196;
  const effectiveReadingOrderReversed = issue.overrule_brand_config
    ? issue.reading_order_reversed
    : issue.reading_order_reversed || Boolean(brand?.reading_order_reversed);
  const rawGrid = brand?.grid_config as Record<string, unknown> | undefined;
  const brandPageWidth =
    typeof rawGrid?.page_width_mm === 'number' && rawGrid.page_width_mm > 0
      ? rawGrid.page_width_mm
      : null;
  const brandPageHeight =
    typeof rawGrid?.page_height_mm === 'number' && rawGrid.page_height_mm > 0
      ? rawGrid.page_height_mm
      : null;

  return (
    <Stack gap="md">
      {/* Toolbar */}
      <Group justify="space-between" align="center" wrap="wrap">
        <Group gap="xs" wrap="wrap">
          <Badge variant="light" color="gray" size="md" className="mp-tabular">
            {t('flatplan.pagesCount', { count: pageCount, expected: expectedPages })}
          </Badge>
          {effectiveReadingOrderReversed && (
            <Badge
              variant="light"
              color="sol"
              leftSection={<IconArrowsLeftRight size={12} />}
            >
              {t('flatplan.reversedOrder')}
            </Badge>
          )}
          <SegmentedControl
            size="xs"
            value={zoom}
            onChange={(val) => setZoom(val as ZoomLevel)}
            data={[
              { value: 'summary', label: t('flatplan.zoomSummary') },
              { value: 'normal', label: t('flatplan.zoomNormal') },
              { value: 'detail', label: t('flatplan.zoomDetail') },
            ]}
          />
        </Group>

        <Group gap="xs" wrap="wrap">
          {displayedPages.length > 0 && (
            <>
              <Button
                size="xs"
                variant="default"
                leftSection={<IconPlus size={14} />}
                onClick={handleOpenInsert}
              >
                {t('flatplan.insertSpreads')}
              </Button>
              <Button
                size="xs"
                variant="default"
                color="alerta"
                leftSection={<IconTrash size={14} />}
                onClick={handleOpenDelete}
              >
                {t('flatplan.deleteSpreads')}
              </Button>
              <Button
                size="xs"
                variant="light"
                leftSection={<IconSection size={14} />}
                onClick={handleOpenAssign}
              >
                {t('flatplan.assignSection')}
              </Button>
            </>
          )}
        </Group>
      </Group>

      {actionError ? <ProblemAlert error={actionError} /> : null}

      {commercialAlerts.length > 0 ? (
        <Paper
          p="xs"
          withBorder
          data-testid="flatplan-commercial-alerts"
          style={{
            borderColor: 'var(--mp-warning)',
            backgroundColor: 'var(--mp-surface-sunken)',
          }}
        >
          <Stack gap={6}>
            <Group justify="space-between" align="center" wrap="wrap" gap="xs">
              <Group gap="xs" wrap="wrap">
                <IconAlertTriangle size={16} />
                <Text size="xs" fw={600}>
                  {t('deadlines.commercialTitle')}
                </Text>
                <Badge size="xs" color="sol" variant="light" className="mp-tabular">
                  {commercialAlerts.length}
                </Badge>
              </Group>
              <Text size="xs" c="dimmed">
                {t('deadlines.commercialScopeNote')}
              </Text>
            </Group>
            {unplacedCommercialAlerts.length > 0 ? (
              <Group gap={6} wrap="wrap">
                <Text size="xs" c="dimmed" fw={500}>
                  {t('deadlines.unplacedAlertsTitle')}:
                </Text>
                {unplacedCommercialAlerts.map((alert) => (
                  <CommercialAlertBadge
                    key={getCommercialAlertKey(alert)}
                    alert={alert}
                    showBookingId
                  />
                ))}
              </Group>
            ) : null}
          </Stack>
        </Paper>
      ) : null}

      {flatplanQuery.isPending ? (
        <Skeleton height={280} />
      ) : flatplanQuery.isError && !isNotFound ? (
        <ProblemAlert error={flatplanQuery.error} onRetry={() => void flatplanQuery.refetch()} />
      ) : displayedPages.length === 0 ? (
        <Paper p="xl" withBorder style={{ borderColor: 'var(--mp-border)' }}>
          <Stack align="center" gap="sm" py="lg">
            <IconLayoutGrid size={36} stroke={1.4} color="var(--mp-ink-muted)" />
            <Text fw={600} size="md">
              {t('flatplan.emptyTitle')}
            </Text>
            <Text size="sm" c="dimmed">
              {t('flatplan.emptySubtitle')}
            </Text>
            <Button
              mt="xs"
              leftSection={<IconSparkles size={16} />}
              loading={generateMut.isPending}
              onClick={() => generateMut.mutate({ path: { issue_id: issueId } })}
            >
              {t('flatplan.generate')}
            </Button>
          </Stack>
        </Paper>
      ) : (
        <Box
          data-testid="flatplan-canvas"
          data-zoom={zoom}
          style={{
            backgroundColor: 'var(--mp-surface-sunken)',
            border: '1px solid var(--mp-border)',
            borderRadius: 'var(--mp-radius-md)',
            padding: '24px',
          }}
        >
          <Stack gap="md">
            <Text size="xs" c="dimmed">
              {t('flatplan.keyboardHint')}
            </Text>
            <Box aria-live="polite" style={{ position: 'absolute', left: '-9999px' }}>
              {grabbedPage
                ? t('flatplan.grabbedAnnouncement', { folio: grabbedPage.page_number })
                : ''}
            </Box>

            <Box
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'flex-start',
                rowGap: '24px',
              }}
            >
              {displayedPages.map((page, index) => {
                const section = page.section_id ? sectionById.get(page.section_id) : null;
                const template = page.template_id ? templateById.get(page.template_id) : null;
                const layoutState =
                  page.state_id != null ? (layoutStateById.get(page.state_id) ?? null) : null;
                const layoutStateColor = layoutState
                  ? resolveStateColor(layoutState.color)
                  : DEFAULT_WORKFLOW_STATE_COLOR;
                const hasPreview = Boolean(page.preview_storage_key?.trim());
                const hasOutputPdf = Boolean(page.output_pdf_storage_key?.trim());
                const placementsCount = page.placements_count ?? 0;
                const latestPrintStatus = page.latest_print_output_status?.toLowerCase() ?? null;
                const sectionColor = section?.color || DEFAULT_SECTION_COLOR;
                const pageAlerts = commercialAlertsByPageId.get(page.id) ?? [];
                const isGrabbed = grabbedPageId === page.id;

                const isCover = index === 0;
                const isSpreadLeft = index > 0 && index % 2 === 1;
                const isSpreadRight = index > 0 && index % 2 === 0;
                const hasRightPartner = isSpreadLeft && index + 1 < displayedPages.length;
                const visualOrder =
                  !isCover && effectiveReadingOrderReversed
                    ? isSpreadLeft && hasRightPartner
                      ? index + 1
                      : isSpreadRight
                        ? index - 1
                        : index
                    : index;
                const isVisualLeftHalf = effectiveReadingOrderReversed
                  ? isSpreadRight
                  : isSpreadLeft && hasRightPartner;
                const isVisualRightHalf = effectiveReadingOrderReversed
                  ? isSpreadLeft && hasRightPartner
                  : isSpreadRight;
                const effectivePageWidth = page.width > 0 ? page.width : brandPageWidth;
                const effectivePageHeight = page.height > 0 ? page.height : brandPageHeight;
                const pageAspectRatio =
                  effectivePageWidth && effectivePageHeight
                    ? `${effectivePageWidth} / ${effectivePageHeight}`
                    : '1 / 1.414';

                return (
                  <Box
                    key={page.id}
                    tabIndex={0}
                    draggable
                    aria-grabbed={isGrabbed}
                    aria-label={t('flatplan.pageDetailTitle', { folio: page.page_number })}
                    data-testid={`flatplan-page-${page.id}`}
                    data-page-id={String(page.id)}
                    data-page-order={String(page.page_order)}
                    onDragStart={() => setDraggedPageId(page.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDropOnPage(page.id)}
                    onKeyDown={(e) => handleCardKeyDown(e, page.id)}
                    onDoubleClick={() => {
                      if (page.layout_engine === 'web_canvas' && onOpenWebCanvas) {
                        onOpenWebCanvas(page, brandId);
                      } else {
                        setEditingPageId(page.id);
                      }
                    }}
                    style={{
                      order: visualOrder,
                      width: `${cardWidth}px`,
                      aspectRatio: pageAspectRatio,
                      backgroundColor: 'var(--mp-paper)',
                      color: 'var(--mp-paper-ink)',
                      boxShadow: 'var(--mp-shadow-paper)',
                      borderTop: isGrabbed
                        ? '2px solid var(--mp-brand-accent)'
                        : '1px solid var(--mp-border)',
                      borderBottom: isGrabbed
                        ? '2px solid var(--mp-brand-accent)'
                        : '1px solid var(--mp-border)',
                      borderRight: isVisualLeftHalf
                        ? '1px solid var(--mp-border-strong)'
                        : isGrabbed
                          ? '2px solid var(--mp-brand-accent)'
                          : '1px solid var(--mp-border)',
                      borderLeft: isVisualRightHalf
                        ? 'none'
                        : isGrabbed
                          ? '2px solid var(--mp-brand-accent)'
                          : '1px solid var(--mp-border)',
                      borderTopRightRadius: isVisualLeftHalf ? 0 : 'var(--mp-radius-sm)',
                      borderBottomRightRadius: isVisualLeftHalf ? 0 : 'var(--mp-radius-sm)',
                      borderTopLeftRadius: isVisualRightHalf ? 0 : 'var(--mp-radius-sm)',
                      borderBottomLeftRadius: isVisualRightHalf ? 0 : 'var(--mp-radius-sm)',
                      marginRight: isVisualLeftHalf ? 0 : '20px',
                      display: 'flex',
                      flexDirection: 'column',
                      overflow: 'hidden',
                      cursor: 'grab',
                      userSelect: 'none',
                    }}
                  >
                    {/* Top section band or diagonal hatch when unassigned */}
                    {section ? (
                      <Box
                        style={{
                          height: '4px',
                          width: '100%',
                          backgroundColor: sectionColor,
                          borderBottom: ensureVisible(sectionColor, colorScheme),
                          flexShrink: 0,
                        }}
                      />
                    ) : (
                      <Box
                        className="mp-hatch"
                        style={{
                          height: '6px',
                          width: '100%',
                          borderBottom: '1px solid var(--mp-border)',
                          flexShrink: 0,
                        }}
                      />
                    )}

                    <Stack
                      p="xs"
                      gap={4}
                      justify="space-between"
                      style={{ flex: 1, minHeight: 0 }}
                    >
                      <Group justify="space-between" align="center" wrap="nowrap" gap={4}>
                        <Text
                          size="xs"
                          fw={700}
                          className="mp-tabular"
                          style={{ color: 'var(--mp-paper-ink)' }}
                        >
                          {page.page_number}
                        </Text>

                        <Group gap={4} wrap="nowrap">
                          {!page.is_color && (
                            <Badge size="xs" variant="outline" color="gray">
                              {t('flatplan.bwBadge')}
                            </Badge>
                          )}
                          <Tooltip label={t('flatplan.editPage', { order: page.page_order })}>
                            <ActionIcon
                              size="xs"
                              variant="subtle"
                              color="gray"
                              aria-label={t('flatplan.editPage', { order: page.page_order })}
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingPageId(page.id);
                              }}
                              onKeyDown={(e) => e.stopPropagation()}
                            >
                              <IconEdit size={12} />
                            </ActionIcon>
                          </Tooltip>
                        </Group>
                      </Group>

                      {zoom !== 'summary' && (
                        <Stack gap={2} style={{ minWidth: 0 }}>
                          <Text
                            size="xs"
                            fw={500}
                            truncate="end"
                            style={{ color: 'var(--mp-paper-ink)' }}
                          >
                            {section ? section.name : t('flatplan.unassignedSection')}
                          </Text>
                          {template && (
                            <Text size="xs" c="dimmed" truncate="end">
                              {template.name}
                            </Text>
                          )}
                          {(layoutState ||
                            hasPreview ||
                            hasOutputPdf ||
                            placementsCount > 0 ||
                            latestPrintStatus === 'pending' ||
                            latestPrintStatus === 'failed') && (
                            <Group gap={4} align="center" wrap="wrap" mt={2}>
                              {layoutState && (
                                <Badge
                                  size="xs"
                                  variant="filled"
                                  data-testid={`flatplan-page-state-${page.page_number}`}
                                  style={{
                                    backgroundColor: layoutStateColor,
                                    color: readableOn(layoutStateColor),
                                    maxWidth: '100%',
                                  }}
                                >
                                  {layoutState.name}
                                </Badge>
                              )}
                              {placementsCount > 0 && (
                                <Badge
                                  size="xs"
                                  variant="light"
                                  color="gray"
                                  data-testid={`flatplan-page-placements-${page.page_number}`}
                                >
                                  {placementsCount} {placementsCount === 1 ? 'caja' : 'cajas'}
                                </Badge>
                              )}
                              {latestPrintStatus === 'pending' && (
                                <Badge
                                  size="xs"
                                  variant="light"
                                  color="cielo"
                                  data-testid={`flatplan-page-output-status-${page.page_number}`}
                                >
                                  Salida en cola
                                </Badge>
                              )}
                              {latestPrintStatus === 'failed' && (
                                <Badge
                                  size="xs"
                                  variant="light"
                                  color="alerta"
                                  data-testid={`flatplan-page-output-status-${page.page_number}`}
                                >
                                  Salida fallida
                                </Badge>
                              )}
                              {hasPreview && (
                                <Tooltip
                                  label={t(
                                    'flatplan.previewAvailable',
                                    'Vista previa disponible',
                                  )}
                                >
                                  <Box
                                    component="span"
                                    aria-label={t(
                                      'flatplan.previewAvailable',
                                      'Vista previa disponible',
                                    )}
                                    data-testid={`flatplan-page-preview-icon-${page.page_number}`}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      color: 'var(--mp-ink-muted)',
                                    }}
                                  >
                                    <IconEye size={13} stroke={1.8} />
                                  </Box>
                                </Tooltip>
                              )}
                              {hasOutputPdf && (
                                <Tooltip
                                  label={t(
                                    'flatplan.outputPdfAvailable',
                                    'PDF de salida disponible',
                                  )}
                                >
                                  <Box
                                    component="span"
                                    aria-label={t(
                                      'flatplan.outputPdfAvailable',
                                      'PDF de salida disponible',
                                    )}
                                    data-testid={`flatplan-page-pdf-icon-${page.page_number}`}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      color: 'var(--mp-ink-muted)',
                                    }}
                                  >
                                    <IconFileTypePdf size={13} stroke={1.8} />
                                  </Box>
                                </Tooltip>
                              )}
                            </Group>
                          )}
                        </Stack>
                      )}

                      {pageAlerts.length > 0 ? (
                        <Group gap={4} wrap="wrap">
                          {pageAlerts.map((alert) => (
                            <CommercialAlertBadge
                              key={getCommercialAlertKey(alert)}
                              alert={alert}
                              showBookingId
                            />
                          ))}
                        </Group>
                      ) : null}

                      <Group justify="space-between" align="center" wrap="nowrap" gap={4}>
                        {zoom === 'detail' ? (
                          <Text size="xs" className="mp-mono" c="dimmed" truncate="end">
                            {page.width}×{page.height} · {page.layout_engine}
                          </Text>
                        ) : (
                          <span />
                        )}
                        {page.is_spread_with_next && (
                          <Badge size="xs" variant="light" color="cielo">
                            {t('flatplan.doublePageBadge')}
                          </Badge>
                        )}
                      </Group>
                    </Stack>
                  </Box>
                );
              })}
            </Box>
          </Stack>
        </Box>
      )}

      {/* Insert spreads drawer */}
      <Drawer
        opened={insertOpened}
        onClose={closeInsert}
        position="right"
        size="sm"
        title={t('flatplan.insertSpreads')}
      >
        <form
          onSubmit={insertForm.handleSubmit((values) => {
            insertMut.mutate({ path: { issue_id: issueId }, body: values });
          })}
          noValidate
        >
          <Stack gap="sm">
            <Controller
              name="after_order"
              control={insertForm.control}
              render={({ field }) => (
                <NumberInput
                  label={t('flatplan.afterOrder')}
                  min={0}
                  value={field.value}
                  onChange={(val) => field.onChange(val === '' ? 0 : Number(val))}
                  error={insertForm.formState.errors.after_order?.message}
                />
              )}
            />
            <Controller
              name="count"
              control={insertForm.control}
              render={({ field }) => (
                <NumberInput
                  label={t('flatplan.spreadsCount')}
                  min={1}
                  value={field.value}
                  onChange={(val) => field.onChange(val === '' ? 1 : Number(val))}
                  error={insertForm.formState.errors.count?.message}
                />
              )}
            />
            <Group justify="flex-end" mt="md">
              <Button variant="default" onClick={closeInsert}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" loading={insertMut.isPending}>
                {t('common.save')}
              </Button>
            </Group>
          </Stack>
        </form>
      </Drawer>

      {/* Delete spreads drawer */}
      <Drawer
        opened={deleteOpened}
        onClose={closeDelete}
        position="right"
        size="sm"
        title={t('flatplan.deleteSpreads')}
      >
        <form
          onSubmit={deleteForm.handleSubmit((values) => {
            deleteMut.mutate({
              path: { issue_id: issueId },
              query: { from_order: values.from_order, count: values.count },
            });
          })}
          noValidate
        >
          <Stack gap="sm">
            <Controller
              name="from_order"
              control={deleteForm.control}
              render={({ field }) => (
                <NumberInput
                  label={t('flatplan.fromOrder')}
                  min={1}
                  value={field.value}
                  onChange={(val) => field.onChange(val === '' ? 1 : Number(val))}
                  error={deleteForm.formState.errors.from_order?.message}
                />
              )}
            />
            <Controller
              name="count"
              control={deleteForm.control}
              render={({ field }) => (
                <NumberInput
                  label={t('flatplan.spreadsCount')}
                  min={1}
                  value={field.value}
                  onChange={(val) => field.onChange(val === '' ? 1 : Number(val))}
                  error={deleteForm.formState.errors.count?.message}
                />
              )}
            />
            <Group justify="flex-end" mt="md">
              <Button variant="default" onClick={closeDelete}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" color="alerta" loading={deleteMut.isPending}>
                {t('common.delete')}
              </Button>
            </Group>
          </Stack>
        </form>
      </Drawer>

      {/* Assign range drawer */}
      <Drawer
        opened={assignOpened}
        onClose={closeAssign}
        position="right"
        size="sm"
        title={t('flatplan.assignSection')}
      >
        <form
          onSubmit={assignForm.handleSubmit((values) => {
            assignMut.mutate({
              path: { issue_id: issueId },
              body: {
                from_order: values.from_order,
                to_order: values.to_order,
                section_id: Number(values.section_id),
                folio_start: values.folio_start ?? null,
              },
            });
          })}
          noValidate
        >
          <Stack gap="sm">
            <Group grow>
              <Controller
                name="from_order"
                control={assignForm.control}
                render={({ field }) => (
                  <NumberInput
                    label={t('flatplan.fromOrder')}
                    min={1}
                    value={field.value}
                    onChange={(val) => field.onChange(val === '' ? 1 : Number(val))}
                    error={assignForm.formState.errors.from_order?.message}
                  />
                )}
              />
              <Controller
                name="to_order"
                control={assignForm.control}
                render={({ field }) => (
                  <NumberInput
                    label={t('flatplan.toOrder')}
                    min={1}
                    value={field.value}
                    onChange={(val) => field.onChange(val === '' ? 1 : Number(val))}
                    error={assignForm.formState.errors.to_order?.message}
                  />
                )}
              />
            </Group>
            <Controller
              name="section_id"
              control={assignForm.control}
              render={({ field }) => (
                <Select
                  label={t('workflow.sectionScope')}
                  required
                  value={field.value || null}
                  onChange={(val) => field.onChange(val ?? '')}
                  data={sections.map((sec) => ({ value: String(sec.id), label: sec.name }))}
                  error={assignForm.formState.errors.section_id?.message}
                />
              )}
            />
            <Controller
              name="folio_start"
              control={assignForm.control}
              render={({ field }) => (
                <NumberInput
                  label={t('flatplan.folioStart')}
                  min={1}
                  value={field.value ?? ''}
                  onChange={(val) => field.onChange(val === '' ? null : Number(val))}
                  error={assignForm.formState.errors.folio_start?.message}
                />
              )}
            />
            <Group justify="flex-end" mt="md">
              <Button variant="default" onClick={closeAssign}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" loading={assignMut.isPending}>
                {t('common.save')}
              </Button>
            </Group>
          </Stack>
        </form>
      </Drawer>

      <PageDetailDrawer
        opened={editingPageId !== null}
        onClose={() => setEditingPageId(null)}
        issueId={issueId}
        brandId={brandId}
        brand={brand}
        page={selectedPage}
        allPages={serverPages}
        templates={templates}
        commercialAlerts={selectedPage ? (commercialAlertsByPageId.get(selectedPage.id) ?? []) : []}
        onOpenWebCanvas={
          onOpenWebCanvas ? (targetPage) => onOpenWebCanvas(targetPage, brandId) : undefined
        }
        onOpenInRedaccion={onOpenInRedaccion}
      />
    </Stack>
  );
}
