import { createBrowserRouter, Navigate } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import { RequireAuth } from './routes/RequireAuth';

const LoginRoute = lazy(() => import('./routes/login'));
const ProjectsRoute = lazy(() => import('./routes/projects'));
const DesignRoute = lazy(() => import('./routes/design'));
const ManufacturingRoute = lazy(() => import('./routes/manufacturing'));
const AdminRoute = lazy(() => import('./routes/admin'));
const AdminProjectHubRoute = lazy(() => import('./routes/admin-project-hub'));
const ComponentDesignerRoute = lazy(() => import('./routes/component-designer'));
const StationRoute = lazy(() => import('./routes/station'));
const ProductionRoute = lazy(() => import('./routes/production'));
const ShareRoute = lazy(() => import('./routes/share'));
const ShareTourRoute = lazy(() => import('./routes/share-tour'));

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

function withSuspense(node: React.ReactNode) {
  return <Suspense fallback={<PageFallback />}>{node}</Suspense>;
}

export const router = createBrowserRouter([
  { path: '/login', element: withSuspense(<LoginRoute />) },
  {
    path: '/projects',
    element: <RequireAuth>{withSuspense(<ProjectsRoute />)}</RequireAuth>,
  },
  {
    path: '/design/:id?',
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
    element: (
      <RequireAuth role="admin">{withSuspense(<AdminRoute />)}</RequireAuth>
    ),
  },
  {
    path: '/admin/project-hub',
    element: (
      <RequireAuth role="admin">{withSuspense(<AdminProjectHubRoute />)}</RequireAuth>
    ),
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
    path: '/station/:id?',
    element: <RequireAuth>{withSuspense(<StationRoute />)}</RequireAuth>,
  },
  // Public, token-gated. Phones load this from a QR — no login.
  { path: '/share/:id/tour/:tourId', element: withSuspense(<ShareTourRoute />) },
  { path: '/share/:id', element: withSuspense(<ShareRoute />) },
  { path: '/', element: <Navigate to="/projects" replace /> },
  { path: '*', element: <Navigate to="/projects" replace /> },
]);
