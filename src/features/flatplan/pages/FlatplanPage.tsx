import { Box, Group, Select, Stack, Tabs, Text, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useContext, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EditorialContext } from '@/app/context/editorialContextStore';
import { FlatplanCanvas } from '@/features/flatplan/components/FlatplanCanvas';
import { LayoutTemplatesPanel } from '@/features/flatplan/components/LayoutTemplatesPanel';
import type { PageRead } from '@/shared/api/generated';
import {
  listBrandsOptions,
  listChannelsOptions,
  listIssuesOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';

interface FlatplanPageProps {
  onOpenWebCanvas?: (page: PageRead, brandId: number | null) => void;
  onOpenInRedaccion?: (assetId: number) => void;
}

/** Flagship visual flatplan and layout templates workspace synchronized with EditorialContext. */
export function FlatplanPage({ onOpenWebCanvas, onOpenInRedaccion }: FlatplanPageProps = {}) {
  const { t } = useTranslation();
  const sharedCtx = useContext(EditorialContext);
  const [localBrandId, setLocalBrandId] = useState<number | null>(null);
  const [localChannelId, setLocalChannelId] = useState<number | null>(null);
  const [localIssueId, setLocalIssueId] = useState<number | null>(null);

  const brandsQuery = useQuery(listBrandsOptions({ query: { limit: 100, offset: 0 } }));
  const brands = brandsQuery.data?.items ?? [];
  const effectiveBrandId = sharedCtx?.brandId ?? localBrandId ?? brands[0]?.id ?? null;
  const activeBrand = brands.find((brand) => brand.id === effectiveBrandId) ?? null;

  const channelsQuery = useQuery({
    ...listChannelsOptions({ path: { brand_id: effectiveBrandId ?? 0 } }),
    enabled: Boolean(effectiveBrandId),
  });
  const channels = channelsQuery.data ?? [];
  const effectiveChannelId = sharedCtx?.channelId ?? localChannelId ?? channels[0]?.id ?? null;

  const issuesQuery = useQuery({
    ...listIssuesOptions({
      path: { channel_id: effectiveChannelId ?? 0 },
      query: { limit: 50, offset: 0 },
    }),
    enabled: Boolean(effectiveChannelId),
  });
  const issues = issuesQuery.data?.items ?? [];
  const defaultIssue = issues.find((item) => item.is_current) ?? issues[0];
  const effectiveIssueId = sharedCtx?.issueId ?? localIssueId ?? defaultIssue?.id ?? null;
  const activeIssue = issues.find((item) => item.id === effectiveIssueId) ?? null;

  useEffect(() => {
    const prev = document.title;
    document.title = `${t('nav.flatplan', 'Planillo')} | ${t('app.name', 'MyPublish')}`;
    return () => {
      document.title = prev;
    };
  }, [t]);

  const handleSelectBrand = (brandId: number) => {
    setLocalBrandId(brandId);
    setLocalChannelId(null);
    setLocalIssueId(null);
    sharedCtx?.setBrandId(brandId);
  };

  const handleSelectChannel = (channelId: number) => {
    setLocalChannelId(channelId);
    setLocalIssueId(null);
    sharedCtx?.setChannelId(channelId);
  };

  const handleSelectIssue = (issueId: number) => {
    setLocalIssueId(issueId);
    sharedCtx?.setIssueId(issueId);
  };

  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-end" wrap="wrap">
        <Box>
          <Title order={2}>{t('flatplan.title')}</Title>
          <Text size="sm" c="dimmed">
            {t('flatplan.subtitle')}
          </Text>
        </Box>

        <Group gap="xs" wrap="wrap">
          <Select
            aria-label={t('context.brand')}
            placeholder={t('context.brand')}
            size="xs"
            w={180}
            value={effectiveBrandId ? String(effectiveBrandId) : null}
            onChange={(value) => {
              if (value) {
                handleSelectBrand(Number(value));
              }
            }}
            data={brands.map((brand) => ({ value: String(brand.id), label: brand.name }))}
          />
          <Select
            aria-label={t('context.channel')}
            placeholder={t('context.channel')}
            size="xs"
            w={180}
            disabled={!effectiveBrandId}
            value={effectiveChannelId ? String(effectiveChannelId) : null}
            onChange={(value) => {
              if (value) {
                handleSelectChannel(Number(value));
              }
            }}
            data={channels.map((channel) => ({
              value: String(channel.id),
              label: channel.name,
            }))}
          />
          <Select
            aria-label={t('context.issue')}
            placeholder={t('context.issue')}
            size="xs"
            w={200}
            disabled={!effectiveChannelId}
            value={effectiveIssueId ? String(effectiveIssueId) : null}
            onChange={(value) => {
              if (value) {
                handleSelectIssue(Number(value));
              }
            }}
            data={issues.map((item) => ({ value: String(item.id), label: item.name }))}
          />
        </Group>
      </Group>

      <Tabs defaultValue="flatplan">
        <Tabs.List mb="md">
          <Tabs.Tab value="flatplan">{t('flatplan.flatplanTab')}</Tabs.Tab>
          <Tabs.Tab value="templates">{t('flatplan.templatesTab')}</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="flatplan">
          <FlatplanCanvas
            brandId={effectiveBrandId}
            brand={activeBrand}
            issue={activeIssue}
            onOpenWebCanvas={onOpenWebCanvas}
            onOpenInRedaccion={onOpenInRedaccion}
          />
        </Tabs.Panel>

        <Tabs.Panel value="templates">
          <LayoutTemplatesPanel brandId={effectiveBrandId} brand={activeBrand} />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
