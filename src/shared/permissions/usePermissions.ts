import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  listBrandAdminsOptions,
  readEffectivePermissionsOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';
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

/**
 * Returns true when the active user is a system administrator (`adm` claim)
 * or belongs to a brand administrator group for `brandId`.
 */
export function useIsBrandAdmin(brandId?: number | null): boolean {
  const { isAuthenticated, claims } = useSession();
  const isSystemAdmin = Boolean(claims?.adm);

  const adminsQuery = useQuery({
    ...listBrandAdminsOptions({ path: { brand_id: brandId ?? 0 } }),
    enabled: isAuthenticated && Boolean(brandId) && !isSystemAdmin,
    staleTime: 2 * 60 * 1000,
  });

  return useMemo(() => {
    if (isSystemAdmin) {
      return true;
    }
    if (!brandId || !claims?.grp?.length) {
      return false;
    }
    const adminGroups = adminsQuery.data ?? [];
    return adminGroups.some((item) => claims.grp.includes(item.group_id));
  }, [adminsQuery.data, brandId, claims, isSystemAdmin]);
}
