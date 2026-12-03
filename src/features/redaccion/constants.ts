export const ARTICLE_FIELDS = [
  'kicker',
  'headline',
  'standfirst',
  'byline',
  'body',
  'highlights',
  'captions',
] as const;

export type ArticleField = (typeof ARTICLE_FIELDS)[number];

interface TipTapNode {
  type?: string;
  text?: string;
  content?: TipTapNode[];
}

function collectNodeText(node: TipTapNode | null | undefined): string {
  if (!node || typeof node !== 'object') {
    return '';
  }
  if (typeof node.text === 'string') {
    return node.text;
  }
  if (node.type === 'hardBreak') {
    return '\n';
  }
  if (Array.isArray(node.content)) {
    const isBlockContainer = node.type === 'doc';
    return node.content
      .map((child) => collectNodeText(child))
      .join(isBlockContainer ? '\n\n' : '');
  }
  return '';
}

/** Extracts plain readable text for a single article field from `content_blocks`. */
export function extractFieldPlainText(
  contentBlocks: Record<string, unknown> | null | undefined,
  field: ArticleField,
): string {
  if (!contentBlocks || typeof contentBlocks !== 'object') {
    return '';
  }
  const value = contentBlocks[field];
  if (typeof value === 'string') {
    return value.trim();
  }
  if (value && typeof value === 'object') {
    return collectNodeText(value as TipTapNode).trim();
  }
  return '';
}
