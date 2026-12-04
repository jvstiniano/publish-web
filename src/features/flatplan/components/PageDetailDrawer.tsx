import { zodResolver } from '@hookform/resolvers/zod';
import {
  Button,
  Drawer,
  Group,
  NumberInput,
  Paper,
  Select,
  Stack,
  Switch,
  Tabs,
  Text,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { IconLayout } from '@tabler/icons-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { AnnotationsPanel } from '@/features/annotations/components/AnnotationsPanel';
import { ProductionDeadlineAlerts } from '@/features/annotations/components/ProductionDeadlineAlerts';
import { PageInDesignDocumentPanel } from '@/features/flatplan/components/PageInDesignDocumentPanel';
import { PageLayoutConnectorPanel } from '@/features/flatplan/components/PageLayoutConnectorPanel';
import { PagePlacementsPanel } from '@/features/flatplan/components/PagePlacementsPanel';
import { buildWebCanvasPath } from '@/features/flatplan/utils/webCanvas';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type {
  BrandRead,
  FlatplanAlertRead,
  FlatplanRead,
  LayoutTemplateRead,
  PageRead,
  PageUpdate,
} from '@/shared/api/generated';
import {
  readFlatplanQueryKey,
  updatePageMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { CommercialAlertBadge } from '@/shared/ui/CommercialAlertBadge';
import { getCommercialAlertKey } from '@/shared/ui/commercialAlertUtils';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

const pageDetailSchema = z.object({
  template_id: z.string().nullable().optional(),
  layout_engine: z.enum(['indesign', 'designcraft', 'web_canvas']),
  is_spread_with_next: z.boolean(),
  is_color: z.boolean(),
  width: z.number().positive().nullable().optional(),
  height: z.number().positive().nullable().optional(),
});

type PageDetailFormValues = z.infer<typeof pageDetailSchema>;

interface PageDetailFormProps {
  issueId: number;
  brand?: BrandRead | null;
  page: PageRead;
  templates: Array<LayoutTemplateRead>;
  onClose: () => void;
}

function PageDetailForm({
  issueId,
  brand = null,
  page,
  templates,
  onClose,
}: PageDetailFormProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<unknown>(null);
  const rawGrid = brand?.grid_config as Record<string, unknown> | undefined;
  const brandWidthMm =
    typeof rawGrid?.page_width_mm === 'number' && rawGrid.page_width_mm > 0
      ? rawGrid.page_width_mm
      : null;
  const brandHeightMm =
    typeof rawGrid?.page_height_mm === 'number' && rawGrid.page_height_mm > 0
      ? rawGrid.page_height_mm
      : null;

  const initialEngine =
    page.layout_engine === 'indesign' ||
    page.layout_engine === 'designcraft' ||
    page.layout_engine === 'web_canvas'
      ? page.layout_engine
      : 'web_canvas';

  const {
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<PageDetailFormValues>({
    resolver: zodResolver(pageDetailSchema),
    defaultValues: {
      template_id: page.template_id ? String(page.template_id) : null,
      layout_engine: initialEngine,
      is_spread_with_next: page.is_spread_with_next,
      is_color: page.is_color,
      width: page.width,
      height: page.height,
    },
  });

  const updateMut = useMutation({
    ...updatePageMutation(),
    onSuccess: (updatedPage) => {
      setActionError(null);
      queryClient.setQueryData<FlatplanRead>(
        readFlatplanQueryKey({ path: { issue_id: issueId } }),
        (prev) => {
          if (!prev) {
            return prev;
          }
          return {
            ...prev,
            pages: prev.pages.map((item) => (item.id === updatedPage.id ? updatedPage : item)),
          };
        },
      );
      notifications.show({ color: 'globo', message: t('flatplan.pageSaved') });
      void invalidateQueryById(queryClient, 'listAnnotations');
      void invalidateQueryById(queryClient, 'readFlatplanAlerts');
      onClose();
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const onSubmit = handleSubmit((values) => {
    setActionError(null);
    const body: PageUpdate = {
      template_id: values.template_id ? Number(values.template_id) : null,
      layout_engine: values.layout_engine,
      is_spread_with_next: values.is_spread_with_next,
      is_color: values.is_color,
      width: values.width ?? null,
      height: values.height ?? null,
    };

    updateMut.mutate({
      path: { issue_id: issueId, page_id: page.id },
      body,
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack gap="sm">
        {actionError ? <ProblemAlert error={actionError} /> : null}

        <Controller
          name="template_id"
          control={control}
          render={({ field }) => (
            <Select
              label={t('flatplan.template')}
              placeholder={t('flatplan.noTemplate')}
              clearable
              value={field.value ?? null}
              onChange={field.onChange}
              data={templates.map((tpl) => ({
                value: String(tpl.id),
                label: tpl.name,
              }))}
              error={errors.template_id?.message}
            />
          )}
        />

        <Controller
          name="layout_engine"
          control={control}
          render={({ field }) => (
            <Select
              label={t('flatplan.layoutEngine')}
              value={field.value}
              onChange={(val) =>
                field.onChange(
                  val === 'indesign' || val === 'designcraft' ? val : 'web_canvas',
                )
              }
              data={[
                { value: 'web_canvas', label: 'Web Canvas' },
                { value: 'indesign', label: 'InDesign' },
                { value: 'designcraft', label: 'DesignCraft' },
              ]}
              error={errors.layout_engine?.message}
            />
          )}
        />

        <Controller
          name="is_spread_with_next"
          control={control}
          render={({ field }) => (
            <Switch
              label={t('flatplan.isSpreadWithNext')}
              checked={field.value}
              onChange={(e) => field.onChange(e.currentTarget.checked)}
            />
          )}
        />

        <Controller
          name="is_color"
          control={control}
          render={({ field }) => (
            <Switch
              label={t('flatplan.isColor')}
              checked={field.value}
              onChange={(e) => field.onChange(e.currentTarget.checked)}
            />
          )}
        />

        <Group grow>
          <Controller
            name="width"
            control={control}
            render={({ field }) => (
              <NumberInput
                label={t('flatplan.width')}
                placeholder={
                  brandWidthMm
                    ? t('flatplan.inheritedSizeHint', { value: brandWidthMm })
                    : undefined
                }
                value={field.value ?? ''}
                onChange={(val) => field.onChange(val === '' ? null : Number(val))}
                error={errors.width?.message}
              />
            )}
          />
          <Controller
            name="height"
            control={control}
            render={({ field }) => (
              <NumberInput
                label={t('flatplan.height')}
                placeholder={
                  brandHeightMm
                    ? t('flatplan.inheritedSizeHint', { value: brandHeightMm })
                    : undefined
                }
                value={field.value ?? ''}
                onChange={(val) => field.onChange(val === '' ? null : Number(val))}
                error={errors.height?.message}
              />
            )}
          />
        </Group>

        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={updateMut.isPending}>
            {t('common.save')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

interface PageDetailDrawerProps {
  opened: boolean;
  onClose: () => void;
  issueId: number;
  brandId?: number | null;
  brand?: BrandRead | null;
  page: PageRead | null;
  allPages?: Array<PageRead>;
  templates: Array<LayoutTemplateRead>;
  commercialAlerts?: ReadonlyArray<FlatplanAlertRead>;
  onOpenWebCanvas?: (page: PageRead) => void;
  onOpenInRedaccion?: (assetId: number) => void;
}

/** Side drawer for updating individual flatplan page properties and F13 placements. */
export function PageDetailDrawer({
  opened,
  onClose,
  issueId,
  brandId = null,
  brand = null,
  page,
  allPages = [],
  templates,
  commercialAlerts = [],
  onOpenWebCanvas,
  onOpenInRedaccion,
}: PageDetailDrawerProps) {
  const { t } = useTranslation();

  return (
    <Drawer
      opened={opened}
      onClose={onClose}
      position="right"
      size="xl"
      title={page ? t('flatplan.pageDetailTitle', { folio: page.page_number }) : ''}
    >
      {opened && page ? (
        <Stack gap="sm">
          <ProductionDeadlineAlerts issuePageId={page.id} />

          {commercialAlerts.length > 0 ? (
            <Paper
              p="xs"
              withBorder
              data-testid="page-commercial-alerts"
              style={{
                borderColor: 'var(--mp-warning)',
                backgroundColor: 'var(--mp-surface-sunken)',
              }}
            >
              <Stack gap={6}>
                <Text size="xs" fw={600} c="dimmed">
                  {t('deadlines.commercialTitle')}
                </Text>
                <Group gap={6} wrap="wrap">
                  {commercialAlerts.map((alert) => (
                    <CommercialAlertBadge
                      key={getCommercialAlertKey(alert)}
                      alert={alert}
                      showBookingId
                    />
                  ))}
                </Group>
              </Stack>
            </Paper>
          ) : null}

          {page.layout_engine === 'web_canvas' ? (
            <Group justify="flex-end">
              <Button
                component="a"
                href={buildWebCanvasPath(page.id, issueId, brandId)}
                size="xs"
                variant="light"
                leftSection={<IconLayout size={14} />}
                data-testid="open-web-canvas-btn"
                onClick={(event) => {
                  if (onOpenWebCanvas) {
                    event.preventDefault();
                    onOpenWebCanvas(page);
                  }
                }}
              >
                {t('webCanvas.openEditorAction')}
              </Button>
            </Group>
          ) : null}

          <Tabs key={`${page.id}-${page.updated_at}`} defaultValue="properties" keepMounted={false}>
          <Tabs.List mb="md">
            <Tabs.Tab value="properties">{t('properties.generalTab')}</Tabs.Tab>
            <Tabs.Tab value="placements">{t('placements.tabTitle')}</Tabs.Tab>
            <Tabs.Tab value="layout">{t('layoutConnector.tabTitle')}</Tabs.Tab>
            {page.layout_engine === 'indesign' ? (
              <Tabs.Tab value="indesign-doc">{t('indesignDoc.tabTitle')}</Tabs.Tab>
            ) : null}
            <Tabs.Tab value="annotations">{t('assets.tabs.annotations')}</Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="properties">
            <PageDetailForm
              issueId={issueId}
              brand={brand}
              page={page}
              templates={templates}
              onClose={onClose}
            />
          </Tabs.Panel>

          <Tabs.Panel value="placements">
            <PagePlacementsPanel
              issueId={issueId}
              brandId={brandId}
              page={page}
              allPages={allPages}
              onOpenInRedaccion={onOpenInRedaccion}
            />
          </Tabs.Panel>

          <Tabs.Panel value="layout">
            <PageLayoutConnectorPanel issueId={issueId} brandId={brandId} page={page} />
          </Tabs.Panel>

          {page.layout_engine === 'indesign' ? (
            <Tabs.Panel value="indesign-doc">
              <PageInDesignDocumentPanel issueId={issueId} brandId={brandId} page={page} />
            </Tabs.Panel>
          ) : null}

          <Tabs.Panel value="annotations">
            <AnnotationsPanel
              issuePageId={page.id}
              pageWidthMm={page.width}
              pageHeightMm={page.height}
              brandId={brandId}
            />
          </Tabs.Panel>
          </Tabs>
        </Stack>
      ) : null}
    </Drawer>
  );
}
