import type { AssetDetail, RenditionRead } from '@/shared/api/generated';
import { listRenditions, readRenditionContent } from '@/shared/api/generated/sdk.gen';

function extensionForMime(mime: string): string {
  switch (mime) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/tiff':
      return 'tiff';
    case 'image/webp':
      return 'webp';
    case 'application/pdf':
      return 'pdf';
    default:
      return 'bin';
  }
}

/** Downloads a single rendition using authenticated fetch and triggers a browser file download. */
export async function downloadRenditionBlob(
  assetId: number,
  assetSluglineOrName: string,
  rendition: RenditionRead,
): Promise<void> {
  const { data } = await readRenditionContent({
    path: { asset_id: assetId, rendition_id: rendition.id },
    parseAs: 'blob',
    throwOnError: true,
  });
  const blob =
    data instanceof Blob
      ? data
      : new Blob([data as unknown as BlobPart], { type: rendition.file_format });
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    const baseName = assetSluglineOrName || `asset-${assetId}`;
    anchor.download = `${baseName}-v${rendition.major_version}.${rendition.minor_version}-${rendition.rendition_type}.${extensionForMime(rendition.file_format)}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Downloads the current native rendition for an asset via `listRenditions` + `readRenditionContent`. */
export async function downloadOriginalNativeRendition(asset: AssetDetail): Promise<boolean> {
  const { data: renditions } = await listRenditions({
    path: { asset_id: asset.id },
    throwOnError: true,
  });
  const nativeRendition = renditions.find((r) => r.rendition_type === 'native');
  if (!nativeRendition) {
    return false;
  }
  await downloadRenditionBlob(asset.id, asset.slugline || asset.name, nativeRendition);
  return true;
}
