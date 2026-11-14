import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { EditorialContext } from '@/app/context/editorialContextStore';

export function EditorialContextProvider({ children }: { children: ReactNode }) {
  const [brandId, setBrandIdState] = useState<number | null>(null);
  const [channelId, setChannelIdState] = useState<number | null>(null);
  const [issueId, setIssueIdState] = useState<number | null>(null);

  const setBrandId = useCallback((nextBrandId: number | null) => {
    setBrandIdState(nextBrandId);
    setChannelIdState(null);
    setIssueIdState(null);
  }, []);

  const setChannelId = useCallback((nextChannelId: number | null) => {
    setChannelIdState(nextChannelId);
    setIssueIdState(null);
  }, []);

  const value = useMemo(
    () => ({
      brandId,
      channelId,
      issueId,
      setBrandId,
      setChannelId,
      setIssueId: setIssueIdState,
    }),
    [brandId, channelId, issueId, setBrandId, setChannelId],
  );

  return <EditorialContext.Provider value={value}>{children}</EditorialContext.Provider>;
}
