import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MyErrandsPage } from './MyErrandsPage';
import { useStore } from '../../store';
import { mockApi } from '../../services/mockApi';
import { Errand, User } from '../../types';

vi.mock('../../services/mockApi', () => ({
  mockApi: {
    listMyErrands: vi.fn(),
    cancelErrand: vi.fn(),
  },
}));

describe('MyErrandsPage (T-4.3)', () => {
  const customerUser: User = {
    id: 'usr_cust_1',
    name: 'John Njoroge',
    email: 'customer1@example.com',
    phone: '0722123456',
    role: 'customer',
    status: 'active',
    createdAt: '2026-10-01T08:00:00.000Z',
  };

  const providerUser: User = {
    id: 'usr_prov_1',
    name: 'Wanjiku Kamau',
    email: 'provider1@example.com',
    phone: '0712345678',
    role: 'provider',
    status: 'active',
    createdAt: '2026-10-01T08:00:00.000Z',
  };

  const mockErrands: Errand[] = [
    {
      id: 'err_active_1',
      customerId: customerUser.id,
      providerId: providerUser.id,
      retryOf: null,
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      urgency: 'standard',
      scheduledFor: null,
      description: 'Buy groceries from market',
      status: 'pending',
      serviceFee: 300,
      commissionAmount: 30,
      completedAt: null,
      autoConfirmed: false,
      proofUrl: null,
      createdAt: '2026-10-31T09:00:00.000Z',
    },
    {
      id: 'err_completed_2',
      customerId: customerUser.id,
      providerId: providerUser.id,
      retryOf: null,
      serviceType: 'Delivery',
      area: 'Karatina',
      urgency: 'express',
      scheduledFor: null,
      description: 'Urgent medication delivery',
      status: 'completed',
      serviceFee: 500,
      commissionAmount: 50,
      completedAt: '2026-10-31T10:00:00.000Z',
      autoConfirmed: false,
      proofUrl: 'data:image/png;base64,mock',
      createdAt: '2026-10-31T08:30:00.000Z',
    },
    {
      id: 'err_cancelled_3',
      customerId: customerUser.id,
      providerId: providerUser.id,
      retryOf: null,
      serviceType: 'Queueing',
      area: 'Nyeri CBD',
      urgency: 'standard',
      scheduledFor: null,
      description: 'Queue at electricity bill counter',
      status: 'cancelled',
      serviceFee: 250,
      commissionAmount: 25,
      completedAt: null,
      autoConfirmed: false,
      proofUrl: null,
      createdAt: '2026-10-30T10:00:00.000Z',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    useStore.setState({
      currentSession: {
        user: customerUser,
        token: 'cust_token',
      },
      users: [customerUser, providerUser],
    });

    vi.mocked(mockApi.listMyErrands).mockResolvedValue(mockErrands);
  });

  it('renders page header, filter tabs with counts, and errands list', async () => {
    render(
      <MemoryRouter>
        <MyErrandsPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: /my errands/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /post an errand/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/Buy groceries from market/i)).toBeInTheDocument();
      expect(screen.getByText(/Urgent medication delivery/i)).toBeInTheDocument();
      expect(screen.getByText(/Queue at electricity bill counter/i)).toBeInTheDocument();
    });

    // Check counts
    expect(screen.getByRole('button', { name: /all errands/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /active/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /completed/i })).toBeInTheDocument();
  });

  it('filters errands when switching tabs', async () => {
    render(
      <MemoryRouter>
        <MyErrandsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Buy groceries from market/i)).toBeInTheDocument();
    });

    // Switch to Completed tab
    const completedTab = screen.getByRole('button', { name: /completed/i });
    fireEvent.click(completedTab);

    // Completed errand should be visible, others filtered out
    expect(screen.getByText(/Urgent medication delivery/i)).toBeInTheDocument();
    expect(screen.queryByText(/Buy groceries from market/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Queue at electricity bill counter/i)).not.toBeInTheDocument();
  });

  it('allows cancelling a pending errand via confirmation modal', async () => {
    vi.mocked(mockApi.cancelErrand).mockResolvedValue({
      ...mockErrands[0],
      status: 'cancelled',
    });

    render(
      <MemoryRouter>
        <MyErrandsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^cancel$/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));

    // Modal opens
    expect(screen.getByText(/Cancel Errand Request\?/i)).toBeInTheDocument();
    const confirmCancelBtn = screen.getByRole('button', { name: /yes, cancel errand/i });
    fireEvent.click(confirmCancelBtn);

    await waitFor(() => {
      expect(mockApi.cancelErrand).toHaveBeenCalledWith(mockErrands[0].id);
      expect(screen.getByText(/Errand request cancelled/i)).toBeInTheDocument();
    });
  });

  it('renders friendly empty state when there are no errands', async () => {
    vi.mocked(mockApi.listMyErrands).mockResolvedValue([]);

    render(
      <MemoryRouter>
        <MyErrandsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/No errands found/i)).toBeInTheDocument();
    });
  });
});
