import { createContext, useContext } from 'react';

export interface EditorialContextValue {
  brandId: number | null;
  channelId: number | null;
  issueId: number | null;
  setBrandId: (brandId: number | null) => void;
  setChannelId: (channelId: number | null) => void;
  setIssueId: (issueId: number | null) => void;
}

export const EditorialContext = createContext<EditorialContextValue | null>(null);

export function useEditorialContext(): EditorialContextValue {
  const ctx = useContext(EditorialContext);
  if (!ctx) {
    throw new Error('useEditorialContext must be used inside EditorialContextProvider');
  }
  return ctx;
}
