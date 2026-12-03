import { useEffect, useMemo } from 'react';
import {
  Alert,
  Badge,
  Box,
  Button,
  Divider,
  Group,
  Paper,
  Skeleton,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { IconArrowLeft, IconLock, IconLockOpen } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  ARTICLE_FIELDS,
  extractFieldPlainText,
} from '@/features/redaccion/constants';
import {
  listBrandStatesOptions,
  readAssetOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { useSession } from '@/shared/auth/sessionStore';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { formatDisplayDateTime } from '@/shared/utils/dateTime';

export interface RedaccionEditorPageProps {
  assetId: number;
  onBackToInbox?: () => void;
}

export function RedaccionEditorPage({ assetId, onBackToInbox }: RedaccionEditorPageProps) {
  const { t } = useTranslation();
  const { claims } = useSession();
  const currentUserId = claims?.sub ? Number(claims.sub) : null;

  const assetQuery = useQuery({
    ...readAssetOptions({ path: { asset_id: assetId } }),
    enabled: Number.isFinite(assetId) && assetId > 0,
  });

  const asset = assetQuery.data ?? null;

  const statesQuery = useQuery({
    ...listBrandStatesOptions({
      path: { brand_id: asset?.brand_id ?? 0 },
      query: { asset_type: 'article' },
    }),
    enabled: Boolean(asset?.brand_id),
  });

  const stateName = useMemo(() => {
    if (!asset) return null;
    return statesQuery.data?.find((st) => st.id === asset.state_id)?.name ?? `#${asset.state_id}`;
  }, [asset, statesQuery.data]);

  useEffect(() => {
    if (asset?.name) {
      document.title = `${asset.name} — ${t('redaccion.title')} | ${t('app.name')}`;
      return;
    }
    document.title = `${t('redaccion.title')} | ${t('app.name')}`;
  }, [asset?.name, t]);

  const lock = asset?.lock ?? null;
  const isLockedByMe = Boolean(lock && currentUserId !== null && lock.user_id === currentUserId);
  const isLockedByOther = Boolean(lock && (currentUserId === null || lock.user_id !== currentUserId));

  const fieldTexts = useMemo(() => {
    const entries = ARTICLE_FIELDS.map((field) => [
      field,
      extractFieldPlainText(asset?.content_blocks, field),
    ] as const);
    const hasAnyStructuredText = entries.some(([, text]) => text.length > 0);
    return entries.map(([field, text]) => ({
      field,
      text: !hasAnyStructuredText && field === 'body' ? (asset?.plain_content?.trim() ?? '') : text,
    }));
  }, [asset?.content_blocks, asset?.plain_content]);

  return (
    <Box
      style={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: '100vh',
        backgroundColor: 'var(--mp-bg)',
      }}
    >
      <Box className="mp-aurora-bar" />

      <Box
        component="header"
        px="md"
        py="xs"
        style={{
          backgroundColor: 'var(--mp-surface)',
          borderBottom: '1px solid var(--mp-border)',
        }}
      >
        <Group justify="space-between" align="center" wrap="wrap" gap="sm">
          <Group gap="sm" wrap="wrap">
            {onBackToInbox ? (
              <Button
                variant="subtle"
                size="xs"
                leftSection={<IconArrowLeft size={14} />}
                onClick={onBackToInbox}
              >
                {t('redaccion.backToInbox')}
              </Button>
            ) : null}

            <Divider orientation="vertical" />

            <Stack gap={0}>
              <Title order={1} size="h4" className="mp-editorial-heading">
                {asset?.name ?? `#${assetId}`}
              </Title>
              {asset ? (
                <Group gap="xs">
                  <Text size="xs" c="dimmed" className="mp-mono">
                    {asset.slugline || asset.public_uid}
                  </Text>
                  <Badge size="xs" variant="outline" className="mp-tabular">
                    {t('assets.versionBadge', {
                      major: asset.major_version,
                      minor: asset.minor_version,
                    })}
                  </Badge>
                  {stateName ? (
                    <Badge size="xs" variant="light" color="conecta">
                      {stateName}
                    </Badge>
                  ) : null}
                </Group>
              ) : null}
            </Stack>
          </Group>

          {asset ? (
            <Group gap="xs" wrap="wrap" data-testid="redaccion-lock-status">
              <Badge size="sm" variant="light" color="gray">
                {t('redaccion.editor.readOnlyBadge')}
              </Badge>

              {!lock ? (
                <Button
                  size="xs"
                  variant="light"
                  color="conecta"
                  leftSection={<IconLockOpen size={14} />}
                  disabled
                >
                  {t('redaccion.editor.reserveAction')}
                </Button>
              ) : isLockedByMe ? (
                <Group gap="xs">
                  <Badge size="sm" variant="light" color="sol">
                    {t('redaccion.editor.lockedByMeOtherSession')}
                  </Badge>
                  <Button
                    size="xs"
                    variant="light"
                    color="sol"
                    leftSection={<IconLock size={14} />}
                    disabled
                  >
                    {t('redaccion.editor.continueHereAction')}
                  </Button>
                </Group>
              ) : isLockedByOther && lock ? (
                <Group gap="xs">
                  <Badge
                    size="sm"
                    variant="light"
                    color="alerta"
                    leftSection={<IconLock size={12} />}
                  >
                    {t('redaccion.editor.lockedByOther', { name: lock.full_name })}
                  </Badge>
                  <Text size="xs" c="dimmed" className="mp-tabular">
                    {t('redaccion.editor.lockExpiresAt', {
                      time: formatDisplayDateTime(lock.expires_at),
                    })}
                  </Text>
                </Group>
              ) : null}
            </Group>
          ) : null}
        </Group>
      </Box>

      <Box
        component="main"
        px="md"
        py="lg"
        style={{
          flex: 1,
          width: '100%',
          maxWidth: 880,
          marginInline: 'auto',
        }}
      >
        {assetQuery.isPending ? (
          <Stack gap="md">
            <Skeleton height={48} />
            <Skeleton height={160} />
            <Skeleton height={240} />
          </Stack>
        ) : assetQuery.isError ? (
          <ProblemAlert
            error={assetQuery.error}
            onRetry={() => void assetQuery.refetch()}
          />
        ) : !asset ? null : asset.asset_type !== 'article' ? (
          <Alert color="sol" variant="light">
            {t('redaccion.editor.notAnArticle')}
          </Alert>
        ) : (
          <Paper
            p="xl"
            withBorder
            style={{
              backgroundColor: 'var(--mp-paper)',
              color: 'var(--mp-paper-ink)',
              borderColor: 'var(--mp-border)',
            }}
          >
            <Stack gap="lg">
              {fieldTexts.map(({ field, text }) => (
                <Box
                  key={field}
                  component="section"
                  data-testid={`redaccion-field-${field}`}
                >
                  <Text
                    size="xs"
                    fw={700}
                    tt="uppercase"
                    c="dimmed"
                    mb={4}
                    style={{ letterSpacing: '0.06em' }}
                  >
                    {t(`redaccion.editor.fields.${field}`)}
                  </Text>
                  <Text
                    size={field === 'headline' ? 'xl' : field === 'standfirst' ? 'md' : 'sm'}
                    fw={field === 'headline' ? 700 : field === 'kicker' ? 600 : 400}
                    className={
                      field === 'headline' || field === 'standfirst' || field === 'body'
                        ? 'mp-editorial-heading'
                        : undefined
                    }
                    c={text ? undefined : 'dimmed'}
                    fs={text ? undefined : 'italic'}
                    style={{ whiteSpace: 'pre-wrap' }}
                  >
                    {text || t('redaccion.editor.emptyField')}
                  </Text>
                </Box>
              ))}
            </Stack>
          </Paper>
        )}
      </Box>
    </Box>
  );
}

export default RedaccionEditorPage;
