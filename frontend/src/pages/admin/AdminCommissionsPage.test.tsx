import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminCommissionsPage } from './AdminCommissionsPage';
import { useAppStore } from '../../store';
import { setMockDelay } from '../../services/mockApi';
import { User, ProviderProfile, CommissionPayment, Errand } from '../../types';

describe('AdminCommissionsPage (T-6.4)', () => {
  const mockAdmin: User = {
    id: 'usr_admin_test',
    name: 'Admin Wangari',
    email: 'admin@example.com',
    phone: '0700000000',
    role: 'admin',
    status: 'active',
    createdAt: '2026-09-01T00:00:00Z',
  };

  const provider1: User = {
    id: 'usr_prov_admin_1',
    name: 'Daniel Kariuki',
    email: 'daniel@example.com',
    phone: '0711223344',
    role: 'provider',
    status: 'active',
    createdAt: '2026-10-01T00:00:00Z',
  };

  const provider2: User = {
    id: 'usr_prov_admin_2',
    name: 'Josephine Muthoni',
    email: 'josephine@example.com',
    phone: '0722334455',
    role: 'provider',
    status: 'active',
    createdAt: '2026-10-01T00:00:00Z',
  };

  const profile1: ProviderProfile = {
    userId: provider1.id,
    serviceType: 'Delivery',
    area: 'Nyeri CBD',
    price: 300,
    expressFee: 450,
    isAvailable: true,
    expressEligible: true,
    adminVerified: false,
    verificationRequested: false,
    verificationRequestedAt: null,
    acceptsExpress: true,
    commissionOwed: 540, // Blocked >= 500
    commissionBlocked: true,
    rating: 4.7,
    ratingCount: 15,
    completedCount: 20,
  };

  const profile2: ProviderProfile = {
    userId: provider2.id,
    serviceType: 'Shopping',
    area: 'Karatina',
    price: 350,
    expressFee: null,
    isAvailable: true,
    expressEligible: false,
    adminVerified: false,
    verificationRequested: false,
    verificationRequestedAt: null,
    acceptsExpress: false,
    commissionOwed: 250, // Normal < 500
    commissionBlocked: false,
    rating: 4.2,
    ratingCount: 6,
    completedCount: 8,
  };

  const confirmedErrand: Errand = {
    id: 'err_admin_comm_1',
    customerId: 'usr_cust_1',
    providerId: provider1.id,
    retryOf: null,
    serviceType: 'Delivery',
    area: 'Nyeri CBD',
    urgency: 'standard',
    scheduledFor: null,
    description: 'Confirmed package errand',
    status: 'confirmed',
    serviceFee: 350,
    commissionAmount: 35,
    completedAt: '2026-10-31T12:00:00Z',
    autoConfirmed: false,
    proofUrl: 'data:image/jpeg;base64,sample',
    createdAt: '2026-10-31T10:00:00Z',
  };

  const payment1: CommissionPayment = {
    id: 'pay_admin_1',
    providerId: provider1.id,
    amount: 300,
    phone: provider1.phone,
    checkoutRequestId: 'ws_CO_admin_1',
    status: 'success',
    mpesaReceipt: 'QJD9988771',
    createdAt: '2026-10-30T09:00:00Z',
    completedAt: '2026-10-30T09:00:03Z',
  };

  const payment2: CommissionPayment = {
    id: 'pay_admin_2',
    providerId: provider2.id,
    amount: 100,
    phone: provider2.phone,
    checkoutRequestId: 'ws_CO_admin_2',
    status: 'failed',
    mpesaReceipt: null,
    createdAt: '2026-10-31T11:00:00Z',
    completedAt: '2026-10-31T11:00:03Z',
  };

  beforeEach(() => {
    setMockDelay(false);
    useAppStore.setState({
      users: [mockAdmin, provider1, provider2],
      profiles: [{ ...profile1 }, { ...profile2 }],
      errands: [{ ...confirmedErrand }],
      commissionPayments: [{ ...payment1 }, { ...payment2 }],
      currentSession: {
        user: mockAdmin,
        token: 'token_admin_test',
      },
    });
  });

  it('renders admin commission KPI summary cards and payments log table', async () => {
    render(
      <MemoryRouter>
        <AdminCommissionsPage />
      </MemoryRouter>,
    );

    // Header
    expect(
      await screen.findByRole('heading', { level: 1, name: /Platform Commissions & Revenue/i }),
    ).toBeInTheDocument();

    // Summary metrics (wait for async data load to finish replacing KPI skeletons)
    expect(await screen.findByText('Total Commission Collected')).toBeInTheDocument();
    expect(screen.getByText('Outstanding Commission')).toBeInTheDocument();
    expect(screen.getByText('Blocked Providers')).toBeInTheDocument();
    expect(screen.getByText('M-Pesa STK Receipts', { exact: true })).toBeInTheDocument();

    // Blocked count is 1 (provider 1)
    expect(screen.getByText('1')).toBeInTheDocument();

    // Payments log entries
    expect(screen.getByText('QJD9988771')).toBeInTheDocument();
    expect(screen.getByText('ws_CO_admin_2')).toBeInTheDocument();
    expect(screen.getAllByText('Daniel Kariuki').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/\$\\ge\$/)).not.toBeInTheDocument();
  });

  it('filters payments log by status and search query', async () => {
    render(
      <MemoryRouter>
        <AdminCommissionsPage />
      </MemoryRouter>,
    );

    await screen.findByText('QJD9988771');

    // Click "failed" filter
    const failedFilterBtn = screen.getByRole('button', { name: /^failed$/i });
    fireEvent.click(failedFilterBtn);

    // Successful payment disappears, failed payment remains
    expect(screen.queryByText('QJD9988771')).not.toBeInTheDocument();
    expect(screen.getByText('ws_CO_admin_2')).toBeInTheDocument();

    // Reset filter to "all"
    const allFilterBtn = screen.getByRole('button', { name: /^all$/i });
    fireEvent.click(allFilterBtn);
    expect(screen.getByText('QJD9988771')).toBeInTheDocument();

    // Search by receipt code
    const searchInput = screen.getByPlaceholderText(/Search by phone, receipt, or request ID/i);
    fireEvent.change(searchInput, { target: { value: 'QJD99' } });

    expect(screen.getByText('QJD9988771')).toBeInTheDocument();
    expect(screen.queryByText('ws_CO_admin_2')).not.toBeInTheDocument();
  });

  it('switches to Providers Owing tab and filters by blocked status', async () => {
    render(
      <MemoryRouter>
        <AdminCommissionsPage />
      </MemoryRouter>,
    );

    // Click tab "Providers Owing & Blocked"
    const providersTabBtn = await screen.findByRole('button', { name: /Providers Owing & Blocked/i });
    fireEvent.click(providersTabBtn);

    // Both providers appear in "All Owing"
    expect(await screen.findByText('Daniel Kariuki')).toBeInTheDocument();
    expect(screen.getByText('Josephine Muthoni')).toBeInTheDocument();

    // Provider 1 is marked Blocked
    expect(screen.getAllByText(/Blocked/i).length).toBeGreaterThanOrEqual(1);
    // Provider 2 is marked Normal Standing
    expect(screen.getByText(/Normal Standing/i)).toBeInTheDocument();

    // Filter to "Blocked (1)"
    const blockedFilterBtn = screen.getByRole('button', { name: /^Blocked \(1\)$/i });
    fireEvent.click(blockedFilterBtn);

    await waitFor(() => {
      expect(screen.getByText('Daniel Kariuki')).toBeInTheDocument();
      expect(screen.queryByText('Josephine Muthoni')).not.toBeInTheDocument();
    });
  });
});

