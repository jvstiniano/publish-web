import { Alert, Badge, Button, Card, Group, Loader, Stack, Text } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { listTemplatesOptions } from '@/shared/api/generated/@tanstack/react-query.gen';

export interface MaquetacionTemplatesPanelProps {
  brandId: number | null;
  canEdit: boolean;
  isDraftEmpty: boolean;
  isApplying: boolean;
  appliedTemplateId: number | null;
  onApplyTemplate: (templateId: number) => void;
}

/** Panel Plantillas: lists brand layout templates and applies one to an empty page (§3, MQ2). */
export function MaquetacionTemplatesPanel({
  brandId,
  canEdit,
  isDraftEmpty,
  isApplying,
  appliedTemplateId,
  onApplyTemplate,
}: MaquetacionTemplatesPanelProps) {
  const templatesQuery = useQuery({
    ...listTemplatesOptions({ path: { brand_id: brandId ?? 0 } }),
    enabled: Boolean(brandId),
    retry: false,
  });

  if (!brandId) {
    return (
      <Text size="xs" c="dimmed">
        No se conoce la marca de esta página para cargar plantillas.
      </Text>
    );
  }

  if (templatesQuery.isLoading) {
    return <Loader size="xs" color="conecta" />;
  }

  const templates = Array.isArray(templatesQuery.data)
    ? templatesQuery.data
    : (templatesQuery.data?.items ?? []);

  return (
    <Stack gap="xs" data-testid="mq-templates-panel">
      <Text fw={600} size="sm">
        Plantillas de página
      </Text>

      {!isDraftEmpty && (
        <Alert color="gray" p="xs" data-testid="mq-template-nonempty-hint">
          <Text size="xs">
            Solo se puede aplicar una plantilla cuando el documento está vacío.
          </Text>
        </Alert>
      )}

      {templates.length === 0 ? (
        <Text size="xs" c="dimmed">
          No hay plantillas configuradas para esta marca.
        </Text>
      ) : (
        templates.map((tpl) => {
          const isCurrent = appliedTemplateId === tpl.id;
          return (
            <Card key={tpl.id} withBorder padding="xs" radius="sm">
              <Group justify="space-between" align="center" gap="xs">
                <div>
                  <Text size="xs" fw={600}>
                    {tpl.name}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {tpl.width}×{tpl.height} mm · {tpl.columns_count} col
                  </Text>
                </div>
                {isCurrent ? (
                  <Badge size="xs" color="globo" variant="light">
                    Aplicada
                  </Badge>
                ) : (
                  <Button
                    size="compact-xs"
                    variant="light"
                    disabled={!canEdit || !isDraftEmpty}
                    loading={isApplying}
                    onClick={() => onApplyTemplate(tpl.id)}
                    data-testid={`mq-apply-template-${tpl.id}`}
                  >
                    Aplicar
                  </Button>
                )}
              </Group>
            </Card>
          );
        })
      )}
    </Stack>
  );
}
