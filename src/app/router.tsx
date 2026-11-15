import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from '@tanstack/react-router';
import { AppShellLayout } from '@/app/shell/AppShellLayout';
import { WavePlaceholderPage } from '@/app/shell/WavePlaceholderPage';
import { AuditLogsPage } from '@/features/audit/pages/AuditLogsPage';
import { EditorialAdminPage } from '@/features/editorial/pages/EditorialAdminPage';
import { FlatplanPage } from '@/features/flatplan/pages/FlatplanPage';
import { GroupsAdminPage } from '@/features/identity/pages/GroupsAdminPage';
import { LoginPage } from '@/features/identity/pages/LoginPage';
import { ProfilePage } from '@/features/identity/pages/ProfilePage';
import { UsersAdminPage } from '@/features/identity/pages/UsersAdminPage';
import { PropertiesAdminPage } from '@/features/properties/pages/PropertiesAdminPage';
import { WorkflowAdminPage } from '@/features/workflow/pages/WorkflowAdminPage';
import { AdminGuard } from '@/shared/auth/AdminGuard';
import { requireAuth } from '@/shared/auth/requireAuth';
import { sessionStore } from '@/shared/auth/sessionStore';

const rootRoute = createRootRoute({
  component: () => <Outlet />,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: () => {
    if (sessionStore.getSnapshot().isAuthenticated) {
      throw redirect({ to: '/flatplan' });
    }
    throw redirect({ to: '/login' });
  },
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  beforeLoad: () => {
    if (sessionStore.getSnapshot().isAuthenticated) {
      throw redirect({ to: '/flatplan' });
    }
  },
  component: () => <LoginPage onLoginSuccess={() => void router.navigate({ to: '/flatplan' })} />,
});

const appLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'app-layout',
  beforeLoad: () => {
    requireAuth();
  },
  component: AppShellLayout,
});

const flatplanRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/flatplan',
  component: () => <FlatplanPage />,
});

const assetsRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/assets',
  component: () => (
    <WavePlaceholderPage
      title="Activos"
      description="El editor estructurado y la gestión de activos (F08) se implementarán en la etapa C3."
    />
  ),
});

const dossiersRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/dossiers',
  component: () => (
    <WavePlaceholderPage
      title="Dossiers"
      description="La gestión de dossiers y tareas editoriales (F08) se implementará en la etapa C3."
    />
  ),
});

const advertisingRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/advertising',
  component: () => (
    <WavePlaceholderPage
      title="Reservas publicitarias"
      description="La pauta comercial y grilla de área útil (F10) se implementarán en la etapa C3."
    />
  ),
});

const profileRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/profile',
  component: () => <ProfilePage />,
});

const adminUsersRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/admin/users',
  component: () => (
    <AdminGuard>
      <UsersAdminPage />
    </AdminGuard>
  ),
});

const adminGroupsRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/admin/groups',
  component: () => (
    <AdminGuard>
      <GroupsAdminPage />
    </AdminGuard>
  ),
});

const adminEditorialRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/admin/editorial',
  component: () => (
    <AdminGuard>
      <EditorialAdminPage />
    </AdminGuard>
  ),
});

const adminWorkflowRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/admin/workflow',
  component: () => (
    <AdminGuard>
      <WorkflowAdminPage />
    </AdminGuard>
  ),
});

const adminPropertiesRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/admin/properties',
  component: () => (
    <AdminGuard>
      <PropertiesAdminPage key="properties" defaultTab="properties" />
    </AdminGuard>
  ),
});

const adminAccessProfilesRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/admin/access-profiles',
  component: () => (
    <AdminGuard>
      <PropertiesAdminPage key="profiles" defaultTab="profiles" />
    </AdminGuard>
  ),
});

const adminAuditRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/admin/audit',
  component: () => (
    <AdminGuard>
      <AuditLogsPage />
    </AdminGuard>
  ),
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  appLayoutRoute.addChildren([
    flatplanRoute,
    assetsRoute,
    dossiersRoute,
    advertisingRoute,
    profileRoute,
    adminUsersRoute,
    adminGroupsRoute,
    adminEditorialRoute,
    adminWorkflowRoute,
    adminPropertiesRoute,
    adminAccessProfilesRoute,
    adminAuditRoute,
  ]),
]);

export const router = createRouter({
  routeTree,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
