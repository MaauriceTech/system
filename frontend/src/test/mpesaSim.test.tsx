import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ProviderWorkspace } from '../workspaces/ProviderWorkspace';
import { mockApi } from '../services/mockApi';
import { useAppStore } from '../store';
import { displayPhone } from '../utils/mpesaDisplay';
import { createTestCommissionPayment, createTestProfile, createTestUser } from './factories';

const provider = createTestUser({
  id: 'usr_prov_sim_1',
  name: 'Samuel Kariuki',
  email: 'simprov@gmail.com',
  phone: '+254722000001',
  role: 'provider',
  status: 'active',
  hasListing: true,
});

const pendingPay = createTestCommissionPayment({
  id: 'pay_sim_1',
  providerId: provider.id,
  amount: 120,
  phone: '254722000001',
  checkoutRequestId: 'ws_CO_SANDBOX_1',
  status: 'pending',
  mpesaReceipt: null,
});

function renderEarnings() {
  return render(
    <MemoryRouter initialEntries={['/provider/earnings']}>
      <Routes>
        <Route path="/provider/earnings" element={<ProviderWorkspace />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function openPromptViaPay() {
  await waitFor(() => {
    expect(screen.getByRole('button', { name: /Settle balance/i })).toBeInTheDocument();
  });
  fireEvent.click(screen.getByRole('button', { name: /Settle balance/i }));
  await waitFor(() => expect(document.querySelector('#dlg-pay')).toBeTruthy());
  fireEvent.click(screen.getByRole('button', { name: /Pay with M-Pesa/i }));
  await waitFor(() => {
    expect(screen.getByRole('region', { name: /M-Pesa prompt simulation/i })).toBeInTheDocument();
  });
}

describe('On-screen M-Pesa prompt simulation (provider pay dialog)', () => {
  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState({
      users: [provider],
      profiles: [
        createTestProfile({
          userId: provider.id,
          serviceType: 'Shopping',
          area: 'Nyeri CBD',
          price: 350,
          isAvailable: true,
          adminVerified: true,
          commissionOwed: 120,
          commissionBlocked: false,
        }),
      ],
      errands: [],
      messages: [],
      ratings: [],
      reports: [],
      commissionPayments: [],
      notifications: [],
      transactions: [],
      supportTickets: [],
      currentSession: null,
    });
    useAppStore.getState().setSession({ user: provider, token: 'tok_prov' });
    vi.spyOn(mockApi, 'getCommission').mockResolvedValue({
      commissionOwed: 120,
      commissionBlocked: false,
      threshold: 500,
      payments: [pendingPay],
      simulation: true,
    });
    vi.spyOn(mockApi, 'payCommission').mockResolvedValue(pendingPay);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the STK prompt, keeps Send locked until 4 digits, then shows the receipt', async () => {
    const simulate = vi.spyOn(mockApi, 'simulateStkPayment').mockResolvedValue({
      ...pendingPay,
      status: 'success',
      mpesaReceipt: 'QJ8XK2L4P9',
      completedAt: new Date().toISOString(),
    });
    renderEarnings();
    await openPromptViaPay();

    expect(screen.getAllByText(/Sandbox simulation · no real money/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Do you want to pay/)).toHaveTextContent(
      'Do you want to pay Ksh120.00 to NYERI ERRANDS CONNECT? Account no. COMMISSION.',
    );
    expect(screen.getByText(/Never enter your real M-Pesa PIN here/)).toBeInTheDocument();

    const send = screen.getByRole('button', { name: 'Send' });
    expect(send).toBeDisabled();
    const pin = screen.getByLabelText('Enter M-PESA PIN:');
    fireEvent.change(pin, { target: { value: '12a' } });
    expect(pin).toHaveValue('12');
    expect(send).toBeDisabled();
    fireEvent.change(pin, { target: { value: '1234' } });
    expect(send).toBeEnabled();
    fireEvent.click(send);

    await waitFor(() => expect(screen.getByText('Payment successful')).toBeInTheDocument());
    // The PIN is never sent to the server.
    expect(simulate).toHaveBeenCalledWith('pay_sim_1', 'success');
    expect(screen.getAllByText(/QJ8XK2L4P9/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByLabelText('M-Pesa confirmation message')).toHaveTextContent(
      /QJ8XK2L4P9 Confirmed\. Ksh120\.00 sent to NYERI ERRANDS CONNECT for account COMMISSION on/,
    );
    expect(screen.getByText(/Your balance is clear/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Done$/ }));
    await waitFor(() => expect(document.querySelector('#dlg-pay')).toBeNull());
  }, 20000);

  it('Cancel records nothing paid and lets the provider try again', async () => {
    const simulate = vi.spyOn(mockApi, 'simulateStkPayment').mockResolvedValue({
      ...pendingPay,
      status: 'cancelled',
      completedAt: new Date().toISOString(),
    });
    renderEarnings();
    await openPromptViaPay();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.getByText(/You cancelled the M-Pesa prompt\. Nothing was paid/)).toBeInTheDocument();
    });
    expect(simulate).toHaveBeenCalledWith('pay_sim_1', 'cancelled');
    expect(screen.queryByRole('region', { name: /M-Pesa prompt simulation/i })).toBeNull();
    expect(screen.getByRole('button', { name: /Pay with M-Pesa/i })).toBeEnabled();
  }, 20000);

  it('says so when the Safaricom sandbox did not answer', async () => {
    vi.mocked(mockApi.payCommission).mockResolvedValue({
      ...pendingPay,
      checkoutRequestId: 'ws_CO_SIM_1700000000000_abc',
    });
    renderEarnings();
    await openPromptViaPay();
    expect(screen.getByText(/Safaricom sandbox did not answer/)).toBeInTheDocument();
  }, 20000);

  it('formats phone numbers like a handset', () => {
    expect(displayPhone('254722000001')).toBe('0722 000 001');
    expect(displayPhone('+254712345678')).toBe('0712 345 678');
    expect(displayPhone('0712345678')).toBe('0712 345 678');
    expect(displayPhone('abc')).toBe('abc');
  });
});
