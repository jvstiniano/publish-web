import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActionIcon,
  Box,
  Button,
  Drawer,
  Group,
  NumberInput,
  Paper,
  Stack,
  Table,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconEdit, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { cmykToCssRgb } from '@/features/editorial/components/typography/constants';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type { ColorCreate, ColorRead, ColorUpdate } from '@/shared/api/generated';
import {
  createColorMutation,
  deleteColorMutation,
  updateColorMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

const colorSchema = z.object({
  name: z.string().trim().min(1, 'Campo obligatorio').max(80),
  c: z.number().min(0).max(100),
  m: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  k: z.number().min(0).max(100),
});

type ColorFormValues = z.infer<typeof colorSchema>;

interface ColorsSectionProps {
  brandId: number;
  colors: Array<ColorRead>;
  onCatalogChanged: () => Promise<void>;
}

/** CRUD section for brand CMYK color palette (M2). */
export function ColorsSection({ brandId, colors, onCatalogChanged }: ColorsSectionProps) {
  const { t } = useTranslation();
  const [drawerOpened, { open: openDrawer, close: closeDrawer }] = useDisclosure(false);
  const [editingColor, setEditingColor] = useState<ColorRead | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);

  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<ColorFormValues>({
    resolver: zodResolver(colorSchema),
    defaultValues: {
      name: '',
      c: 0,
      m: 0,
      y: 0,
      k: 100,
    },
  });

  const [cVal = 0, mVal = 0, yVal = 0, kVal = 100] = useWatch({
    control,
    name: ['c', 'm', 'y', 'k'],
  });

  const createMut = useMutation({
    ...createColorMutation(),
    onSuccess: async () => {
      setActionError(null);
      await onCatalogChanged();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('editorial.typography.colorSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const updateMut = useMutation({
    ...updateColorMutation(),
    onSuccess: async () => {
      setActionError(null);
      await onCatalogChanged();
      closeDrawer();
      notifications.show({ color: 'globo', message: t('editorial.typography.colorSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const deleteMut = useMutation({
    ...deleteColorMutation(),
    onSuccess: async () => {
      setActionError(null);
      await onCatalogChanged();
      notifications.show({ color: 'globo', message: t('editorial.typography.colorDeleted') });
    },
    onError: (err) => setActionError(err),
  });

  const handleOpenCreate = () => {
    setActionError(null);
    setEditingColor(null);
    reset({ name: '', c: 0, m: 0, y: 0, k: 100 });
    openDrawer();
  };

  const handleOpenEdit = (color: ColorRead) => {
    setActionError(null);
    setEditingColor(color);
    reset({
      name: color.name,
      c: color.c,
      m: color.m,
      y: color.y,
      k: color.k,
    });
    openDrawer();
  };

  const onSubmit = handleSubmit((values) => {
    setActionError(null);
    if (editingColor) {
      const body: ColorUpdate = {
        name: values.name,
        c: values.c,
        m: values.m,
        y: values.y,
        k: values.k,
      };
      updateMut.mutate({ path: { color_id: editingColor.id }, body });
      return;
    }

    const body: ColorCreate = {
      name: values.name,
      c: values.c,
      m: values.m,
      y: values.y,
      k: values.k,
    };
    createMut.mutate({ path: { brand_id: brandId }, body });
  });

  return (
    <Stack gap="md">
      <Group justify="flex-end">
        <Button size="xs" leftSection={<IconPlus size={14} />} onClick={handleOpenCreate}>
          {t('editorial.typography.newColor')}
        </Button>
      </Group>

      {!drawerOpened && actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {colors.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('editorial.typography.noColors')}
          </Text>
        ) : (
          <Table striped highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('editorial.typography.colorName')}</Table.Th>
                <Table.Th>C</Table.Th>
                <Table.Th>M</Table.Th>
                <Table.Th>Y</Table.Th>
                <Table.Th>K</Table.Th>
                <Table.Th w={96} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {colors.map((color) => (
                <Table.Tr key={color.id}>
                  <Table.Td>
                    <Group gap="xs" wrap="nowrap">
                      <Box
                        w={16}
                        h={16}
                        style={{
                          borderRadius: '4px',
                          backgroundColor: cmykToCssRgb(color.c, color.m, color.y, color.k),
                          border: '1px solid var(--mp-border)',
                          flexShrink: 0,
                        }}
                      />
                      <Text fw={600} size="sm">
                        {color.name}
                      </Text>
                    </Group>
                  </Table.Td>
                  <Table.Td className="mp-tabular">{color.c}%</Table.Td>
                  <Table.Td className="mp-tabular">{color.m}%</Table.Td>
                  <Table.Td className="mp-tabular">{color.y}%</Table.Td>
                  <Table.Td className="mp-tabular">{color.k}%</Table.Td>
                  <Table.Td>
                    <Group gap={4} justify="flex-end" wrap="nowrap">
                      <Tooltip label={t('common.edit')}>
                        <ActionIcon
                          variant="subtle"
                          aria-label={`${t('common.edit')} ${color.name}`}
                          onClick={() => handleOpenEdit(color)}
                        >
                          <IconEdit size={16} />
                        </ActionIcon>
                      </Tooltip>
                      <Tooltip label={t('common.delete')}>
                        <ActionIcon
                          variant="subtle"
                          color="alerta"
                          aria-label={`${t('common.delete')} ${color.name}`}
                          onClick={() => {
                            setActionError(null);
                            deleteMut.mutate({ path: { color_id: color.id } });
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
        size="sm"
        title={editingColor ? t('editorial.typography.editColor') : t('editorial.typography.newColor')}
      >
        <form onSubmit={onSubmit} noValidate>
          <Stack gap="sm">
            {actionError ? <ProblemAlert error={actionError} /> : null}
            <Group align="flex-end" gap="xs">
              <Box style={{ flex: 1 }}>
                <Controller
                  name="name"
                  control={control}
                  render={({ field }) => (
                    <TextInput
                      label={t('editorial.typography.colorName')}
                      required
                      value={field.value}
                      onChange={field.onChange}
                      error={errors.name?.message}
                    />
                  )}
                />
              </Box>
              <Box
                w={34}
                h={34}
                mb={errors.name ? 22 : 1}
                style={{
                  borderRadius: '6px',
                  backgroundColor: cmykToCssRgb(cVal, mVal, yVal, kVal),
                  border: '1px solid var(--mp-border)',
                  flexShrink: 0,
                }}
              />
            </Group>

            <Group grow>
              {(['c', 'm', 'y', 'k'] as const).map((channel) => (
                <Controller
                  key={channel}
                  name={channel}
                  control={control}
                  render={({ field }) => (
                    <NumberInput
                      label={`${channel.toUpperCase()} (%)`}
                      min={0}
                      max={100}
                      value={field.value}
                      onChange={(val) => field.onChange(val === '' ? 0 : Number(val))}
                      error={errors[channel]?.message}
                    />
                  )}
                />
              ))}
            </Group>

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
