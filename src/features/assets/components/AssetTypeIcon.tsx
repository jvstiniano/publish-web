import {
  IconAd2,
  IconArticle,
  IconChecklist,
  IconFolders,
  IconLayout,
  IconPhoto,
  IconTemplate,
} from '@tabler/icons-react';

interface AssetTypeIconProps {
  assetType: string;
  size?: number;
}

/** Canonical Tabler icon per `AssetType` per Conecta §4.5 design spec. */
export function AssetTypeIcon({ assetType, size = 16 }: AssetTypeIconProps) {
  switch (assetType) {
    case 'dossier':
      return <IconFolders size={size} stroke={1.75} />;
    case 'image':
      return <IconPhoto size={size} stroke={1.75} />;
    case 'layout':
      return <IconLayout size={size} stroke={1.75} />;
    case 'ad':
      return <IconAd2 size={size} stroke={1.75} />;
    case 'task':
      return <IconChecklist size={size} stroke={1.75} />;
    case 'template':
      return <IconTemplate size={size} stroke={1.75} />;
    case 'article':
    default:
      return <IconArticle size={size} stroke={1.75} />;
  }
}
