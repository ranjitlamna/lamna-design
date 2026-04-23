import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { router } from './App';
import { restoreSession } from './stores/auth.store';
import { BrandingProvider } from './components/branding/BrandingProvider';
import { NotificationToastBridge } from './components/notifications/NotificationToastBridge';
import './index.css';

// Per-resource staleTime tuning - see plan Phase 3.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => {
        // Never retry 4xx
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const status = (error as any)?.response?.status;
        if (status && status >= 400 && status < 500) return false;
        return failureCount < 2;
      },
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
});

// Try to silently recover an access token using the LamnaPlus refresh cookie.
restoreSession().finally(() => {
  ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrandingProvider>
          <RouterProvider router={router} />
          <NotificationToastBridge />
          <Toaster position="bottom-right" richColors closeButton />
        </BrandingProvider>
      </QueryClientProvider>
    </React.StrictMode>
  );
});
