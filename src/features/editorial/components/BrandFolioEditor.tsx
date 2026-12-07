import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Group,
  NumberInput,
  Paper,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
} from '@mantine/core';
import { IconArrowDown, IconArrowUp, IconTrash } from '@tabler/icons-react';
import type { ColorRead, FolioConfig, FolioSlots } from '@/shared/api/generated';
import { cmykToCssRgb } from '@/shared/utils/cmyk';
import {
  type FolioPreviewSlotItem,
  type FolioToken,
  formatFolioPreview,
} from '@/shared/utils/folio';
import { PARAGRAPH_STYLE_ROLES } from '@/shared/utils/typographyRoles';

const TOKEN_CATALOG: ReadonlyArray<{ type: FolioToken['type']; label: string }> = [
  { type: 'section_color_band', label: 'Banda color' },
  { type: 'section_name', label: 'Sección' },
  { type: 'brand_name', label: 'Marca' },
  { type: 'issue_name', label: 'Edición' },
  { type: 'date', label: 'Fecha' },
  { type: 'page_number', label: 'N.º pág.' },
  { type: 'static_text', label: 'Texto fijo' },
];

const SLOT_LABELS: ReadonlyArray<{ key: keyof FolioSlots; label: string }> = [
  { key: 'left', label: 'Izquierda' },
  { key: 'center', label: 'Centro' },
  { key: 'right', label: 'Derecha' },
];

function createDefaultFolioConfig(): FolioConfig {
  return {
    enabled: true,
    height_mm: 14,
    paragraph_style_role: 'folio',
    rule_below: { weight_pt: 0.75, color_id: null },
    odd: {
      left: [{ type: 'section_name' }],
      center: [],
      right: [
        { type: 'brand_name' },
        { type: 'date', pattern: "EEEE, d 'de' MMMM 'de' yyyy", locale: 'es' },
        { type: 'page_number' },
      ],
    },
    even: 'mirror',
  };
}

function makeDefaultToken(type: FolioToken['type']): FolioToken {
  switch (type) {
    case 'section_color_band':
      return { type: 'section_color_band', width_mm: 12 };
    case 'static_text':
      return { type: 'static_text', value: 'www.larepublica.pe' };
    case 'date':
      return { type: 'date', pattern: "EEEE, d 'de' MMMM 'de' yyyy", locale: 'es' };
    case 'page_number':
    case 'brand_name':
    case 'section_name':
    case 'issue_name':
      return { type };
  }
}

function getTokenLabel(type: FolioToken['type']): string {
  return TOKEN_CATALOG.find((item) => item.type === type)?.label ?? type;
}

function renderSlotPreviewItems(items: FolioPreviewSlotItem[]) {
  return (
    <Group gap={4} wrap="nowrap" align="center" style={{ minWidth: 0 }}>
      {items.map((item, idx) =>
        item.kind === 'section_band' ? (
          <Box
            key={`band-${idx}`}
            style={{
              width: Math.max(4, Math.min(20, item.widthMm)),
              height: 10,
              backgroundColor: item.color,
              flexShrink: 0,
            }}
          />
        ) : (
          <Text key={`txt-${idx}`} size="xs" truncate="end">
            {item.text}
          </Text>
        ),
      )}
    </Group>
  );
}

interface SlotEditorProps {
  parityKey: 'odd' | 'even';
  slotKey: keyof FolioSlots;
  label: string;
  tokens: FolioToken[];
  disabled?: boolean;
  onChange: (nextTokens: FolioToken[]) => void;
}

function SlotEditor({
  parityKey,
  slotKey,
  label,
  tokens,
  disabled,
  onChange,
}: SlotEditorProps) {
  const moveToken = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= tokens.length) return;
    const copy = [...tokens];
    const [removed] = copy.splice(index, 1);
    copy.splice(target, 0, removed);
    onChange(copy);
  };

  return (
    <Paper
      p="xs"
      withBorder
      style={{ borderColor: 'var(--mp-border)' }}
      data-testid={`folio-slot-${parityKey}-${slotKey}`}
    >
      <Stack gap={6}>
        <Group justify="space-between" align="center">
          <Text size="xs" fw={600}>
            {label}
          </Text>
          <Text size="xs" c="dimmed">
            {tokens.length} {tokens.length === 1 ? 'elemento' : 'elementos'}
          </Text>
        </Group>

        {tokens.length > 0 && (
          <Stack gap={4}>
            {tokens.map((token, idx) => (
              <Paper
                key={`${token.type}-${idx}`}
                p={6}
                withBorder
                style={{ backgroundColor: 'var(--mp-surface)', borderColor: 'var(--mp-border)' }}
              >
                <Stack gap={4}>
                  <Group justify="space-between" wrap="nowrap" gap={4}>
                    <Badge size="xs" variant="light">
                      {getTokenLabel(token.type)}
                    </Badge>
                    <Group gap={2} wrap="nowrap">
                      <ActionIcon
                        size="xs"
                        variant="subtle"
                        disabled={disabled || idx === 0}
                        aria-label="Subir elemento"
                        onClick={() => moveToken(idx, -1)}
                      >
                        <IconArrowUp size={12} />
                      </ActionIcon>
                      <ActionIcon
                        size="xs"
                        variant="subtle"
                        disabled={disabled || idx === tokens.length - 1}
                        aria-label="Bajar elemento"
                        onClick={() => moveToken(idx, 1)}
                      >
                        <IconArrowDown size={12} />
                      </ActionIcon>
                      <ActionIcon
                        size="xs"
                        variant="subtle"
                        color="alerta"
                        disabled={disabled}
                        aria-label="Quitar elemento"
                        onClick={() => onChange(tokens.filter((_, i) => i !== idx))}
                      >
                        <IconTrash size={12} />
                      </ActionIcon>
                    </Group>
                  </Group>

                  {token.type === 'static_text' && (
                    <TextInput
                      size="xs"
                      placeholder="Texto fijo (ej. www.larepublica.pe)"
                      disabled={disabled}
                      value={token.value}
                      data-testid="folio-token-static-input"
                      onChange={(e) => {
                        const next = [...tokens];
                        next[idx] = { type: 'static_text', value: e.currentTarget.value };
                        onChange(next);
                      }}
                    />
                  )}

                  {token.type === 'section_color_band' && (
                    <NumberInput
                      size="xs"
                      label="Ancho de banda (mm)"
                      min={1}
                      max={60}
                      disabled={disabled}
                      value={token.width_mm}
                      onChange={(val) => {
                        if (typeof val === 'number' && val > 0) {
                          const next = [...tokens];
                          next[idx] = { type: 'section_color_band', width_mm: val };
                          onChange(next);
                        }
                      }}
                    />
                  )}

                  {token.type === 'date' && (
                    <Group grow gap="xs">
                      <TextInput
                        size="xs"
                        label="Formato"
                        disabled={disabled}
                        value={token.pattern ?? "EEEE, d 'de' MMMM 'de' yyyy"}
                        onChange={(e) => {
                          const next = [...tokens];
                          next[idx] = {
                            type: 'date',
                            pattern: e.currentTarget.value,
                            locale: token.locale ?? 'es',
                          };
                          onChange(next);
                        }}
                      />
                      <TextInput
                        size="xs"
                        label="Locale"
                        disabled={disabled}
                        value={token.locale ?? 'es'}
                        onChange={(e) => {
                          const next = [...tokens];
                          next[idx] = {
                            type: 'date',
                            pattern: token.pattern ?? "EEEE, d 'de' MMMM 'de' yyyy",
                            locale: e.currentTarget.value,
                          };
                          onChange(next);
                        }}
                      />
                    </Group>
                  )}
                </Stack>
              </Paper>
            ))}
          </Stack>
        )}

        <Group gap={4} wrap="wrap">
          {TOKEN_CATALOG.map((item) => (
            <Button
              key={item.type}
              size="compact-xs"
              variant="light"
              disabled={disabled || tokens.length >= 10}
              data-testid={`folio-add-${item.type}`}
              onClick={() => onChange([...tokens, makeDefaultToken(item.type)])}
            >
              + {item.label}
            </Button>
          ))}
        </Group>
      </Stack>
    </Paper>
  );
}

export interface BrandFolioEditorProps {
  value: FolioConfig | null;
  onChange: (next: FolioConfig | null) => void;
  colors: ColorRead[];
  brandName: string;
  disabled?: boolean;
}

/** Visual editor for per-brand editorial folio configuration (`BrandUpdate.folio_config`). */
export function BrandFolioEditor({
  value,
  onChange,
  colors,
  brandName,
  disabled = false,
}: BrandFolioEditorProps) {
  const colorSelectData = [
    { value: '', label: 'Negro por defecto' },
    ...colors.map((c) => ({
      value: String(c.id),
      label: c.name,
    })),
  ];

  const handleToggleCustom = (checked: boolean) => {
    onChange(checked ? createDefaultFolioConfig() : null);
  };

  if (!value) {
    return (
      <Stack gap="xs">
        <Switch
          label="Configurar folio editorial personalizado"
          description="Cuando está desactivado se usa la plantilla estándar del servidor."
          checked={false}
          disabled={disabled}
          data-testid="brand-folio-enable-custom"
          onChange={(e) => handleToggleCustom(e.currentTarget.checked)}
        />
      </Stack>
    );
  }

  const updateOddSlot = (slotKey: keyof FolioSlots, tokens: FolioToken[]) => {
    onChange({
      ...value,
      odd: {
        ...value.odd,
        [slotKey]: tokens,
      },
    });
  };

  const updateEvenSlot = (slotKey: keyof FolioSlots, tokens: FolioToken[]) => {
    const currentEven: FolioSlots =
      value.even && value.even !== 'mirror' ? value.even : { left: [], center: [], right: [] };
    onChange({
      ...value,
      even: {
        ...currentEven,
        [slotKey]: tokens,
      },
    });
  };

  const oddPreview = formatFolioPreview('11', 11, '2026-11-22', brandName || 'Marca', {
    folioConfig: value,
    sectionName: 'País | Política',
    issueName: 'Edición',
    brandColors: colors,
  });

  const evenPreview = formatFolioPreview('12', 12, '2026-11-22', brandName || 'Marca', {
    folioConfig: value,
    sectionName: 'País | Política',
    issueName: 'Edición',
    brandColors: colors,
  });

  const selectedRuleColor =
    value.rule_below?.color_id != null
      ? colors.find((c) => c.id === value.rule_below?.color_id)
      : undefined;

  return (
    <Stack gap="xs" data-testid="brand-folio-editor">
      <Switch
        label="Configurar folio editorial personalizado"
        checked
        disabled={disabled}
        data-testid="brand-folio-enable-custom"
        onChange={(e) => handleToggleCustom(e.currentTarget.checked)}
      />

      <Switch
        label="Folio habilitado en páginas"
        checked={value.enabled !== false}
        disabled={disabled}
        onChange={(e) => onChange({ ...value, enabled: e.currentTarget.checked })}
      />

      <Group grow gap="xs">
        <NumberInput
          label="Alto de cabecera (mm)"
          size="xs"
          min={1}
          max={80}
          disabled={disabled}
          value={value.height_mm ?? 14}
          onChange={(val) => {
            if (typeof val === 'number' && val > 0) {
              onChange({ ...value, height_mm: val });
            }
          }}
        />
        <Select
          label="Rol tipográfico"
          size="xs"
          disabled={disabled}
          data={[...PARAGRAPH_STYLE_ROLES]}
          value={value.paragraph_style_role ?? 'folio'}
          comboboxProps={{ withinPortal: false }}
          onChange={(val) => {
            if (val) {
              onChange({
                ...value,
                paragraph_style_role: val as FolioConfig['paragraph_style_role'],
              });
            }
          }}
        />
      </Group>

      <Switch
        label="Filete inferior"
        checked={Boolean(value.rule_below)}
        disabled={disabled}
        onChange={(e) =>
          onChange({
            ...value,
            rule_below: e.currentTarget.checked ? { weight_pt: 0.75, color_id: null } : null,
          })
        }
      />

      {value.rule_below && (
        <Group grow gap="xs" align="flex-end">
          <NumberInput
            label="Grosor del filete (pt)"
            size="xs"
            min={0.25}
            max={24}
            step={0.25}
            decimalScale={2}
            disabled={disabled}
            value={value.rule_below.weight_pt}
            onChange={(val) => {
              if (typeof val === 'number' && val > 0 && value.rule_below) {
                onChange({
                  ...value,
                  rule_below: { ...value.rule_below, weight_pt: val },
                });
              }
            }}
          />
          <Select
            label="Color del filete"
            size="xs"
            disabled={disabled}
            data={colorSelectData}
            value={value.rule_below.color_id != null ? String(value.rule_below.color_id) : ''}
            comboboxProps={{ withinPortal: false }}
            data-testid="folio-rule-color-select"
            leftSection={
              selectedRuleColor ? (
                <Box
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 2,
                    backgroundColor: cmykToCssRgb(
                      selectedRuleColor.c,
                      selectedRuleColor.m,
                      selectedRuleColor.y,
                      selectedRuleColor.k,
                    ),
                  }}
                />
              ) : undefined
            }
            onChange={(val) => {
              if (!value.rule_below) return;
              onChange({
                ...value,
                rule_below: {
                  ...value.rule_below,
                  color_id: val ? Number(val) : null,
                },
              });
            }}
          />
        </Group>
      )}

      <Text size="xs" fw={600} mt={4}>
        Páginas impares
      </Text>
      {SLOT_LABELS.map(({ key, label }) => (
        <SlotEditor
          key={`odd-${key}`}
          parityKey="odd"
          slotKey={key}
          label={label}
          tokens={value.odd[key] ?? []}
          disabled={disabled}
          onChange={(nextTokens) => updateOddSlot(key, nextTokens)}
        />
      ))}

      <Text size="xs" fw={600} mt={4}>
        Páginas pares
      </Text>
      <SegmentedControl
        size="xs"
        disabled={disabled}
        value={value.even === 'mirror' || !value.even ? 'mirror' : 'custom'}
        onChange={(mode) => {
          if (mode === 'mirror') {
            onChange({ ...value, even: 'mirror' });
          } else {
            onChange({
              ...value,
              even: {
                left: [...(value.odd.right ?? [])].reverse(),
                center: [...(value.odd.center ?? [])],
                right: [...(value.odd.left ?? [])].reverse(),
              },
            });
          }
        }}
        data={[
          { value: 'mirror', label: 'Espejo de impares' },
          { value: 'custom', label: 'Personalizado' },
        ]}
      />

      {value.even &&
        value.even !== 'mirror' &&
        SLOT_LABELS.map(({ key, label }) => (
          <SlotEditor
            key={`even-${key}`}
            parityKey="even"
            slotKey={key}
            label={label}
            tokens={(value.even !== 'mirror' ? value.even?.[key] : undefined) ?? []}
            disabled={disabled}
            onChange={(nextTokens) => updateEvenSlot(key, nextTokens)}
          />
        ))}

      <Paper
        p="xs"
        withBorder
        style={{ backgroundColor: 'var(--mp-paper)', borderColor: 'var(--mp-border)' }}
        data-testid="brand-folio-live-preview"
      >
        <Stack gap={6}>
          <Text size="xs" c="dimmed">
            Vista previa aproximada (el servidor y el PDF final son la fuente de verdad):
          </Text>
          {[
            { label: 'Impar (11)', preview: oddPreview },
            { label: 'Par (12)', preview: evenPreview },
          ].map(({ label, preview }) => (
            <Box key={label}>
              <Text size="xs" c="dimmed">
                {label}
              </Text>
              <Box
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  paddingBottom: 2,
                  color: 'var(--mp-paper-ink)',
                  borderBottom: preview.ruleBelow
                    ? `${Math.max(1, preview.ruleBelow.weightPt)}px solid ${preview.ruleBelow.colorCss ?? 'var(--mp-paper-ink)'}`
                    : undefined,
                }}
              >
                <Box style={{ flex: 1, minWidth: 0 }}>{renderSlotPreviewItems(preview.left)}</Box>
                <Box style={{ flex: 1, minWidth: 0, display: 'flex', justifyContent: 'center' }}>
                  {renderSlotPreviewItems(preview.center)}
                </Box>
                <Box style={{ flex: 1, minWidth: 0, display: 'flex', justifyContent: 'flex-end' }}>
                  {renderSlotPreviewItems(preview.right)}
                </Box>
              </Box>
            </Box>
          ))}
        </Stack>
      </Paper>
    </Stack>
  );
}
