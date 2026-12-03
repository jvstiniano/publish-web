import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from '@tanstack/react-router';
import { AppShellLayout } from '@/app/shell/AppShellLayout';
import { AdvertisingPage } from '@/features/advertising/pages/AdvertisingPage';
import { PublicAdApprovalPage } from '@/features/advertising/pages/PublicAdApprovalPage';
import { AnnotationsInboxPage } from '@/features/annotations/pages/AnnotationsInboxPage';
import { AssetsPage } from '@/features/assets/pages/AssetsPage';
import { DossiersPage } from '@/features/assets/pages/DossiersPage';
import { AuditLogsPage } from '@/features/audit/pages/AuditLogsPage';
import { EditorialAdminPage } from '@/features/editorial/pages/EditorialAdminPage';
import { FlatplanPage } from '@/features/flatplan/pages/FlatplanPage';
import { GroupsAdminPage } from '@/features/identity/pages/GroupsAdminPage';
import { LoginPage } from '@/features/identity/pages/LoginPage';
import { ProfilePage } from '@/features/identity/pages/ProfilePage';
import { UsersAdminPage } from '@/features/identity/pages/UsersAdminPage';
import { LazyMaquetacionPage } from '@/features/maquetacion/pages/LazyMaquetacionPage';
import { PropertiesAdminPage } from '@/features/properties/pages/PropertiesAdminPage';
import { LazyRedaccionEditor } from '@/features/redaccion/pages/LazyRedaccionEditor';
import { RedaccionInboxPage } from '@/features/redaccion/pages/RedaccionInboxPage';
import { SearchPage } from '@/features/search/pages/SearchPage';
import { TrashPage } from '@/features/trash/pages/TrashPage';
import { WorkflowAdminPage } from '@/features/workflow/pages/WorkflowAdminPage';
import { AdminGuard } from '@/shared/auth/AdminGuard';
import { requireAuth } from '@/shared/auth/requireAuth';
import { sessionStore } from '@/shared/auth/sessionStore';

function openArticleInRedaccion(assetId: number) {
  void router.navigate({
    to: '/redaccion/articulos/$assetId',
    params: { assetId: String(assetId) },
  });
}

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

const publicAdApprovalRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/ad-approvals/$uid',
  component: function PublicAdApprovalRouteComponent() {
    const { uid } = publicAdApprovalRoute.useParams();
    return <PublicAdApprovalPage uid={uid} />;
  },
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
    <FlatplanPage
      onOpenWebCanvas={(page, activeBrandId) =>
        void router.navigate({
          to: '/maquetacion/paginas/$pageId',
          params: { pageId: String(page.id) },
          search: {
            issueId: page.issue_id,
            brandId: activeBrandId ?? undefined,
          },
        })
      }
      onOpenInRedaccion={openArticleInRedaccion}
    />
  ),
});

const redaccionRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/redaccion',
  component: () => <RedaccionInboxPage onOpenArticle={openArticleInRedaccion} />,
});

const redaccionEditorRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/redaccion/articulos/$assetId',
  beforeLoad: () => {
    requireAuth();
  },
  component: function RedaccionEditorRouteComponent() {
    const { assetId } = redaccionEditorRoute.useParams();
    return (
      <LazyRedaccionEditor
        assetId={Number(assetId)}
        onBackToInbox={() => void router.navigate({ to: '/redaccion' })}
      />
    );
  },
});

const maquetacionPageRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/maquetacion/paginas/$pageId',
  beforeLoad: () => {
    requireAuth();
  },
  validateSearch: (search: Record<string, unknown>) => {
    const rawIssueId = Number(search.issueId);
    const rawBrandId = Number(search.brandId);
    return {
      issueId: Number.isFinite(rawIssueId) && rawIssueId > 0 ? rawIssueId : undefined,
      brandId: Number.isFinite(rawBrandId) && rawBrandId > 0 ? rawBrandId : undefined,
    };
  },
  component: function MaquetacionPageRouteComponent() {
    const { pageId } = maquetacionPageRoute.useParams();
    const { issueId, brandId } = maquetacionPageRoute.useSearch();
    return (
      <LazyMaquetacionPage
        pageId={Number(pageId)}
        issueId={issueId ?? null}
        brandId={brandId ?? null}
        onBackToFlatplan={() => void router.navigate({ to: '/flatplan' })}
        onOpenInRedaccion={openArticleInRedaccion}
      />
    );
  },
});

const webCanvasRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/flatplan/pages/$pageId/canvas',
  validateSearch: (search: Record<string, unknown>) => {
    const rawIssueId = Number(search.issueId);
    const rawBrandId = Number(search.brandId);
    return {
      issueId: Number.isFinite(rawIssueId) && rawIssueId > 0 ? rawIssueId : undefined,
      brandId: Number.isFinite(rawBrandId) && rawBrandId > 0 ? rawBrandId : undefined,
    };
  },
  beforeLoad: ({ params, search }) => {
    throw redirect({
      to: '/maquetacion/paginas/$pageId',
      params: { pageId: params.pageId },
      search: {
        issueId: search.issueId,
        brandId: search.brandId,
      },
      replace: true,
    });
  },
  component: () => null,
});

const assetsRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/assets',
  component: () => <AssetsPage onOpenInRedaccion={openArticleInRedaccion} />,
});

const dossiersRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/dossiers',
  component: () => <DossiersPage />,
});

const advertisingRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/advertising',
  component: () => <AdvertisingPage />,
});

const annotationsRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/annotations',
  component: () => <AnnotationsInboxPage />,
});

const searchRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/search',
  component: () => <SearchPage onOpenInRedaccion={openArticleInRedaccion} />,
});

const trashRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/trash',
  component: () => <TrashPage />,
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
  publicAdApprovalRoute,
  redaccionEditorRoute,
  maquetacionPageRoute,
  appLayoutRoute.addChildren([
    flatplanRoute,
    webCanvasRoute,
    redaccionRoute,
    assetsRoute,
    dossiersRoute,
    advertisingRoute,
    annotationsRoute,
    searchRoute,
    trashRoute,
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
