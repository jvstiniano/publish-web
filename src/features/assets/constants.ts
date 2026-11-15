export type AssetType =
  | 'dossier'
  | 'article'
  | 'image'
  | 'layout'
  | 'ad'
  | 'task'
  | 'template';

export const ASSET_TYPES: ReadonlyArray<AssetType> = [
  'article',
  'dossier',
  'image',
  'task',
  'layout',
  'ad',
  'template',
];
