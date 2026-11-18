import { Box, Group, Select, Stack, Tabs, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useActiveEditorialScope } from '@/app/context/useActiveEditorialScope';
import {
  AnnotationsPanel,
  type AnnotationsMode,
} from '@/features/annotations/components/AnnotationsPanel';

/** Global F14 inbox (`recipient=me`), sent notes (`author=me`), and all visible annotations. */
export function AnnotationsInboxPage() {
  const { t } = useTranslation();
  const { brands, effectiveBrandId, selectBrand } = useActiveEditorialScope();
  const [mode, setMode] = useState<AnnotationsMode>('inbox');

  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-end" wrap="wrap">
        <Box>
          <Title order={2}>{t('annotations.inboxTitle')}</Title>
          <Text size="sm" c="dimmed">
            {t('annotations.inboxSubtitle')}
          </Text>
        </Box>

        <Select
          aria-label={t('context.brand')}
          placeholder={t('context.brand')}
          size="xs"
          w={180}
          value={effectiveBrandId ? String(effectiveBrandId) : null}
          onChange={(val) => {
            if (val) selectBrand(Number(val));
          }}
          data={brands.map((b) => ({ value: String(b.id), label: b.name }))}
        />
      </Group>

      <Tabs
        value={mode}
        onChange={(val) =>
          setMode(val === 'sent' || val === 'all' ? val : 'inbox')
        }
        keepMounted={false}
      >
        <Tabs.List mb="md">
          <Tabs.Tab value="inbox">{t('annotations.tabs.inbox')}</Tabs.Tab>
          <Tabs.Tab value="sent">{t('annotations.tabs.sent')}</Tabs.Tab>
          <Tabs.Tab value="all">{t('annotations.tabs.all')}</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value={mode}>
          <AnnotationsPanel key={mode} brandId={effectiveBrandId} mode={mode} />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
