import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Group,
  Paper,
  Stack,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { IconArrowDown, IconArrowUp, IconCheck, IconPlus, IconTrash, IconX } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getAuthorTrackChangesColor } from '@/shared/ui/theme/color';
import {
  ARTICLE_BLOCK_KEYS,
  applyTrackedChangeDecision,
  extractTipTapParagraphs,
  extractTipTapPlainText,
  extractTipTapTrackedChanges,
  normalizeArticleBlocksToTipTap,
  paragraphsToTipTapDoc,
  textToTipTapDoc,
  type ArticleBlockKey,
} from '@/shared/utils/tiptapArticleBlocks';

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
  const [pendingEmpty, setPendingEmpty] = useState(false);

  const displayItems = pendingEmpty && items.length === 0 && !readOnly ? [''] : items;

  const updateItem = (idx: number, nextValue: string) => {
    if (pendingEmpty && items.length === 0) {
      setPendingEmpty(false);
      onChange([nextValue]);
      return;
    }
    const copy = [...items];
    copy[idx] = nextValue;
    onChange(copy);
  };

  const removeItem = (idx: number) => {
    if (pendingEmpty && items.length === 0) {
      setPendingEmpty(false);
      return;
    }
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

  const handleAdd = () => {
    if (items.length === 0) {
      setPendingEmpty(true);
      return;
    }
    setPendingEmpty(false);
    onChange([...items, '']);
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
          onClick={handleAdd}
        >
          {addLabel}
        </Button>
      </Group>

      {displayItems.map((item, idx) => (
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
                  disabled={idx === displayItems.length - 1}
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

/** Structured block editor tailored per `asset_type` (F08 §5, M1 TipTap JSON & F14 marks). */
export function StructuredBlockEditor({
  assetType,
  value,
  onChange,
  readOnly = false,
}: StructuredBlockEditorProps) {
  const { t } = useTranslation();

  const localStats = useMemo(() => {
    if (assetType === 'article') {
      const pieces = ARTICLE_BLOCK_KEYS.map((key) => extractTipTapPlainText(value[key]).trim()).filter(
        Boolean,
      );
      const combined = pieces.join(' ');
      const words = combined ? combined.split(/\s+/).filter(Boolean).length : 0;
      return { words, chars: combined.length };
    }

    const pieces: Array<string> = [];
    for (const val of Object.values(value)) {
      if (typeof val === 'string' && val.trim()) {
        pieces.push(val.trim());
      } else if (Array.isArray(val)) {
        for (const item of val) {
          if (typeof item === 'string' && item.trim()) {
            pieces.push(item.trim());
          }
        }
      }
    }
    const combined = pieces.join(' ');
    const words = combined ? combined.split(/\s+/).filter(Boolean).length : 0;
    return { words, chars: combined.length };
  }, [assetType, value]);

  if (assetType === 'article') {
    const trackedChanges = extractTipTapTrackedChanges(value);

    const setSingleField = (key: ArticleBlockKey, nextText: string) => {
      onChange({
        ...normalizeArticleBlocksToTipTap(value),
        [key]: textToTipTapDoc(nextText),
      });
    };

    const setListField = (key: ArticleBlockKey, nextItems: string[]) => {
      onChange({
        ...normalizeArticleBlocksToTipTap(value),
        [key]: paragraphsToTipTapDoc(nextItems),
      });
    };

    const handleMarkDecision = (
      mark: (typeof trackedChanges)[number],
      action: 'accept' | 'reject',
    ) => {
      onChange(
        applyTrackedChangeDecision(
          value,
          { block: mark.block, id: mark.id, kind: mark.kind, text: mark.text },
          action,
        ),
      );
    };

    return (
      <Stack gap="md">
        <TextInput
          label={t('assets.blocks.kicker')}
          readOnly={readOnly}
          value={extractTipTapPlainText(value.kicker)}
          onChange={(e) => setSingleField('kicker', e.currentTarget.value)}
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
          value={extractTipTapPlainText(value.headline)}
          onChange={(e) => setSingleField('headline', e.currentTarget.value)}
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
          value={extractTipTapPlainText(value.standfirst)}
          onChange={(e) => setSingleField('standfirst', e.currentTarget.value)}
        />
        <TextInput
          label={t('assets.blocks.byline')}
          readOnly={readOnly}
          value={extractTipTapPlainText(value.byline)}
          onChange={(e) => setSingleField('byline', e.currentTarget.value)}
        />

        <StringListBlockEditor
          label={t('assets.blocks.bodyParagraphs')}
          items={extractTipTapParagraphs(value.body)}
          addLabel={t('assets.blocks.addParagraph')}
          multiline
          editorial
          readOnly={readOnly}
          onChange={(next) => setListField('body', next)}
        />

        <StringListBlockEditor
          label={t('assets.blocks.highlights')}
          items={extractTipTapParagraphs(value.highlights)}
          addLabel={t('assets.blocks.addHighlight')}
          readOnly={readOnly}
          onChange={(next) => setListField('highlights', next)}
        />

        <StringListBlockEditor
          label={t('assets.blocks.captions')}
          items={extractTipTapParagraphs(value.captions)}
          addLabel={t('assets.blocks.addCaption')}
          readOnly={readOnly}
          onChange={(next) => setListField('captions', next)}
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
                {trackedChanges.map((mark) => {
                  const authorColor = getAuthorTrackChangesColor(mark.user_id ?? 1);
                  return (
                    <Group
                      key={mark.key}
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
                          {mark.kind === 'insertion'
                            ? t('assets.trackedChanges.insert')
                            : t('assets.trackedChanges.delete')}
                        </Badge>
                        <Text size="xs" c="dimmed" className="mp-mono">
                          {mark.block}
                        </Text>
                        <Box
                          component="span"
                          px={4}
                          style={
                            mark.kind === 'insertion'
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
                        <Group gap={4} wrap="nowrap">
                          <Button
                            size="xs"
                            variant="light"
                            color="globo"
                            leftSection={<IconCheck size={12} />}
                            onClick={() => handleMarkDecision(mark, 'accept')}
                          >
                            {t('assets.trackedChanges.accept')}
                          </Button>
                          <Button
                            size="xs"
                            variant="subtle"
                            color="alerta"
                            leftSection={<IconX size={12} />}
                            onClick={() => handleMarkDecision(mark, 'reject')}
                          >
                            {t('assets.trackedChanges.reject')}
                          </Button>
                        </Group>
                      ) : null}
                    </Group>
                  );
                })}
              </Stack>
            )}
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
