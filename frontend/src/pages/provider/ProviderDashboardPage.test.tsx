import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ProviderDashboardPage } from './ProviderDashboardPage';
import { useAppStore } from '../../store';
import { setMockDelay } from '../../services/mockApi';
import { User, ProviderProfile, Errand } from '../../types';

describe('ProviderDashboardPage (T-7.4)', () => {
  const mockProvider: User = {
    id: 'usr_prov_dash_1',
    name: 'Samuel Mwangi',
    email: 'samuel.provider@example.com',
    phone: '0712345678',
    role: 'provider',
    status: 'active',
    createdAt: '2026-10-01T00:00:00Z',
  };

  const activeProfile: ProviderProfile = {
    userId: mockProvider.id,
    serviceType: 'Delivery',
    area: 'Nyeri CBD',
    price: 350,
    expressFee: 500,
    isAvailable: true,
    expressEligible: true,
    adminVerified: false,
    verificationRequested: false,
    verificationRequestedAt: null,
    acceptsExpress: true,
    commissionOwed: 210,
    commissionBlocked: false,
    rating: 4.8,
    ratingCount: 10,
    completedCount: 15,
  };

  const samplePendingErrand: Errand = {
    id: 'err_pending_dash_1',
    customerId: 'usr_cust_dash',
    providerId: mockProvider.id,
    retryOf: null,
    serviceType: 'Delivery',
    area: 'Nyeri CBD',
    urgency: 'standard',
    scheduledFor: null,
    description: 'Deliver groceries from Chania Supermarket',
    status: 'pending',
    serviceFee: 350,
    commissionAmount: 35,
    completedAt: null,
    autoConfirmed: false,
    proofUrl: null,
    createdAt: '2026-10-31T12:00:00Z',
  };

  beforeEach(() => {
    setMockDelay(false);
    useAppStore.setState({
      users: [mockProvider],
      profiles: [activeProfile],
      errands: [samplePendingErrand],
      messages: [],
      ratings: [],
      reports: [],
      commissionPayments: [],
      notifications: [],
      transactions: [],
      currentSession: {
        token: 'token_prov_dash',
        user: mockProvider,
      },
    });
  });

  afterEach(() => {
    setMockDelay(false);
    vi.restoreAllMocks();
  });

  it('renders provider dashboard with profile info, service summary, and stats', async () => {
    render(
      <MemoryRouter>
        <ProviderDashboardPage />
      </MemoryRouter>,
    );

    // Provider name and service info
    expect(await screen.findByText('Samuel Mwangi')).toBeInTheDocument();
    expect(screen.getAllByText('Nyeri CBD')[0]).toBeInTheDocument();
    expect(screen.getByText(/KES 350 standard/i)).toBeInTheDocument();
    expect(screen.getByText(/KES 500 Express/i)).toBeInTheDocument();

    // Stats cards
    expect(screen.getByText('KES 210')).toBeInTheDocument();
    expect(screen.getByText('15')).toBeInTheDocument(); // completed count
    expect(screen.getAllByText('4.8')[0]).toBeInTheDocument(); // average rating

    // Section headings
    expect(screen.getByText('Incoming Requests')).toBeInTheDocument();
    expect(screen.getByText('Upcoming Commitments')).toBeInTheDocument();
    expect(screen.getByText(/Performance Analytics/i)).toBeInTheDocument();
  });

  it('allows toggling directory availability', async () => {
    render(
      <MemoryRouter>
        <ProviderDashboardPage />
      </MemoryRouter>,
    );

    await screen.findByText('Samuel Mwangi');
    expect(screen.getByText('Visible to customers')).toBeInTheDocument();

    const availabilityToggle = screen.getByLabelText('Toggle availability');
    fireEvent.click(availabilityToggle);

    await waitFor(() => {
      expect(screen.getByText('Hidden from searches')).toBeInTheDocument();
      expect(screen.getByText('Paused (Offline)')).toBeInTheDocument();
    });

    const expressToggle = screen.getByLabelText('Toggle express errands');
    expect(expressToggle).toBeDisabled();

    const storedProfile = useAppStore
      .getState()
      .profiles.find((p) => p.userId === mockProvider.id);
    expect(storedProfile?.isAvailable).toBe(false);
    expect(storedProfile?.acceptsExpress).toBe(false);

    // Turning availability back on restores the Express toggle (paused until re-enabled)
    fireEvent.click(availabilityToggle);
    await waitFor(() => {
      expect(screen.getByText('Visible to customers')).toBeInTheDocument();
      expect(screen.getByText('Paused')).toBeInTheDocument();
    });
    expect(expressToggle).not.toBeDisabled();
  });

  it('allows toggling express errands when eligible', async () => {
    render(
      <MemoryRouter>
        <ProviderDashboardPage />
      </MemoryRouter>,
    );

    await screen.findByText('Samuel Mwangi');
    expect(screen.getByText('Active (30-min urgent)')).toBeInTheDocument();

    const expressToggle = screen.getByLabelText('Toggle express errands');
    fireEvent.click(expressToggle);

    await waitFor(() => {
      expect(screen.getByText('Paused')).toBeInTheDocument();
    });

    const storedProfile = useAppStore
      .getState()
      .profiles.find((p) => p.userId === mockProvider.id);
    expect(storedProfile?.acceptsExpress).toBe(false);
  });

  it('displays locked explanation and handles verification request when not eligible', async () => {
    useAppStore.setState({
      profiles: [
        {
          ...activeProfile,
          expressEligible: false,
          acceptsExpress: false,
          verificationRequested: false,
        },
      ],
    });

    render(
      <MemoryRouter>
        <ProviderDashboardPage />
      </MemoryRouter>,
    );

    await screen.findByText('Samuel Mwangi');
    expect(screen.getByText('Not eligible')).toBeInTheDocument();
    expect(screen.getByText(/Why is Express locked\?/i)).toBeInTheDocument();

    const requestBtn = screen.getByRole('button', { name: /Request Express Verification/i });
    fireEvent.click(requestBtn);

    await waitFor(() => {
      expect(screen.getByText('Verification Pending')).toBeInTheDocument();
    });

    const storedProfile = useAppStore
      .getState()
      .profiles.find((p) => p.userId === mockProvider.id);
    expect(storedProfile?.verificationRequested).toBe(true);
  });

  it('displays prominent alert banner when commission balance is blocked', async () => {
    useAppStore.setState({
      profiles: [
        {
          ...activeProfile,
          commissionOwed: 550,
          commissionBlocked: true,
        },
      ],
    });

    render(
      <MemoryRouter>
        <ProviderDashboardPage />
      </MemoryRouter>,
    );

    await screen.findByText('Samuel Mwangi');
    expect(
      screen.getByText(/Account Blocked - Commission Balance Exceeded/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Pay Commission Now/i })).toBeInTheDocument();
  });

  it('renders pending requests and allows accepting them', async () => {
    render(
      <MemoryRouter>
        <ProviderDashboardPage />
      </MemoryRouter>,
    );

    await screen.findByText('Samuel Mwangi');
    expect(
      screen.getByText('Deliver groceries from Chania Supermarket'),
    ).toBeInTheDocument();

    const acceptBtn = screen.getByRole('button', { name: /Accept/i });
    fireEvent.click(acceptBtn);

    await waitFor(() => {
      const errand = useAppStore
        .getState()
        .errands.find((e) => e.id === samplePendingErrand.id);
      expect(errand?.status).toBe('accepted');
    });
  });
});

