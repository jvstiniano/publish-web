import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  Box,
  Button,
  Grid,
  Group,
  Paper,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { IconAlertCircle, IconArrowRight } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { HealthStatusBadge } from '@/app/shell/HealthStatusBadge';
import { applyProblemToForm } from '@/shared/api/formErrors';
import { loginMutation } from '@/shared/api/generated/@tanstack/react-query.gen';
import { sessionStore } from '@/shared/auth/sessionStore';
import { Monogram } from '@/shared/ui/Monogram';
import { ColorSchemeToggle } from '@/shared/ui/theme/ColorSchemeToggle';

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Ingresa tu usuario'),
  password: z.string().min(1, 'Ingresa tu contraseña').max(128),
});

type LoginFormValues = z.infer<typeof loginSchema>;

interface LoginPageProps {
  onLoginSuccess?: () => void;
}

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const { t } = useTranslation();
  const [authError, setAuthError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      username: '',
      password: '',
    },
  });

  const loginMut = useMutation({
    ...loginMutation(),
    onSuccess: (tokens) => {
      setAuthError(null);
      sessionStore.setTokens(tokens);
      onLoginSuccess?.();
    },
    onError: (err) => {
      const problem = applyProblemToForm(err, setError);
      if (problem.status === 401) {
        setAuthError(t('auth.invalidCredentials'));
      } else if (problem.status !== 422) {
        setAuthError(problem.detail ?? t('errors.unexpected'));
      }
    },
  });

  const onSubmit = handleSubmit((values) => {
    setAuthError(null);
    loginMut.mutate({ body: values });
  });

  return (
    <Box
      style={{
        minHeight: '100vh',
        backgroundColor: 'var(--mp-bg)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <Box className="mp-aurora-bar" />
      <Grid
        gap={0}
        style={{ flex: 1, display: 'flex', flexDirection: 'column' }}
        styles={{ inner: { flex: 1 } }}
      >
        <Grid.Col
          span={{ base: 12, md: 6 }}
          style={{
            background: 'var(--mp-aurora)',
            color: 'var(--mp-paper)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '48px',
          }}
        >
          <Group gap="sm">
            <Monogram size={38} />
            <Box>
              <Text fw={700} size="lg" className="mp-editorial-heading" style={{ color: 'var(--mp-paper)' }}>
                {t('app.name')}
              </Text>
              <Text size="xs" tt="uppercase" style={{ letterSpacing: '0.12em', opacity: 0.88 }}>
                {t('app.subtitle')}
              </Text>
            </Box>
          </Group>

          <Stack gap="lg" maw={460} my="xl">
            <svg width="240" height="24" viewBox="0 0 240 24" fill="none" aria-hidden="true">
              <circle cx="8" cy="12" r="4" fill="var(--mp-paper)" />
              <path
                d="M12 12 C 60 2, 110 22, 160 12 C 185 7, 210 12, 230 12"
                stroke="var(--mp-paper)"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeDasharray="0"
                opacity="0.9"
              />
              <circle cx="232" cy="12" r="3.5" stroke="var(--mp-paper)" strokeWidth="1.75" />
            </svg>
            <Title order={1} style={{ color: 'var(--mp-paper)', fontSize: '32px', lineHeight: 1.2 }}>
              {t('auth.loginHeroTitle')}
            </Title>
            <Text size="md" style={{ color: 'var(--mp-paper)', opacity: 0.92 }}>
              {t('auth.loginHeroCopy')}
            </Text>
          </Stack>

          <Text size="xs" style={{ opacity: 0.8 }}>
            MyPublish · Gestión editorial de principio a fin
          </Text>
        </Grid.Col>

        <Grid.Col
          span={{ base: 12, md: 6 }}
          style={{
            backgroundColor: 'var(--mp-surface)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '32px 48px',
          }}
        >
          <Group justify="space-between">
            <HealthStatusBadge />
            <ColorSchemeToggle />
          </Group>

          <Box maw={400} w="100%" mx="auto" my="xl">
            <Paper p={0} bg="transparent">
              <Stack gap="lg">
                <Stack gap={4}>
                  <Title order={2}>{t('auth.title')}</Title>
                  <Text size="sm" c="dimmed">
                    {t('auth.subtitle')}
                  </Text>
                </Stack>

                {authError && (
                  <Alert
                    color="alerta"
                    variant="light"
                    icon={<IconAlertCircle size={18} />}
                    role="alert"
                  >
                    {authError}
                  </Alert>
                )}

                <form onSubmit={onSubmit} noValidate>
                  <Stack gap="md">
                    <Controller
                      name="username"
                      control={control}
                      render={({ field }) => (
                        <TextInput
                          {...field}
                          label={t('auth.username')}
                          autoComplete="username"
                          required
                          error={errors.username?.message}
                        />
                      )}
                    />

                    <Controller
                      name="password"
                      control={control}
                      render={({ field }) => (
                        <PasswordInput
                          {...field}
                          label={t('auth.password')}
                          autoComplete="current-password"
                          required
                          error={errors.password?.message}
                        />
                      )}
                    />

                    <Button
                      type="submit"
                      fullWidth
                      loading={loginMut.isPending}
                      rightSection={<IconArrowRight size={16} />}
                    >
                      {t('auth.submit')}
                    </Button>
                  </Stack>
                </form>
              </Stack>
            </Paper>
          </Box>

          <Text size="xs" c="dimmed" ta="center">
            Conecta · Olas 0–3
          </Text>
        </Grid.Col>
      </Grid>
    </Box>
  );
}
