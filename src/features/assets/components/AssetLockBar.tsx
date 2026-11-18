import { Alert, Badge, Button, Group, Stack, Text } from '@mantine/core';
import { IconLock, IconLockOpen, IconRefresh } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import type { AssetLockController } from '@/features/assets/hooks/useAssetLock';
import type { AssetDetail } from '@/shared/api/generated';

interface AssetLockBarProps {
  asset: AssetDetail;
  canEdit: boolean;
  lockController: AssetLockController;
}

/** Displays F11 check-out / check-in lock status, read-only conflict banner, and admin unlock action. */
export function AssetLockBar({ canEdit, lockController }: AssetLockBarProps) {
  const { t } = useTranslation();
  const {
    activeLock,
    holdsLock,
    lockedByOther,
    lockedByName,
    lockedSince,
    isBrandAdmin,
    isPending,
    checkoutNow,
    checkinNow,
    abortCheckoutNow,
    heartbeatNow,
  } = lockController;

  const formattedSince = lockedSince ? new Date(lockedSince).toLocaleString() : '';

  return (
    <Stack gap="xs">
      <Group justify="space-between" align="center" wrap="wrap" gap="xs">
        <Group gap="xs" wrap="wrap">
          {holdsLock ? (
            <Badge color="globo" variant="light" leftSection={<IconLock size={12} />}>
              {t('assets.lock.holdingBadge')}
            </Badge>
          ) : lockedByOther ? (
            <Badge color="sol" variant="light" leftSection={<IconLock size={12} />}>
              {t('assets.lock.lockedByBanner', {
                name: lockedByName ?? '?',
                since: formattedSince,
              })}
            </Badge>
          ) : (
            <Badge color="gray" variant="light" leftSection={<IconLockOpen size={12} />}>
              {t('assets.lock.freeBadge')}
            </Badge>
          )}

          {activeLock?.expires_at && holdsLock ? (
            <Text size="xs" c="dimmed" className="mp-tabular">
              {t('assets.lock.expiresAt', {
                time: new Date(activeLock.expires_at).toLocaleTimeString(),
              })}
            </Text>
          ) : null}
        </Group>

        <Group gap="xs" wrap="wrap">
          {holdsLock ? (
            <>
              <Button
                size="xs"
                variant="subtle"
                leftSection={<IconRefresh size={14} />}
                loading={isPending}
                onClick={heartbeatNow}
              >
                {t('assets.lock.renew')}
              </Button>
              <Button
                size="xs"
                variant="default"
                leftSection={<IconLockOpen size={14} />}
                loading={isPending}
                onClick={checkinNow}
              >
                {t('assets.lock.checkin')}
              </Button>
            </>
          ) : (
            canEdit && (
              <Button
                size="xs"
                variant="light"
                leftSection={<IconLock size={14} />}
                loading={isPending}
                onClick={() => void checkoutNow().catch(() => undefined)}
              >
                {t('assets.lock.checkout')}
              </Button>
            )
          )}

          {isBrandAdmin && lockedByOther ? (
            <Button
              size="xs"
              variant="light"
              color="alerta"
              leftSection={<IconLockOpen size={14} />}
              loading={isPending}
              onClick={abortCheckoutNow}
            >
              {t('assets.lock.abortCheckout')}
            </Button>
          ) : null}
        </Group>
      </Group>

      {lockedByOther ? (
        <Alert color="sol" variant="light" icon={<IconLock size={16} />} role="status">
          <Text size="sm" fw={500}>
            {t('assets.lock.lockedByBanner', {
              name: lockedByName ?? '?',
              since: formattedSince,
            })}
          </Text>
        </Alert>
      ) : null}
    </Stack>
  );
}
