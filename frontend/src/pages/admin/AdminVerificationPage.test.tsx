import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminVerificationPage } from './AdminVerificationPage';
import { useAppStore } from '../../store';
import { setMockDelay } from '../../services/mockApi';
import { User, ProviderProfile } from '../../types';

describe('AdminVerificationPage (T-7.6)', () => {
  const mockAdmin: User = {
    id: 'usr_admin_verif_1',
    name: 'Wanjiku Kamau',
    email: 'admin@example.com',
    phone: '0700000000',
    role: 'admin',
    status: 'active',
    createdAt: '2026-10-01T00:00:00Z',
  };

  const sampleProvider: User = {
    id: 'usr_prov_verif_1',
    name: 'James Mwangi',
    email: 'james@example.com',
    phone: '0711223344',
    role: 'provider',
    status: 'active',
    createdAt: '2026-10-01T00:00:00Z',
  };

  const sampleProfile: ProviderProfile = {
    userId: sampleProvider.id,
    serviceType: 'Delivery',
    area: 'Nyeri CBD',
    price: 350,
    expressFee: 500,
    isAvailable: true,
    expressEligible: false,
    adminVerified: false,
    verificationRequested: true,
    verificationRequestedAt: '2026-10-31T09:00:00Z',
    acceptsExpress: false,
    commissionOwed: 0,
    commissionBlocked: false,
    rating: 3.8,
    ratingCount: 3,
    completedCount: 4,
  };

  beforeEach(() => {
    setMockDelay(false);
    useAppStore.setState({
      users: [mockAdmin, sampleProvider],
      profiles: [{ ...sampleProfile }],
      errands: [],
      messages: [],
      ratings: [],
      reports: [],
      commissionPayments: [],
      notifications: [],
      transactions: [],
      currentSession: {
        token: 'token_admin_verif',
        user: mockAdmin,
      },
    });
  });

  afterEach(() => {
    setMockDelay(false);
    vi.restoreAllMocks();
  });

  it('renders pending verification requests queue with provider stats', async () => {
    render(
      <MemoryRouter>
        <AdminVerificationPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Express Verification Queue')).toBeInTheDocument();
    expect(await screen.findByText('James Mwangi')).toBeInTheDocument();
    expect(screen.getByText('0711223344')).toBeInTheDocument();
    expect(screen.getByText('3.8')).toBeInTheDocument();
    expect(screen.getByText(/4 completed errands/i)).toBeInTheDocument();

    expect(screen.getByRole('button', { name: /Approve Express/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Decline/i })).toBeInTheDocument();
  });

  it('allows approving verification request and unlocks provider express eligibility', async () => {
    render(
      <MemoryRouter>
        <AdminVerificationPage />
      </MemoryRouter>,
    );

    await screen.findByText('James Mwangi');

    const approveBtn = screen.getByRole('button', { name: /Approve Express/i });
    fireEvent.click(approveBtn);

    // Confirm dialog
    const confirmBtn = screen.getByRole('button', { name: 'Approve Provider' });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      const profile = useAppStore
        .getState()
        .profiles.find((p) => p.userId === sampleProvider.id);
      expect(profile?.adminVerified).toBe(true);
      expect(profile?.expressEligible).toBe(true);
      expect(profile?.verificationRequested).toBe(false);
    });
  });

  it('allows declining verification request', async () => {
    render(
      <MemoryRouter>
        <AdminVerificationPage />
      </MemoryRouter>,
    );

    await screen.findByText('James Mwangi');

    const declineBtn = screen.getByRole('button', { name: /Decline/i });
    fireEvent.click(declineBtn);

    // Confirm dialog
    const confirmBtn = screen.getByRole('button', { name: 'Decline Request' });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      const profile = useAppStore
        .getState()
        .profiles.find((p) => p.userId === sampleProvider.id);
      expect(profile?.adminVerified).toBe(false);
      expect(profile?.verificationRequested).toBe(false);
    });
  });
});

