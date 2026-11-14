import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActionIcon,
  Badge,
  Button,
  Drawer,
  Group,
  NumberInput,
  Paper,
  Select,
  Skeleton,
  Stack,
  Table,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconEdit, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { applyProblemToForm } from '@/shared/api/formErrors';
import type { ChannelRead } from '@/shared/api/generated';
import {
  createChannelMutation,
  deleteChannelMutation,
  listChannelsOptions,
  updateChannelMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { invalidateQueryById } from '@/shared/api/queryUtils';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

const CHANNEL_TYPES = ['print', 'web', 'newsletter', 'social'] as const;

const channelSchema = z.object({
  name: z.string().trim().min(1, 'Campo obligatorio').max(120),
  channel_type: z.enum(CHANNEL_TYPES),
  publish_system: z.string().trim().min(1, 'Campo obligatorio').max(64),
  description: z.string().max(255).optional().or(z.literal('')),
  relative_deadline_mins: z.number().int(),
  sort_order: z.number().int(),
});

type ChannelFormValues = z.infer<typeof channelSchema>;

interface ChannelsPanelProps {
  brandId: number | null;
  selectedChannelId: number | null;
  onSelectChannel: (channelId: number) => void;
}

export function ChannelsPanel({
  brandId,
  selectedChannelId,
  onSelectChannel,
}: ChannelsPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<unknown>(null);
  const [drawerOpened, { open: openDrawer, close: closeDrawer }] = useDisclosure(false);
  const [editingChannel, setEditingChannel] = useState<ChannelRead | null>(null);

  const channelsQuery = useQuery({
    ...listChannelsOptions({ path: { brand_id: brandId ?? 0 } }),
    enabled: Boolean(brandId),
  });

  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<ChannelFormValues>({
    resolver: zodResolver(channelSchema),
    defaultValues: {
      name: '',
      channel_type: 'print',
      publish_system: 'internal',
      description: '',
      relative_deadline_mins: 0,
      sort_order: 0,
    },
  });

  const createMut = useMutation({
    ...createChannelMutation(),
    onSuccess: async (created) => {
      setActionError(null);
      await invalidateQueryById(queryClient, 'listChannels');
      onSelectChannel(created.id);
      closeDrawer();
      notifications.show({ color: 'globo', message: t('editorial.channelSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const updateMut = useMutation({
    ...updateChannelMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateQueryById(queryClient, 'listChannels');
      closeDrawer();
      notifications.show({ color: 'globo', message: t('editorial.channelSaved') });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setActionError(problem);
      }
    },
  });

  const deleteMut = useMutation({
    ...deleteChannelMutation(),
    onSuccess: async () => {
      setActionError(null);
      await invalidateQueryById(queryClient, 'listChannels');
      notifications.show({ color: 'globo', message: t('editorial.channelDeleted') });
    },
    onError: (err) => setActionError(err),
  });

  const handleOpenCreate = () => {
    setActionError(null);
    setEditingChannel(null);
    reset({
      name: '',
      channel_type: 'print',
      publish_system: 'internal',
      description: '',
      relative_deadline_mins: 0,
      sort_order: 0,
    });
    openDrawer();
  };

  const handleOpenEdit = (channel: ChannelRead) => {
    setActionError(null);
    setEditingChannel(channel);
    const normalizedType = CHANNEL_TYPES.includes(
      channel.channel_type as (typeof CHANNEL_TYPES)[number],
    )
      ? (channel.channel_type as (typeof CHANNEL_TYPES)[number])
      : 'print';

    reset({
      name: channel.name,
      channel_type: normalizedType,
      publish_system: channel.publish_system,
      description: channel.description ?? '',
      relative_deadline_mins: channel.relative_deadline_mins,
      sort_order: channel.sort_order,
    });
    openDrawer();
  };

  const onSubmit = handleSubmit((values) => {
    if (!brandId) {
      return;
    }
    const payload = {
      name: values.name,
      channel_type: values.channel_type,
      publish_system: values.publish_system,
      description: values.description || null,
      relative_deadline_mins: values.relative_deadline_mins,
      sort_order: values.sort_order,
    };

    if (editingChannel) {
      updateMut.mutate({ path: { channel_id: editingChannel.id }, body: payload });
      return;
    }
    createMut.mutate({ path: { brand_id: brandId }, body: payload });
  });

  if (!brandId) {
    return (
      <Text size="sm" c="dimmed">
        {t('context.noBrands')}
      </Text>
    );
  }

  return (
    <Stack gap="md">
      <Group justify="flex-end">
        <Button leftSection={<IconPlus size={16} />} onClick={handleOpenCreate}>
          {t('editorial.newChannel')}
        </Button>
      </Group>

      {actionError ? <ProblemAlert error={actionError} /> : null}

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {channelsQuery.isPending ? (
          <Stack gap="xs">
            <Skeleton height={36} />
            <Skeleton height={36} />
          </Stack>
        ) : channelsQuery.isError ? (
          <ProblemAlert error={channelsQuery.error} onRetry={() => void channelsQuery.refetch()} />
        ) : channelsQuery.data.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('common.empty')}
          </Text>
        ) : (
          <Table highlightOnHover verticalSpacing="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('editorial.name')}</Table.Th>
                <Table.Th>{t('editorial.channelType')}</Table.Th>
                <Table.Th>{t('editorial.publishSystem')}</Table.Th>
                <Table.Th>{t('editorial.relativeDeadlineMins')}</Table.Th>
                <Table.Th ta="right">{t('common.actions')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {channelsQuery.data.map((channel) => {
                const isSelected = channel.id === selectedChannelId;
                return (
                  <Table.Tr
                    key={channel.id}
                    onClick={() => onSelectChannel(channel.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <Table.Td>
                      <Group gap={8}>
                        <Text size="sm" fw={500}>
                          {channel.name}
                        </Text>
                        {isSelected && (
                          <Badge size="xs" color="cielo" variant="light">
                            Activo
                          </Badge>
                        )}
                      </Group>
                    </Table.Td>
                    <Table.Td>
                      <Badge variant="light" color="gray" size="sm">
                        {channel.channel_type}
                      </Badge>
                    </Table.Td>
                    <Table.Td className="mp-mono">{channel.publish_system}</Table.Td>
                    <Table.Td className="mp-tabular">{channel.relative_deadline_mins} min</Table.Td>
                    <Table.Td onClick={(event) => event.stopPropagation()}>
                      <Group gap={4} justify="flex-end">
                        <Tooltip label={t('common.edit')}>
                          <ActionIcon
                            variant="subtle"
                            color="gray"
                            aria-label={`${t('common.edit')} ${channel.name}`}
                            onClick={() => handleOpenEdit(channel)}
                          >
                            <IconEdit size={16} />
                          </ActionIcon>
                        </Tooltip>
                        <Tooltip label={t('common.delete')}>
                          <ActionIcon
                            variant="subtle"
                            color="alerta"
                            aria-label={`${t('common.delete')} ${channel.name}`}
                            onClick={() => deleteMut.mutate({ path: { channel_id: channel.id } })}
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

      <Drawer
        opened={drawerOpened}
        onClose={closeDrawer}
        position="right"
        size="md"
        title={editingChannel ? t('editorial.editChannel') : t('editorial.newChannel')}
      >
        <form onSubmit={onSubmit} noValidate>
          <Stack gap="sm">
            <Controller
              name="name"
              control={control}
              render={({ field }) => (
                <TextInput
                  {...field}
                  label={t('editorial.name')}
                  required
                  error={errors.name?.message}
                />
              )}
            />
            <Controller
              name="channel_type"
              control={control}
              render={({ field }) => (
                <Select
                  label={t('editorial.channelType')}
                  value={field.value}
                  onChange={(value) => {
                    if (value) {
                      field.onChange(value);
                    }
                  }}
                  data={[
                    { value: 'print', label: 'Impreso (print)' },
                    { value: 'web', label: 'Web (web)' },
                    { value: 'newsletter', label: 'Boletín (newsletter)' },
                    { value: 'social', label: 'Redes (social)' },
                  ]}
                  error={errors.channel_type?.message}
                />
              )}
            />
            <Controller
              name="publish_system"
              control={control}
              render={({ field }) => (
                <TextInput
                  {...field}
                  label={t('editorial.publishSystem')}
                  required
                  error={errors.publish_system?.message}
                />
              )}
            />
            <Controller
              name="relative_deadline_mins"
              control={control}
              render={({ field }) => (
                <NumberInput
                  label={t('editorial.relativeDeadlineMins')}
                  value={field.value}
                  onChange={(value) => field.onChange(value === '' ? 0 : Number(value))}
                  error={errors.relative_deadline_mins?.message}
                />
              )}
            />
            <Controller
              name="description"
              control={control}
              render={({ field }) => (
                <TextInput
                  {...field}
                  label={t('identity.description')}
                  error={errors.description?.message}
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
