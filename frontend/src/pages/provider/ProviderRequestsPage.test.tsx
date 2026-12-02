import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ProviderRequestsPage } from './ProviderRequestsPage';
import { useStore } from '../../store';
import { mockApi } from '../../services/mockApi';
import { Errand, User } from '../../types';

vi.mock('../../services/mockApi', () => ({
  mockApi: {
    listMyErrands: vi.fn(),
    updateErrandStatus: vi.fn(),
    attachProof: vi.fn(),
  },
}));

describe('ProviderRequestsPage (T-4.2)', () => {
  const providerUser: User = {
    id: 'usr_prov_1',
    name: 'Wanjiku Kamau',
    email: 'wanjiku.kamau@example.com',
    phone: '0712345678',
    role: 'provider',
    status: 'active',
    createdAt: '2026-10-01T08:00:00.000Z',
  };

  const customerUser: User = {
    id: 'usr_cust_1',
    name: 'John Njoroge',
    email: 'john.njoroge@example.com',
    phone: '0722123456',
    role: 'customer',
    status: 'active',
    createdAt: '2026-10-01T08:00:00.000Z',
  };

  const mockPendingErrand: Errand = {
    id: 'err_test_101',
    customerId: customerUser.id,
    providerId: providerUser.id,
    retryOf: null,
    serviceType: 'Shopping',
    area: 'Nyeri CBD',
    urgency: 'standard',
    scheduledFor: null,
    description: 'Please buy fresh produce at Nyeri Open Air market',
    status: 'pending',
    serviceFee: 350,
    commissionAmount: 35,
    completedAt: null,
    autoConfirmed: false,
    proofUrl: null,
    createdAt: '2026-10-31T09:00:00.000Z',
  };

  const mockAcceptedErrand: Errand = {
    id: 'err_test_102',
    customerId: customerUser.id,
    providerId: providerUser.id,
    retryOf: null,
    serviceType: 'Delivery',
    area: 'Karatina',
    urgency: 'express',
    scheduledFor: null,
    description: 'Deliver parcel to Karatina Stage',
    status: 'accepted',
    serviceFee: 500,
    commissionAmount: 50,
    completedAt: null,
    autoConfirmed: false,
    proofUrl: null,
    createdAt: '2026-10-31T09:30:00.000Z',
  };

  const mockInProgressErrand: Errand = {
    id: 'err_test_103',
    customerId: customerUser.id,
    providerId: providerUser.id,
    retryOf: null,
    serviceType: 'Document collection',
    area: 'Ruringu',
    urgency: 'standard',
    scheduledFor: null,
    description: 'Collect signed documents at sub-county office',
    status: 'in_progress',
    serviceFee: 400,
    commissionAmount: 40,
    completedAt: null,
    autoConfirmed: false,
    proofUrl: null,
    createdAt: '2026-10-31T08:00:00.000Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    useStore.setState({
      currentSession: {
        user: providerUser,
        token: 'prov_token',
      },
      users: [providerUser, customerUser],
    });

    vi.mocked(mockApi.listMyErrands).mockResolvedValue([
      mockPendingErrand,
      mockAcceptedErrand,
      mockInProgressErrand,
    ]);
  });

  it('renders page tabs, errand counts, and incoming pending requests', async () => {
    render(
      <MemoryRouter>
        <ProviderRequestsPage />
      </MemoryRouter>,
    );

    // Header check
    expect(screen.getByText(/Errand Requests & Active Tasks/i)).toBeInTheDocument();

    // Tabs check
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /new requests/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /active errands/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /completed & history/i })).toBeInTheDocument();
    });

    // Verify pending errand card content
    expect(screen.getByText(/Please buy fresh produce at Nyeri Open Air market/i)).toBeInTheDocument();
    expect(screen.getByText('John N.')).toBeInTheDocument();
    expect(screen.getByText('KES 350')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /accept errand/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reject/i })).toBeInTheDocument();
  });

  it('handles accepting a pending errand request', async () => {
    vi.mocked(mockApi.updateErrandStatus).mockResolvedValue({
      ...mockPendingErrand,
      status: 'accepted',
    });

    render(
      <MemoryRouter>
        <ProviderRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /accept errand/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /accept errand/i }));

    await waitFor(() => {
      expect(mockApi.updateErrandStatus).toHaveBeenCalledWith(mockPendingErrand.id, 'accept');
      expect(screen.getByText(/Errand accepted! You can now chat and coordinate/i)).toBeInTheDocument();
    });
  });

  it('handles declining a pending errand request via confirmation modal', async () => {
    vi.mocked(mockApi.updateErrandStatus).mockResolvedValue({
      ...mockPendingErrand,
      status: 'rejected',
    });

    render(
      <MemoryRouter>
        <ProviderRequestsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /reject/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /reject/i }));

    // Confirmation modal should open
    expect(screen.getByText(/Decline Errand Request\?/i)).toBeInTheDocument();
    const confirmBtn = screen.getByRole('button', { name: /yes, decline request/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockApi.updateErrandStatus).toHaveBeenCalledWith(mockPendingErrand.id, 'reject');
      expect(screen.getByText(/Errand request declined. Customer has been notified/i)).toBeInTheDocument();
    });
  });

  it('handles starting an accepted errand and completing an in_progress errand', async () => {
    vi.mocked(mockApi.updateErrandStatus).mockResolvedValue({
      ...mockAcceptedErrand,
      status: 'in_progress',
    });

    render(
      <MemoryRouter>
        <ProviderRequestsPage />
      </MemoryRouter>,
    );

    // Switch to Active Errands tab
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /active errands/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /active errands/i }));

    // Check accepted and in_progress items
    expect(screen.getByText(/Deliver parcel to Karatina Stage/i)).toBeInTheDocument();
    expect(screen.getByText(/Collect signed documents at sub-county office/i)).toBeInTheDocument();

    // Start accepted errand
    const startBtn = screen.getByRole('button', { name: /start errand/i });
    fireEvent.click(startBtn);

    await waitFor(() => {
      expect(mockApi.updateErrandStatus).toHaveBeenCalledWith(mockAcceptedErrand.id, 'start');
    });

    // Complete in_progress errand
    const completeBtn = screen.getByRole('button', { name: /mark completed/i });
    fireEvent.click(completeBtn);

    expect(screen.getByText(/Mark Errand Completed/i)).toBeInTheDocument();
    const confirmCompleteBtn = screen.getByRole('button', { name: /confirm completed/i });
    fireEvent.click(confirmCompleteBtn);

    await waitFor(() => {
      expect(mockApi.updateErrandStatus).toHaveBeenCalledWith(mockInProgressErrand.id, 'complete');
    });
  });
});
