import {
  Badge,
  Box,
  Button,
  Group,
  Paper,
  Skeleton,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { IconFilter, IconX } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AuditLogRead } from '@/shared/api/generated';
import { listAuditLogsOptions } from '@/shared/api/generated/@tanstack/react-query.gen';
import { PaginationFooter } from '@/shared/ui/PaginationFooter';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

const PAGE_LIMIT = 50;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

interface AuditFilterDraft {
  assetId: string;
  userId: string;
  from: string;
  to: string;
}

interface AuditFilterQuery {
  asset_id?: number;
  user_id?: number;
  from?: string;
  to?: string;
}

const EMPTY_DRAFT: AuditFilterDraft = {
  assetId: '',
  userId: '',
  from: '',
  to: '',
};

function parseOptionalInt(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function toBoundaryIso(value: string, boundary: 'start' | 'end'): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  if (DATE_ONLY_PATTERN.test(trimmed)) {
    return boundary === 'start' ? `${trimmed}T00:00:00Z` : `${trimmed}T23:59:59Z`;
  }
  return trimmed;
}

function formatAuditContext(entry: AuditLogRead): string {
  const parts: string[] = [];
  if (entry.brand_id !== null) {
    parts.push(`B:${entry.brand_id}`);
  }
  if (entry.issue_id !== null) {
    parts.push(`I:${entry.issue_id}`);
  }
  if (entry.section_id !== null) {
    parts.push(`S:${entry.section_id}`);
  }
  if (entry.major_version !== null || entry.minor_version !== null) {
    parts.push(`v${entry.major_version ?? 0}.${entry.minor_version ?? 0}`);
  }
  const detailKeys = Object.keys(entry.details ?? {});
  if (detailKeys.length > 0) {
    parts.push(JSON.stringify(entry.details));
  }
  return parts.length > 0 ? parts.join(' · ') : '—';
}

export function AuditLogsPage() {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<AuditFilterDraft>(EMPTY_DRAFT);
  const [applied, setApplied] = useState<AuditFilterQuery>({});
  const [offset, setOffset] = useState(0);

  const logsQuery = useQuery(
    listAuditLogsOptions({
      query: {
        ...applied,
        limit: PAGE_LIMIT,
        offset,
      },
    }),
  );

  const handleApplyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setOffset(0);
    setApplied({
      asset_id: parseOptionalInt(draft.assetId),
      user_id: parseOptionalInt(draft.userId),
      from: toBoundaryIso(draft.from, 'start'),
      to: toBoundaryIso(draft.to, 'end'),
    });
  };

  const handleClearFilters = () => {
    setDraft(EMPTY_DRAFT);
    setApplied({});
    setOffset(0);
  };

  const updateDraftField = (key: keyof AuditFilterDraft, value: string) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <Stack gap="md">
      <Box>
        <Title order={2}>{t('audit.title')}</Title>
        <Text size="sm" c="dimmed">
          {t('audit.subtitle')}
        </Text>
      </Box>

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        <form onSubmit={handleApplyFilters}>
          <Group align="flex-end" gap="sm" wrap="wrap">
            <TextInput
              label={t('audit.assetId')}
              inputMode="numeric"
              w={140}
              value={draft.assetId}
              onChange={(event) => updateDraftField('assetId', event.currentTarget.value)}
            />
            <TextInput
              label={t('audit.userId')}
              inputMode="numeric"
              w={140}
              value={draft.userId}
              onChange={(event) => updateDraftField('userId', event.currentTarget.value)}
            />
            <TextInput
              type="date"
              label={t('audit.fromDate')}
              w={165}
              value={draft.from}
              onChange={(event) => updateDraftField('from', event.currentTarget.value)}
            />
            <TextInput
              type="date"
              label={t('audit.toDate')}
              w={165}
              value={draft.to}
              onChange={(event) => updateDraftField('to', event.currentTarget.value)}
            />
            <Button type="submit" leftSection={<IconFilter size={15} />}>
              {t('audit.filter')}
            </Button>
            <Button
              type="button"
              variant="default"
              leftSection={<IconX size={15} />}
              onClick={handleClearFilters}
            >
              {t('audit.clearFilters')}
            </Button>
          </Group>
        </form>
      </Paper>

      <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
        {logsQuery.isPending ? (
          <Stack gap="xs">
            <Skeleton height={32} />
            <Skeleton height={32} />
            <Skeleton height={32} />
          </Stack>
        ) : logsQuery.isError ? (
          <ProblemAlert error={logsQuery.error} onRetry={() => void logsQuery.refetch()} />
        ) : logsQuery.data.items.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('common.empty')}
          </Text>
        ) : (
          <>
            <Table highlightOnHover verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('audit.timestamp')}</Table.Th>
                  <Table.Th>{t('audit.actor')}</Table.Th>
                  <Table.Th>{t('audit.action')}</Table.Th>
                  <Table.Th>{t('audit.asset')}</Table.Th>
                  <Table.Th>{t('audit.context')}</Table.Th>
                  <Table.Th>{t('audit.ip')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {logsQuery.data.items.map((entry) => (
                  <Table.Tr key={entry.id}>
                    <Table.Td className="mp-mono" style={{ whiteSpace: 'nowrap' }}>
                      {entry.created_at}
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" span fw={500}>
                        {entry.username}
                      </Text>
                      {entry.user_id !== null && (
                        <Text size="xs" span c="dimmed" className="mp-mono" ml={6}>
                          #{entry.user_id}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Badge variant="light" color="cielo" className="mp-mono" size="sm">
                        {entry.service_action}
                      </Badge>
                    </Table.Td>
                    <Table.Td className="mp-mono">
                      {entry.asset_id !== null
                        ? `${entry.asset_type ?? 'asset'} #${entry.asset_id}`
                        : '—'}
                    </Table.Td>
                    <Table.Td>
                      <Text size="xs" c="dimmed" className="mp-mono">
                        {formatAuditContext(entry)}
                      </Text>
                    </Table.Td>
                    <Table.Td className="mp-mono">{entry.client_ip ?? '—'}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>

            <PaginationFooter
              total={logsQuery.data.total}
              limit={logsQuery.data.limit}
              offset={logsQuery.data.offset}
              onChangeOffset={setOffset}
            />
          </>
        )}
      </Paper>
    </Stack>
  );
}
