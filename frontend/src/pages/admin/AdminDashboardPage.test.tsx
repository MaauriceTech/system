import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminDashboardPage } from './AdminDashboardPage';
import { useAppStore } from '../../store';
import { setMockDelay } from '../../services/mockApi';
import { User, ProviderProfile, Errand } from '../../types';

describe('AdminDashboardPage (T-7.5)', () => {
  const mockAdmin: User = {
    id: 'usr_admin_dash_1',
    name: 'Wanjiku Kamau',
    email: 'admin@example.com',
    phone: '0700000000',
    role: 'admin',
    status: 'active',
    createdAt: '2026-10-01T00:00:00Z',
  };

  const sampleProvider: User = {
    id: 'usr_prov_admin_1',
    name: 'Samuel Mwangi',
    email: 'samuel@example.com',
    phone: '0712345678',
    role: 'provider',
    status: 'active',
    createdAt: '2026-10-01T00:00:00Z',
  };

  const sampleCustomer: User = {
    id: 'usr_cust_admin_1',
    name: 'Grace Wambui',
    email: 'grace@example.com',
    phone: '0722334455',
    role: 'customer',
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
    expressEligible: true,
    adminVerified: true,
    verificationRequested: false,
    verificationRequestedAt: null,
    acceptsExpress: true,
    commissionOwed: 70,
    commissionBlocked: false,
    rating: 4.8,
    ratingCount: 12,
    completedCount: 20,
  };

  const sampleErrand: Errand = {
    id: 'err_admin_dash_1',
    customerId: sampleCustomer.id,
    providerId: sampleProvider.id,
    retryOf: null,
    serviceType: 'Delivery',
    area: 'Nyeri CBD',
    urgency: 'standard',
    scheduledFor: null,
    description: 'Fresh vegetables delivery to Ruringu',
    status: 'confirmed',
    serviceFee: 350,
    commissionAmount: 35,
    completedAt: '2026-10-31T14:00:00Z',
    autoConfirmed: false,
    proofUrl: null,
    createdAt: '2026-10-31T12:00:00Z',
  };

  beforeEach(() => {
    setMockDelay(false);
    useAppStore.setState({
      users: [mockAdmin, sampleProvider, sampleCustomer],
      profiles: [sampleProfile],
      errands: [sampleErrand],
      messages: [],
      ratings: [
        {
          errandId: sampleErrand.id,
          customerId: sampleCustomer.id,
          providerId: sampleProvider.id,
          score: 5,
          comment: 'Excellent service!',
          createdAt: '2026-10-31T15:00:00Z',
        },
      ],
      reports: [],
      commissionPayments: [],
      notifications: [],
      transactions: [],
      currentSession: {
        token: 'token_admin_dash',
        user: mockAdmin,
      },
    });
  });

  afterEach(() => {
    setMockDelay(false);
    vi.restoreAllMocks();
  });

  it('renders admin dashboard with KPI metric totals', async () => {
    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>,
    );

    // Header
    expect(await screen.findByText('Admin Analytics & Operations')).toBeInTheDocument();

    // Metric cards
    expect(screen.getByText('Total Errands')).toBeInTheDocument();
    expect(screen.getByText('Registered Providers')).toBeInTheDocument();
    expect(screen.getByText('Registered Customers')).toBeInTheDocument();
    expect(screen.getByText('Commission Collected')).toBeInTheDocument();
    expect(screen.getByText('Commission Owed')).toBeInTheDocument();

    // Values
    expect(screen.getByText('KES 35')).toBeInTheDocument(); // commission collected
    expect(screen.getByText('KES 70')).toBeInTheDocument(); // commission owed
  });

  it('renders visual chart sections and quick navigation links', async () => {
    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>,
    );

    await screen.findByText('Admin Analytics & Operations');

    // Chart titles
    expect(screen.getByText('Errands by Lifecycle Status')).toBeInTheDocument();
    expect(screen.getByText('Platform Commission Trend')).toBeInTheDocument();
    expect(screen.getByText('Errands by Service')).toBeInTheDocument();
    expect(screen.getByText('Errands by County Area')).toBeInTheDocument();
    expect(screen.getByText('Provider Ratings')).toBeInTheDocument();

    // Quick navigation action links
    expect(screen.getByRole('link', { name: /Users & Reports/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /All Errands/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Verification Queue/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Commissions & Ledger/i })).toBeInTheDocument();
  });
});

