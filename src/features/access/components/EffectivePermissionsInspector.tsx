import {
  Badge,
  Box,
  Group,
  Paper,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
} from '@mantine/core';
import { IconCheck, IconX } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { IssueRead, SectionRead } from '@/shared/api/generated';
import {
  listBrandSectionsOptions,
  listBrandStatesOptions,
  listIssueSectionsOptions,
  listUsersOptions,
  readEffectivePermissionsOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { PERMISSION_CATALOG } from '@/shared/permissions/catalog';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

interface EffectivePermissionsInspectorProps {
  brandId: number | null;
  activeIssueId: number | null;
  issues: Array<IssueRead>;
}

/** Diagnostic inspector for `GET /brands/{brand_id}/effective-permissions`. */
export function EffectivePermissionsInspector({
  brandId,
  activeIssueId,
  issues,
}: EffectivePermissionsInspectorProps) {
  const { t } = useTranslation();
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [selectedStateId, setSelectedStateId] = useState<string | null>(null);

  const usersQuery = useQuery(listUsersOptions({ query: { limit: 100, offset: 0 } }));
  const brandSectionsQuery = useQuery({
    ...listBrandSectionsOptions({ path: { brand_id: brandId ?? 0 } }),
    enabled: Boolean(brandId),
  });
  const issueSectionsQuery = useQuery({
    ...listIssueSectionsOptions({ path: { issue_id: activeIssueId ?? 0 } }),
    enabled: Boolean(activeIssueId),
  });
  const statesQuery = useQuery({
    ...listBrandStatesOptions({ path: { brand_id: brandId ?? 0 } }),
    enabled: Boolean(brandId),
  });

  const effectiveQuery = useQuery({
    ...readEffectivePermissionsOptions({
      path: { brand_id: brandId ?? 0 },
      query: {
        user_id: selectedUserId ? Number(selectedUserId) : undefined,
        issue_id: selectedIssueId ? Number(selectedIssueId) : undefined,
        section_id: selectedSectionId ? Number(selectedSectionId) : undefined,
        state_id: selectedStateId ? Number(selectedStateId) : undefined,
      },
    }),
    enabled: Boolean(brandId),
  });

  const sections = useMemo(() => {
    const map = new Map<number, SectionRead>();
    for (const s of brandSectionsQuery.data ?? []) {
      map.set(s.id, s);
    }
    for (const s of issueSectionsQuery.data ?? []) {
      map.set(s.id, s);
    }
    return Array.from(map.values());
  }, [brandSectionsQuery.data, issueSectionsQuery.data]);

  if (!brandId) {
    return (
      <Text size="sm" c="dimmed">
        {t('accessMatrix.brandRequired')}
      </Text>
    );
  }

  const userOptions = (usersQuery.data?.items ?? []).map((u) => ({
    value: String(u.id),
    label: `${u.full_name} (@${u.username})`,
  }));
  const issueOptions = issues.map((i) => ({ value: String(i.id), label: i.name }));
  const sectionOptions = sections.map((s) => ({ value: String(s.id), label: s.name }));
  const stateOptions = (statesQuery.data ?? []).map((st) => ({
    value: String(st.id),
    label: `${st.name} (${st.asset_type})`,
  }));

  const grantedSet = new Set(effectiveQuery.data?.permissions ?? []);

  return (
    <Stack gap="md">
      <Group gap="xs" wrap="wrap">
        <Select
          aria-label={t('accessMatrix.selectUser')}
          placeholder={t('accessMatrix.selectUser')}
          clearable
          w={230}
          data={userOptions}
          value={selectedUserId}
          onChange={setSelectedUserId}
        />
        <Select
          aria-label={t('workflow.issueScope')}
          placeholder={t('accessMatrix.allScope')}
          clearable
          w={180}
          data={issueOptions}
          value={selectedIssueId}
          onChange={setSelectedIssueId}
        />
        <Select
          aria-label={t('workflow.sectionScope')}
          placeholder={t('accessMatrix.allScope')}
          clearable
          w={180}
          data={sectionOptions}
          value={selectedSectionId}
          onChange={setSelectedSectionId}
        />
        <Select
          aria-label={t('workflow.stateScope')}
          placeholder={t('accessMatrix.allScope')}
          clearable
          w={190}
          data={stateOptions}
          value={selectedStateId}
          onChange={setSelectedStateId}
        />
      </Group>

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <Stack gap="sm">
          <Group justify="space-between">
            <Text fw={600} size="sm">
              {t('accessMatrix.effectivePermissionsResult')}
            </Text>
            {effectiveQuery.data ? (
              <Badge variant="outline" color="conecta" className="mp-mono">
                {`user_id=${effectiveQuery.data.user_id}`}
              </Badge>
            ) : null}
          </Group>

          {effectiveQuery.isPending ? (
            <Stack gap="xs">
              <Skeleton height={28} />
              <Skeleton height={28} />
            </Stack>
          ) : effectiveQuery.isError ? (
            <ProblemAlert
              error={effectiveQuery.error}
              onRetry={() => void effectiveQuery.refetch()}
            />
          ) : (
            <SimpleGrid cols={{ base: 1, sm: 2, md: 4 }} spacing="xs">
              {PERMISSION_CATALOG.map((perm) => {
                const isGranted = grantedSet.has(perm);
                return (
                  <Box
                    key={perm}
                    p="xs"
                    data-testid={`effective-perm-${perm}`}
                    data-granted={String(isGranted)}
                    style={{
                      border: '1px solid var(--mp-border)',
                      borderRadius: 'var(--mantine-radius-sm)',
                      background: isGranted
                        ? 'var(--mantine-color-globo-light)'
                        : 'var(--mp-surface-sunken)',
                    }}
                  >
                    <Group justify="space-between" wrap="nowrap" gap="xs">
                      <Text size="xs" fw={500}>
                        {t(`accessProfiles.keys.${perm}`)}
                      </Text>
                      <Badge
                        size="xs"
                        color={isGranted ? 'globo' : 'gray'}
                        variant={isGranted ? 'light' : 'outline'}
                        leftSection={isGranted ? <IconCheck size={10} /> : <IconX size={10} />}
                      >
                        {isGranted ? t('accessMatrix.granted') : t('accessMatrix.denied')}
                      </Badge>
                    </Group>
                  </Box>
                );
              })}
            </SimpleGrid>
          )}
        </Stack>
      </Paper>
    </Stack>
  );
}
