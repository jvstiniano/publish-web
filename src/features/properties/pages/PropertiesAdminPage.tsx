import { Box, Stack, Tabs, Text, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { EditorialContext } from '@/app/context/editorialContextStore';
import { AccessProfilesPanel } from '@/features/access/components/AccessProfilesPanel';
import { CustomPropertiesPanel } from '@/features/properties/components/CustomPropertiesPanel';
import { listBrandsOptions } from '@/shared/api/generated/@tanstack/react-query.gen';

interface PropertiesAdminPageProps {
  defaultTab?: 'properties' | 'profiles';
}

/** Administrative hub for Custom Properties (F07) and Access Profiles (A1). */
export function PropertiesAdminPage({ defaultTab = 'properties' }: PropertiesAdminPageProps) {
  const { t } = useTranslation();
  const sharedCtx = useContext(EditorialContext);
  const brandsQuery = useQuery(listBrandsOptions({ query: { limit: 100, offset: 0 } }));
  const brands = brandsQuery.data?.items ?? [];
  const activeBrandId = sharedCtx?.brandId ?? brands[0]?.id ?? null;

  return (
    <Stack gap="md">
      <Box>
        <Title order={2}>{t('properties.title')}</Title>
        <Text size="sm" c="dimmed">
          {t('properties.subtitle')}
        </Text>
      </Box>

      <Tabs defaultValue={defaultTab}>
        <Tabs.List mb="md">
          <Tabs.Tab value="properties">{t('properties.propertiesTab')}</Tabs.Tab>
          <Tabs.Tab value="profiles">{t('properties.profilesTab')}</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="properties">
          <CustomPropertiesPanel activeBrandId={activeBrandId} brands={brands} />
        </Tabs.Panel>

        <Tabs.Panel value="profiles">
          <AccessProfilesPanel />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
