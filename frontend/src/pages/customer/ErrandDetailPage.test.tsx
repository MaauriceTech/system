import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ErrandDetailPage } from './ErrandDetailPage';
import { useStore } from '../../store';
import { mockApi } from '../../services/mockApi';
import { Errand, User, ProviderProfile } from '../../types';

vi.mock('../../services/mockApi', () => ({
  mockApi: {
    getErrand: vi.fn(),
    cancelErrand: vi.fn(),
    updateErrandStatus: vi.fn(),
    attachProof: vi.fn(),
  },
}));

describe('ErrandDetailPage (T-4.3)', () => {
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

  const mockProviderProfile: ProviderProfile = {
    userId: providerUser.id,
    serviceType: 'Shopping',
    area: 'Nyeri CBD',
    price: 350,
    expressFee: 500,
    isAvailable: true,
    expressEligible: true,
    adminVerified: true,
    verificationRequested: false,
    verificationRequestedAt: null,
    acceptsExpress: true,
    commissionOwed: 0,
    commissionBlocked: false,
    rating: 4.8,
    ratingCount: 12,
    completedCount: 15,
  };

  const mockErrand: Errand = {
    id: 'err_test_detail',
    customerId: customerUser.id,
    providerId: providerUser.id,
    retryOf: null,
    serviceType: 'Shopping',
    area: 'Nyeri CBD',
    urgency: 'express',
    scheduledFor: null,
    description: 'Urgent vegetable shopping at Nyeri main market',
    status: 'pending',
    serviceFee: 500,
    commissionAmount: 50,
    completedAt: null,
    autoConfirmed: false,
    proofUrl: null,
    createdAt: '2026-10-31T09:00:00.000Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders NotFoundPage when errand is not found or access is denied', async () => {
    useStore.setState({
      currentSession: {
        user: customerUser,
        token: 'cust_token',
      },
    });

    vi.mocked(mockApi.getErrand).mockRejectedValue(new Error('Errand not found.'));

    render(
      <MemoryRouter initialEntries={['/errands/err_invalid']}>
        <Routes>
          <Route path="/errands/:id" element={<ErrandDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Page Not Found/i)).toBeInTheDocument();
    });
  });

  it('renders complete errand details, status stepper, and cancel option for customer', async () => {
    useStore.setState({
      currentSession: {
        user: customerUser,
        token: 'cust_token',
      },
    });

    vi.mocked(mockApi.getErrand).mockResolvedValue({
      errand: mockErrand,
      customer: customerUser,
      provider: providerUser,
      providerProfile: mockProviderProfile,
    });

    render(
      <MemoryRouter initialEntries={['/errands/err_test_detail']}>
        <Routes>
          <Route path="/errands/:id" element={<ErrandDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Urgent vegetable shopping at Nyeri main market/i)).toBeInTheDocument();
      expect(screen.getByText('KES 500')).toBeInTheDocument();
      expect(screen.getByText('Wanjiku K.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /cancel errand/i })).toBeInTheDocument();
    });
  });

  it('handles customer cancelling the errand', async () => {
    useStore.setState({
      currentSession: {
        user: customerUser,
        token: 'cust_token',
      },
    });

    vi.mocked(mockApi.getErrand).mockResolvedValue({
      errand: mockErrand,
      customer: customerUser,
      provider: providerUser,
      providerProfile: mockProviderProfile,
    });

    vi.mocked(mockApi.cancelErrand).mockResolvedValue({
      ...mockErrand,
      status: 'cancelled',
    });

    render(
      <MemoryRouter initialEntries={['/errands/err_test_detail']}>
        <Routes>
          <Route path="/errands/:id" element={<ErrandDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /cancel errand/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /cancel errand/i }));

    expect(screen.getByText(/Cancel Errand Request\?/i)).toBeInTheDocument();
    const confirmBtn = screen.getByRole('button', { name: /yes, cancel errand/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockApi.cancelErrand).toHaveBeenCalledWith(mockErrand.id);
    });
  });

  it('renders provider controls when viewed by assigned provider', async () => {
    useStore.setState({
      currentSession: {
        user: providerUser,
        token: 'prov_token',
      },
    });

    vi.mocked(mockApi.getErrand).mockResolvedValue({
      errand: {
        ...mockErrand,
        status: 'accepted',
      },
      customer: customerUser,
      provider: providerUser,
      providerProfile: mockProviderProfile,
    });

    vi.mocked(mockApi.updateErrandStatus).mockResolvedValue({
      ...mockErrand,
      status: 'in_progress',
    });

    render(
      <MemoryRouter initialEntries={['/errands/err_test_detail']}>
        <Routes>
          <Route path="/errands/:id" element={<ErrandDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /start errand/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /start errand/i }));

    await waitFor(() => {
      expect(mockApi.updateErrandStatus).toHaveBeenCalledWith(mockErrand.id, 'start');
    });
  });

  it('renders fallback banner when errand is rejected for customer', async () => {
    useStore.setState({
      currentSession: {
        user: customerUser,
        token: 'cust_token',
      },
    });

    vi.mocked(mockApi.getErrand).mockResolvedValue({
      errand: {
        ...mockErrand,
        status: 'rejected',
      },
      customer: customerUser,
      provider: providerUser,
      providerProfile: mockProviderProfile,
    });

    render(
      <MemoryRouter initialEntries={['/errands/err_test_detail']}>
        <Routes>
          <Route path="/errands/:id" element={<ErrandDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/This provider is unable to accept your errand/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /view other providers/i })).toBeInTheDocument();
    });
  });

  it('hides chat button and shows privacy notice and pending commission for admins', async () => {
    const adminUser: User = {
      id: 'usr_admin_detail',
      name: 'Peter Mutua',
      email: 'admin@nyeri.test',
      phone: '0700000001',
      role: 'admin',
      status: 'active',
      createdAt: '2026-10-01T08:00:00.000Z',
    };

    useStore.setState({
      currentSession: {
        user: adminUser,
        token: 'admin_token',
      },
    });

    vi.mocked(mockApi.getErrand).mockResolvedValue({
      errand: {
        ...mockErrand,
        status: 'in_progress',
        commissionAmount: null,
      },
      customer: customerUser,
      provider: providerUser,
      providerProfile: mockProviderProfile,
    });

    render(
      <MemoryRouter initialEntries={['/errands/err_test_detail']}>
        <Routes>
          <Route path="/errands/:id" element={<ErrandDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/Chat is private between the customer and provider\./i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Open Errand Chat/i })).not.toBeInTheDocument();
    expect(screen.getAllByText('Pending confirm')).toHaveLength(2);
  });

  it('shows read-only chat access and preservation notice on finished confirmed errands', async () => {
    useStore.setState({
      currentSession: {
        user: customerUser,
        token: 'cust_token',
      },
    });

    vi.mocked(mockApi.getErrand).mockResolvedValue({
      errand: {
        ...mockErrand,
        status: 'confirmed',
        completedAt: '2026-10-31T10:30:00.000Z',
      },
      customer: customerUser,
      provider: providerUser,
      providerProfile: mockProviderProfile,
    });

    render(
      <MemoryRouter initialEntries={['/errands/err_test_detail']}>
        <Routes>
          <Route path="/errands/:id" element={<ErrandDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('button', { name: /View Read-Only Chat/i })).toBeInTheDocument();
    expect(
      screen.getByText(/Messages remain saved as read-only after completion\./i),
    ).toBeInTheDocument();
  });
});
