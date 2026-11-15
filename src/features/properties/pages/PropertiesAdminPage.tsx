import { Box, Group, Select, Stack, Tabs, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { useActiveEditorialScope } from '@/app/context/useActiveEditorialScope';
import { AccessProfilesPanel } from '@/features/access/components/AccessProfilesPanel';
import { AuthorizationsPanel } from '@/features/access/components/AuthorizationsPanel';
import { BrandAdminsPanel } from '@/features/access/components/BrandAdminsPanel';
import { EffectivePermissionsInspector } from '@/features/access/components/EffectivePermissionsInspector';
import { CustomPropertiesPanel } from '@/features/properties/components/CustomPropertiesPanel';

type PropertiesAdminTab =
  | 'properties'
  | 'profiles'
  | 'authorizations'
  | 'brand-admins'
  | 'effective-permissions';

interface PropertiesAdminPageProps {
  defaultTab?: PropertiesAdminTab;
}

/** Administrative hub for Custom Properties (F07) and Permissions Matrix (F09). */
export function PropertiesAdminPage({ defaultTab = 'properties' }: PropertiesAdminPageProps) {
  const { t } = useTranslation();
  const { brands, issues, effectiveBrandId, effectiveIssueId, selectBrand } =
    useActiveEditorialScope();

  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-end" wrap="wrap">
        <Box>
          <Title order={2}>{t('properties.title')}</Title>
          <Text size="sm" c="dimmed">
            {t('properties.subtitle')}
          </Text>
        </Box>

        {brands.length > 0 ? (
          <Select
            aria-label={t('context.brand')}
            placeholder={t('context.brand')}
            size="xs"
            w={200}
            value={effectiveBrandId ? String(effectiveBrandId) : null}
            onChange={(value) => {
              if (value) {
                selectBrand(Number(value));
              }
            }}
            data={brands.map((brand) => ({ value: String(brand.id), label: brand.name }))}
          />
        ) : null}
      </Group>

      <Tabs defaultValue={defaultTab} keepMounted={false}>
        <Tabs.List mb="md">
          <Tabs.Tab value="properties">{t('properties.propertiesTab')}</Tabs.Tab>
          <Tabs.Tab value="profiles">{t('properties.profilesTab')}</Tabs.Tab>
          <Tabs.Tab value="authorizations">{t('accessMatrix.authorizationsTab')}</Tabs.Tab>
          <Tabs.Tab value="brand-admins">{t('accessMatrix.brandAdminsTab')}</Tabs.Tab>
          <Tabs.Tab value="effective-permissions">{t('accessMatrix.inspectorTab')}</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="properties">
          <CustomPropertiesPanel activeBrandId={effectiveBrandId} brands={brands} />
        </Tabs.Panel>

        <Tabs.Panel value="profiles">
          <AccessProfilesPanel />
        </Tabs.Panel>

        <Tabs.Panel value="authorizations">
          <AuthorizationsPanel
            brandId={effectiveBrandId}
            activeIssueId={effectiveIssueId}
            issues={issues}
          />
        </Tabs.Panel>

        <Tabs.Panel value="brand-admins">
          <BrandAdminsPanel brandId={effectiveBrandId} />
        </Tabs.Panel>

        <Tabs.Panel value="effective-permissions">
          <EffectivePermissionsInspector
            brandId={effectiveBrandId}
            activeIssueId={effectiveIssueId}
            issues={issues}
          />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
