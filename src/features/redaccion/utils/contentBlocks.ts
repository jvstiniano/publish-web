import { ARTICLE_FIELDS, extractFieldPlainText, type ArticleField } from '@/features/redaccion/constants';

export interface TipTapDoc {
  type: 'doc';
  content: TipTapBlockNode[];
}

export interface TipTapBlockNode {
  type: 'paragraph' | 'heading';
  attrs?: { level: 2 };
  content?: TipTapInlineNode[];
}

export interface TipTapMark {
  type: string;
  attrs?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface TipTapInlineNode {
  type: 'text' | 'hardBreak';
  text?: string;
  marks?: TipTapMark[];
}

export type ArticleContentBlocks = Record<ArticleField, TipTapDoc>;

export function createEmptyTipTapDoc(): TipTapDoc {
  return {
    type: 'doc',
    content: [{ type: 'paragraph' }],
  };
}

function textToTipTapDoc(text: string): TipTapDoc {
  const normalized = text.replace(/\r\n/g, '\n');
  if (!normalized.trim()) {
    return createEmptyTipTapDoc();
  }
  const paragraphs = normalized.split(/\n{2,}/);
  const content: TipTapBlockNode[] = paragraphs.map((paragraph) => {
    const lines = paragraph.split('\n');
    const inlineNodes: TipTapInlineNode[] = [];
    lines.forEach((line, idx) => {
      if (line.length > 0) {
        inlineNodes.push({ type: 'text', text: line });
      }
      if (idx < lines.length - 1) {
        inlineNodes.push({ type: 'hardBreak' });
      }
    });
    return inlineNodes.length > 0
      ? { type: 'paragraph', content: inlineNodes }
      : { type: 'paragraph' };
  });
  return { type: 'doc', content };
}

function sanitizeInlineNodes(rawContent: unknown): TipTapInlineNode[] | undefined {
  if (!Array.isArray(rawContent)) {
    return undefined;
  }
  const nodes: TipTapInlineNode[] = [];
  for (const item of rawContent) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const candidate = item as Record<string, unknown>;
    if (candidate.type === 'hardBreak') {
      nodes.push({ type: 'hardBreak' });
      continue;
    }
    if (candidate.type === 'text' && typeof candidate.text === 'string' && candidate.text.length > 0) {
      const node: TipTapInlineNode = { type: 'text', text: candidate.text };
      // Preserve insertion/deletion track-change marks from server without inventing new metadata
      if (Array.isArray(candidate.marks)) {
        const preservedMarks: TipTapMark[] = [];
        for (const mark of candidate.marks) {
          if (!mark || typeof mark !== 'object') continue;
          const record = mark as Record<string, unknown>;
          if (record.type !== 'insertion' && record.type !== 'deletion') continue;
          const rawAttrs =
            record.attrs && typeof record.attrs === 'object'
              ? (record.attrs as Record<string, unknown>)
              : null;
          const cleanAttrs: Record<string, unknown> = {};
          if (rawAttrs) {
            if (typeof rawAttrs.id === 'string' && rawAttrs.id) cleanAttrs.id = rawAttrs.id;
            if (typeof rawAttrs.user_id === 'number' && Number.isFinite(rawAttrs.user_id)) {
              cleanAttrs.user_id = rawAttrs.user_id;
            }
            if (typeof rawAttrs.created_at === 'string' && rawAttrs.created_at) {
              cleanAttrs.created_at = rawAttrs.created_at;
            }
          }
          preservedMarks.push(
            Object.keys(cleanAttrs).length > 0
              ? { type: record.type, attrs: cleanAttrs }
              : { type: record.type },
          );
        }
        if (preservedMarks.length > 0) {
          node.marks = preservedMarks;
        }
      }
      nodes.push(node);
    }
  }
  return nodes.length > 0 ? nodes : undefined;
}

/** Normalizes any raw field value into a schema-valid TipTap `doc` for the given article field. */
export function normalizeFieldDoc(raw: unknown, field: ArticleField): TipTapDoc {
  if (typeof raw === 'string') {
    return textToTipTapDoc(raw);
  }
  if (!raw || typeof raw !== 'object') {
    return createEmptyTipTapDoc();
  }
  const candidate = raw as Record<string, unknown>;
  if (candidate.type !== 'doc' || !Array.isArray(candidate.content)) {
    return createEmptyTipTapDoc();
  }

  const blocks: TipTapBlockNode[] = [];
  for (const rawBlock of candidate.content) {
    if (!rawBlock || typeof rawBlock !== 'object') {
      continue;
    }
    const block = rawBlock as Record<string, unknown>;
    const inlineContent = sanitizeInlineNodes(block.content);

    if (field === 'body' && block.type === 'heading') {
      const level =
        block.attrs && typeof block.attrs === 'object'
          ? (block.attrs as Record<string, unknown>).level
          : 2;
      if (level === 2) {
        blocks.push(
          inlineContent
            ? { type: 'heading', attrs: { level: 2 }, content: inlineContent }
            : { type: 'heading', attrs: { level: 2 } },
        );
        continue;
      }
    }

    blocks.push(inlineContent ? { type: 'paragraph', content: inlineContent } : { type: 'paragraph' });
  }

  return blocks.length > 0 ? { type: 'doc', content: blocks } : createEmptyTipTapDoc();
}

/** Normalizes all 7 stacked article fields from `AssetDetail.content_blocks` (with `plain_content` fallback). */
export function normalizeArticleContentBlocks(
  rawBlocks: Record<string, unknown> | null | undefined,
  plainContentFallback?: string | null,
): ArticleContentBlocks {
  const result = {} as ArticleContentBlocks;
  let hasAnyContent = false;

  for (const field of ARTICLE_FIELDS) {
    const rawValue = rawBlocks && typeof rawBlocks === 'object' ? rawBlocks[field] : undefined;
    const doc = normalizeFieldDoc(rawValue, field);
    result[field] = doc;
    if (extractFieldPlainText({ [field]: doc }, field).length > 0) {
      hasAnyContent = true;
    }
  }

  if (!hasAnyContent && plainContentFallback?.trim()) {
    result.body = textToTipTapDoc(plainContentFallback);
  }

  return result;
}

/** Deterministic deep equality for `ArticleContentBlocks` to avoid no-op PATCH or autosave writes. */
export function areContentBlocksEqual(
  a: ArticleContentBlocks | null | undefined,
  b: ArticleContentBlocks | null | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Serializes all non-empty article fields to plain text so the user can copy local edits on lock loss. */
export function serializeArticleBlocksToClipboardText(blocks: ArticleContentBlocks): string {
  const parts: string[] = [];
  for (const field of ARTICLE_FIELDS) {
    const text = extractFieldPlainText(blocks, field);
    if (text) {
      parts.push(`[${field.toUpperCase()}]\n${text}`);
    }
  }
  return parts.join('\n\n');
}
