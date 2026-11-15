import {
  Badge,
  Box,
  Group,
  MultiSelect,
  NumberInput,
  Paper,
  Select,
  Stack,
  Switch,
  Tabs,
  TagsInput,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { IconLock } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CustomPropertyRead } from '@/shared/api/generated';

interface DynamicMetadataPreviewProps {
  properties: Array<CustomPropertyRead>;
}

/** Interactive preview of metadata fields grouped by `ui_group_tab` and ordered by `sort_order`. */
export function DynamicMetadataPreview({ properties }: DynamicMetadataPreviewProps) {
  const { t } = useTranslation();
  const [overrides, setOverrides] = useState<Record<string, unknown>>({});

  const groupedTabs = useMemo(() => {
    const generalName = t('properties.generalTab');
    const sorted = [...properties].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
    const groups = new Map<string, Array<CustomPropertyRead>>();

    for (const prop of sorted) {
      const tabName = prop.ui_group_tab?.trim() || generalName;
      const list = groups.get(tabName) ?? [];
      list.push(prop);
      groups.set(tabName, list);
    }

    const entries = Array.from(groups.entries());
    entries.sort(([a], [b]) => {
      if (a === generalName) return -1;
      if (b === generalName) return 1;
      return a.localeCompare(b);
    });
    return entries;
  }, [properties, t]);

  const setFieldValue = (name: string, value: unknown) => {
    setOverrides((prev) => ({ ...prev, [name]: value }));
  };

  const renderControl = (prop: CustomPropertyRead) => {
    const disabled = !prop.is_editable;
    const required = prop.is_mandatory;
    const options = Array.isArray(prop.value_list) ? prop.value_list.map(String) : [];
    const current = overrides[prop.name];

    switch (prop.data_type) {
      case 'multistring': {
        const val = Array.isArray(current)
          ? (current as Array<string>)
          : prop.default_value
            ? [prop.default_value]
            : [];
        return (
          <TagsInput
            label={prop.display_name}
            required={required}
            disabled={disabled}
            placeholder={t('properties.addItem')}
            value={val}
            onChange={(next) => setFieldValue(prop.name, next)}
          />
        );
      }
      case 'multiline': {
        const val = typeof current === 'string' ? current : (prop.default_value ?? '');
        return (
          <Textarea
            label={prop.display_name}
            required={required}
            disabled={disabled}
            minRows={2}
            value={val}
            onChange={(e) => setFieldValue(prop.name, e.currentTarget.value)}
          />
        );
      }
      case 'boolean': {
        const checked =
          typeof current === 'boolean' ? current : prop.default_value === 'true';
        return (
          <Switch
            label={prop.display_name}
            disabled={disabled}
            checked={checked}
            onChange={(e) => setFieldValue(prop.name, e.currentTarget.checked)}
          />
        );
      }
      case 'int': {
        const val =
          typeof current === 'number' || current === ''
            ? (current as number | '')
            : prop.default_value
              ? Number(prop.default_value)
              : '';
        return (
          <NumberInput
            label={prop.display_name}
            required={required}
            disabled={disabled}
            allowDecimal={false}
            value={val}
            onChange={(next) => setFieldValue(prop.name, next)}
          />
        );
      }
      case 'double': {
        const val =
          typeof current === 'number' || current === ''
            ? (current as number | '')
            : prop.default_value
              ? Number(prop.default_value)
              : '';
        return (
          <NumberInput
            label={prop.display_name}
            required={required}
            disabled={disabled}
            decimalScale={4}
            value={val}
            onChange={(next) => setFieldValue(prop.name, next)}
          />
        );
      }
      case 'date': {
        const val = typeof current === 'string' ? current : (prop.default_value ?? '');
        return (
          <TextInput
            type="date"
            label={prop.display_name}
            required={required}
            disabled={disabled}
            value={val}
            onChange={(e) => setFieldValue(prop.name, e.currentTarget.value)}
          />
        );
      }
      case 'datetime': {
        const val = typeof current === 'string' ? current : (prop.default_value ?? '');
        return (
          <TextInput
            type="datetime-local"
            label={prop.display_name}
            required={required}
            disabled={disabled}
            value={val}
            onChange={(e) => setFieldValue(prop.name, e.currentTarget.value)}
          />
        );
      }
      case 'list': {
        const val = typeof current === 'string' ? current : (prop.default_value ?? null);
        return (
          <Select
            label={prop.display_name}
            required={required}
            disabled={disabled}
            clearable={!required}
            data={options}
            value={val}
            onChange={(next) => setFieldValue(prop.name, next ?? '')}
          />
        );
      }
      case 'multilist': {
        const val = Array.isArray(current)
          ? (current as Array<string>)
          : prop.default_value
            ? [prop.default_value]
            : [];
        return (
          <MultiSelect
            label={prop.display_name}
            required={required}
            disabled={disabled}
            data={options}
            value={val}
            onChange={(next) => setFieldValue(prop.name, next)}
          />
        );
      }
      case 'string':
      default: {
        const val = typeof current === 'string' ? current : (prop.default_value ?? '');
        return (
          <TextInput
            label={prop.display_name}
            required={required}
            disabled={disabled}
            value={val}
            onChange={(e) => setFieldValue(prop.name, e.currentTarget.value)}
          />
        );
      }
    }
  };

  return (
    <Paper
      p="md"
      withBorder
      data-testid="dynamic-metadata-preview"
      style={{ borderColor: 'var(--mp-border)' }}
    >
      <Stack gap="sm">
        <Text fw={600} size="sm">
          {t('properties.previewTitle')}
        </Text>

        {groupedTabs.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('properties.previewEmpty')}
          </Text>
        ) : (
          <Tabs defaultValue={groupedTabs[0][0]}>
            <Tabs.List mb="sm">
              {groupedTabs.map(([tabName]) => (
                <Tabs.Tab key={tabName} value={tabName}>
                  {tabName}
                </Tabs.Tab>
              ))}
            </Tabs.List>

            {groupedTabs.map(([tabName, items]) => (
              <Tabs.Panel key={tabName} value={tabName}>
                <Stack gap="sm">
                  {items.map((prop) => (
                    <Box key={prop.id}>
                      {renderControl(prop)}
                      {prop.is_restricted && (
                        <Group gap={4} mt={4}>
                          <Badge
                            size="xs"
                            color="alerta"
                            variant="light"
                            leftSection={<IconLock size={10} />}
                          >
                            {t('properties.isRestricted')}
                          </Badge>
                        </Group>
                      )}
                    </Box>
                  ))}
                </Stack>
              </Tabs.Panel>
            ))}
          </Tabs>
        )}
      </Stack>
    </Paper>
  );
}
