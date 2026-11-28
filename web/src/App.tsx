import { createBrowserRouter, Navigate, useRouteError } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import { RequireAuth } from './routes/RequireAuth';

const LoginRoute = lazy(() => import('./routes/login'));
const ProjectsRoute = lazy(() => import('./routes/projects'));
const DesignRoute = lazy(() => import('./routes/design'));
const ManufacturingRoute = lazy(() => import('./routes/manufacturing'));
const AdminLayout = lazy(() => import('./routes/admin-layout'));
const AdminDashboard = lazy(() => import('./routes/admin-dashboard'));
const AdminUsers = lazy(() => import('./routes/admin-users'));
const AdminAudit = lazy(() => import('./routes/admin-audit'));
const AdminSalesChannels = lazy(() => import('./routes/admin-sales-channels'));
const AdminProjectHub = lazy(() => import('./routes/admin-project-hub'));
const AdminCatalogPage = lazy(() => import('./routes/admin-catalog-page'));
const AdminTemplatesPage = lazy(() => import('./routes/admin-templates-page'));
const AdminEstimatorTemplatesPage = lazy(() => import('./routes/admin-estimator-templates'));
const AdminWebhooksPage = lazy(() => import('./routes/admin-webhooks-page'));
const AdminApiKeysPage = lazy(() => import('./routes/admin-api-keys-page'));
const AdminBusinessUnitsPage = lazy(() => import('./routes/admin-business-units-page'));
const AdminOemPartnersPage = lazy(() => import('./routes/admin-oem-partners-page'));
const AdminRenderSlaPage = lazy(() => import('./routes/admin-render-sla-page'));
const AdminMesUsagePage = lazy(() => import('./routes/admin-mes-usage-page'));
const VerifyLabelRoute = lazy(() => import('./routes/verify-label'));
const AdminIesPage = lazy(() => import('./routes/admin-ies-page'));
const AdminBillingPage = lazy(() => import('./routes/admin-billing-page'));
const AdminSettingsPage = lazy(() => import('./routes/admin-settings-page'));
const AdminBrandingPage = lazy(() => import('./routes/admin-branding-page'));
const ComponentDesignerRoute = lazy(() => import('./routes/component-designer'));
const StationRoute = lazy(() => import('./routes/station'));
const StationQueueRoute = lazy(() => import('./routes/station-queue'));
const ProductionRoute = lazy(() => import('./routes/production'));
const ShareRoute = lazy(() => import('./routes/share'));
const ShareQuoteRoute = lazy(() => import('./routes/share-quote'));
const ShareTourRoute = lazy(() => import('./routes/share-tour'));
const ViewRoute = lazy(() => import('./routes/view'));

function PageFallback() {
  return (
    <div className="flex items-center justify-center min-h-screen">
      <div
        role="status"
        aria-label="Loading"
        className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"
      />
    </div>
  );
}

function PageLoadFailure() {
  const error = useRouteError();
  const assetFailed = error instanceof Error && /dynamically imported module|module script|loading chunk|load css/i.test(error.message);
  return (
    <main className="mx-auto mt-20 max-w-md px-5" role="alert">
      <h1 className="text-xl font-semibold">{assetFailed ? 'Part of the app could not load' : 'This page could not open'}</h1>
      <p className="my-4 text-sm">{assetFailed ? 'Check your connection and reload to continue.' : 'Try opening this page again.'}</p>
      <button className="rounded bg-primary px-4 py-2 text-primary-foreground" onClick={() => window.location.reload()}>Reload page</button>
    </main>
  );
}

function withSuspense(node: React.ReactNode) {
  return <Suspense fallback={<PageFallback />}>{node}</Suspense>;
}

export const router = createBrowserRouter([{ errorElement: <PageLoadFailure />, children: [
  { path: '/login', element: withSuspense(<LoginRoute />) },
  {
    path: '/projects',
    element: <RequireAuth>{withSuspense(<ProjectsRoute />)}</RequireAuth>,
  },
  {
    path: '/design',
    element: <RequireAuth>{<Navigate to="/projects" replace />}</RequireAuth>,
  },
  {
    path: '/design/:id',
    element: <RequireAuth>{withSuspense(<DesignRoute />)}</RequireAuth>,
  },
  {
    path: '/manufacturing/:id',
    element: (
      <RequireAuth role="designer">{withSuspense(<ManufacturingRoute />)}</RequireAuth>
    ),
  },
  {
    path: '/admin',
    element: <RequireAuth role="admin">{withSuspense(<AdminLayout />)}</RequireAuth>,
    children: [
      { index: true, element: withSuspense(<AdminDashboard />) },
      { path: 'users', element: withSuspense(<AdminUsers />) },
      { path: 'catalog', element: withSuspense(<AdminCatalogPage />) },
      { path: 'project-hub', element: withSuspense(<AdminProjectHub />) },
      { path: 'sales-channels', element: withSuspense(<AdminSalesChannels />) },
      { path: 'billing', element: withSuspense(<AdminBillingPage />) },
      { path: 'audit', element: withSuspense(<AdminAudit />) },
      { path: 'settings', element: withSuspense(<AdminSettingsPage />) },
      { path: 'branding', element: withSuspense(<AdminBrandingPage />) },
      { path: 'templates', element: withSuspense(<AdminTemplatesPage />) },
      { path: 'estimator-templates', element: withSuspense(<AdminEstimatorTemplatesPage />) },
      { path: 'webhooks', element: withSuspense(<AdminWebhooksPage />) },
      { path: 'api-keys', element: withSuspense(<AdminApiKeysPage />) },
      { path: 'business-units', element: withSuspense(<AdminBusinessUnitsPage />) },
      { path: 'oem-partners', element: withSuspense(<AdminOemPartnersPage />) },
      { path: 'render-sla', element: withSuspense(<AdminRenderSlaPage />) },
      { path: 'mes-usage', element: withSuspense(<AdminMesUsagePage />) },
      { path: 'ies', element: withSuspense(<AdminIesPage />) },
    ],
  },
  {
    path: '/component-designer',
    element: (
      <RequireAuth role="designer">{withSuspense(<ComponentDesignerRoute />)}</RequireAuth>
    ),
  },
  {
    path: '/production',
    element: (
      <RequireAuth role="production">{withSuspense(<ProductionRoute />)}</RequireAuth>
    ),
  },
  {
    path: '/station/queue/:kind',
    element: (
      <RequireAuth role="production">{withSuspense(<StationQueueRoute />)}</RequireAuth>
    ),
  },
  {
    path: '/station/:id?',
    element: <RequireAuth>{withSuspense(<StationRoute />)}</RequireAuth>,
  },
  // Public, token-gated. Phones load this from a QR — no login.
  { path: '/share/:id/tour/:tourId', element: withSuspense(<ShareTourRoute />) },
  { path: '/share/:id/quote', element: withSuspense(<ShareQuoteRoute />) },
  { path: '/verify-label/:id', element: withSuspense(<VerifyLabelRoute />) },
  { path: '/share/:id', element: withSuspense(<ShareRoute />) },
  { path: '/view/:designId', element: withSuspense(<ViewRoute />) },
  { path: '/', element: <Navigate to="/projects" replace /> },
  { path: '*', element: <Navigate to="/projects" replace /> },
] }]);
