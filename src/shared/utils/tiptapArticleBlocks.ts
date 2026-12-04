export const ARTICLE_BLOCK_KEYS = [
  'kicker',
  'headline',
  'standfirst',
  'byline',
  'body',
  'highlights',
  'captions',
] as const;

export type ArticleBlockKey = (typeof ARTICLE_BLOCK_KEYS)[number];

export type TrackChangeKind = 'insertion' | 'deletion';

export interface TipTapTrackChangeMark {
  type: TrackChangeKind;
  attrs?: {
    id?: string;
    user_id?: number;
    created_at?: string;
  };
}

export interface TipTapInlineNode {
  type: 'text' | 'hardBreak';
  text?: string;
  marks?: TipTapTrackChangeMark[];
}

export interface TipTapBlockNode {
  type: 'paragraph' | 'heading';
  attrs?: { level: 2 };
  content?: TipTapInlineNode[];
}

export interface TipTapDoc {
  type: 'doc';
  content: TipTapBlockNode[];
}

export interface ExtractedTrackChange {
  key: string;
  id?: string;
  kind: TrackChangeKind;
  block: ArticleBlockKey;
  text: string;
  user_id?: number;
  created_at?: string;
}

/** Returns true when `val` has the shape of a TipTap `doc` node. */
export function isTipTapDoc(val: unknown): val is TipTapDoc {
  if (!val || typeof val !== 'object') {
    return false;
  }
  const candidate = val as Record<string, unknown>;
  return candidate.type === 'doc' && Array.isArray(candidate.content);
}

/** Creates an empty schema-valid TipTap document. */
export function createEmptyTipTapDoc(): TipTapDoc {
  return {
    type: 'doc',
    content: [{ type: 'paragraph' }],
  };
}

function getTrackChangeMark(node: TipTapInlineNode): TipTapTrackChangeMark | null {
  if (!Array.isArray(node.marks)) {
    return null;
  }
  for (const mark of node.marks) {
    if (mark && (mark.type === 'insertion' || mark.type === 'deletion')) {
      return mark;
    }
  }
  return null;
}

function extractInlineNodesText(content: TipTapInlineNode[] | undefined): string {
  if (!Array.isArray(content) || content.length === 0) {
    return '';
  }
  let out = '';
  for (const node of content) {
    if (!node || typeof node !== 'object') {
      continue;
    }
    if (node.type === 'hardBreak') {
      out += '\n';
      continue;
    }
    if (node.type === 'text' && typeof node.text === 'string') {
      const tcMark = getTrackChangeMark(node);
      if (tcMark?.type === 'deletion') {
        continue;
      }
      out += node.text;
    }
  }
  return out;
}

/**
 * Extracts printable plain text from a TipTap `doc` (or legacy string/string[] fallback).
 * Per F14, `insertion` text is included and `deletion` text is excluded.
 */
export function extractTipTapPlainText(raw: unknown): string {
  if (typeof raw === 'string') {
    return raw;
  }
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === 'string').join('\n');
  }
  if (!isTipTapDoc(raw)) {
    return '';
  }
  return raw.content
    .map((block) => extractInlineNodesText(block.content))
    .filter((line, idx, arr) => arr.length > 1 || line.length > 0 || idx > 0)
    .join('\n');
}

function isSingleEmptyParagraphDoc(doc: TipTapDoc): boolean {
  if (doc.content.length !== 1) {
    return false;
  }
  const first = doc.content[0];
  return (
    first?.type === 'paragraph' &&
    (!Array.isArray(first.content) || first.content.length === 0)
  );
}

/**
 * Extracts paragraph strings from a TipTap `doc` (or legacy string[]/string fallback).
 * A single empty paragraph doc returns `[]` so empty list blocks stay clean.
 */
export function extractTipTapParagraphs(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => (typeof item === 'string' ? item : String(item)));
  }
  if (typeof raw === 'string') {
    return raw.trim() ? raw.split(/\n{2,}/) : [];
  }
  if (!isTipTapDoc(raw) || isSingleEmptyParagraphDoc(raw)) {
    return [];
  }
  return raw.content.map((block) => extractInlineNodesText(block.content));
}

function textLinesToInlineNodes(text: string): TipTapInlineNode[] | undefined {
  if (!text) {
    return undefined;
  }
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const nodes: TipTapInlineNode[] = [];
  lines.forEach((line, idx) => {
    if (line.length > 0) {
      nodes.push({ type: 'text', text: line });
    }
    if (idx < lines.length - 1) {
      nodes.push({ type: 'hardBreak' });
    }
  });
  return nodes.length > 0 ? nodes : undefined;
}

/** Converts plain text into a schema-valid TipTap `doc` (`\n\n` -> paragraphs, `\n` -> `hardBreak`). */
export function textToTipTapDoc(text: string): TipTapDoc {
  const normalized = text.replace(/\r\n/g, '\n');
  if (!normalized.trim()) {
    return createEmptyTipTapDoc();
  }
  const paragraphs = normalized.split(/\n{2,}/);
  const content: TipTapBlockNode[] = paragraphs.map((paragraph) => {
    const inlineNodes = textLinesToInlineNodes(paragraph);
    return inlineNodes ? { type: 'paragraph', content: inlineNodes } : { type: 'paragraph' };
  });
  return { type: 'doc', content };
}

/** Converts a list of paragraph strings into a schema-valid TipTap `doc`. */
export function paragraphsToTipTapDoc(paragraphs: string[]): TipTapDoc {
  if (paragraphs.length === 0) {
    return createEmptyTipTapDoc();
  }
  const content: TipTapBlockNode[] = paragraphs.map((paragraph) => {
    const inlineNodes = textLinesToInlineNodes(paragraph);
    return inlineNodes ? { type: 'paragraph', content: inlineNodes } : { type: 'paragraph' };
  });
  return { type: 'doc', content };
}

/** Normalizes all 7 article blocks to TipTap `doc` objects and strips legacy `tracked_changes`. */
export function normalizeArticleBlocksToTipTap(
  raw: Record<string, unknown>,
): Record<ArticleBlockKey, TipTapDoc> {
  const normalized = {} as Record<ArticleBlockKey, TipTapDoc>;
  for (const key of ARTICLE_BLOCK_KEYS) {
    const val = raw[key];
    if (isTipTapDoc(val)) {
      normalized[key] = val;
    } else if (Array.isArray(val)) {
      normalized[key] = paragraphsToTipTapDoc(
        val.map((item) => (typeof item === 'string' ? item : String(item))),
      );
    } else if (typeof val === 'string') {
      normalized[key] = textToTipTapDoc(val);
    } else {
      normalized[key] = createEmptyTipTapDoc();
    }
  }
  return normalized;
}

/** Collects `insertion` and `deletion` TipTap marks across all 7 article blocks. */
export function extractTipTapTrackedChanges(
  blocks: Record<string, unknown>,
): ExtractedTrackChange[] {
  const results: ExtractedTrackChange[] = [];

  for (const blockKey of ARTICLE_BLOCK_KEYS) {
    const doc = blocks[blockKey];
    if (!isTipTapDoc(doc)) {
      continue;
    }

    const groupedById = new Map<string, ExtractedTrackChange>();

    doc.content.forEach((blockNode, blockIdx) => {
      if (!Array.isArray(blockNode.content)) {
        return;
      }
      blockNode.content.forEach((inlineNode, inlineIdx) => {
        if (inlineNode.type !== 'text' || typeof inlineNode.text !== 'string') {
          return;
        }
        const mark = getTrackChangeMark(inlineNode);
        if (!mark) {
          return;
        }
        const id = typeof mark.attrs?.id === 'string' && mark.attrs.id ? mark.attrs.id : undefined;
        const userId =
          typeof mark.attrs?.user_id === 'number' && Number.isFinite(mark.attrs.user_id)
            ? mark.attrs.user_id
            : undefined;
        const createdAt =
          typeof mark.attrs?.created_at === 'string' && mark.attrs.created_at
            ? mark.attrs.created_at
            : undefined;

        if (id) {
          const existing = groupedById.get(id);
          if (existing) {
            existing.text += inlineNode.text;
            return;
          }
          const entry: ExtractedTrackChange = {
            key: `${blockKey}:${id}`,
            id,
            kind: mark.type,
            block: blockKey,
            text: inlineNode.text,
            user_id: userId,
            created_at: createdAt,
          };
          groupedById.set(id, entry);
          results.push(entry);
          return;
        }

        results.push({
          key: `${blockKey}:${blockIdx}:${inlineIdx}`,
          kind: mark.type,
          block: blockKey,
          text: inlineNode.text,
          user_id: userId,
          created_at: createdAt,
        });
      });
    });
  }

  return results;
}

export interface TrackChangeTarget {
  block: ArticleBlockKey;
  id?: string;
  kind: TrackChangeKind;
  text: string;
}

/**
 * Applies Accept or Reject to a single TipTap track-change mark per §F14:
 * - Accept `insertion` or Reject `deletion`: keep text, remove mark.
 * - Accept `deletion` or Reject `insertion`: remove text node.
 */
export function applyTrackedChangeDecision(
  blocks: Record<string, unknown>,
  target: TrackChangeTarget,
  action: 'accept' | 'reject',
): Record<ArticleBlockKey, TipTapDoc> {
  const normalized = normalizeArticleBlocksToTipTap(blocks);
  const doc = normalized[target.block];
  const keepText =
    (action === 'accept' && target.kind === 'insertion') ||
    (action === 'reject' && target.kind === 'deletion');

  let matchedWithoutId = false;

  const nextContent: TipTapBlockNode[] = doc.content.map((blockNode) => {
    if (!Array.isArray(blockNode.content)) {
      return blockNode;
    }

    const nextInline: TipTapInlineNode[] = [];
    for (const inlineNode of blockNode.content) {
      if (inlineNode.type !== 'text') {
        nextInline.push(inlineNode);
        continue;
      }

      const mark = getTrackChangeMark(inlineNode);
      if (!mark || mark.type !== target.kind) {
        nextInline.push(inlineNode);
        continue;
      }

      const markId = typeof mark.attrs?.id === 'string' && mark.attrs.id ? mark.attrs.id : undefined;
      const isMatch = target.id
        ? markId === target.id
        : !matchedWithoutId && !markId && inlineNode.text === target.text;

      if (!isMatch) {
        nextInline.push(inlineNode);
        continue;
      }

      if (!target.id) {
        matchedWithoutId = true;
      }

      if (keepText) {
        const remainingMarks = (inlineNode.marks ?? []).filter(
          (m) => m.type !== 'insertion' && m.type !== 'deletion',
        );
        const cleanNode: TipTapInlineNode = {
          type: 'text',
          text: inlineNode.text,
          ...(remainingMarks.length > 0 ? { marks: remainingMarks } : {}),
        };
        nextInline.push(cleanNode);
      }
    }

    const nextBlock: TipTapBlockNode =
      blockNode.type === 'heading'
        ? { type: 'heading', attrs: blockNode.attrs ?? { level: 2 } }
        : { type: 'paragraph' };
    if (nextInline.length > 0) {
      nextBlock.content = nextInline;
    }
    return nextBlock;
  });

  return {
    ...normalized,
    [target.block]: {
      type: 'doc',
      content: nextContent.length > 0 ? nextContent : [{ type: 'paragraph' }],
    },
  };
}
