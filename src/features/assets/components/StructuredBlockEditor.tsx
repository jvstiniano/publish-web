import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Grid,
  Group,
  NumberInput,
  Paper,
  Select,
  Stack,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { IconArrowDown, IconArrowUp, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getAuthorTrackChangesColor } from '@/shared/ui/theme/color';

export type TrackedChangeBlock =
  | 'kicker'
  | 'headline'
  | 'standfirst'
  | 'body'
  | 'highlights'
  | 'byline'
  | 'captions';

export interface TrackedChangeMark {
  id?: string;
  kind: 'insert' | 'delete';
  block: TrackedChangeBlock;
  paragraph?: number | null;
  offset: number;
  text: string;
  user_id?: number;
  created_at?: string;
}

const ARTICLE_LIST_BLOCKS: ReadonlySet<TrackedChangeBlock> = new Set([
  'body',
  'highlights',
  'captions',
]);

function asTrackedChanges(val: unknown): Array<TrackedChangeMark> {
  if (!Array.isArray(val)) return [];
  return val.filter(
    (item): item is TrackedChangeMark =>
      typeof item === 'object' &&
      item !== null &&
      ((item as TrackedChangeMark).kind === 'insert' ||
        (item as TrackedChangeMark).kind === 'delete') &&
      typeof (item as TrackedChangeMark).block === 'string' &&
      typeof (item as TrackedChangeMark).text === 'string',
  );
}

interface StructuredBlockEditorProps {
  assetType: string;
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  readOnly?: boolean;
}

interface StringListEditorProps {
  label: string;
  items: Array<string>;
  addLabel: string;
  multiline?: boolean;
  editorial?: boolean;
  readOnly?: boolean;
  onChange: (next: Array<string>) => void;
}

function StringListBlockEditor({
  label,
  items,
  addLabel,
  multiline = false,
  editorial = false,
  readOnly = false,
  onChange,
}: StringListEditorProps) {
  const { t } = useTranslation();

  const updateItem = (idx: number, nextValue: string) => {
    const copy = [...items];
    copy[idx] = nextValue;
    onChange(copy);
  };

  const removeItem = (idx: number) => {
    onChange(items.filter((_, i) => i !== idx));
  };

  const moveItem = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= items.length) {
      return;
    }
    const copy = [...items];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    onChange(copy);
  };

  const inputStyle = editorial
    ? {
        input: {
          fontFamily: 'Newsreader, Georgia, serif',
          fontSize: '17px',
          lineHeight: 1.65,
        },
      }
    : undefined;

  return (
    <Stack gap="xs">
      <Group justify="space-between">
        <Text size="xs" fw={600}>
          {label}
        </Text>
        <Button
          size="xs"
          variant="light"
          leftSection={<IconPlus size={14} />}
          disabled={readOnly}
          onClick={() => onChange([...items, ''])}
        >
          {addLabel}
        </Button>
      </Group>

      {items.map((item, idx) => (
        <Group key={`${label}-${idx}`} align="flex-start" gap="xs" wrap="nowrap">
          <Box style={{ flex: 1 }}>
            {multiline ? (
              <Textarea
                aria-label={`${label} ${idx + 1}`}
                rows={3}
                readOnly={readOnly}
                styles={inputStyle}
                value={item}
                onChange={(e) => updateItem(idx, e.currentTarget.value)}
              />
            ) : (
              <TextInput
                aria-label={`${label} ${idx + 1}`}
                readOnly={readOnly}
                value={item}
                onChange={(e) => updateItem(idx, e.currentTarget.value)}
              />
            )}
          </Box>
          {!readOnly ? (
            <Group gap={2} wrap="nowrap">
              <Tooltip label={t('assets.blocks.moveUp')}>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="sm"
                  aria-label={`${t('assets.blocks.moveUp')} ${idx + 1}`}
                  disabled={idx === 0}
                  onClick={() => moveItem(idx, -1)}
                >
                  <IconArrowUp size={14} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label={t('assets.blocks.moveDown')}>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="sm"
                  aria-label={`${t('assets.blocks.moveDown')} ${idx + 1}`}
                  disabled={idx === items.length - 1}
                  onClick={() => moveItem(idx, 1)}
                >
                  <IconArrowDown size={14} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label={t('assets.blocks.removeItem')}>
                <ActionIcon
                  variant="subtle"
                  color="alerta"
                  size="sm"
                  aria-label={`${t('assets.blocks.removeItem')} ${idx + 1}`}
                  onClick={() => removeItem(idx)}
                >
                  <IconTrash size={14} />
                </ActionIcon>
              </Tooltip>
            </Group>
          ) : null}
        </Group>
      ))}
    </Stack>
  );
}

function asString(val: unknown): string {
  return typeof val === 'string' ? val : '';
}

function asStringArray(val: unknown): Array<string> {
  return Array.isArray(val) ? val.map((item) => (typeof item === 'string' ? item : String(item))) : [];
}

/** Structured block editor tailored per `asset_type` (F08 §5). */
export function StructuredBlockEditor({
  assetType,
  value,
  onChange,
  readOnly = false,
}: StructuredBlockEditorProps) {
  const { t } = useTranslation();
  const [markKind, setMarkKind] = useState<'insert' | 'delete'>('insert');
  const [markBlock, setMarkBlock] = useState<TrackedChangeBlock>('body');
  const [markParagraph, setMarkParagraph] = useState<number>(0);
  const [markOffset, setMarkOffset] = useState<number>(0);
  const [markText, setMarkText] = useState('');

  const localStats = useMemo(() => {
    const pieces: Array<string> = [];
    for (const [key, v] of Object.entries(value)) {
      if (key === 'tracked_changes') {
        continue;
      }
      if (typeof v === 'string' && v.trim()) {
        pieces.push(v.trim());
      } else if (Array.isArray(v)) {
        for (const item of v) {
          if (typeof item === 'string' && item.trim()) {
            pieces.push(item.trim());
          }
        }
      }
    }
    const combined = pieces.join(' ');
    const words = combined ? combined.split(/\s+/).filter(Boolean).length : 0;
    return { words, chars: combined.length };
  }, [value]);

  if (assetType === 'article') {
    const trackedChanges = asTrackedChanges(value.tracked_changes);

    const buildBaseArticle = () => ({
      kicker: asString(value.kicker),
      headline: asString(value.headline),
      standfirst: asString(value.standfirst),
      byline: asString(value.byline),
      body: asStringArray(value.body),
      highlights: asStringArray(value.highlights),
      captions: asStringArray(value.captions),
      ...(Array.isArray(value.tracked_changes) ? { tracked_changes: trackedChanges } : {}),
    });

    const setArticleField = (key: string, nextVal: unknown) => {
      onChange({
        ...buildBaseArticle(),
        [key]: nextVal,
      });
    };

    const handleAddMark = () => {
      const trimmed = markText.trim();
      if (!trimmed) return;
      const newMark: TrackedChangeMark = {
        kind: markKind,
        block: markBlock,
        paragraph: ARTICLE_LIST_BLOCKS.has(markBlock) ? markParagraph : null,
        offset: markOffset,
        text: trimmed,
      };
      onChange({
        ...buildBaseArticle(),
        tracked_changes: [...trackedChanges, newMark],
      });
      setMarkText('');
    };

    const handleRemoveMark = (index: number) => {
      onChange({
        ...buildBaseArticle(),
        tracked_changes: trackedChanges.filter((_, i) => i !== index),
      });
    };

    return (
      <Stack gap="md">
        <TextInput
          label={t('assets.blocks.kicker')}
          readOnly={readOnly}
          value={asString(value.kicker)}
          onChange={(e) => setArticleField('kicker', e.currentTarget.value)}
        />
        <TextInput
          label={t('assets.blocks.headline')}
          readOnly={readOnly}
          styles={{
            input: {
              fontFamily: 'Newsreader, Georgia, serif',
              fontSize: '20px',
              fontWeight: 600,
            },
          }}
          value={asString(value.headline)}
          onChange={(e) => setArticleField('headline', e.currentTarget.value)}
        />
        <Textarea
          label={t('assets.blocks.standfirst')}
          rows={2}
          readOnly={readOnly}
          styles={{
            input: {
              fontFamily: 'Newsreader, Georgia, serif',
              fontSize: '17px',
              lineHeight: 1.5,
            },
          }}
          value={asString(value.standfirst)}
          onChange={(e) => setArticleField('standfirst', e.currentTarget.value)}
        />
        <TextInput
          label={t('assets.blocks.byline')}
          readOnly={readOnly}
          value={asString(value.byline)}
          onChange={(e) => setArticleField('byline', e.currentTarget.value)}
        />

        <StringListBlockEditor
          label={t('assets.blocks.bodyParagraphs')}
          items={asStringArray(value.body)}
          addLabel={t('assets.blocks.addParagraph')}
          multiline
          editorial
          readOnly={readOnly}
          onChange={(next) => setArticleField('body', next)}
        />

        <StringListBlockEditor
          label={t('assets.blocks.highlights')}
          items={asStringArray(value.highlights)}
          addLabel={t('assets.blocks.addHighlight')}
          readOnly={readOnly}
          onChange={(next) => setArticleField('highlights', next)}
        />

        <StringListBlockEditor
          label={t('assets.blocks.captions')}
          items={asStringArray(value.captions)}
          addLabel={t('assets.blocks.addCaption')}
          readOnly={readOnly}
          onChange={(next) => setArticleField('captions', next)}
        />

        <Text size="xs" c="dimmed" className="mp-tabular">
          {t('assets.localMetrics', { words: localStats.words, chars: localStats.chars })}
        </Text>

        <Paper p="sm" withBorder style={{ borderColor: 'var(--mp-border)' }}>
          <Stack gap="xs">
            <Text size="xs" fw={600}>
              {t('assets.trackedChanges.title')}
            </Text>

            {trackedChanges.length === 0 ? (
              <Text size="xs" c="dimmed">
                {t('assets.trackedChanges.empty')}
              </Text>
            ) : (
              <Stack gap={6}>
                {trackedChanges.map((mark, idx) => {
                  const authorColor = getAuthorTrackChangesColor(mark.user_id ?? 1);
                  return (
                    <Group
                      key={mark.id ?? `${mark.block}-${mark.offset}-${idx}`}
                      justify="space-between"
                      align="center"
                      p={6}
                      style={{
                        border: '1px solid var(--mp-border)',
                        borderRadius: 'var(--mantine-radius-sm)',
                      }}
                    >
                      <Group gap="xs" wrap="wrap">
                        <Badge size="xs" variant="light" color="gray">
                          {mark.kind === 'insert'
                            ? t('assets.trackedChanges.insert')
                            : t('assets.trackedChanges.delete')}
                        </Badge>
                        <Text size="xs" c="dimmed" className="mp-mono">
                          {mark.block}
                          {mark.paragraph !== null && mark.paragraph !== undefined
                            ? `[${mark.paragraph}]`
                            : ''}
                          @{mark.offset}
                        </Text>
                        <Box
                          component="span"
                          px={4}
                          style={
                            mark.kind === 'insert'
                              ? {
                                  background: `color-mix(in oklab, ${authorColor} 18%, transparent)`,
                                  borderBottom: `2px solid ${authorColor}`,
                                  borderRadius: '2px',
                                }
                              : {
                                  textDecoration: 'line-through',
                                  color: authorColor,
                                }
                          }
                        >
                          {mark.text}
                        </Box>
                        {mark.user_id ? (
                          <Badge
                            size="xs"
                            variant="outline"
                            style={{ borderColor: authorColor, color: authorColor }}
                          >
                            {t('assets.trackedChanges.authorTag', { id: mark.user_id })}
                          </Badge>
                        ) : null}
                      </Group>

                      {!readOnly ? (
                        <Button
                          size="xs"
                          variant="subtle"
                          color="gray"
                          onClick={() => handleRemoveMark(idx)}
                        >
                          {t('assets.trackedChanges.acceptOrReject')}
                        </Button>
                      ) : null}
                    </Group>
                  );
                })}
              </Stack>
            )}

            {!readOnly ? (
              <Grid gap="xs" align="flex-end">
                <Grid.Col span={{ base: 6, sm: 2 }}>
                  <Select
                    label={t('assets.trackedChanges.kind')}
                    size="xs"
                    allowDeselect={false}
                    data={[
                      { value: 'insert', label: t('assets.trackedChanges.insert') },
                      { value: 'delete', label: t('assets.trackedChanges.delete') },
                    ]}
                    value={markKind}
                    onChange={(v) => setMarkKind(v === 'delete' ? 'delete' : 'insert')}
                  />
                </Grid.Col>
                <Grid.Col span={{ base: 6, sm: 2 }}>
                  <Select
                    label={t('assets.trackedChanges.block')}
                    size="xs"
                    allowDeselect={false}
                    data={[
                      { value: 'kicker', label: 'kicker' },
                      { value: 'headline', label: 'headline' },
                      { value: 'standfirst', label: 'standfirst' },
                      { value: 'body', label: 'body' },
                      { value: 'highlights', label: 'highlights' },
                      { value: 'byline', label: 'byline' },
                      { value: 'captions', label: 'captions' },
                    ]}
                    value={markBlock}
                    onChange={(v) =>
                      setMarkBlock((v as TrackedChangeBlock | null) ?? 'body')
                    }
                  />
                </Grid.Col>
                {ARTICLE_LIST_BLOCKS.has(markBlock) ? (
                  <Grid.Col span={{ base: 6, sm: 2 }}>
                    <NumberInput
                      label={t('assets.trackedChanges.paragraphIndex')}
                      size="xs"
                      min={0}
                      value={markParagraph}
                      onChange={(v) => setMarkParagraph(v === '' ? 0 : Number(v))}
                    />
                  </Grid.Col>
                ) : null}
                <Grid.Col span={{ base: 6, sm: 2 }}>
                  <NumberInput
                    label={t('assets.trackedChanges.offset')}
                    size="xs"
                    min={0}
                    value={markOffset}
                    onChange={(v) => setMarkOffset(v === '' ? 0 : Number(v))}
                  />
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: ARTICLE_LIST_BLOCKS.has(markBlock) ? 2 : 4 }}>
                  <TextInput
                    label={t('assets.trackedChanges.text')}
                    size="xs"
                    value={markText}
                    onChange={(e) => setMarkText(e.currentTarget.value)}
                  />
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 2 }}>
                  <Button
                    size="xs"
                    variant="light"
                    leftSection={<IconPlus size={14} />}
                    disabled={!markText.trim()}
                    onClick={handleAddMark}
                  >
                    {t('assets.trackedChanges.addMark')}
                  </Button>
                </Grid.Col>
              </Grid>
            ) : null}
          </Stack>
        </Paper>
      </Stack>
    );
  }

  if (assetType === 'image') {
    return (
      <Stack gap="sm">
        <Textarea
          label={t('assets.blocks.imageCaption')}
          minRows={2}
          readOnly={readOnly}
          value={asString(value.caption)}
          onChange={(e) =>
            onChange({ caption: e.currentTarget.value, credit: asString(value.credit) })
          }
        />
        <TextInput
          label={t('assets.blocks.imageCredit')}
          readOnly={readOnly}
          value={asString(value.credit)}
          onChange={(e) =>
            onChange({ caption: asString(value.caption), credit: e.currentTarget.value })
          }
        />
      </Stack>
    );
  }

  if (assetType === 'task') {
    return (
      <Textarea
        label={t('assets.blocks.taskDescription')}
        minRows={3}
        readOnly={readOnly}
        value={asString(value.description)}
        onChange={(e) => onChange({ description: e.currentTarget.value })}
      />
    );
  }

  if (assetType === 'dossier') {
    return (
      <Textarea
        label={t('assets.blocks.dossierSummary')}
        minRows={3}
        readOnly={readOnly}
        value={asString(value.summary)}
        onChange={(e) => onChange({ summary: e.currentTarget.value })}
      />
    );
  }

  return (
    <Paper p="md" withBorder style={{ borderColor: 'var(--mp-border)' }}>
      <Text size="sm" c="dimmed">
        {t('assets.blocks.emptyBlocksNote', { type: assetType })}
      </Text>
    </Paper>
  );
}
