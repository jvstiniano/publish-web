import { Extension, Mark, mergeAttributes } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { ARTICLE_FIELDS, type ArticleField } from '@/features/redaccion/constants';
import type { ArticleContentBlocks, TipTapMark } from '@/features/redaccion/utils/contentBlocks';

export interface TrackChangeItem {
  key: string;
  field: ArticleField;
  kind: 'insertion' | 'deletion';
  text: string;
  id: string | null;
  userId: number | null;
  createdAt: string | null;
}

function makeTrackChangeAttributes() {
  return {
    id: {
      default: null,
      parseHTML: (el: HTMLElement) => el.getAttribute('data-tc-id') || null,
      renderHTML: (attrs: Record<string, unknown>) =>
        attrs.id ? { 'data-tc-id': String(attrs.id) } : {},
    },
    user_id: {
      default: null,
      parseHTML: (el: HTMLElement) => {
        const raw = el.getAttribute('data-tc-user');
        return raw ? Number(raw) : null;
      },
      renderHTML: (attrs: Record<string, unknown>) =>
        attrs.user_id !== null && attrs.user_id !== undefined
          ? { 'data-tc-user': String(attrs.user_id) }
          : {},
    },
    created_at: {
      default: null,
      parseHTML: (el: HTMLElement) => el.getAttribute('data-tc-date') || null,
      renderHTML: (attrs: Record<string, unknown>) =>
        attrs.created_at ? { 'data-tc-date': String(attrs.created_at) } : {},
    },
  };
}

/**
 * TipTap mark for tracked insertions (§4.7).
 * The client NEVER invents `id`, `user_id`, or `created_at`; the API stamps them on save.
 */
export const InsertionMark = Mark.create({
  name: 'insertion',
  inclusive: false,
  excludes: 'deletion',
  addAttributes: makeTrackChangeAttributes,
  parseHTML() {
    return [{ tag: 'ins[data-track-change="insertion"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['ins', mergeAttributes(HTMLAttributes, { 'data-track-change': 'insertion' }), 0];
  },
});

/**
 * TipTap mark for tracked deletions (§4.7).
 * The client NEVER invents `id`, `user_id`, or `created_at`; the API stamps them on save.
 */
export const DeletionMark = Mark.create({
  name: 'deletion',
  inclusive: false,
  excludes: 'insertion',
  addAttributes: makeTrackChangeAttributes,
  parseHTML() {
    return [{ tag: 'del[data-track-change="deletion"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['del', mergeAttributes(HTMLAttributes, { 'data-track-change': 'deletion' }), 0];
  },
});

const trackChangesPluginKey = new PluginKey('redaccionTrackChanges');

function isUnsavedLocalInsertionOnly(
  doc: ProseMirrorNode,
  from: number,
  to: number,
): boolean {
  let hasText = false;
  let allUnsavedLocal = true;
  doc.nodesBetween(from, to, (node) => {
    if (!node.isText) return;
    hasText = true;
    const insertionMark = node.marks.find((m) => m.type.name === 'insertion');
    const isLocalOnly =
      Boolean(insertionMark) &&
      !insertionMark?.attrs.id &&
      (insertionMark?.attrs.user_id === null || insertionMark?.attrs.user_id === undefined);
    if (!isLocalOnly) {
      allUnsavedLocal = false;
    }
  });
  return hasText && allUnsavedLocal;
}

/**
 * Always-on track changes ProseMirror plugin (§4.7, R-D2):
 * - Intercepts text input to wrap newly typed text in an `insertion` mark (empty attrs).
 * - Intercepts Backspace/Delete to mark server/existing text as `deletion` instead of removing it.
 * - Unsaved client-only insertions (without server `id`/`user_id`) can be deleted directly.
 */
export const AlwaysOnTrackChanges = Extension.create({
  name: 'alwaysOnTrackChanges',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: trackChangesPluginKey,
        props: {
          handleTextInput(view, from, to, text) {
            if (!view.editable) return false;
            const { state } = view;
            const insertionType = state.schema.marks.insertion;
            const deletionType = state.schema.marks.deletion;
            if (!insertionType || !deletionType) return false;

            const tr = state.tr;
            const insertionMark = insertionType.create({});
            const deletionMark = deletionType.create({});

            if (from < to) {
              if (isUnsavedLocalInsertionOnly(state.doc, from, to)) {
                tr.replaceWith(from, to, state.schema.text(text, [insertionMark]));
                tr.setSelection(TextSelection.create(tr.doc, from + text.length));
              } else {
                tr.removeMark(from, to, insertionType);
                tr.addMark(from, to, deletionMark);
                tr.insert(to, state.schema.text(text, [insertionMark]));
                tr.setSelection(TextSelection.create(tr.doc, to + text.length));
              }
            } else {
              tr.insert(from, state.schema.text(text, [insertionMark]));
              tr.setSelection(TextSelection.create(tr.doc, from + text.length));
            }

            view.dispatch(tr.scrollIntoView());
            return true;
          },

          handleKeyDown(view, event) {
            if (!view.editable) return false;
            if (event.key !== 'Backspace' && event.key !== 'Delete') {
              return false;
            }
            const { state } = view;
            const insertionType = state.schema.marks.insertion;
            const deletionType = state.schema.marks.deletion;
            if (!insertionType || !deletionType) return false;

            const { from, to, empty } = state.selection;
            let delFrom = from;
            let delTo = to;

            if (empty) {
              if (event.key === 'Backspace') {
                if (from <= 1) return false;
                const $pos = state.doc.resolve(from);
                if ($pos.parentOffset === 0) {
                  // Let default ProseMirror handle joining paragraphs
                  return false;
                }
                delFrom = from - 1;
                delTo = from;
              } else {
                const $pos = state.doc.resolve(from);
                if ($pos.parentOffset >= $pos.parent.content.size) {
                  return false;
                }
                delFrom = from;
                delTo = from + 1;
              }
            }

            if (delFrom >= delTo) return false;

            // If deleting unsaved local insertion text, remove cleanly
            if (isUnsavedLocalInsertionOnly(state.doc, delFrom, delTo)) {
              const tr = state.tr.delete(delFrom, delTo);
              view.dispatch(tr.scrollIntoView());
              return true;
            }

            // If text is already marked as deletion, just step cursor past it
            let alreadyDeleted = true;
            let hasText = false;
            state.doc.nodesBetween(delFrom, delTo, (node) => {
              if (!node.isText) return;
              hasText = true;
              if (!node.marks.some((m) => m.type.name === 'deletion')) {
                alreadyDeleted = false;
              }
            });

            if (!hasText) {
              return false;
            }

            if (alreadyDeleted) {
              const nextPos = event.key === 'Backspace' ? delFrom : delTo;
              const tr = state.tr.setSelection(TextSelection.create(state.doc, nextPos));
              view.dispatch(tr.scrollIntoView());
              return true;
            }

            const tr = state.tr;
            tr.removeMark(delFrom, delTo, insertionType);
            tr.addMark(delFrom, delTo, deletionType.create({}));
            const nextPos = event.key === 'Backspace' ? delFrom : delTo;
            tr.setSelection(TextSelection.create(tr.doc, nextPos));
            view.dispatch(tr.scrollIntoView());
            return true;
          },
        },
      }),
    ];
  },
});

function readMarkMeta(mark: TipTapMark): {
  id: string | null;
  userId: number | null;
  createdAt: string | null;
} {
  const attrs = (mark.attrs && typeof mark.attrs === 'object' ? mark.attrs : {}) as Record<
    string,
    unknown
  >;
  const id = typeof attrs.id === 'string' && attrs.id ? attrs.id : null;
  const userId =
    typeof attrs.user_id === 'number' && Number.isFinite(attrs.user_id)
      ? attrs.user_id
      : typeof attrs.user_id === 'string' && attrs.user_id.trim() && Number.isFinite(Number(attrs.user_id))
        ? Number(attrs.user_id)
        : null;
  const createdAt = typeof attrs.created_at === 'string' && attrs.created_at ? attrs.created_at : null;
  return { id, userId, createdAt };
}

/** Extracts all `insertion` and `deletion` track-change entries across the 7 article fields. */
export function extractTrackChanges(blocks: ArticleContentBlocks | null): TrackChangeItem[] {
  if (!blocks) return [];
  const items: TrackChangeItem[] = [];
  let idx = 0;

  for (const field of ARTICLE_FIELDS) {
    const doc = blocks[field];
    if (!doc?.content) continue;

    for (const block of doc.content) {
      if (!block.content) continue;
      for (const inline of block.content) {
        if (inline.type !== 'text' || !inline.text || !inline.marks?.length) continue;
        for (const mark of inline.marks) {
          if (mark.type !== 'insertion' && mark.type !== 'deletion') continue;
          const meta = readMarkMeta(mark);
          items.push({
            key: `${field}-${meta.id ?? idx}-${idx}`,
            field,
            kind: mark.type,
            text: inline.text,
            id: meta.id,
            userId: meta.userId,
            createdAt: meta.createdAt,
          });
          idx += 1;
        }
      }
    }
  }

  return items;
}
