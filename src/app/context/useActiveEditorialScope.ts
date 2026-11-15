import { useQuery } from '@tanstack/react-query';
import { useContext, useState } from 'react';
import { EditorialContext } from '@/app/context/editorialContextStore';
import {
  listBrandsOptions,
  listChannelsOptions,
  listIssuesOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';

/** Resolves the active brand, channel, and issue from EditorialContext with local fallback. */
export function useActiveEditorialScope() {
  const sharedCtx = useContext(EditorialContext);
  const [localBrandId, setLocalBrandId] = useState<number | null>(null);
  const [localChannelId, setLocalChannelId] = useState<number | null>(null);
  const [localIssueId, setLocalIssueId] = useState<number | null>(null);

  const brandsQuery = useQuery(listBrandsOptions({ query: { limit: 100, offset: 0 } }));
  const brands = brandsQuery.data?.items ?? [];
  const effectiveBrandId = sharedCtx?.brandId ?? localBrandId ?? brands[0]?.id ?? null;

  const channelsQuery = useQuery({
    ...listChannelsOptions({ path: { brand_id: effectiveBrandId ?? 0 } }),
    enabled: Boolean(effectiveBrandId),
  });
  const channels = channelsQuery.data ?? [];
  const effectiveChannelId = sharedCtx?.channelId ?? localChannelId ?? channels[0]?.id ?? null;

  const issuesQuery = useQuery({
    ...listIssuesOptions({
      path: { channel_id: effectiveChannelId ?? 0 },
      query: { limit: 50, offset: 0 },
    }),
    enabled: Boolean(effectiveChannelId),
  });
  const issues = issuesQuery.data?.items ?? [];
  const defaultIssue = issues.find((item) => item.is_current) ?? issues[0];
  const effectiveIssueId = sharedCtx?.issueId ?? localIssueId ?? defaultIssue?.id ?? null;
  const activeIssue = issues.find((item) => item.id === effectiveIssueId) ?? null;

  const selectBrand = (brandId: number) => {
    setLocalBrandId(brandId);
    setLocalChannelId(null);
    setLocalIssueId(null);
    sharedCtx?.setBrandId(brandId);
  };

  const selectChannel = (channelId: number) => {
    setLocalChannelId(channelId);
    setLocalIssueId(null);
    sharedCtx?.setChannelId(channelId);
  };

  const selectIssue = (issueId: number) => {
    setLocalIssueId(issueId);
    sharedCtx?.setIssueId(issueId);
  };

  return {
    brands,
    channels,
    issues,
    activeIssue,
    effectiveBrandId,
    effectiveChannelId,
    effectiveIssueId,
    selectBrand,
    selectChannel,
    selectIssue,
    isLoading: brandsQuery.isPending || channelsQuery.isPending || issuesQuery.isPending,
  };
}
