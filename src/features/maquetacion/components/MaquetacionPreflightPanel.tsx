import { Alert, Badge, Card, Group, Stack, Text } from '@mantine/core';
import { IconAlertTriangle, IconCheck } from '@tabler/icons-react';
import type { FitOverflowSummary } from '@/features/maquetacion/hooks/useMaquetacionPreviewsAndFit';
import type { DocumentProblem } from '@/shared/api/generated';

export interface MaquetacionPreflightPanelProps {
  problems: DocumentProblem[];
  overflows: FitOverflowSummary[];
  onSelectPlacement?: (placementId: number) => void;
}

const PROBLEM_LABELS: Record<DocumentProblem['code'], string> = {
  placement_outside_page: 'Caja fuera de página',
  asset_outside_issue: 'Activo de otro ejemplar',
  off_grid: 'Fuera de retícula',
};

/**
 * Panel Comprobación (§4.7):
 * Shows `problems` from `GET .../layout/document` plus fit overflows (§4.5).
 * Informative only — never blocks editing or sending.
 */
export function MaquetacionPreflightPanel({
  problems,
  overflows,
  onSelectPlacement,
}: MaquetacionPreflightPanelProps) {
  const totalCount = problems.length + overflows.length;

  return (
    <Stack gap="xs" data-testid="mq-preflight-panel">
      <Group justify="space-between" align="center">
        <Text fw={600} size="sm">
          Comprobación preliminar
        </Text>
        <Badge size="xs" color={totalCount > 0 ? 'alerta' : 'globo'} variant="light">
          {totalCount} {totalCount === 1 ? 'aviso' : 'avisos'}
        </Badge>
      </Group>

      <Text size="xs" c="dimmed">
        Los avisos son informativos y no bloquean el envío a salida.
      </Text>

      {totalCount === 0 ? (
        <Alert
          color="globo"
          variant="light"
          icon={<IconCheck size={16} />}
          data-testid="mq-preflight-clean"
        >
          <Text size="xs">Sin problemas detectados en la página.</Text>
        </Alert>
      ) : (
        <>
          {problems.map((problem, idx) => (
            <Card
              key={`${problem.code}-${problem.ref}-${idx}`}
              withBorder
              padding="xs"
              radius="sm"
              data-testid={`mq-problem-${problem.code}`}
            >
              <Group gap={6} wrap="nowrap" align="flex-start">
                <IconAlertTriangle size={14} color="var(--mp-danger)" style={{ flexShrink: 0, marginTop: 2 }} />
                <Stack gap={2} style={{ minWidth: 0 }}>
                  <Group gap={4}>
                    <Badge size="xs" color="alerta" variant="light">
                      {PROBLEM_LABELS[problem.code] ?? problem.code}
                    </Badge>
                    <Text size="xs" c="dimmed">
                      {problem.ref}
                    </Text>
                  </Group>
                  <Text size="xs">{problem.message}</Text>
                </Stack>
              </Group>
            </Card>
          ))}

          {overflows.map((ov) => (
            <Card
              key={`ov-${ov.assetId}-${ov.field ?? 'all'}-${ov.lastPlacementId}`}
              withBorder
              padding="xs"
              radius="sm"
              style={{ cursor: onSelectPlacement ? 'pointer' : 'default' }}
              onClick={() => onSelectPlacement?.(ov.lastPlacementId)}
              data-testid={`mq-preflight-overflow-${ov.lastPlacementId}`}
            >
              <Group gap={6} wrap="nowrap" align="flex-start">
                <IconAlertTriangle size={14} color="var(--mp-danger)" style={{ flexShrink: 0, marginTop: 2 }} />
                <Stack gap={2}>
                  <Group gap={4}>
                    <Badge size="xs" color="alerta" variant="filled">
                      Desborde de texto
                    </Badge>
                    <Text size="xs" c="dimmed">
                      Caja #{ov.lastPlacementId}
                    </Text>
                  </Group>
                  <Text size="xs">
                    Artículo #{ov.assetId}
                    {ov.field ? ` (${ov.field})` : ''}:{' '}
                    {ov.deltaLines != null
                      ? `ΔL +${ov.deltaLines} líneas`
                      : `+${ov.overflowChars} caracteres`}
                  </Text>
                </Stack>
              </Group>
            </Card>
          ))}
        </>
      )}
    </Stack>
  );
}
