import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { readEffectivePermissionsOptions } from '@/shared/api/generated/@tanstack/react-query.gen';
import type { Permissions } from '@/shared/api/generated';
import { useSession } from '@/shared/auth/sessionStore';

export type PermissionName = keyof Permissions;

interface UsePermissionsContext {
  brandId?: number | null;
  issueId?: number | null;
  sectionId?: number | null;
  stateId?: number | null;
}

/** Queries effective asset permissions for the active brand/issue/section/state context. */
export function usePermissions({
  brandId,
  issueId,
  sectionId,
  stateId,
}: UsePermissionsContext) {
  const { isAuthenticated } = useSession();

  const query = useQuery({
    ...readEffectivePermissionsOptions({
      path: { brand_id: brandId ?? 0 },
      query: {
        issue_id: issueId ?? undefined,
        section_id: sectionId ?? undefined,
        state_id: stateId ?? undefined,
      },
    }),
    enabled: Boolean(isAuthenticated && brandId),
    staleTime: 2 * 60 * 1000,
  });

  const permissions = query.data?.permissions;

  const has = useCallback(
    (permission: PermissionName): boolean => Boolean(permissions?.includes(permission)),
    [permissions],
  );

  return {
    ...query,
    permissions,
    has,
  };
}
