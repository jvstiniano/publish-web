import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActionIcon,
  Badge,
  Button,
  Drawer,
  FileButton,
  Group,
  Paper,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconEdit, IconPlus, IconTrash, IconUpload } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  FONT_FORMATS,
  formatFileSize,
  LICENSE_VALUES,
  type FontFormat,
  type LicenseValue,
} from '@/features/editorial/components/typography/constants';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type { FontCreate, FontRead, FontUpdate } from '@/shared/api/generated';
import {
  createFontMutation,
  deleteFontFileMutation,
  deleteFontMutation,
  updateFontMutation,
  uploadFontFileMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

const fontSchema = z.object({
  family: z.string().trim().min(1, 'Campo obligatorio').max(120),
  face: z.string().trim().min(1, 'Campo obligatorio').max(80),
  version: z.string().max(40).optional().or(z.literal('')),
  file_format: z.enum(FONT_FORMATS),
  license_print: z.enum(LICENSE_VALUES),
  license_pdf_embedding: z.enum(LICENSE_VALUES),
  license_web: z.enum(LICENSE_VALUES),
  license_notes: z.string().max(255).optional().or(z.literal('')),
});

type FontFormValues = z.infer<typeof fontSchema>;

interface FontsSectionProps {
  brandId: number;
  fonts: Array<FontRead>;
  onCatalogChanged: () => Promise<void>;
}

function getLicenseBadgeColor(value: string): string {
  if (value === 'allowed') return 'globo';
  if (value === 'denied') return 'alerta';
  return 'gray';
}

function normalizeFontFormat(val: string): FontFormat {
  return FONT_FORMATS.includes(val as FontFormat) ? (val as FontFormat) : 'otf';
}

function normalizeLicense(val: string): LicenseValue {
  return LICENSE_VALUES.includes(val as LicenseValue) ? (val as LicenseValue) : 'unknown';
}

/** CRUD + font binary upload/delete section for brand fonts (M2). */
export function FontsSection({ brandId, fonts, onCatalogChanged }: FontsSectionProps) {
  const { t } = useTranslation();
  const [drawerOpened, { open: openDrawer, close: closeDrawer }] = useDisclosure(false);
  const [editingFont, setEditingFont] = useState<FontRead | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);

  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<FontFormValues>({
    resolver: zodResolver(fontSchema),
    defaultValues: {
      family: '',
      face: 'Regular',
      version: '',
      file_format: 'otf',
      license_print: 'unknown',
      license_pdf_embedding: 'unknown',
      license_web: 'unknown',
      license_notes: '',
    },
  });

  const createMut = useMutation({
    ...createFontMutation(),
    onSuccess: async () => {
      setActionError(null);
      await onCatalogChanged();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('editorial.typography.fontSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const updateMut = useMutation({
    ...updateFontMutation(),
    onSuccess: async () => {
      setActionError(null);
      await onCatalogChanged();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('editorial.typography.fontSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const deleteMut = useMutation({
    ...deleteFontMutation(),
    onSuccess: async () => {
      setActionError(null);
      await onCatalogChanged();
      notifications.show({ color: 'globo', message: t('editorial.typography.fontDeleted') });
    },
    onError: (err) => setActionError(err),
  });

  const uploadFileMut = useMutation({
    ...uploadFontFileMutation(),
    onSuccess: async () => {
      setActionError(null);
      await onCatalogChanged();
      notifications.show({ color: 'globo', message: t('editorial.typography.fontFileUploaded') });
    },
    onError: (err) => setActionError(err),
  });

  const deleteFileMut = useMutation({
    ...deleteFontFileMutation(),
    onSuccess: async () => {
      setActionError(null);
      await onCatalogChanged();
      notifications.show({ color: 'globo', message: t('editorial.typography.fontFileDeleted') });
    },
    onError: (err) => setActionError(err),
  });

  const licenseOptions = [
    { value: 'unknown', label: t('editorial.typography.licenseUnknown') },
    { value: 'allowed', label: t('editorial.typography.licenseAllowed') },
    { value: 'denied', label: t('editorial.typography.licenseDenied') },
  ];

  const handleOpenCreate = () => {
    setActionError(null);
    setEditingFont(null);
    reset({
      family: '',
      face: 'Regular',
      version: '',
      file_format: 'otf',
      license_print: 'unknown',
      license_pdf_embedding: 'unknown',
      license_web: 'unknown',
      license_notes: '',
    });
    openDrawer();
  };

  const handleOpenEdit = (font: FontRead) => {
    setActionError(null);
    setEditingFont(font);
    reset({
      family: font.family,
      face: font.face,
      version: font.version ?? '',
      file_format: normalizeFontFormat(font.file_format),
      license_print: normalizeLicense(font.license_print),
      license_pdf_embedding: normalizeLicense(font.license_pdf_embedding),
      license_web: normalizeLicense(font.license_web),
      license_notes: font.license_notes ?? '',
    });
    openDrawer();
  };

  const onSubmit = handleSubmit((values) => {
    setActionError(null);
    if (editingFont) {
      const body: FontUpdate = {
        family: values.family,
        face: values.face,
        version: values.version ? values.version : null,
        file_format: values.file_format,
        license_print: values.license_print,
        license_pdf_embedding: values.license_pdf_embedding,
        license_web: values.license_web,
        license_notes: values.license_notes ? values.license_notes : null,
      };
      updateMut.mutate({ path: { font_id: editingFont.id }, body });
      return;
    }

    const body: FontCreate = {
      family: values.family,
      face: values.face,
      version: values.version ? values.version : null,
      file_format: values.file_format,
      license_print: values.license_print,
      license_pdf_embedding: values.license_pdf_embedding,
      license_web: values.license_web,
      license_notes: values.license_notes ? values.license_notes : null,
    };
    createMut.mutate({ path: { brand_id: brandId }, body });
  });

  return (
    <Stack gap="md">
      <Group justify="flex-end">
        <Button size="xs" leftSection={<IconPlus size={14} />} onClick={handleOpenCreate}>
          {t('editorial.typography.newFont')}
        </Button>
      </Group>

      {!drawerOpened && actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {fonts.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('editorial.typography.noFonts')}
          </Text>
        ) : (
          <Table striped highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('editorial.typography.family')}</Table.Th>
                <Table.Th>{t('editorial.typography.fileFormat')}</Table.Th>
                <Table.Th>{t('editorial.typography.fontFile')}</Table.Th>
                <Table.Th>{t('editorial.typography.licensePrint')}</Table.Th>
                <Table.Th>{t('editorial.typography.licensePdf')}</Table.Th>
                <Table.Th>{t('editorial.typography.licenseWeb')}</Table.Th>
                <Table.Th w={110} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {fonts.map((font) => (
                <Table.Tr key={font.id}>
                  <Table.Td>
                    <Text fw={600} size="sm">
                      {font.family}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {font.face}
                      {font.version ? ` · v${font.version}` : ''}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Badge size="xs" variant="outline" className="mp-mono">
                      {font.file_format.toUpperCase()}
                    </Badge>
                  </Table.Td>
                  <Table.Td>
                    <Group gap={6} wrap="nowrap">
                      {font.file_size_bytes !== null ? (
                        <Badge size="xs" color="globo" variant="light" className="mp-tabular">
                          {formatFileSize(font.file_size_bytes)}
                        </Badge>
                      ) : (
                        <Badge size="xs" color="gray" variant="light">
                          {t('editorial.typography.noFile')}
                        </Badge>
                      )}
                      <FileButton
                        onChange={(file) => {
                          if (!file) return;
                          setActionError(null);
                          uploadFileMut.mutate({ path: { font_id: font.id }, body: { file } });
                        }}
                        accept=".otf,.ttf,.ttc,.pfb,.pfa"
                      >
                        {(props) => (
                          <Tooltip label={t('editorial.typography.uploadFile')}>
                            <ActionIcon
                              {...props}
                              size="sm"
                              variant="subtle"
                              aria-label={`${t('editorial.typography.uploadFile')} ${font.family} ${font.face}`}
                              loading={uploadFileMut.isPending}
                            >
                              <IconUpload size={14} />
                            </ActionIcon>
                          </Tooltip>
                        )}
                      </FileButton>
                      {font.file_size_bytes !== null ? (
                        <Tooltip label={t('editorial.typography.removeFile')}>
                          <ActionIcon
                            size="sm"
                            variant="subtle"
                            color="alerta"
                            aria-label={`${t('editorial.typography.removeFile')} ${font.family} ${font.face}`}
                            loading={deleteFileMut.isPending}
                            onClick={() => {
                              setActionError(null);
                              deleteFileMut.mutate({ path: { font_id: font.id } });
                            }}
                          >
                            <IconTrash size={14} />
                          </ActionIcon>
                        </Tooltip>
                      ) : null}
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <Badge size="xs" variant="light" color={getLicenseBadgeColor(font.license_print)}>
                      {font.license_print}
                    </Badge>
                  </Table.Td>
                  <Table.Td>
                    <Badge
                      size="xs"
                      variant="light"
                      color={getLicenseBadgeColor(font.license_pdf_embedding)}
                    >
                      {font.license_pdf_embedding}
                    </Badge>
                  </Table.Td>
                  <Table.Td>
                    <Badge size="xs" variant="light" color={getLicenseBadgeColor(font.license_web)}>
                      {font.license_web}
                    </Badge>
                  </Table.Td>
                  <Table.Td>
                    <Group gap={4} justify="flex-end" wrap="nowrap">
                      <Tooltip label={t('common.edit')}>
                        <ActionIcon
                          variant="subtle"
                          aria-label={`${t('common.edit')} ${font.family} ${font.face}`}
                          onClick={() => handleOpenEdit(font)}
                        >
                          <IconEdit size={16} />
                        </ActionIcon>
                      </Tooltip>
                      <Tooltip label={t('common.delete')}>
                        <ActionIcon
                          variant="subtle"
                          color="alerta"
                          aria-label={`${t('common.delete')} ${font.family} ${font.face}`}
                          onClick={() => {
                            setActionError(null);
                            deleteMut.mutate({ path: { font_id: font.id } });
                          }}
                        >
                          <IconTrash size={16} />
                        </ActionIcon>
                      </Tooltip>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Paper>

      <Drawer
        opened={drawerOpened}
        onClose={closeDrawer}
        position="right"
        size="md"
        title={editingFont ? t('editorial.typography.editFont') : t('editorial.typography.newFont')}
      >
        <form onSubmit={onSubmit} noValidate>
          <Stack gap="sm">
            {actionError ? <ProblemAlert error={actionError} /> : null}
            <Controller
              name="family"
              control={control}
              render={({ field }) => (
                <TextInput
                  label={t('editorial.typography.family')}
                  required
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.family?.message}
                />
              )}
            />
            <Group grow>
              <Controller
                name="face"
                control={control}
                render={({ field }) => (
                  <TextInput
                    label={t('editorial.typography.face')}
                    required
                    value={field.value}
                    onChange={field.onChange}
                    error={errors.face?.message}
                  />
                )}
              />
              <Controller
                name="version"
                control={control}
                render={({ field }) => (
                  <TextInput
                    label={t('editorial.typography.version')}
                    value={field.value ?? ''}
                    onChange={field.onChange}
                    error={errors.version?.message}
                  />
                )}
              />
            </Group>
            <Controller
              name="file_format"
              control={control}
              render={({ field }) => (
                <Select
                  label={t('editorial.typography.fileFormat')}
                  allowDeselect={false}
                  data={FONT_FORMATS.map((fmt) => ({ value: fmt, label: fmt.toUpperCase() }))}
                  value={field.value}
                  onChange={(val) => field.onChange(normalizeFontFormat(val ?? 'otf'))}
                  error={errors.file_format?.message}
                />
              )}
            />
            <Group grow>
              <Controller
                name="license_print"
                control={control}
                render={({ field }) => (
                  <Select
                    label={t('editorial.typography.licensePrint')}
                    allowDeselect={false}
                    data={licenseOptions}
                    value={field.value}
                    onChange={(val) => field.onChange(normalizeLicense(val ?? 'unknown'))}
                  />
                )}
              />
              <Controller
                name="license_pdf_embedding"
                control={control}
                render={({ field }) => (
                  <Select
                    label={t('editorial.typography.licensePdf')}
                    allowDeselect={false}
                    data={licenseOptions}
                    value={field.value}
                    onChange={(val) => field.onChange(normalizeLicense(val ?? 'unknown'))}
                  />
                )}
              />
            </Group>
            <Controller
              name="license_web"
              control={control}
              render={({ field }) => (
                <Select
                  label={t('editorial.typography.licenseWeb')}
                  allowDeselect={false}
                  data={licenseOptions}
                  value={field.value}
                  onChange={(val) => field.onChange(normalizeLicense(val ?? 'unknown'))}
                />
              )}
            />
            <Controller
              name="license_notes"
              control={control}
              render={({ field }) => (
                <TextInput
                  label={t('editorial.typography.licenseNotes')}
                  value={field.value ?? ''}
                  onChange={field.onChange}
                  error={errors.license_notes?.message}
                />
              )}
            />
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
    </Stack>
  );
}
