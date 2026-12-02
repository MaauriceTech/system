import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ProviderCommissionPage } from './ProviderCommissionPage';
import { useAppStore } from '../../store';
import { mockApi, setMockDelay } from '../../services/mockApi';
import { realtime } from '../../services/realtime';
import { CommissionPayment, Errand, ProviderProfile, User } from '../../types';

describe('ProviderCommissionPage (T-6.3)', () => {
  const mockProvider: User = {
    id: 'usr_prov_comm_ui',
    name: 'Jane Wambui',
    email: 'jane.provider@example.com',
    phone: '+254712345678',
    role: 'provider',
    status: 'active',
    createdAt: '2026-10-01T00:00:00Z',
  };

  const activeProfile: ProviderProfile = {
    userId: mockProvider.id,
    serviceType: 'Delivery',
    area: 'Nyeri CBD',
    price: 350,
    expressFee: null,
    isAvailable: true,
    expressEligible: true,
    adminVerified: true,
    verificationRequested: false,
    verificationRequestedAt: null,
    acceptsExpress: true,
    commissionOwed: 350,
    commissionBlocked: false,
    rating: 4.8,
    ratingCount: 15,
    completedCount: 20,
  };

  const sampleErrand: Errand = {
    id: 'err_comm_sample_1',
    customerId: 'usr_cust_1',
    providerId: mockProvider.id,
    retryOf: null,
    serviceType: 'Delivery',
    area: 'Nyeri CBD',
    urgency: 'standard',
    scheduledFor: null,
    description: 'Shopping delivery',
    status: 'confirmed',
    serviceFee: 350,
    commissionAmount: 35,
    completedAt: '2026-10-30T10:00:00Z',
    autoConfirmed: false,
    proofUrl: null,
    createdAt: '2026-10-30T09:00:00Z',
  };

  const samplePayment: CommissionPayment = {
    id: 'pay_sample_1',
    providerId: mockProvider.id,
    amount: 150,
    phone: mockProvider.phone,
    checkoutRequestId: 'ws_CO_sample_1',
    status: 'success',
    mpesaReceipt: 'QJD7364891',
    createdAt: '2026-10-30T10:00:00Z',
    completedAt: '2026-10-30T10:00:03Z',
  };

  beforeEach(() => {
    setMockDelay(false);
    vi.restoreAllMocks();

    useAppStore.setState({
      users: [mockProvider],
      profiles: [{ ...activeProfile }],
      errands: [{ ...sampleErrand }],
      commissionPayments: [{ ...samplePayment }],
      currentSession: {
        user: mockProvider,
        token: 'token_prov_comm_ui',
      },
    });
  });

  it('renders page header, current commission balance, and payment receipts table', async () => {
    render(
      <MemoryRouter>
        <ProviderCommissionPage />
      </MemoryRouter>,
    );

    // Header and balance
    expect(await screen.findByRole('heading', { level: 1, name: /Commission & Payments/i })).toBeInTheDocument();
    const balanceElements = screen.getAllByText(/KES 350/i);
    expect(balanceElements.length).toBeGreaterThanOrEqual(1);

    // Threshold indicator
    expect(screen.getByText(/Blocking Threshold/i)).toBeInTheDocument();
    expect(screen.getByText(/70% of limit/i)).toBeInTheDocument();

    // Payment receipts table
    expect(await screen.findByText('QJD7364891')).toBeInTheDocument();
    expect(screen.getByText('KES 150')).toBeInTheDocument();
    expect(screen.getByText('Success')).toBeInTheDocument();

    // Confirmed errands breakdown
    expect(screen.getByText(/Errand Fee & Commission Breakdown/i)).toBeInTheDocument();
    expect(screen.getByText('- KES 35')).toBeInTheDocument();
  });

  it('displays blocked alert banner when provider has reached KES 500 threshold', async () => {
    useAppStore.setState({
      profiles: [
        {
          ...activeProfile,
          commissionOwed: 540,
          commissionBlocked: true,
        },
      ],
    });

    render(
      <MemoryRouter>
        <ProviderCommissionPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/Account Blocked from Receiving New Errands/i),
    ).toBeInTheDocument();
    expect(screen.getByText('KES 540')).toBeInTheDocument();
  });

  it('displays approaching threshold banner when balance is between KES 400 and KES 499', async () => {
    useAppStore.setState({
      profiles: [
        {
          ...activeProfile,
          commissionOwed: 450,
          commissionBlocked: false,
        },
      ],
    });

    render(
      <MemoryRouter>
        <ProviderCommissionPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/Approaching Commission Limit/i),
    ).toBeInTheDocument();
  });

  it('opens payment modal and successfully settles via STK Push', async () => {
    const mockCreatedPayment: CommissionPayment = {
      id: 'pay_test_new',
      providerId: mockProvider.id,
      amount: 350,
      phone: mockProvider.phone,
      checkoutRequestId: 'ws_CO_test_req_1',
      status: 'pending',
      mpesaReceipt: null,
      createdAt: new Date().toISOString(),
      completedAt: null,
    };

    vi.spyOn(mockApi, 'payCommission').mockImplementation(async (amount?: number) => {
      const payAmt = amount ?? 350;
      setTimeout(() => {
        useAppStore.setState((state) => ({
          profiles: state.profiles.map((p) =>
            p.userId === mockProvider.id
              ? { ...p, commissionOwed: Math.max(0, p.commissionOwed - payAmt) }
              : p,
          ),
        }));
        realtime.publish('payment:updated', {
          paymentId: mockCreatedPayment.id,
          checkoutRequestId: mockCreatedPayment.checkoutRequestId,
          outcome: 'success',
        });
      }, 50);
      return mockCreatedPayment;
    });

    render(
      <MemoryRouter>
        <ProviderCommissionPage />
      </MemoryRouter>,
    );

    // Click "Pay Commission"
    const payBtn = await screen.findByRole('button', { name: /Pay Commission/i });
    fireEvent.click(payBtn);

    // Modal appears
    expect(screen.getByRole('heading', { level: 3, name: /Pay Platform Commission/i })).toBeInTheDocument();
    expect(screen.getByText(/Amount Due:/i)).toBeInTheDocument();

    // Submit STK Push
    const submitBtn = screen.getByRole('button', { name: /Pay KES 350/i });
    expect(submitBtn).toBeInTheDocument();
    fireEvent.click(submitBtn);

    // Realtime outcome receives success callback
    expect(await screen.findByText(/Payment Successful!/i)).toBeInTheDocument();
    expect(screen.getByText(/Updated Balance:/i)).toBeInTheDocument();

    // Click Done to close modal
    const doneBtn = screen.getByRole('button', { name: /Done/i });
    fireEvent.click(doneBtn);

    // Modal closes
    await waitFor(() => {
      expect(screen.queryByText(/Payment Successful!/i)).not.toBeInTheDocument();
    });
  });

  it('stops polling immediately when STK Push polling sees cancelled status', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const pendingPayment: CommissionPayment = {
        id: 'pay_test_cancel',
        providerId: mockProvider.id,
        amount: 350,
        phone: mockProvider.phone,
        checkoutRequestId: 'ws_CO_cancel_1',
        status: 'pending',
        mpesaReceipt: null,
        createdAt: new Date().toISOString(),
        completedAt: null,
      };
      const cancelledPayment: CommissionPayment = {
        ...pendingPayment,
        status: 'cancelled',
        completedAt: new Date().toISOString(),
      };

      vi.spyOn(mockApi, 'payCommission').mockResolvedValue(pendingPayment);
      vi.spyOn(mockApi, 'getCommission')
        .mockResolvedValueOnce({
          commissionOwed: 350,
          commissionBlocked: false,
          threshold: 500,
          payments: [pendingPayment],
        })
        .mockResolvedValue({
          commissionOwed: 350,
          commissionBlocked: false,
          threshold: 500,
          payments: [cancelledPayment],
        });

      render(
        <MemoryRouter>
          <ProviderCommissionPage />
        </MemoryRouter>,
      );

      const payBtn = await screen.findByRole('button', { name: /Pay Commission/i });
      fireEvent.click(payBtn);

      const submitBtn = screen.getByRole('button', { name: /Pay KES 350/i });
      fireEvent.click(submitBtn);

      expect(await screen.findByText(/Check Your Phone/i)).toBeInTheDocument();

      await vi.advanceTimersByTimeAsync(2600);

      expect(await screen.findByText(/Payment Request Cancelled/i)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
