import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from '@tanstack/react-router';
import { AppShellLayout } from '@/app/shell/AppShellLayout';
import { LoginPlaceholder } from '@/app/shell/LoginPlaceholder';
import { WavePlaceholderPage } from '@/app/shell/WavePlaceholderPage';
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
  component: LoginPlaceholder,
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
  component: () => (
    <WavePlaceholderPage
      title="Planillo"
      description="El módulo visual de planillo (F06) se implementará en la etapa C2."
    />
  ),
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
  component: () => (
    <WavePlaceholderPage
      title="Perfil y preferencias"
      description="Las preferencias personales del usuario (F01) se habilitarán en C1."
    />
  ),
});

const adminUsersRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/admin/users',
  component: () => (
    <AdminGuard>
      <WavePlaceholderPage title="Usuarios" description="ABM de usuarios (F01) en C1." />
    </AdminGuard>
  ),
});

const adminGroupsRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/admin/groups',
  component: () => (
    <AdminGuard>
      <WavePlaceholderPage title="Grupos" description="ABM de grupos (F01) en C1." />
    </AdminGuard>
  ),
});

const adminEditorialRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/admin/editorial',
  component: () => (
    <AdminGuard>
      <WavePlaceholderPage
        title="Estructura editorial"
        description="Marcas, canales, ejemplares y secciones (F02) en C1."
      />
    </AdminGuard>
  ),
});

const adminAuditRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/admin/audit',
  component: () => (
    <AdminGuard>
      <WavePlaceholderPage title="Auditoría" description="Registro de auditoría (F04) en C1." />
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
