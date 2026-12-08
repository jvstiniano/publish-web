import { Alert, Badge, Card, Group, Stack, Text, UnstyledButton } from '@mantine/core';
import { IconAlertTriangle, IconCheck } from '@tabler/icons-react';
import type { FitOverflowSummary } from '@/features/maquetacion/hooks/useMaquetacionPreviewsAndFit';
import type { CanvasFrame, DocumentProblem } from '@/shared/api/generated';

export interface MaquetacionPreflightPanelProps {
  problems: DocumentProblem[];
  overflows: FitOverflowSummary[];
  plannedImageFrames?: CanvasFrame[];
  onSelectPlacement?: (placementId: number) => void;
  onSelectFrame?: (frameId: string) => void;
}

const PROBLEM_LABELS: Record<DocumentProblem['code'], string> = {
  placement_outside_page: 'Caja fuera de página',
  asset_outside_issue: 'Activo de otro ejemplar',
  off_grid: 'Fuera de retícula',
};

/**
 * Panel Comprobación (§4.7):
 * Shows `problems` from `GET .../layout/document`, fit overflows (§4.5), and planned image boxes (§4.4).
 * Informative only — never blocks editing or sending.
 */
export function MaquetacionPreflightPanel({
  problems,
  overflows,
  plannedImageFrames = [],
  onSelectPlacement,
  onSelectFrame,
}: MaquetacionPreflightPanelProps) {
  const totalCount = problems.length + overflows.length + plannedImageFrames.length;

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
          {plannedImageFrames.map((frame) => (
            <UnstyledButton
              key={`planned-img-${frame.id}`}
              type="button"
              onClick={() => onSelectFrame?.(frame.id)}
              data-testid={`mq-preflight-planned-image-${frame.id}`}
              style={{ width: '100%', textAlign: 'left' }}
            >
              <Card withBorder padding="xs" radius="sm">
                <Group gap={6} wrap="nowrap" align="flex-start">
                  <IconAlertTriangle
                    size={14}
                    color="var(--mp-warning, #e67700)"
                    style={{ flexShrink: 0, marginTop: 2 }}
                  />
                  <Stack gap={2} style={{ minWidth: 0 }}>
                    <Group gap={4}>
                      <Badge size="xs" color="sol" variant="light">
                        Foto pendiente
                      </Badge>
                      <Text size="xs" c="dimmed">
                        {frame.id}
                      </Text>
                    </Group>
                    <Text size="xs">
                      Foto pendiente sin asignar ({Math.round(frame.width)}×{Math.round(frame.height)} mm)
                    </Text>
                  </Stack>
                </Group>
              </Card>
            </UnstyledButton>
          ))}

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
