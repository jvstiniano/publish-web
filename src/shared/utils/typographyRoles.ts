export const PARAGRAPH_STYLE_ROLES = [
  'kicker',
  'headline',
  'standfirst',
  'body_first',
  'body',
  'subhead',
  'byline',
  'caption',
  'photo_credit',
  'highlight',
  'pull_quote',
  'box_title',
  'box_text',
  'box_bullet',
  'table',
  'section_label',
  'folio',
] as const;

export type ParagraphStyleRole = (typeof PARAGRAPH_STYLE_ROLES)[number];
