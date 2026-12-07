import { Alert, Badge, Button, Card, Group, Loader, Stack, Text } from '@mantine/core';
import { IconDownload, IconLayersSubtract, IconRefresh } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MAQUETACION_PRINT_POLL_MS } from '@/features/maquetacion/constants';
import type { PrintOutputRead, SeparationInk } from '@/shared/api/generated';
import { listPrintOutputsOptions } from '@/shared/api/generated/@tanstack/react-query.gen';
import {
  downloadPrintOutput,
  downloadPrintSeparation,
  retryPrintOutput,
} from '@/shared/api/generated/sdk.gen';
import { normalizeProblem } from '@/shared/api/problem';
import { invalidateQueryById } from '@/shared/api/queryUtils';

const INKS: SeparationInk[] = ['c', 'm', 'y', 'k'];

const INK_COLORS: Record<SeparationInk, string> = {
  c: 'cyan',
  m: 'pink',
  y: 'yellow',
  k: 'dark',
};

const PENDING_STALLED_THRESHOLD_MS = 60_000;
const PENDING_TICK_INTERVAL_MS = 15_000;

function formatQueuedTimeHHMM(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return '';
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export interface MaquetacionOutputPanelProps {
  pageId: number;
  pageNumber: string;
  canRetry: boolean;
  pollIntervalMs?: number;
}

/**
 * Panel Salida (§4.7):
 * - Lists `GET .../print-outputs` newest first.
 * - Polls every 5 s while any attempt is `pending`.
 * - Shows preflight `report`, C/M/Y/K separations viewer, PDF download (`available === true`), and Retry (`edit_geometry`).
 */
export function MaquetacionOutputPanel({
  pageId,
  pageNumber,
  canRetry,
  pollIntervalMs = MAQUETACION_PRINT_POLL_MS,
}: MaquetacionOutputPanelProps) {
  const queryClient = useQueryClient();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [activeSeparation, setActiveSeparation] = useState<{
    outputId: number;
    ink: SeparationInk;
    url: string;
  } | null>(null);
  const [loadingInkKey, setLoadingInkKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const sepUrlRef = useRef<string | null>(null);

  const outputsQuery = useQuery({
    ...listPrintOutputsOptions({ path: { page_id: pageId } }),
    retry: false,
    refetchInterval: (query) => {
      const list = query.state.data ?? [];
      const hasPending = list.some((item) => item.status.toLowerCase() === 'pending');
      return hasPending ? pollIntervalMs : false;
    },
  });

  const hasPendingOutput = (outputsQuery.data ?? []).some(
    (item) => item.status.toLowerCase() === 'pending',
  );

  useEffect(() => {
    if (!hasPendingOutput) return undefined;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, PENDING_TICK_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [hasPendingOutput]);

  useEffect(() => {
    return () => {
      if (sepUrlRef.current) {
        URL.revokeObjectURL(sepUrlRef.current);
      }
    };
  }, []);

  const handleRetry = useCallback(async () => {
    setIsRetrying(true);
    setErrorMsg(null);
    try {
      const res = await retryPrintOutput({
        path: { page_id: pageId },
        throwOnError: false,
      });
      if ('error' in res && res.error !== undefined) {
        const problem = normalizeProblem(res.error, res.response?.status ?? 500);
        setErrorMsg(problem.detail ?? problem.title);
        return;
      }
      await invalidateQueryById(queryClient, 'listPrintOutputs');
    } catch (err) {
      const problem = normalizeProblem(err);
      setErrorMsg(problem.detail ?? problem.title);
    } finally {
      setIsRetrying(false);
    }
  }, [pageId, queryClient]);

  const handleDownloadPdf = useCallback(
    async (output: PrintOutputRead) => {
      setDownloadingId(output.id);
      setErrorMsg(null);
      try {
        const res = await downloadPrintOutput({
          path: { page_id: pageId, output_id: output.id },
          parseAs: 'blob',
          throwOnError: false,
        });
        if ('error' in res && res.error !== undefined) {
          const problem = normalizeProblem(res.error, res.response?.status ?? 500);
          setErrorMsg(problem.detail ?? problem.title);
          return;
        }
        const blob =
          res.data instanceof Blob
            ? res.data
            : new Blob(res.data ? [res.data as unknown as BlobPart] : [], {
                type: 'application/pdf',
              });
        const url = URL.createObjectURL(blob);
        try {
          const a = document.createElement('a');
          a.href = url;
          a.download = `pagina-${pageNumber}-salida-${output.output_number}.pdf`;
          document.body.appendChild(a);
          a.click();
          a.remove();
        } finally {
          URL.revokeObjectURL(url);
        }
      } catch (err) {
        const problem = normalizeProblem(err);
        setErrorMsg(problem.detail ?? problem.title);
      } finally {
        setDownloadingId(null);
      }
    },
    [pageId, pageNumber],
  );

  const handleViewSeparation = useCallback(
    async (outputId: number, ink: SeparationInk) => {
      const key = `${outputId}:${ink}`;
      setLoadingInkKey(key);
      setErrorMsg(null);
      try {
        const res = await downloadPrintSeparation({
          path: { page_id: pageId, output_id: outputId, ink },
          parseAs: 'blob',
          throwOnError: false,
        });
        if ('error' in res && res.error !== undefined) {
          const problem = normalizeProblem(res.error, res.response?.status ?? 500);
          setErrorMsg(problem.detail ?? problem.title);
          return;
        }
        const blob =
          res.data instanceof Blob
            ? res.data
            : new Blob(res.data ? [res.data as unknown as BlobPart] : [], { type: 'image/png' });
        const url = URL.createObjectURL(blob);
        if (sepUrlRef.current) {
          URL.revokeObjectURL(sepUrlRef.current);
        }
        sepUrlRef.current = url;
        setActiveSeparation({ outputId, ink, url });
      } catch (err) {
        const problem = normalizeProblem(err);
        setErrorMsg(problem.detail ?? problem.title);
      } finally {
        setLoadingInkKey(null);
      }
    },
    [pageId],
  );

  const outputs = outputsQuery.data ?? [];

  return (
    <Stack gap="xs" data-testid="mq-output-panel">
      <Group justify="space-between" align="center">
        <Text fw={600} size="sm">
          Salida de imprenta
        </Text>
        {canRetry && (
          <Button
            size="compact-xs"
            variant="light"
            leftSection={<IconRefresh size={12} />}
            loading={isRetrying}
            onClick={() => void handleRetry()}
            data-testid="mq-retry-output-btn"
          >
            Reintentar
          </Button>
        )}
      </Group>

      {errorMsg && (
        <Alert color="alerta" p="xs" data-testid="mq-output-error">
          <Text size="xs">{errorMsg}</Text>
        </Alert>
      )}

      {outputsQuery.isLoading ? (
        <Loader size="xs" color="conecta" />
      ) : outputs.length === 0 ? (
        <Text size="xs" c="dimmed">
          Aún no hay intentos de salida. Usa «Enviar a…» para encolar un estado de salida.
        </Text>
      ) : (
        outputs.map((output) => {
          const normalizedStatus = output.status.toLowerCase();
          const statusColor =
            normalizedStatus === 'ready'
              ? 'globo'
              : normalizedStatus === 'pending'
                ? 'cielo'
                : 'alerta';
          const availableInks = output.separations ?? [];
          const queuedTime =
            normalizedStatus === 'pending' ? formatQueuedTimeHHMM(output.created_at) : '';
          const createdAtMs = Date.parse(output.created_at);
          const isPendingStalled =
            normalizedStatus === 'pending' &&
            Number.isFinite(createdAtMs) &&
            nowMs - createdAtMs >= PENDING_STALLED_THRESHOLD_MS;
          const isWorkerTimeout = output.failure_code === 'worker_timeout';

          return (
            <Card
              key={output.id}
              withBorder
              padding="xs"
              radius="sm"
              data-testid={`mq-output-item-${output.id}`}
            >
              <Stack gap={6}>
                <Group justify="space-between" wrap="nowrap">
                  <Text size="xs" fw={700}>
                    Salida #{output.output_number}
                  </Text>
                  <Group gap={4}>
                    <Badge size="xs" color={statusColor} variant="light">
                      {output.status}
                    </Badge>
                    {output.stale && (
                      <Badge
                        size="xs"
                        color="gray"
                        variant="outline"
                        data-testid={`mq-output-stale-${output.id}`}
                      >
                        Obsoleta
                      </Badge>
                    )}
                  </Group>
                </Group>

                {normalizedStatus === 'pending' && queuedTime && (
                  <Text size="xs" c="dimmed" data-testid={`mq-output-queued-at-${output.id}`}>
                    En cola desde {queuedTime}
                  </Text>
                )}

                {isPendingStalled && (
                  <Alert
                    color="sol"
                    variant="light"
                    p="xs"
                    data-testid={`mq-output-pending-stalled-${output.id}`}
                  >
                    <Text size="xs">
                      Esta salida lleva más de 1 minuto en cola. Verifica que el worker de impresión
                      esté en ejecución.
                    </Text>
                  </Alert>
                )}

                {(output.failure_detail || isWorkerTimeout) && (
                  <Alert
                    color="alerta"
                    variant="light"
                    p="xs"
                    data-testid={`mq-output-failure-${output.id}`}
                  >
                    <Stack gap={2}>
                      {(isWorkerTimeout || output.failure_code) && (
                        <Text size="xs" fw={600}>
                          {isWorkerTimeout
                            ? 'Tiempo de espera agotado (worker_timeout)'
                            : output.failure_code}
                        </Text>
                      )}
                      {output.failure_detail && <Text size="xs">{output.failure_detail}</Text>}
                    </Stack>
                  </Alert>
                )}

                {output.report && (
                  <Text
                    size="xs"
                    ff="monospace"
                    c="dimmed"
                    lineClamp={4}
                    data-testid={`mq-output-report-${output.id}`}
                  >
                    Preflight: {JSON.stringify(output.report)}
                  </Text>
                )}

                {/* Separations C, M, Y, K (§4.7) */}
                {availableInks.length > 0 && (
                  <Stack gap={4}>
                    <Group gap={4} align="center">
                      <IconLayersSubtract size={12} aria-hidden="true" />
                      <Text size="xs" fw={600}>
                        Separaciones:
                      </Text>
                      {INKS.filter((ink) => availableInks.includes(ink)).map((ink) => (
                        <Button
                          key={ink}
                          size="compact-xs"
                          variant={
                            activeSeparation?.outputId === output.id &&
                            activeSeparation.ink === ink
                              ? 'filled'
                              : 'light'
                          }
                          color={INK_COLORS[ink]}
                          loading={loadingInkKey === `${output.id}:${ink}`}
                          onClick={() => void handleViewSeparation(output.id, ink)}
                          data-testid={`mq-sep-${output.id}-${ink}`}
                        >
                          {ink.toUpperCase()}
                        </Button>
                      ))}
                    </Group>

                    {activeSeparation?.outputId === output.id && (
                      <img
                        src={activeSeparation.url}
                        alt={`Separación ${activeSeparation.ink.toUpperCase()} de salida #${output.output_number}`}
                        data-testid={`mq-sep-preview-${output.id}`}
                        style={{
                          width: '100%',
                          maxHeight: 220,
                          objectFit: 'contain',
                          border: '1px solid var(--mantine-color-default-border)',
                          borderRadius: 4,
                        }}
                      />
                    )}
                  </Stack>
                )}

                <Group gap={4}>
                  <Button
                    size="compact-xs"
                    variant="filled"
                    color="conecta"
                    leftSection={<IconDownload size={12} />}
                    disabled={!output.available}
                    loading={downloadingId === output.id}
                    onClick={() => void handleDownloadPdf(output)}
                    data-testid={`mq-download-pdf-${output.id}`}
                  >
                    Descargar PDF
                  </Button>
                  {normalizedStatus === 'failed' && canRetry && (
                    <Button
                      size="compact-xs"
                      variant="light"
                      leftSection={<IconRefresh size={12} />}
                      loading={isRetrying}
                      onClick={() => void handleRetry()}
                      data-testid={`mq-retry-output-item-${output.id}`}
                    >
                      Reintentar
                    </Button>
                  )}
                </Group>
              </Stack>
            </Card>
          );
        })
      )}
    </Stack>
  );
}
