import type { Permissions } from '@/shared/api/generated';

export type PermissionKey = keyof Permissions;

/** Closed 8-permission catalog in canonical API order (F09 §4). */
export const PERMISSION_CATALOG: ReadonlyArray<PermissionKey> = [
  'listed',
  'read',
  'edit',
  'edit_geometry',
  'change_state_forward',
  'change_state_backward',
  'delete',
  'download_original',
];
