import { Stack } from '@mantine/core';
import { useState } from 'react';
import { PageArtifactsSection } from '@/features/flatplan/components/PageArtifactsSection';
import { PageLayoutCatalogSection } from '@/features/flatplan/components/PageLayoutCatalogSection';
import { PagePlacementSyncSection } from '@/features/flatplan/components/PagePlacementSyncSection';
import {
  createDraftFrameFromApprovedAd,
  type DraftConnectorFrame,
} from '@/features/flatplan/utils/placementSync';
import type { ApprovedAdRef, PageRead } from '@/shared/api/generated';

interface PageLayoutConnectorPanelProps {
  issueId: number;
  brandId: number | null;
  page: PageRead;
}

/**
 * F24 Layout Connector composite panel:
 * groups page artifacts (preview & PDF), page content catalog, and atomic placement sync.
 */
export function PageLayoutConnectorPanel({
  issueId,
  brandId,
  page,
}: PageLayoutConnectorPanelProps) {
  const [draftFrames, setDraftFrames] = useState<Array<DraftConnectorFrame>>([]);

  const handleQuickAddAd = (ad: ApprovedAdRef) => {
    setDraftFrames((prev) => [...prev, createDraftFrameFromApprovedAd(ad, page, prev.length)]);
  };

  return (
    <Stack gap="md" data-testid="f24-layout-connector-panel">
      <PageArtifactsSection issueId={issueId} brandId={brandId} page={page} />
      <PageLayoutCatalogSection
        issueId={issueId}
        brandId={brandId}
        page={page}
        onQuickAddAd={handleQuickAddAd}
      />
      <PagePlacementSyncSection
        issueId={issueId}
        brandId={brandId}
        page={page}
        frames={draftFrames}
        onFramesChange={setDraftFrames}
      />
    </Stack>
  );
}
