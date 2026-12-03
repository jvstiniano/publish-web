import { useEffect, useState } from 'react';
import {
  ActionIcon,
  AppShell,
  Avatar,
  Badge,
  Box,
  Divider,
  Group,
  Menu,
  NavLink,
  Select,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core';
import {
  IconAd2,
  IconAdjustmentsHorizontal,
  IconArticle,
  IconBuilding,
  IconClock,
  IconEdit,
  IconFolders,
  IconGitBranch,
  IconHistory,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconLogout,
  IconMessage2,
  IconNotebook,
  IconSearch,
  IconSettings,
  IconShieldLock,
  IconTrash,
  IconUser,
  IconUsers,
  IconUsersGroup,
} from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useEditorialContext } from '@/app/context/editorialContextStore';
import { queryClient } from '@/app/queryClient';
import { HealthStatusBadge } from '@/app/shell/HealthStatusBadge';
import {
  listBrandsOptions,
  listChannelsOptions,
  listIssuesOptions,
  logoutMutation,
  readMeOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';
import { useLiveEvents } from '@/shared/api/liveEvents';
import { sessionStore, useIsAdmin, useSession } from '@/shared/auth/sessionStore';
import i18n from '@/shared/i18n';
import { Monogram } from '@/shared/ui/Monogram';
import { ColorSchemeToggle } from '@/shared/ui/theme/ColorSchemeToggle';

function formatDeadlineStatus(deadlineIso: string | null | undefined) {
  if (!deadlineIso) {
    return null;
  }

  const deadlineDate = new Date(deadlineIso);
  if (Number.isNaN(deadlineDate.getTime())) {
    return null;
  }

  const diffMinutes = Math.round((deadlineDate.getTime() - Date.now()) / 60_000);
  const formattedTime = deadlineDate.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (diffMinutes < 0) {
    return {
      text: `Vencido hace ${Math.abs(diffMinutes)} min`,
      color: 'alerta' as const,
      variant: 'filled' as const,
      muted: false,
    };
  }
  if (diffMinutes < 30) {
    return {
      text: `cierre ${formattedTime}`,
      color: 'alerta' as const,
      variant: 'light' as const,
      muted: false,
    };
  }
  if (diffMinutes <= 120) {
    return {
      text: `cierre ${formattedTime}`,
      color: 'sol' as const,
      variant: 'light' as const,
      muted: false,
    };
  }
  return {
    text: `cierre ${formattedTime}`,
    color: 'gray' as const,
    variant: 'subtle' as const,
    muted: true,
  };
}

interface NavItem {
  to: string;
  label: string;
  icon: typeof IconNotebook;
}

export function AppShellLayout() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const session = useSession();
  const isAdmin = useIsAdmin();
  const [collapsed, setCollapsed] = useState(false);

  const { brandId, channelId, issueId, setBrandId, setChannelId, setIssueId } =
    useEditorialContext();

  const meQuery = useQuery({
    ...readMeOptions(),
    enabled: session.isAuthenticated,
    retry: false,
  });

  useEffect(() => {
    const lang = meQuery.data?.language;
    if (lang && (lang === 'es' || lang === 'en')) {
      if (i18n.language !== lang) {
        void i18n.changeLanguage(lang);
      }
      document.documentElement.lang = lang;
    }
  }, [meQuery.data?.language]);

  const brandsQuery = useQuery({
    ...listBrandsOptions({ query: { limit: 100, offset: 0 } }),
    enabled: session.isAuthenticated,
  });

  const brands = brandsQuery.data?.items ?? [];
  const activeBrandId = brandId ?? brands[0]?.id ?? null;

  const channelsQuery = useQuery({
    ...listChannelsOptions({ path: { brand_id: activeBrandId ?? 0 } }),
    enabled: session.isAuthenticated && Boolean(activeBrandId),
  });

  const channels = channelsQuery.data ?? [];
  const activeChannelId = channelId ?? channels[0]?.id ?? null;

  const issuesQuery = useQuery({
    ...listIssuesOptions({
      path: { channel_id: activeChannelId ?? 0 },
      query: { limit: 50, offset: 0 },
    }),
    enabled: session.isAuthenticated && Boolean(activeChannelId),
  });

  const issues = issuesQuery.data?.items ?? [];
  const currentOrFirstIssue = issues.find((item) => item.is_current) ?? issues[0];
  const activeIssueId = issueId ?? currentOrFirstIssue?.id ?? null;
  const activeIssue = issues.find((item) => item.id === activeIssueId) ?? null;

  useLiveEvents({
    brandId: activeBrandId,
    issueId: activeIssueId,
    enabled: session.isAuthenticated,
  });

  const logoutMut = useMutation({
    ...logoutMutation(),
    onSettled: async () => {
      sessionStore.clearSession();
      queryClient.clear();
      await navigate({ to: '/login' });
    },
  });

  const handleLogout = () => {
    const refreshToken = sessionStore.getSnapshot().refreshToken;
    if (refreshToken) {
      logoutMut.mutate({ body: { refresh_token: refreshToken } });
    } else {
      sessionStore.clearSession();
      queryClient.clear();
      void navigate({ to: '/login' });
    }
  };

  const mainNav: NavItem[] = [
    { to: '/flatplan', label: t('nav.flatplan'), icon: IconNotebook },
    { to: '/redaccion', label: t('nav.redaccion'), icon: IconEdit },
    { to: '/assets', label: t('nav.assets'), icon: IconArticle },
    { to: '/dossiers', label: t('nav.dossiers'), icon: IconFolders },
    { to: '/advertising', label: t('nav.advertising'), icon: IconAd2 },
    { to: '/annotations', label: t('nav.annotations'), icon: IconMessage2 },
    { to: '/search', label: t('nav.search'), icon: IconSearch },
    { to: '/trash', label: t('nav.trash'), icon: IconTrash },
  ];

  const adminNav: NavItem[] = [
    { to: '/admin/editorial', label: t('nav.editorial'), icon: IconBuilding },
    { to: '/admin/workflow', label: t('nav.workflow'), icon: IconGitBranch },
    { to: '/admin/properties', label: t('nav.properties'), icon: IconAdjustmentsHorizontal },
    { to: '/admin/access-profiles', label: t('nav.accessProfiles'), icon: IconShieldLock },
    { to: '/admin/users', label: t('nav.users'), icon: IconUsers },
    { to: '/admin/groups', label: t('nav.groups'), icon: IconUsersGroup },
    { to: '/admin/audit', label: t('nav.audit'), icon: IconHistory },
  ];

  const displayName = meQuery.data?.full_name ?? session.claims?.username ?? 'Usuario';
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const deadlineStatus = formatDeadlineStatus(activeIssue?.deadline);

  const renderNavItem = (item: NavItem) => {
    const Icon = item.icon;
    const isActive = pathname === item.to || pathname.startsWith(`${item.to}/`);
    const link = (
      <NavLink
        key={item.to}
        component={Link}
        to={item.to}
        active={isActive}
        label={collapsed ? undefined : item.label}
        leftSection={<Icon size={18} stroke={1.5} />}
        aria-label={item.label}
        styles={{
          root: {
            borderRadius: 'var(--mantine-radius-md)',
          },
        }}
      />
    );

    if (collapsed) {
      return (
        <Tooltip key={item.to} label={item.label} position="right" withArrow>
          {link}
        </Tooltip>
      );
    }

    return link;
  };

  return (
    <Box style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <Box className="mp-aurora-bar" />
      <AppShell
        header={{ height: 56 }}
        navbar={{
          width: collapsed ? 64 : 248,
          breakpoint: 'sm',
        }}
        padding="md"
        styles={{
          main: {
            backgroundColor: 'var(--mp-bg)',
          },
          header: {
            backgroundColor: 'var(--mp-surface)',
            borderBottom: '1px solid var(--mp-border)',
          },
          navbar: {
            backgroundColor: 'var(--mp-surface)',
            borderRight: '1px solid var(--mp-border)',
          },
        }}
      >
        <AppShell.Header>
          <Group h="100%" px="md" justify="space-between" wrap="nowrap">
            <Group gap="sm" wrap="nowrap">
              <Group gap="xs" wrap="nowrap">
                <Monogram size={26} />
                <Text fw={600} size="sm" className="mp-editorial-heading">
                  {t('app.name')}
                </Text>
              </Group>

              {session.isAuthenticated && (
                <>
                  <Divider orientation="vertical" />
                  <Group gap="xs" wrap="nowrap">
                    <Select
                      aria-label={t('context.brand')}
                      placeholder={t('context.noBrands')}
                      size="xs"
                      w={170}
                      value={activeBrandId ? String(activeBrandId) : null}
                      onChange={(val) => setBrandId(val ? Number(val) : null)}
                      data={brands.map((brand) => ({
                        value: String(brand.id),
                        label: brand.name,
                      }))}
                    />
                    {channels.length > 1 && (
                      <Select
                        aria-label={t('context.channel')}
                        size="xs"
                        w={130}
                        value={activeChannelId ? String(activeChannelId) : null}
                        onChange={(val) => setChannelId(val ? Number(val) : null)}
                        data={channels.map((channel) => ({
                          value: String(channel.id),
                          label: channel.name,
                        }))}
                      />
                    )}
                    <Select
                      aria-label={t('context.issue')}
                      placeholder={t('context.noIssues')}
                      size="xs"
                      w={190}
                      value={activeIssueId ? String(activeIssueId) : null}
                      onChange={(val) => setIssueId(val ? Number(val) : null)}
                      data={issues.map((issue) => ({
                        value: String(issue.id),
                        label: `${issue.name} (${issue.publication_date})`,
                      }))}
                    />
                  </Group>
                </>
              )}
            </Group>

            <Group gap="xs" wrap="nowrap">
              {deadlineStatus && (
                <Badge
                  variant={deadlineStatus.variant}
                  color={deadlineStatus.color}
                  size="sm"
                  leftSection={<IconClock size={12} />}
                  className="mp-tabular"
                >
                  {deadlineStatus.text}
                </Badge>
              )}

              <HealthStatusBadge />
              <ColorSchemeToggle />

              {session.isAuthenticated && (
                <Menu position="bottom-end" shadow="md" width={220}>
                  <Menu.Target>
                    <ActionIcon
                      variant="subtle"
                      size="lg"
                      radius="xl"
                      aria-label={displayName}
                    >
                      <Avatar size={28} radius="xl" color="fucsia">
                        {initials || <IconUser size={14} />}
                      </Avatar>
                    </ActionIcon>
                  </Menu.Target>
                  <Menu.Dropdown>
                    <Menu.Label>{displayName}</Menu.Label>
                    <Menu.Item
                      leftSection={<IconSettings size={15} />}
                      component={Link}
                      to="/profile"
                    >
                      {t('auth.profile')}
                    </Menu.Item>
                    <Menu.Divider />
                    <Menu.Item
                      color="alerta"
                      leftSection={<IconLogout size={15} />}
                      onClick={handleLogout}
                    >
                      {t('auth.logout')}
                    </Menu.Item>
                  </Menu.Dropdown>
                </Menu>
              )}
            </Group>
          </Group>
        </AppShell.Header>

        <AppShell.Navbar p="xs">
          <Stack justify="space-between" h="100%">
            <Stack gap={4}>
              {mainNav.map(renderNavItem)}

              {isAdmin && (
                <>
                  <Divider my="xs" />
                  {!collapsed && (
                    <Text
                      px="sm"
                      size="xs"
                      fw={600}
                      tt="uppercase"
                      c="dimmed"
                      style={{ letterSpacing: '0.06em' }}
                    >
                      {t('nav.adminSection')}
                    </Text>
                  )}
                  {adminNav.map(renderNavItem)}
                </>
              )}
            </Stack>

            <Group justify={collapsed ? 'center' : 'flex-end'}>
              <Tooltip label={collapsed ? t('nav.expand') : t('nav.collapse')} position="right">
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  onClick={() => setCollapsed((prev) => !prev)}
                  aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
                >
                  {collapsed ? (
                    <IconLayoutSidebarLeftExpand size={18} stroke={1.5} />
                  ) : (
                    <IconLayoutSidebarLeftCollapse size={18} stroke={1.5} />
                  )}
                </ActionIcon>
              </Tooltip>
            </Group>
          </Stack>
        </AppShell.Navbar>

        <AppShell.Main>
          <Outlet />
        </AppShell.Main>
      </AppShell>
    </Box>
  );
}
