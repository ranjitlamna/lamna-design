import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { OutputsHubPanel } from './OutputsHubPanel';
import { DesignIdContext } from '../dock/DesignContext';
import { useDesignStore } from '../../../stores/design.store';

describe('OutputsHubPanel (IV-V0 smoke)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    useDesignStore.getState().setState({ designName: 'Pilot hub', rooms: [] }, { resetHistory: true });
  });

  it('renders the hub heading and at least three output cards', () => {
    render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <DesignIdContext.Provider value="design-smoke-1">
            <OutputsHubPanel />
          </DesignIdContext.Provider>
        </QueryClientProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /outputs hub/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /design-side manufacturing check/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /production pack/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /download production pack/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Quote' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /BOQ & schedules/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Cutlist & CNC/i })).toBeInTheDocument();
    expect(screen.getByTestId('factory-handoff-status')).toBeInTheDocument();
    expect(screen.getByTestId('factory-handoff-status')).toHaveAttribute('data-status', 'unlinked');
    expect(screen.getByTestId('plus-offline-banner')).toBeInTheDocument();
  });

  it('shows read-only saw preview and Plus label preset picker (C6)', () => {
    render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <DesignIdContext.Provider value="design-smoke-1">
            <OutputsHubPanel />
          </DesignIdContext.Provider>
        </QueryClientProvider>
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: /what the saw will get/i })).toBeInTheDocument();
    expect(screen.getByTestId('saw-preview')).toBeInTheDocument();
    expect(screen.getByTestId('label-preset-picker')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'L12' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'L30' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'C70' })).toBeInTheDocument();
  });
});
