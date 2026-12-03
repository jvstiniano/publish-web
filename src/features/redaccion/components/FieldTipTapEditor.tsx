import { Badge, Box, Button, Group, Text } from '@mantine/core';
import { IconH2 } from '@tabler/icons-react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { ArticleField } from '@/features/redaccion/constants';
import {
  AlwaysOnTrackChanges,
  DeletionMark,
  InsertionMark,
} from '@/features/redaccion/extensions/trackChanges';
import { normalizeFieldDoc, type TipTapDoc } from '@/features/redaccion/utils/contentBlocks';
import type { ResolvedFieldTypography } from '@/features/redaccion/utils/typography';

export interface FieldTipTapEditorProps {
  field: ArticleField;
  label: string;
  value: TipTapDoc;
  editable: boolean;
  /** True when the article is free and user has `edit` permission, so first edit triggers implicit checkout (§4.2.2). */
  canImplicitCheckout: boolean;
  /** Optional brand catalog typography resolved for this field (§4.8). */
  typography?: ResolvedFieldTypography;
  onChange: (field: ArticleField, nextDoc: TipTapDoc) => void;
  onImplicitCheckout?: () => Promise<boolean>;
}

function isEditingKeyEvent(event: React.KeyboardEvent): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return false;
  }
  if (event.key.length === 1) {
    return true;
  }
  return event.key === 'Enter' || event.key === 'Backspace' || event.key === 'Delete';
}

/**
 * Single-field TipTap editor constrained strictly to the MyPublish API schema (§4.3):
 * `paragraph`, `text`, `hardBreak`, and `heading` level 2 (intertítulo) ONLY in `body`.
 */
export function FieldTipTapEditor({
  field,
  label,
  value,
  editable,
  canImplicitCheckout,
  typography,
  onChange,
  onImplicitCheckout,
}: FieldTipTapEditorProps) {
  const { t } = useTranslation();
  const lastEmittedJsonRef = useRef<string>(JSON.stringify(value));
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        blockquote: false,
        bold: false,
        bulletList: false,
        code: false,
        codeBlock: false,
        dropcursor: false,
        gapcursor: false,
        heading: field === 'body' ? { levels: [2] } : false,
        horizontalRule: false,
        italic: false,
        link: false,
        listItem: false,
        listKeymap: false,
        orderedList: false,
        strike: false,
        underline: false,
      }),
      InsertionMark,
      DeletionMark,
      AlwaysOnTrackChanges,
    ],
    content: value,
    editable,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
        'aria-readonly': editable ? 'false' : 'true',
        lang: 'es',
        spellcheck: 'true',
      },
    },
    onUpdate: ({ editor: instance }) => {
      const normalized = normalizeFieldDoc(instance.getJSON(), field);
      const serialized = JSON.stringify(normalized);
      lastEmittedJsonRef.current = serialized;
      onChangeRef.current(field, normalized);
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(editable);
    editor.setOptions({
      editorProps: {
        attributes: {
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-label': label,
          'aria-readonly': editable ? 'false' : 'true',
          lang: 'es',
          spellcheck: 'true',
        },
      },
    });
  }, [editor, editable, label]);

  useEffect(() => {
    if (!editor) return;
    const incomingJson = JSON.stringify(value);
    if (incomingJson === lastEmittedJsonRef.current) {
      return;
    }
    lastEmittedJsonRef.current = incomingJson;
    editor.commands.setContent(value, { emitUpdate: false });
  }, [editor, value]);

  const handleTriggerImplicitCheckout = async () => {
    if (!canImplicitCheckout || !onImplicitCheckout) {
      return;
    }
    const acquired = await onImplicitCheckout();
    if (acquired && editor) {
      editor.setEditable(true);
      editor.commands.focus('end');
    }
  };

  const handleContainerKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      field === 'body' &&
      editable &&
      editor &&
      event.altKey &&
      event.shiftKey &&
      (event.key === '2' || event.code === 'Digit2')
    ) {
      event.preventDefault();
      editor.chain().focus().toggleHeading({ level: 2 }).run();
      return;
    }

    if (!editable && canImplicitCheckout && isEditingKeyEvent(event)) {
      event.preventDefault();
      void handleTriggerImplicitCheckout();
    }
  };

  const handleContainerPaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    if (!editable && canImplicitCheckout) {
      event.preventDefault();
      void handleTriggerImplicitCheckout();
    }
  };

  const isHeadingActive = Boolean(field === 'body' && editor?.isActive('heading', { level: 2 }));

  const fieldTypographyStyle: React.CSSProperties =
    typography?.cssStyle ??
    (field === 'headline'
      ? { fontSize: '1.5rem', fontWeight: 700, lineHeight: 1.25 }
      : field === 'standfirst'
        ? { fontSize: '1.05rem', fontWeight: 500, lineHeight: 1.45 }
        : field === 'kicker'
          ? { fontSize: '0.85rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }
          : { fontSize: '0.95rem', lineHeight: 1.65 });

  return (
    <Box
      component="section"
      data-testid={`redaccion-field-${field}`}
      onKeyDown={handleContainerKeyDown}
      onPaste={handleContainerPaste}
    >
      <Group justify="space-between" align="center" mb={4}>
        <Group gap="xs" align="center">
          <Text
            size="xs"
            fw={700}
            tt="uppercase"
            c="dimmed"
            style={{ letterSpacing: '0.06em' }}
          >
            {label}
          </Text>
          {typography?.styleLabel ? (
            <Badge
              size="xs"
              variant="outline"
              color="gray"
              data-testid={`redaccion-field-style-${field}`}
            >
              {typography.styleLabel}
            </Badge>
          ) : null}
        </Group>

        {field === 'body' && editable && editor ? (
          <Button
            size="compact-xs"
            variant={isHeadingActive ? 'filled' : 'light'}
            color="conecta"
            leftSection={<IconH2 size={14} />}
            aria-pressed={isHeadingActive}
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          >
            {t('redaccion.editor.subheadAction')}
          </Button>
        ) : null}
      </Group>

      <Box
        tabIndex={!editable && canImplicitCheckout ? 0 : undefined}
        px="sm"
        py="xs"
        className={
          field === 'headline' || field === 'standfirst' || field === 'body'
            ? 'mp-editorial-heading'
            : undefined
        }
        style={{
          ...fieldTypographyStyle,
          minHeight: field === 'body' ? 140 : 42,
          borderRadius: 'var(--mantine-radius-sm)',
          border: editable
            ? '1px solid var(--mp-border-strong)'
            : '1px dashed var(--mp-border)',
          backgroundColor: editable ? 'var(--mp-surface)' : 'transparent',
          outline: 'none',
        }}
      >
        <EditorContent editor={editor} />
      </Box>
    </Box>
  );
}
