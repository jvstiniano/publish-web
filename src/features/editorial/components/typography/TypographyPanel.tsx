import {
  Alert,
  Button,
  FileButton,
  Group,
  Modal,
  Paper,
  Skeleton,
  Stack,
  Tabs,
  Text,
  Textarea,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconCheck, IconUpload } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ColorsSection } from '@/features/editorial/components/typography/ColorsSection';
import { FontsSection } from '@/features/editorial/components/typography/FontsSection';
import { ParagraphStylesSection } from '@/features/editorial/components/typography/ParagraphStylesSection';
import type { DraftImport, ImportReport } from '@/shared/api/generated';
import {
  importDraftMutation,
  readCatalogOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

interface TypographyPanelProps {
  brandId: number | null;
}

function parseDraftImport(rawText: string): DraftImport | null {
  try {
    const parsed: unknown = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    const candidate = parsed as Record<string, unknown>;
    if (
      !Array.isArray(candidate.fonts) ||
      !Array.isArray(candidate.colors) ||
      !Array.isArray(candidate.paragraph_styles)
    ) {
      return null;
    }
    return parsed as DraftImport;
  } catch {
    return null;
  }
}

/** Brand typography catalog workspace (M2): fonts, CMYK colors, paragraph styles, and IDML draft import. */
export function TypographyPanel({ brandId }: TypographyPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [importOpened, { open: openImport, close: closeImport }] = useDisclosure(false);
  const [draftJson, setDraftJson] = useState('');
  const [jsonSyntaxError, setJsonSyntaxError] = useState<string | null>(null);
  const [importError, setImportError] = useState<unknown>(null);
  const [importReport, setImportReport] = useState<ImportReport | null>(null);

  const catalogQuery = useQuery({
    ...readCatalogOptions({ path: { brand_id: brandId ?? 0 } }),
    enabled: Boolean(brandId),
  });

  const invalidateCatalog = async () => {
    await Promise.all([
      invalidateQueryById(queryClient, 'readCatalog'),
      invalidateQueryById(queryClient, 'listFonts'),
      invalidateQueryById(queryClient, 'listColors'),
      invalidateQueryById(queryClient, 'listStyles'),
    ]);
  };

  const importMut = useMutation({
    ...importDraftMutation(),
    onSuccess: async (report) => {
      setImportError(null);
      setImportReport(report);
      await invalidateCatalog();
      notifications.show({ color: 'globo', message: t('editorial.typography.importSuccess') });
    },
    onError: (err) => setImportError(err),
  });

  if (!brandId) {
    return (
      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Text size="sm" c="dimmed">
          {t('editorial.typography.selectBrand')}
        </Text>
      </Paper>
    );
  }

  if (catalogQuery.isPending) {
    return (
      <Stack gap="xs">
        <Skeleton height={36} />
        <Skeleton height={160} />
      </Stack>
    );
  }

  if (catalogQuery.isError) {
    return (
      <ProblemAlert error={catalogQuery.error} onRetry={() => void catalogQuery.refetch()} />
    );
  }

  const catalog = catalogQuery.data;

  const handleOpenImport = () => {
    setDraftJson('');
    setJsonSyntaxError(null);
    setImportError(null);
    setImportReport(null);
    openImport();
  };

  const handleLoadJsonFile = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    setDraftJson(text);
    setJsonSyntaxError(null);
  };

  const handleSubmitImport = () => {
    setJsonSyntaxError(null);
    setImportError(null);
    const parsed = parseDraftImport(draftJson);
    if (!parsed) {
      setJsonSyntaxError(t('editorial.typography.importInvalidJson'));
      return;
    }
    importMut.mutate({ path: { brand_id: brandId }, body: parsed });
  };

  return (
    <Stack gap="md">
      <Group justify="flex-end">
        <Button
          size="xs"
          variant="light"
          leftSection={<IconUpload size={14} />}
          onClick={handleOpenImport}
        >
          {t('editorial.typography.importDraft')}
        </Button>
      </Group>

      <Tabs defaultValue="fonts">
        <Tabs.List mb="md">
          <Tabs.Tab value="fonts">
            {t('editorial.typography.fontsTab')} ({catalog.fonts.length})
          </Tabs.Tab>
          <Tabs.Tab value="colors">
            {t('editorial.typography.colorsTab')} ({catalog.colors.length})
          </Tabs.Tab>
          <Tabs.Tab value="styles">
            {t('editorial.typography.stylesTab')} ({catalog.paragraph_styles.length})
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="fonts">
          <FontsSection
            brandId={brandId}
            fonts={catalog.fonts}
            onCatalogChanged={invalidateCatalog}
          />
        </Tabs.Panel>

        <Tabs.Panel value="colors">
          <ColorsSection
            brandId={brandId}
            colors={catalog.colors}
            onCatalogChanged={invalidateCatalog}
          />
        </Tabs.Panel>

        <Tabs.Panel value="styles">
          <ParagraphStylesSection
            brandId={brandId}
            styles={catalog.paragraph_styles}
            fonts={catalog.fonts}
            colors={catalog.colors}
            onCatalogChanged={invalidateCatalog}
          />
        </Tabs.Panel>
      </Tabs>

      <Modal
        opened={importOpened}
        onClose={closeImport}
        size="lg"
        title={t('editorial.typography.importTitle')}
      >
        <Stack gap="sm">
          <Text size="xs" c="dimmed">
            {t('editorial.typography.importHint')}
          </Text>

          <Group justify="space-between">
            <FileButton onChange={(file) => void handleLoadJsonFile(file)} accept=".json,application/json">
              {(props) => (
                <Button {...props} size="xs" variant="light" leftSection={<IconUpload size={14} />}>
                  {t('editorial.typography.importUploadJson')}
                </Button>
              )}
            </FileButton>
          </Group>

          <Textarea
            label={t('editorial.typography.importJsonLabel')}
            rows={10}
            styles={{ input: { fontFamily: 'var(--mp-font-mono)', fontSize: '12px' } }}
            value={draftJson}
            onChange={(e) => {
              setDraftJson(e.currentTarget.value);
              setJsonSyntaxError(null);
            }}
            error={jsonSyntaxError}
          />

          {importError ? <ProblemAlert error={importError} /> : null}

          {importReport ? (
            <Alert color="globo" variant="light" icon={<IconCheck size={16} />}>
              <Stack gap={4}>
                <Text size="xs" fw={600} className="mp-tabular">
                  {t('editorial.typography.importSummary', {
                    fonts: importReport.fonts_created,
                    colors: importReport.colors_created,
                    created: importReport.styles_created,
                    updated: importReport.styles_updated,
                  })}
                </Text>
                {importReport.skipped.length > 0 ? (
                  <Text size="xs" c="dimmed">
                    {t('editorial.typography.importSkipped', {
                      items: importReport.skipped.join(', '),
                    })}
                  </Text>
                ) : null}
              </Stack>
            </Alert>
          ) : null}

          <Group justify="flex-end" mt="xs">
            <Button variant="default" onClick={closeImport}>
              {t('common.close')}
            </Button>
            <Button
              onClick={handleSubmitImport}
              loading={importMut.isPending}
              disabled={!draftJson.trim()}
            >
              {t('editorial.typography.importAction')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
