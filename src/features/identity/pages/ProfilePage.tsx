import { zodResolver } from '@hookform/resolvers/zod';
import {
  Badge,
  Box,
  Button,
  ColorInput,
  Divider,
  Group,
  Paper,
  Select,
  Skeleton,
  Stack,
  Switch,
  Text,
  Title,
  useComputedColorScheme,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconCheck } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { applyProblemToForm } from '@/shared/api/formErrors';
import {
  readMeOptions,
  readMeQueryKey,
  updateMeMutation,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import i18n from '@/shared/i18n';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { DEFAULT_TRACK_CHANGES_COLOR, tint } from '@/shared/ui/theme/color';

const profileSchema = z.object({
  track_changes_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Color inválido (#RRGGBB)'),
  language: z.string().min(1).max(10),
  notify_direct_route: z.boolean(),
  notify_group_route: z.boolean(),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

export function ProfilePage() {
  const { t } = useTranslation();
  const scheme = useComputedColorScheme('light');
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<unknown>(null);

  const meQuery = useQuery(readMeOptions());

  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      track_changes_color: DEFAULT_TRACK_CHANGES_COLOR,
      language: 'es',
      notify_direct_route: true,
      notify_group_route: true,
    },
  });

  useEffect(() => {
    if (meQuery.data) {
      reset({
        track_changes_color: meQuery.data.track_changes_color,
        language: meQuery.data.language,
        notify_direct_route: meQuery.data.notify_direct_route,
        notify_group_route: meQuery.data.notify_group_route,
      });
    }
  }, [meQuery.data, reset]);

  const previewColor =
    useWatch({ control, name: 'track_changes_color' }) || DEFAULT_TRACK_CHANGES_COLOR;

  const updateMut = useMutation({
    ...updateMeMutation(),
    onSuccess: (updatedUser) => {
      setServerError(null);
      queryClient.setQueryData(readMeQueryKey(), updatedUser);
      if (updatedUser.language === 'es' || updatedUser.language === 'en') {
        void i18n.changeLanguage(updatedUser.language);
        document.documentElement.lang = updatedUser.language;
      }
      notifications.show({
        color: 'globo',
        icon: <IconCheck size={16} />,
        message: t('profile.saved'),
      });
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status !== 422) {
        setServerError(problem);
      }
    },
  });

  const onSubmit = handleSubmit((values) => {
    setServerError(null);
    updateMut.mutate({ body: values });
  });

  if (meQuery.isPending) {
    return (
      <Stack gap="md" maw={640}>
        <Skeleton height={32} width="45%" />
        <Skeleton height={240} />
      </Stack>
    );
  }

  if (meQuery.isError) {
    return <ProblemAlert error={meQuery.error} onRetry={() => void meQuery.refetch()} />;
  }

  const user = meQuery.data;

  return (
    <Stack gap="lg" maw={680}>
      <Box>
        <Title order={2}>{t('profile.title')}</Title>
        <Text size="sm" c="dimmed">
          {t('profile.subtitle')}
        </Text>
      </Box>

      <Paper p="lg" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Stack gap="xs">
          <Text size="xs" tt="uppercase" fw={600} c="dimmed" style={{ letterSpacing: '0.06em' }}>
            {t('profile.accountInfo')}
          </Text>
          <Group justify="space-between">
            <Box>
              <Text fw={600}>{user.full_name}</Text>
              <Text size="sm" c="dimmed" className="mp-mono">
                @{user.username} · {user.email}
              </Text>
            </Box>
            <Badge color={user.is_active ? 'globo' : 'gray'} variant="light">
              {user.is_active ? t('common.active') : t('common.inactive')}
            </Badge>
          </Group>
          {(user.organization || user.location) && (
            <Text size="xs" c="dimmed">
              {[user.organization, user.location].filter(Boolean).join(' · ')}
            </Text>
          )}
        </Stack>
      </Paper>

      <Paper p="lg" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <form onSubmit={onSubmit} noValidate>
          <Stack gap="md">
            {serverError ? <ProblemAlert error={serverError} /> : null}

            <Controller
              name="track_changes_color"
              control={control}
              render={({ field }) => (
                <ColorInput
                  {...field}
                  label={t('profile.trackChangesColor')}
                  format="hex"
                  error={errors.track_changes_color?.message}
                />
              )}
            />

            <Box>
              <Text size="xs" c="dimmed" mb={4}>
                {t('profile.trackChangesPreview')}
              </Text>
              <Text size="sm">
                Texto base del artículo con{' '}
                <Box
                  component="span"
                  px={4}
                  style={{
                    backgroundColor: tint(previewColor, scheme),
                    borderBottom: `2px solid ${previewColor}`,
                  }}
                >
                  inserción sugerida por {user.username}
                </Box>{' '}
                en revisión.
              </Text>
            </Box>

            <Controller
              name="language"
              control={control}
              render={({ field }) => (
                <Select
                  label={t('profile.language')}
                  value={field.value}
                  onChange={(value) => field.onChange(value ?? 'es')}
                  data={[
                    { value: 'es', label: 'Español (es)' },
                    { value: 'en', label: 'English (en)' },
                  ]}
                  error={errors.language?.message}
                />
              )}
            />

            <Divider />

            <Controller
              name="notify_direct_route"
              control={control}
              render={({ field }) => (
                <Switch
                  label={t('profile.notifyDirectRoute')}
                  checked={field.value}
                  onChange={(event) => field.onChange(event.currentTarget.checked)}
                />
              )}
            />

            <Controller
              name="notify_group_route"
              control={control}
              render={({ field }) => (
                <Switch
                  label={t('profile.notifyGroupRoute')}
                  checked={field.value}
                  onChange={(event) => field.onChange(event.currentTarget.checked)}
                />
              )}
            />

            <Group justify="flex-end" mt="xs">
              <Button type="submit" loading={updateMut.isPending}>
                {t('profile.save')}
              </Button>
            </Group>
          </Stack>
        </form>
      </Paper>
    </Stack>
  );
}
