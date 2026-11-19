import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  Badge,
  Box,
  Button,
  Checkbox,
  Drawer,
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
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import {
  IconAlertTriangle,
  IconArrowRight,
  IconBan,
  IconEdit,
  IconLayoutGridAdd,
  IconMessage2,
  IconPhotoCheck,
  IconPlus,
  IconX,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { useActiveEditorialScope } from '@/app/context/useActiveEditorialScope';
import { AnnotationsPanel } from '@/features/annotations/components/AnnotationsPanel';
import { BookingArtworkModal } from '@/features/advertising/components/BookingArtworkModal';
import { PageAdGridCanvas } from '@/features/advertising/components/PageAdGridCanvas';
import {
  type BookingStatus,
  getBookingStatusVisual,
  getNextBookingStatus,
  type GridPlacementRect,
  isPlacementWithinBounds,
} from '@/features/advertising/utils/adGrid';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type { BookingRead, FlatplanAlertRead, SectionRead } from '@/shared/api/generated';
import {
  cancelBookingMutation,
  changeStatusMutation,
  createBookingMutation,
  listBookingsOptions,
  listBrandSectionsOptions,
  listIssueSectionsOptions,
  placeBookingMutation,
  readAdSpaceOptions,
  readFlatplanAlertsOptions,
  readFlatplanOptions,
  unplaceBookingMutation,
  updateBookingMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { normalizeProblem } from '@/shared/api/problem';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { CommercialAlertBadge } from '@/shared/ui/CommercialAlertBadge';
import {
  FLATPLAN_ALERTS_POLL_INTERVAL_MS,
  getCommercialAlertKey,
} from '@/shared/ui/commercialAlertUtils';
import { PaginationFooter } from '@/shared/ui/PaginationFooter';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

const PAGE_LIMIT = 50;

const BOOKING_STATUSES: ReadonlyArray<BookingStatus> = [
  'reserved',
  'placed',
  'art_received',
  'in_review',
  'approved',
  'cancelled',
];

const bookingFormSchema = z.object({
  advertiser_name: z.string().min(1, 'Campo obligatorio'),
  agency_name: z.string().optional(),
  sales_rep_name: z.string().optional(),
  requested_section_id: z.string().nullable().optional(),
  columns_width: z.number().int().min(1),
  modules_height: z.number().int().min(1),
  width_mm: z.number().min(1),
  height_mm: z.number().min(1),
  is_color: z.boolean(),
  position_preference: z.string().optional(),
  notes: z.string().optional(),
});

type BookingFormValues = z.infer<typeof bookingFormSchema>;

interface AdvertisingPageProps {
  alertsPollIntervalMs?: number;
}

/** Ad bookings manager and interactive modular page-grid workspace (F10). */
export function AdvertisingPage(props?: AdvertisingPageProps) {
  const alertsPollIntervalMs = props?.alertsPollIntervalMs ?? FLATPLAN_ALERTS_POLL_INTERVAL_MS;
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const {
    brands,
    channels,
    issues,
    effectiveBrandId,
    effectiveChannelId,
    effectiveIssueId,
    selectBrand,
    selectChannel,
    selectIssue,
  } = useActiveEditorialScope();

  const [offset, setOffset] = useState(0);
  const [filterStatus, setFilterStatus] = useState<BookingStatus | null>(null);
  const [filterPageId, setFilterPageId] = useState<string | null>(null);
  const [showCancelledOnGrid, setShowCancelledOnGrid] = useState(false);

  const [selectedBookingId, setSelectedBookingId] = useState<number | null>(null);
  const [placingBookingId, setPlacingBookingId] = useState<number | null>(null);
  const [selectedPageId, setSelectedPageId] = useState<number | null>(null);
  const [gridColStart, setGridColStart] = useState<number>(1);
  const [gridRowStart, setGridRowStart] = useState<number>(1);
  const [conflictZone, setConflictZone] = useState<GridPlacementRect | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);

  const [editingBooking, setEditingBooking] = useState<BookingRead | null>(null);
  const [notesBooking, setNotesBooking] = useState<BookingRead | null>(null);
  const [artworkBooking, setArtworkBooking] = useState<BookingRead | null>(null);
  const [drawerOpened, { open: openDrawer, close: closeDrawer }] = useDisclosure(false);

  const flatplanQuery = useQuery({
    ...readFlatplanOptions({ path: { issue_id: effectiveIssueId ?? 0 } }),
    enabled: Boolean(effectiveIssueId),
  });

  const bookingsQuery = useQuery({
    ...listBookingsOptions({
      path: { issue_id: effectiveIssueId ?? 0 },
      query: {
        status: filterStatus ?? undefined,
        assigned_page_id: filterPageId ? Number(filterPageId) : undefined,
        limit: PAGE_LIMIT,
        offset,
      },
    }),
    enabled: Boolean(effectiveIssueId),
  });

  const flatplanAlertsQuery = useQuery({
    ...readFlatplanAlertsOptions({ path: { issue_id: effectiveIssueId ?? 0 } }),
    enabled: Boolean(effectiveIssueId),
    refetchInterval: alertsPollIntervalMs,
  });

  const brandSectionsQuery = useQuery({
    ...listBrandSectionsOptions({ path: { brand_id: effectiveBrandId ?? 0 } }),
    enabled: Boolean(effectiveBrandId),
  });
  const issueSectionsQuery = useQuery({
    ...listIssueSectionsOptions({ path: { issue_id: effectiveIssueId ?? 0 } }),
    enabled: Boolean(effectiveIssueId),
  });

  const pages = useMemo(() => flatplanQuery.data?.pages ?? [], [flatplanQuery.data?.pages]);
  const pageById = useMemo(() => new Map(pages.map((p) => [p.id, p])), [pages]);

  const effectivePageId = useMemo(() => {
    if (selectedPageId && pageById.has(selectedPageId)) {
      return selectedPageId;
    }
    return pages[0]?.id ?? null;
  }, [pageById, pages, selectedPageId]);

  const adSpaceQuery = useQuery({
    ...readAdSpaceOptions({ path: { page_id: effectivePageId ?? 0 } }),
    enabled: Boolean(effectivePageId),
  });

  const sections = useMemo(() => {
    const map = new Map<number, SectionRead>();
    for (const s of brandSectionsQuery.data ?? []) {
      map.set(s.id, s);
    }
    for (const s of issueSectionsQuery.data ?? []) {
      map.set(s.id, s);
    }
    return Array.from(map.values());
  }, [brandSectionsQuery.data, issueSectionsQuery.data]);
  const sectionById = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);

  const bookings = useMemo(() => bookingsQuery.data?.items ?? [], [bookingsQuery.data?.items]);
  const totalBookings = bookingsQuery.data?.total ?? 0;

  const commercialAlerts = useMemo(
    () => flatplanAlertsQuery.data?.items ?? [],
    [flatplanAlertsQuery.data?.items],
  );
  const unplacedCommercialAlerts = useMemo(
    () => commercialAlerts.filter((alert) => alert.page_id === null),
    [commercialAlerts],
  );
  const commercialAlertsByBookingId = useMemo(() => {
    const map = new Map<number, Array<FlatplanAlertRead>>();
    for (const alert of commercialAlerts) {
      const existing = map.get(alert.booking_id);
      if (existing) {
        existing.push(alert);
      } else {
        map.set(alert.booking_id, [alert]);
      }
    }
    return map;
  }, [commercialAlerts]);

  const placingBooking = useMemo(
    () => bookings.find((b) => b.id === placingBookingId) ?? null,
    [bookings, placingBookingId],
  );

  const bookingForm = useForm<BookingFormValues>({
    resolver: zodResolver(bookingFormSchema),
    defaultValues: {
      advertiser_name: '',
      agency_name: '',
      sales_rep_name: '',
      requested_section_id: null,
      columns_width: 2,
      modules_height: 3,
      width_mm: 90,
      height_mm: 98,
      is_color: true,
      position_preference: '',
      notes: '',
    },
  });

  const invalidateAdvertising = () =>
    Promise.all([
      invalidateQueryById(queryClient, 'listBookings'),
      invalidateQueryById(queryClient, 'readAdSpace'),
      invalidateQueryById(queryClient, 'readFlatplanAlerts'),
    ]);

  const createMut = useMutation({
    ...createBookingMutation(),
    onSuccess: async (created) => {
      setActionError(null);
      await invalidateAdvertising();
      setSelectedBookingId(created.id);
      closeDrawer();
      notifications.show({ color: 'globo', message: t('advertising.bookingSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, bookingForm.setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const updateMut = useMutation({
    ...updateBookingMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateAdvertising();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('advertising.bookingSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, bookingForm.setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const placeMut = useMutation({
    ...placeBookingMutation(),
    onSuccess: async (updated) => {
      setActionError(null);
      setConflictZone(null);
      setPlacingBookingId(null);
      setSelectedBookingId(updated.id);
      await invalidateAdvertising();
      notifications.show({ color: 'globo', message: t('advertising.bookingPlaced') });
    },
    onError: (err, variables) => {
      const problem = normalizeProblem(err);
      setActionError(err);
      if (problem.status === 409) {
        const target = bookings.find((b) => b.id === variables.path.booking_id);
        setConflictZone({
          colStart: variables.body.grid_col_start,
          rowStart: variables.body.grid_row_start,
          colSpan: target?.columns_width ?? 1,
          rowSpan: target?.modules_height ?? 1,
        });
      }
    },
  });

  const unplaceMut = useMutation({
    ...unplaceBookingMutation(),
    onSuccess: async () => {
      setActionError(null);
      setConflictZone(null);
      await invalidateAdvertising();
      notifications.show({ color: 'globo', message: t('advertising.bookingUnplaced') });
    },
    onError: (err) => setActionError(err),
  });

  const statusMut = useMutation({
    ...changeStatusMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateAdvertising();
      notifications.show({ color: 'globo', message: t('advertising.statusAdvanced') });
    },
    onError: (err) => setActionError(err),
  });

  const cancelMut = useMutation({
    ...cancelBookingMutation(),
    onSuccess: async () => {
      setActionError(null);
      setConflictZone(null);
      setPlacingBookingId(null);
      await invalidateAdvertising();
      notifications.show({ color: 'globo', message: t('advertising.bookingCancelled') });
    },
    onError: (err) => setActionError(err),
  });

  const handleOpenCreate = () => {
    setActionError(null);
    setEditingBooking(null);
    bookingForm.reset({
      advertiser_name: '',
      agency_name: '',
      sales_rep_name: '',
      requested_section_id: null,
      columns_width: 2,
      modules_height: 3,
      width_mm: 90,
      height_mm: 98,
      is_color: true,
      position_preference: '',
      notes: '',
    });
    openDrawer();
  };

  const handleOpenEdit = (booking: BookingRead) => {
    setActionError(null);
    setEditingBooking(booking);
    bookingForm.reset({
      advertiser_name: booking.advertiser_name,
      agency_name: booking.agency_name ?? '',
      sales_rep_name: booking.sales_rep_name ?? '',
      requested_section_id: booking.requested_section_id
        ? String(booking.requested_section_id)
        : null,
      columns_width: booking.columns_width,
      modules_height: booking.modules_height,
      width_mm: booking.width_mm,
      height_mm: booking.height_mm,
      is_color: booking.is_color,
      position_preference: booking.position_preference ?? '',
      notes: booking.notes ?? '',
    });
    openDrawer();
  };

  const onFormSubmit = bookingForm.handleSubmit((values) => {
    if (!effectiveIssueId) return;
    const payload = {
      advertiser_name: values.advertiser_name.trim(),
      agency_name: values.agency_name?.trim() || null,
      sales_rep_name: values.sales_rep_name?.trim() || null,
      requested_section_id: values.requested_section_id
        ? Number(values.requested_section_id)
        : null,
      columns_width: values.columns_width,
      modules_height: values.modules_height,
      width_mm: values.width_mm,
      height_mm: values.height_mm,
      is_color: values.is_color,
      position_preference: values.position_preference?.trim() || null,
      notes: values.notes?.trim() || null,
    };

    if (editingBooking) {
      updateMut.mutate({
        path: { booking_id: editingBooking.id },
        body: payload,
      });
    } else {
      createMut.mutate({
        path: { issue_id: effectiveIssueId },
        body: payload,
      });
    }
  });

  const handleArmPlacement = (booking: BookingRead) => {
    setActionError(null);
    setConflictZone(null);
    setSelectedBookingId(booking.id);
    setPlacingBookingId(booking.id);
    if (booking.assigned_page_id && pageById.has(booking.assigned_page_id)) {
      setSelectedPageId(booking.assigned_page_id);
    }
    setGridColStart(booking.grid_col_start ?? 1);
    setGridRowStart(booking.grid_row_start ?? 1);
  };

  const handlePlaceAt = (col: number, row: number) => {
    setGridColStart(col);
    setGridRowStart(row);
    if (!placingBooking || !effectivePageId) {
      return;
    }
    placeMut.mutate({
      path: { booking_id: placingBooking.id },
      body: {
        page_id: effectivePageId,
        grid_col_start: col,
        grid_row_start: row,
      },
    });
  };

  const statusOptions = BOOKING_STATUSES.map((s) => ({
    value: s,
    label: t(`advertising.statuses.${s}`),
  }));

  const pageOptions = pages.map((p) => ({
    value: String(p.id),
    label: `Pág. ${p.page_number}`,
  }));

  const sectionOptions = sections.map((s) => ({
    value: String(s.id),
    label: s.name,
  }));

  const activePage = effectivePageId ? pageById.get(effectivePageId) : undefined;
  const activeAdSpace = adSpaceQuery.data ?? null;

  const outOfBoundsWarning =
    placingBooking && activeAdSpace
      ? !isPlacementWithinBounds(
          {
            colStart: gridColStart,
            rowStart: gridRowStart,
            colSpan: placingBooking.columns_width,
            rowSpan: placingBooking.modules_height,
          },
          {
            columns: activeAdSpace.columns,
            modulesPerCol: activeAdSpace.modules_per_col,
          },
        )
      : false;

  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-end" wrap="wrap">
        <Box>
          <Title order={2}>{t('advertising.title')}</Title>
          <Text size="sm" c="dimmed">
            {t('advertising.subtitle')}
          </Text>
        </Box>

        <Group gap="xs" wrap="wrap">
          <Select
            aria-label={t('context.brand')}
            placeholder={t('context.brand')}
            w={160}
            size="xs"
            data={brands.map((b) => ({ value: String(b.id), label: b.name }))}
            value={effectiveBrandId ? String(effectiveBrandId) : null}
            onChange={(val) => {
              if (!val) return;
              setSelectedPageId(null);
              setPlacingBookingId(null);
              setOffset(0);
              selectBrand(Number(val));
            }}
          />
          <Select
            aria-label={t('context.channel')}
            placeholder={t('context.channel')}
            w={150}
            size="xs"
            data={channels.map((c) => ({ value: String(c.id), label: c.name }))}
            value={effectiveChannelId ? String(effectiveChannelId) : null}
            onChange={(val) => {
              if (!val) return;
              setSelectedPageId(null);
              setPlacingBookingId(null);
              setOffset(0);
              selectChannel(Number(val));
            }}
          />
          <Select
            aria-label={t('context.issue')}
            placeholder={t('context.issue')}
            w={180}
            size="xs"
            data={issues.map((i) => ({ value: String(i.id), label: i.name }))}
            value={effectiveIssueId ? String(effectiveIssueId) : null}
            onChange={(val) => {
              if (!val) return;
              setSelectedPageId(null);
              setPlacingBookingId(null);
              setOffset(0);
              selectIssue(Number(val));
            }}
          />
        </Group>
      </Group>

      {!effectiveIssueId ? (
        <Paper p="lg" withBorder style={{ borderColor: 'var(--mp-border)' }}>
          <Text size="sm" c="dimmed">
            {t('advertising.noIssueSelected')}
          </Text>
        </Paper>
      ) : (
        <>
          <Group justify="space-between" align="center" wrap="wrap">
            <Group gap="xs" wrap="wrap">
              <Select
                aria-label={t('advertising.filterStatus')}
                placeholder={t('advertising.allStatuses')}
                clearable
                size="xs"
                w={170}
                data={statusOptions}
                value={filterStatus}
                onChange={(val) => {
                  setFilterStatus((val as BookingStatus | null) ?? null);
                  setOffset(0);
                }}
              />
              <Select
                aria-label={t('advertising.filterPage')}
                placeholder={t('advertising.allPages')}
                clearable
                size="xs"
                w={170}
                data={pageOptions}
                value={filterPageId}
                onChange={(val) => {
                  setFilterPageId(val);
                  setOffset(0);
                }}
              />
              <Switch
                size="xs"
                label={t('advertising.showCancelledOnGrid')}
                checked={showCancelledOnGrid}
                onChange={(e) => setShowCancelledOnGrid(e.currentTarget.checked)}
              />
            </Group>

            <Button leftSection={<IconPlus size={16} />} onClick={handleOpenCreate}>
              {t('advertising.newBooking')}
            </Button>
          </Group>

          {actionError ? <ProblemAlert error={actionError} /> : null}

          {unplacedCommercialAlerts.length > 0 ? (
            <Alert
              color="sol"
              variant="light"
              data-testid="advertising-unplaced-alerts"
              icon={<IconAlertTriangle size={16} />}
              title={
                <Group gap="xs" wrap="wrap">
                  <Text size="xs" fw={600}>
                    {t('deadlines.unplacedAlertsTitle')}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {t('deadlines.commercialScopeNote')}
                  </Text>
                </Group>
              }
            >
              <Group gap={6} wrap="wrap">
                {unplacedCommercialAlerts.map((alert) => (
                  <CommercialAlertBadge
                    key={getCommercialAlertKey(alert)}
                    alert={alert}
                    showBookingId
                  />
                ))}
              </Group>
            </Alert>
          ) : null}

          <Grid gap="md" align="flex-start">
            <Grid.Col span={{ base: 12, lg: 6 }}>
              <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
                {bookingsQuery.isPending ? (
                  <Stack gap="xs">
                    <Skeleton height={54} />
                    <Skeleton height={54} />
                  </Stack>
                ) : bookingsQuery.isError ? (
                  <ProblemAlert
                    error={bookingsQuery.error}
                    onRetry={() => void bookingsQuery.refetch()}
                  />
                ) : bookings.length === 0 ? (
                  <Text size="sm" c="dimmed">
                    {t('common.empty')}
                  </Text>
                ) : (
                  <Stack gap="xs">
                    {bookings.map((booking) => {
                      const visual = getBookingStatusVisual(booking.status);
                      const nextStatus = getNextBookingStatus(booking.status);
                      const assignedPage = booking.assigned_page_id
                        ? pageById.get(booking.assigned_page_id)
                        : undefined;
                      const bookingAlerts = commercialAlertsByBookingId.get(booking.id) ?? [];
                      const isSelected =
                        booking.id === selectedBookingId || booking.id === placingBookingId;
                      const isCancelled = booking.status === 'cancelled';

                      return (
                        <Paper
                          key={booking.id}
                          data-testid={`booking-card-${booking.id}`}
                          p="xs"
                          withBorder
                          style={{
                            borderColor: isSelected ? 'var(--mp-primary)' : 'var(--mp-border)',
                            background: isSelected ? 'var(--mp-surface-raised)' : 'transparent',
                          }}
                        >
                          <Stack gap={6}>
                            <Group justify="space-between" align="flex-start" wrap="wrap" gap="xs">
                              <Box
                                style={{ cursor: 'pointer', flex: 1, minWidth: 160 }}
                                onClick={() => {
                                  setSelectedBookingId(booking.id);
                                  if (
                                    booking.assigned_page_id &&
                                    pageById.has(booking.assigned_page_id)
                                  ) {
                                    setSelectedPageId(booking.assigned_page_id);
                                  }
                                }}
                              >
                                <Text size="sm" fw={600}>
                                  {booking.advertiser_name}
                                </Text>
                                <Text size="xs" c="dimmed" className="mp-tabular">
                                  {`${booking.columns_width}×${booking.modules_height} · ${booking.width_mm}×${booking.height_mm} mm`}
                                  {booking.requested_section_id
                                    ? ` · ${sectionById.get(booking.requested_section_id)?.name ?? `#${booking.requested_section_id}`}`
                                    : ''}
                                </Text>
                              </Box>

                              <Badge
                                size="sm"
                                color={visual.color}
                                variant={visual.variant}
                                className={visual.hatched ? 'mp-hatch' : undefined}
                              >
                                {t(`advertising.statuses.${booking.status}`)}
                              </Badge>
                            </Group>

                            {bookingAlerts.length > 0 ? (
                              <Group gap={6} wrap="wrap">
                                {bookingAlerts.map((alert) => (
                                  <CommercialAlertBadge
                                    key={getCommercialAlertKey(alert)}
                                    alert={alert}
                                  />
                                ))}
                              </Group>
                            ) : null}

                            <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                              <Text size="xs" c="dimmed" className="mp-tabular">
                                {assignedPage && booking.grid_col_start && booking.grid_row_start
                                  ? t('advertising.pagePosition', {
                                      folio: assignedPage.page_number,
                                      col: booking.grid_col_start,
                                      row: booking.grid_row_start,
                                    })
                                  : t('advertising.unplacedLabel')}
                              </Text>

                              {!isCancelled ? (
                                <Group gap={4} wrap="wrap">
                                  <Button
                                    size="xs"
                                    variant={placingBookingId === booking.id ? 'filled' : 'light'}
                                    leftSection={<IconLayoutGridAdd size={14} />}
                                    onClick={() => handleArmPlacement(booking)}
                                  >
                                    {t('advertising.placeAction')}
                                  </Button>

                                  {booking.status === 'placed' ? (
                                    <Button
                                      size="xs"
                                      variant="subtle"
                                      loading={unplaceMut.isPending}
                                      onClick={() =>
                                        unplaceMut.mutate({ path: { booking_id: booking.id } })
                                      }
                                    >
                                      {t('advertising.unplaceAction')}
                                    </Button>
                                  ) : null}

                                  {nextStatus ? (
                                    <Button
                                      size="xs"
                                      variant="light"
                                      color="conecta"
                                      rightSection={<IconArrowRight size={14} />}
                                      loading={statusMut.isPending}
                                      onClick={() =>
                                        statusMut.mutate({
                                          path: { booking_id: booking.id },
                                          body: { status: nextStatus },
                                        })
                                      }
                                    >
                                      {t('advertising.advanceAction', {
                                        next: t(`advertising.statuses.${nextStatus}`),
                                      })}
                                    </Button>
                                  ) : null}

                                  <Button
                                    size="xs"
                                    variant="subtle"
                                    leftSection={<IconPhotoCheck size={14} />}
                                    onClick={() => setArtworkBooking(booking)}
                                  >
                                    {t('advertising.artwork.manageButton')}
                                  </Button>

                                  <Button
                                    size="xs"
                                    variant="subtle"
                                    leftSection={<IconMessage2 size={14} />}
                                    onClick={() => setNotesBooking(booking)}
                                  >
                                    {t('annotations.bookingNotesAction')}
                                  </Button>

                                  <Button
                                    size="xs"
                                    variant="subtle"
                                    leftSection={<IconEdit size={14} />}
                                    onClick={() => handleOpenEdit(booking)}
                                  >
                                    {t('common.edit')}
                                  </Button>

                                  <Button
                                    size="xs"
                                    variant="subtle"
                                    color="alerta"
                                    leftSection={<IconBan size={14} />}
                                    loading={cancelMut.isPending}
                                    onClick={() =>
                                      cancelMut.mutate({ path: { booking_id: booking.id } })
                                    }
                                  >
                                    {t('advertising.cancelAction')}
                                  </Button>
                                </Group>
                              ) : null}
                            </Group>
                          </Stack>
                        </Paper>
                      );
                    })}

                    <PaginationFooter
                      total={totalBookings}
                      limit={PAGE_LIMIT}
                      offset={offset}
                      onChangeOffset={setOffset}
                    />
                  </Stack>
                )}
              </Paper>
            </Grid.Col>

            <Grid.Col span={{ base: 12, lg: 6 }}>
              <Stack gap="sm">
                <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
                  <Group justify="space-between" align="flex-end" wrap="wrap" gap="xs">
                    <Select
                      label={t('advertising.selectPage')}
                      size="xs"
                      w={200}
                      data={pageOptions}
                      value={effectivePageId ? String(effectivePageId) : null}
                      onChange={(val) => {
                        setSelectedPageId(val ? Number(val) : null);
                        setConflictZone(null);
                      }}
                    />

                    {placingBooking ? (
                      <Group gap="xs" align="flex-end" wrap="wrap">
                        <NumberInput
                          label={t('advertising.gridColStart', {
                            max: activeAdSpace?.columns ?? 6,
                          })}
                          size="xs"
                          w={130}
                          min={1}
                          value={gridColStart}
                          onChange={(val) =>
                            setGridColStart(typeof val === 'number' ? val : Number(val) || 1)
                          }
                        />
                        <NumberInput
                          label={t('advertising.gridRowStart', {
                            max: activeAdSpace?.modules_per_col ?? 12,
                          })}
                          size="xs"
                          w={140}
                          min={1}
                          value={gridRowStart}
                          onChange={(val) =>
                            setGridRowStart(typeof val === 'number' ? val : Number(val) || 1)
                          }
                        />
                        <Button
                          size="xs"
                          loading={placeMut.isPending}
                          disabled={!effectivePageId || outOfBoundsWarning}
                          onClick={() => handlePlaceAt(gridColStart, gridRowStart)}
                        >
                          {t('common.save')}
                        </Button>
                        <Button
                          size="xs"
                          variant="subtle"
                          color="gray"
                          leftSection={<IconX size={14} />}
                          onClick={() => {
                            setPlacingBookingId(null);
                            setConflictZone(null);
                          }}
                        >
                          {t('common.cancel')}
                        </Button>
                      </Group>
                    ) : null}
                  </Group>
                </Paper>

                {!effectivePageId ? (
                  <Paper p="lg" withBorder style={{ borderColor: 'var(--mp-border)' }}>
                    <Text size="sm" c="dimmed">
                      {t('common.empty')}
                    </Text>
                  </Paper>
                ) : adSpaceQuery.isPending ? (
                  <Skeleton height={320} />
                ) : adSpaceQuery.isError ? (
                  <ProblemAlert
                    error={adSpaceQuery.error}
                    onRetry={() => void adSpaceQuery.refetch()}
                  />
                ) : activeAdSpace ? (
                  <PageAdGridCanvas
                    adSpace={activeAdSpace}
                    pageFolio={activePage?.page_number ?? String(effectivePageId)}
                    bookings={bookings}
                    showCancelled={showCancelledOnGrid}
                    selectedBookingId={selectedBookingId}
                    placingBookingId={placingBookingId}
                    conflictZone={conflictZone}
                    onSelectBooking={(bookingId) => setSelectedBookingId(bookingId)}
                    onCellClick={(col, row) => handlePlaceAt(col, row)}
                  />
                ) : null}
              </Stack>
            </Grid.Col>
          </Grid>
        </>
      )}

      <Drawer
        opened={drawerOpened}
        onClose={closeDrawer}
        position="right"
        size="md"
        title={editingBooking ? t('advertising.editBooking') : t('advertising.newBooking')}
      >
        <form onSubmit={onFormSubmit} noValidate>
          <Stack gap="sm">
            <TextInput
              label={t('advertising.advertiserName')}
              required
              {...bookingForm.register('advertiser_name')}
              error={bookingForm.formState.errors.advertiser_name?.message}
            />
            <TextInput
              label={t('advertising.agencyName')}
              {...bookingForm.register('agency_name')}
              error={bookingForm.formState.errors.agency_name?.message}
            />
            <TextInput
              label={t('advertising.salesRepName')}
              {...bookingForm.register('sales_rep_name')}
              error={bookingForm.formState.errors.sales_rep_name?.message}
            />
            <Controller
              name="requested_section_id"
              control={bookingForm.control}
              render={({ field }) => (
                <Select
                  label={t('advertising.requestedSection')}
                  clearable
                  data={sectionOptions}
                  value={field.value ?? null}
                  onChange={field.onChange}
                />
              )}
            />

            <Grid gap="xs">
              <Grid.Col span={6}>
                <Controller
                  name="columns_width"
                  control={bookingForm.control}
                  render={({ field }) => (
                    <NumberInput
                      label={t('advertising.columnsWidth')}
                      min={1}
                      value={field.value}
                      onChange={(val) =>
                        field.onChange(typeof val === 'number' ? val : Number(val) || 1)
                      }
                      error={bookingForm.formState.errors.columns_width?.message}
                    />
                  )}
                />
              </Grid.Col>
              <Grid.Col span={6}>
                <Controller
                  name="modules_height"
                  control={bookingForm.control}
                  render={({ field }) => (
                    <NumberInput
                      label={t('advertising.modulesHeight')}
                      min={1}
                      value={field.value}
                      onChange={(val) =>
                        field.onChange(typeof val === 'number' ? val : Number(val) || 1)
                      }
                      error={bookingForm.formState.errors.modules_height?.message}
                    />
                  )}
                />
              </Grid.Col>
              <Grid.Col span={6}>
                <Controller
                  name="width_mm"
                  control={bookingForm.control}
                  render={({ field }) => (
                    <NumberInput
                      label={t('advertising.widthMm')}
                      min={1}
                      value={field.value}
                      onChange={(val) =>
                        field.onChange(typeof val === 'number' ? val : Number(val) || 1)
                      }
                      error={bookingForm.formState.errors.width_mm?.message}
                    />
                  )}
                />
              </Grid.Col>
              <Grid.Col span={6}>
                <Controller
                  name="height_mm"
                  control={bookingForm.control}
                  render={({ field }) => (
                    <NumberInput
                      label={t('advertising.heightMm')}
                      min={1}
                      value={field.value}
                      onChange={(val) =>
                        field.onChange(typeof val === 'number' ? val : Number(val) || 1)
                      }
                      error={bookingForm.formState.errors.height_mm?.message}
                    />
                  )}
                />
              </Grid.Col>
            </Grid>

            <Controller
              name="is_color"
              control={bookingForm.control}
              render={({ field }) => (
                <Checkbox
                  label={t('advertising.isColor')}
                  checked={field.value}
                  onChange={(e) => field.onChange(e.currentTarget.checked)}
                />
              )}
            />

            <TextInput
              label={t('advertising.positionPreference')}
              {...bookingForm.register('position_preference')}
            />
            <Textarea label={t('advertising.notes')} rows={3} {...bookingForm.register('notes')} />

            <Group justify="flex-end" mt="md">
              <Button variant="default" onClick={closeDrawer}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" loading={createMut.isPending || updateMut.isPending}>
                {t('common.save')}
              </Button>
            </Group>
          </Stack>
        </form>
      </Drawer>

      <Drawer
        opened={Boolean(notesBooking)}
        onClose={() => setNotesBooking(null)}
        position="right"
        size="lg"
        title={
          notesBooking
            ? `${t('annotations.title')} — ${notesBooking.advertiser_name}`
            : t('annotations.title')
        }
      >
        {notesBooking ? (
          <AnnotationsPanel
            adBookingId={notesBooking.id}
            brandId={effectiveBrandId}
          />
        ) : null}
      </Drawer>

      <BookingArtworkModal
        key={artworkBooking?.id ?? 'none'}
        booking={artworkBooking}
        brandId={effectiveBrandId}
        opened={Boolean(artworkBooking)}
        onClose={() => setArtworkBooking(null)}
      />
    </Stack>
  );
}
