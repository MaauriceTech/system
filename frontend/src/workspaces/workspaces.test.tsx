import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router';
import { CustomerWorkspace } from './CustomerWorkspace';
import { ProviderWorkspace } from './ProviderWorkspace';
import { AdminWorkspace } from './AdminWorkspace';
import { mockApi } from '../services/mockApi';
import { useAppStore } from '../store';
import {
  createTestCommissionPayment,
  createTestErrand,
  createTestMessage,
  createTestProfile,
  createTestRating,
  createTestReport,
  createTestUser,
} from '../test/factories';

const PathProbe = () => <span data-testid="probe-path">{useLocation().pathname}</span>;

describe('Integrated Profiles Workspaces (Customer, Provider, Admin)', () => {
  const customer = createTestUser({
    id: 'usr_cust_ws_1',
    name: 'John Mwangi',
    email: 'customer1@gmail.com',
    phone: '+254711000001',
    role: 'customer',
    status: 'active',
  });

  const provider = createTestUser({
    id: 'usr_prov_ws_1',
    name: 'Samuel Kariuki',
    email: 'provider1@gmail.com',
    phone: '+254722000001',
    role: 'provider',
    status: 'active',
    hasListing: true,
  });

  const pendingVerifyProvider = createTestUser({
    id: 'usr_prov_ws_2',
    name: 'Grace Wanjiku',
    email: 'provider2@gmail.com',
    phone: '+254722000002',
    role: 'provider',
    status: 'active',
    hasListing: true,
  });

  const admin = createTestUser({
    id: 'usr_admin_ws_1',
    name: 'Mary Njeri',
    email: 'admin@gmail.com',
    phone: '+254700000001',
    role: 'admin',
    status: 'active',
  });

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-nec-workspace');
    document.documentElement.removeAttribute('data-theme');

    const profile1 = createTestProfile({
      userId: provider.id,
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      price: 350,
      expressFee: 500,
      isAvailable: true,
      expressEligible: true,
      acceptsExpress: true,
      adminVerified: true,
      commissionOwed: 120,
      commissionBlocked: false,
      rating: 4.9,
      ratingCount: 14,
      completedCount: 18,
    });

    const profile2 = createTestProfile({
      userId: pendingVerifyProvider.id,
      serviceType: 'Delivery',
      area: 'Karatina',
      price: 300,
      expressFee: null,
      isAvailable: true,
      expressEligible: false,
      acceptsExpress: false,
      adminVerified: false,
      verificationRequested: true,
      verificationRequestedAt: new Date().toISOString(),
      commissionOwed: 0,
      commissionBlocked: false,
      rating: 4.5,
      ratingCount: 3,
      completedCount: 3,
    });

    const pendingErrand = createTestErrand({
      id: 'err_ws_pending',
      customerId: customer.id,
      providerId: provider.id,
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      urgency: 'standard',
      description: 'Buy groceries at Naivas Nyeri CBD',
      status: 'pending',
      serviceFee: 350,
      commissionAmount: 35,
    });

    const awaitingConfirmErrand = createTestErrand({
      id: 'err_ws_completed',
      customerId: customer.id,
      providerId: provider.id,
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      urgency: 'express',
      description: 'Pick up prescription from Goodlife Nyeri',
      status: 'completed',
      serviceFee: 500,
      commissionAmount: 50,
      completedAt: new Date().toISOString(),
    });

    const confirmedErrand = createTestErrand({
      id: 'err_ws_confirmed',
      customerId: customer.id,
      providerId: provider.id,
      serviceType: 'Delivery',
      area: 'Ruringu',
      urgency: 'standard',
      description: 'Deliver parcel to Ruringu stage',
      status: 'confirmed',
      serviceFee: 350,
      commissionAmount: 35,
      completedAt: new Date(Date.now() - 86400000).toISOString(),
    });

    const archivedMsg = createTestMessage({
      id: 'msg_ws_archived_1',
      errandId: confirmedErrand.id,
      senderId: provider.id,
      text: 'Parcel handed over at Ruringu stage.',
    });

    const rating1 = createTestRating({
      id: 'rat_ws_1',
      errandId: confirmedErrand.id,
      customerId: customer.id,
      providerId: provider.id,
      score: 5,
      comment: 'Fast and polite runner!',
    });

    const openReport = createTestReport({
      id: 'rep_ws_open_1',
      errandId: awaitingConfirmErrand.id,
      reporterId: customer.id,
      reason: 'Package seal was slightly torn on arrival.',
      status: 'open',
    });

    const payment1 = createTestCommissionPayment({
      id: 'pay_ws_1',
      providerId: provider.id,
      amount: 200,
      status: 'success',
    });

    useAppStore.setState({
      users: [customer, provider, pendingVerifyProvider, admin],
      profiles: [profile1, profile2],
      errands: [pendingErrand, awaitingConfirmErrand, confirmedErrand],
      messages: [archivedMsg],
      ratings: [rating1],
      reports: [openReport],
      commissionPayments: [payment1],
      notifications: [],
      transactions: [],
      supportTickets: [],
      currentSession: null,
    });
  });

  it('scopes workspace CSS attributes on mount, applies the saved theme with the picker visible, and cleans up on unmount', async () => {
    useAppStore.getState().setSession({ user: customer, token: 'tok_cust' });
    // With the Themes picker visible, a theme saved on the device is applied.
    window.localStorage.setItem('nyeri-workspace-theme', 'cisco');

    const { unmount } = render(
      <MemoryRouter initialEntries={['/home']}>
        <Routes>
          <Route path="/home" element={<CustomerWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(document.documentElement.getAttribute('data-nec-workspace')).toBe('true');
    expect(document.documentElement.getAttribute('data-theme')).toBe('cisco');

    await waitFor(() => {
      expect(screen.getByText(/John/i)).toBeInTheDocument();
    });

    // Themes button is back and names the current theme.
    expect(document.getElementById('theme-trigger')).toHaveAttribute(
      'aria-label',
      'Choose color theme. Current theme: Cisco',
    );

    unmount();
    window.localStorage.removeItem('nyeri-workspace-theme');
    expect(document.documentElement.hasAttribute('data-nec-workspace')).toBe(false);
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('renders read-only archived messages on confirmed errands in CustomerWorkspace', async () => {
    useAppStore.getState().setSession({ user: customer, token: 'tok_cust' });

    render(
      <MemoryRouter initialEntries={['/messages/err_ws_confirmed']}>
        <Routes>
          <Route path="/messages/:id" element={<CustomerWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('Parcel handed over at Ruringu stage.').length).toBeGreaterThan(0);
    });

    const readonlyBar = document.querySelector('.chat-readonly-bar');
    expect(readonlyBar).toBeTruthy();
    const readonlySvg = readonlyBar?.querySelector('svg');
    expect(readonlySvg).toBeTruthy();
    expect(readonlySvg?.getAttribute('width')).toBe('16');
    expect(readonlySvg?.getAttribute('height')).toBe('16');
    expect(readonlySvg?.querySelector('path')).toBeTruthy();
    expect(document.querySelector('.nec-workspace.is-chat-route')).toBeTruthy();
    expect(screen.getAllByText(/read-only/i).length).toBeGreaterThan(0);
  });

  it('confirms handover on a completed errand in CustomerWorkspace', async () => {
    useAppStore.getState().setSession({ user: customer, token: 'tok_cust' });

    render(
      <MemoryRouter initialEntries={['/errands/err_ws_completed']}>
        <Routes>
          <Route path="/errands/:id" element={<CustomerWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getAllByText(/Pick up prescription from Goodlife Nyeri/i).length,
      ).toBeGreaterThan(0);
    });

    const confirmButtons = screen.getAllByRole('button', { name: /Confirm handover/i });
    fireEvent.click(confirmButtons[0]);

    await waitFor(() => {
      expect(document.querySelector('#dlg-confirm .btn-primary')).toBeTruthy();
    });
    fireEvent.click(document.querySelector('#dlg-confirm .btn-primary') as HTMLButtonElement);

    await waitFor(() => {
      const updated = useAppStore.getState().errands.find((e) => e.id === 'err_ws_completed');
      expect(updated?.status).toBe('confirmed');
    });
  }, 20000);

  it(
    'allows ProviderWorkspace to accept incoming requests and onboard a new provider listing',
    async () => {
      useAppStore.getState().setSession({ user: provider, token: 'tok_prov' });

      const { unmount } = render(
        <MemoryRouter initialEntries={['/provider/dashboard']}>
          <Routes>
            <Route path="/provider/dashboard" element={<ProviderWorkspace />} />
          </Routes>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(screen.getByText(/Buy groceries at Naivas Nyeri CBD/i)).toBeInTheDocument();
      });

      const acceptBtn = screen.getAllByRole('button', { name: /^Accept$/i })[0];
      fireEvent.click(acceptBtn);

      await waitFor(() => {
        const updated = useAppStore.getState().errands.find((e) => e.id === 'err_ws_pending');
        expect(updated?.status).toBe('accepted');
      });

      unmount();

      // New provider onboarding without an existing listing
      const freshProvider = createTestUser({
        id: 'usr_prov_fresh',
        name: 'Peter Kamau',
        email: 'provider3@gmail.com',
        phone: '+254722000003',
        role: 'provider',
        hasListing: false,
      });
      useAppStore.setState((s) => ({
        users: [...s.users, freshProvider],
        currentSession: { user: freshProvider, token: 'tok_fresh' },
      }));

      render(
        <MemoryRouter initialEntries={['/provider/listing']}>
          <Routes>
            <Route path="/provider/listing" element={<ProviderWorkspace />} />
            <Route path="/provider/dashboard" element={<ProviderWorkspace />} />
          </Routes>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Save listing|Publish listing/i })).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /Save listing|Publish listing/i }));

      await waitFor(() => {
        const savedProfile = useAppStore.getState().profiles.find((p) => p.userId === freshProvider.id);
        expect(savedProfile).toBeTruthy();
        expect(useAppStore.getState().currentSession?.user.hasListing).toBe(true);
        expect(screen.getByText(/Your active choices/i)).toBeInTheDocument();
      });

      // Clicking the Edit listing button opens the edit form
      fireEvent.click(screen.getByRole('button', { name: /^Edit listing$/i }));
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Save listing/i })).toBeInTheDocument();
      });
    },
    30000,
  );

  it('renders AdminWorkspace Overview and Insights pages, approves verification, and resolves support reports', async () => {
    useAppStore.getState().setSession({ user: admin, token: 'tok_admin' });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path="/admin" element={<AdminWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Needs attention/i })).toBeInTheDocument();
      expect(screen.queryByText(/\bTriage\b/)).toBeNull();
    });

    // Live overview: no view switch any more, just a Trends teaser linking to the Insights page
    expect(screen.queryByRole('group', { name: 'Overview view' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Trends' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Errands per week, last 8 weeks/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /View insights/i })).toBeInTheDocument();
    unmount();

    // Insights is its own page at /admin/insights with the Recharts role dashboard:
    // volume by status / service / area, provider ratings and commission revenue.
    const { unmount: unmountInsights } = render(
      <MemoryRouter initialEntries={['/admin/insights']}>
        <Routes>
          <Route path="/admin/insights" element={<AdminWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Errands by status' })).toBeInTheDocument();
    }, { timeout: 8000 });
    expect(screen.getByRole('heading', { level: 1, name: 'Insights' })).toBeInTheDocument();
    expect(document.querySelector('#side-links .nav-btn[aria-current="page"]')).toHaveTextContent('Insights');
    expect(screen.queryByRole('heading', { name: /Needs attention/i })).toBeNull();
    for (const name of [
      'Errand volume per week',
      'Errands by service type',
      'Errands by area',
      'Provider ratings',
      'Ratings by provider',
      'Rating distribution',
      'Commission revenue over time',
    ]) {
      expect(screen.getAllByRole('heading', { name }).length).toBeGreaterThan(0);
    }
    expect(screen.getByRole('group', { name: 'Trend window' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '8w' })).toHaveAttribute('aria-pressed', 'true');

    unmountInsights();

    // Verification approval
    const { unmount: unmountVerify } = render(
      <MemoryRouter initialEntries={['/admin/verification#express']}>
        <Routes>
          <Route path="/admin/verification" element={<AdminWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText(/Grace Wanjiku/i).length).toBeGreaterThan(0);
    });

    const verifyBtn = screen.getAllByRole('button', { name: /^Approve$/i })[0];
    fireEvent.click(verifyBtn);

    await waitFor(() => {
      expect(document.querySelector('#dlg-confirm .btn-primary')).toBeTruthy();
    });
    fireEvent.click(document.querySelector('#dlg-confirm .btn-primary') as HTMLButtonElement);

    await waitFor(() => {
      const updatedProfile = useAppStore
        .getState()
        .profiles.find((p) => p.userId === pendingVerifyProvider.id);
      expect(updatedProfile?.adminVerified).toBe(true);
    });

    unmountVerify();

    // Support report resolution
    render(
      <MemoryRouter initialEntries={['/admin/support/rep_ws_open_1']}>
        <Routes>
          <Route path="/admin/support/:id" element={<AdminWorkspace />} />
          <Route path="/admin/support" element={<AdminWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getAllByText(/Package seal was slightly torn on arrival/i).length,
      ).toBeGreaterThan(0);
    });

    const dismissBtn = screen.getAllByRole('button', { name: /Dismiss/i })[0];
    fireEvent.click(dismissBtn);

    await waitFor(() => {
      expect(document.querySelector('#dlg-confirm .btn-primary')).toBeTruthy();
    });
    fireEvent.click(document.querySelector('#dlg-confirm .btn-primary') as HTMLButtonElement);

    await waitFor(() => {
      const rep = useAppStore.getState().reports.find((r) => r.id === 'rep_ws_open_1');
      expect(rep?.status).toBe('dismissed');
    });
  }, 45000);

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens the provider profile as a panel over the Runners page (5356 design) with real actions', async () => {
    useAppStore.getState().setSession({ user: admin, token: 'tok_admin' });
    render(
      <MemoryRouter initialEntries={['/admin/users']}>
        <Routes>
          <Route path="/admin/users" element={<AdminWorkspace />} />
          <Route path="/admin/providers/:id" element={<AdminWorkspace />} />
        </Routes>
        <PathProbe />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Runners' })).toBeInTheDocument();
      expect(screen.getAllByText('Grace Wanjiku').length).toBeGreaterThan(0);
    });
    expect(screen.queryByRole('dialog', { name: 'Provider profile' })).toBeNull();

    // A row opens the panel; the Runners list stays underneath.
    fireEvent.click(screen.getAllByText('Grace Wanjiku')[0]);
    const panel = await screen.findByRole('dialog', { name: 'Provider profile' });
    expect(screen.getByRole('heading', { name: 'Runners' })).toBeInTheDocument();
    const inPanel = within(panel);
    expect(inPanel.getByRole('heading', { name: 'Grace Wanjiku' })).toBeInTheDocument();
    expect(inPanel.getByText('Delivery · Karatina', { selector: 'p' })).toBeInTheDocument();
    expect(inPanel.getByRole('button', { name: 'Suspend account' })).toBeInTheDocument();
    expect(inPanel.getByText('Review pending')).toBeInTheDocument();
    expect(inPanel.getByRole('heading', { name: /Verification & compliance/ })).toBeInTheDocument();
    expect(inPanel.getByText('Express request waiting')).toBeInTheDocument();

    // Approve Express goes through the real confirm.
    fireEvent.click(inPanel.getByRole('button', { name: 'Approve Express' }));
    await waitFor(() => expect(document.querySelector('#dlg-confirm .btn-primary')).toBeTruthy());
    fireEvent.click(document.querySelector('#dlg-confirm .btn-primary') as HTMLButtonElement);
    await waitFor(() => {
      const updated = useAppStore.getState().profiles.find((p) => p.userId === pendingVerifyProvider.id);
      expect(updated?.adminVerified).toBe(true);
    });

    // Tabs: Commission and Recent errands.
    fireEvent.click(inPanel.getByRole('tab', { name: /Commission ·/ }));
    await waitFor(() => expect(inPanel.getByText('Outstanding commission')).toBeInTheDocument(), { timeout: 4000 });
    expect(inPanel.getByText(/M-Pesa settlements/)).toBeInTheDocument();
    fireEvent.click(inPanel.getByRole('tab', { name: /Recent errands ·/ }));
    await waitFor(() => expect(inPanel.getByRole('button', { name: /Search all errands for Grace/ })).toBeInTheDocument(), { timeout: 4000 });

    // Close returns to the Runners list.
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Provider profile' })).getByRole('button', { name: 'Close' }));
    // (The panel then slides out; jsdom does not finish framer-motion exit animations, so check the URL.)
    await waitFor(() => expect(screen.getByTestId('probe-path')).toHaveTextContent('/admin/users'));
    expect(screen.getByRole('heading', { name: 'Runners' })).toBeInTheDocument();
  }, 20000);

  it('creates a new errand and surfaces unresponsive Express re-matching in CustomerWorkspace', async () => {
    const expiredExpress = createTestErrand({
      id: 'err_ws_expired_exp',
      customerId: customer.id,
      providerId: provider.id,
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      urgency: 'express',
      description: 'Urgent baby formula from Nyeri CBD chemist',
      status: 'pending',
      serviceFee: 500,
      commissionAmount: 50,
      createdAt: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
    });
    const scheduledSoon = createTestErrand({
      id: 'err_ws_sched_soon',
      customerId: customer.id,
      providerId: provider.id,
      serviceType: 'Delivery',
      area: 'Nyeri CBD',
      urgency: 'standard',
      description: 'Scheduled medicine pickup',
      status: 'accepted',
      scheduledFor: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(),
      serviceFee: 400,
      commissionAmount: 40,
    });
    const confirmedUnrated = createTestErrand({
      id: 'err_ws_conf_unrated',
      customerId: customer.id,
      providerId: provider.id,
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      urgency: 'standard',
      description: 'Confirmed errand without attention prompt',
      status: 'confirmed',
      serviceFee: 300,
      commissionAmount: 30,
    });
    const declinedRecent = createTestErrand({
      id: 'err_ws_declined',
      customerId: customer.id,
      providerId: provider.id,
      serviceType: 'Delivery',
      area: 'Nyeri CBD',
      urgency: 'standard',
      description: 'Deliver spare tyre to Ruringu',
      status: 'rejected',
      serviceFee: 260,
      commissionAmount: 26,
      createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    });
    const declinedOld = createTestErrand({
      id: 'err_ws_declined_old',
      customerId: customer.id,
      providerId: provider.id,
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      urgency: 'standard',
      description: 'Old declined shopping run',
      status: 'rejected',
      serviceFee: 200,
      commissionAmount: 20,
      createdAt: new Date(Date.now() - 9 * 24 * 60 * 60 * 1000).toISOString(),
    });
    localStorage.removeItem(`nec_needs_dismissed:${customer.id}`);
    useAppStore.setState((s) => ({
      errands: [expiredExpress, scheduledSoon, confirmedUnrated, declinedRecent, declinedOld, ...s.errands],
      currentSession: { user: customer, token: 'tok_cust' },
    }));

    render(
      <MemoryRouter initialEntries={['/home']}>
        <Routes>
          <Route path="/home" element={<CustomerWorkspace />} />
          <Route path="/errands/new" element={<CustomerWorkspace />} />
          <Route path="/errands/matches" element={<CustomerWorkspace />} />
          <Route path="/errands/:id" element={<CustomerWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    // "Needs you" holds only what the customer must act on: the handover (with its
    // auto-confirm time), a recent decline, and the expired reply window (with Re-match).
    // Errands waiting on the runner stay in "On the go"; bookings sit in "Coming up";
    // rating nudges and declines older than 7 days stay out.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Re-match/i })).toBeInTheDocument();
    });
    const needsSection = document.querySelector('[aria-labelledby="ow-needs"]') as HTMLElement;
    expect(needsSection).toBeTruthy();
    expect(within(needsSection).getByText(/Pick up prescription/i)).toBeInTheDocument();
    expect(within(needsSection).getByRole('button', { name: /Confirm handover/i })).toBeInTheDocument();
    expect(within(needsSection).getByText(/Confirms automatically in/i)).toBeInTheDocument();
    expect(within(needsSection).getByText(/Urgent baby formula/i)).toBeInTheDocument();
    expect(within(needsSection).getByRole('button', { name: /Re-match/i })).toBeInTheDocument();
    expect(within(needsSection).getByText(/Deliver spare tyre to Ruringu/i)).toBeInTheDocument();
    expect(within(needsSection).getByRole('button', { name: /Find another runner/i })).toBeInTheDocument();
    expect(within(needsSection).queryByText(/Old declined shopping run/i)).toBeNull();
    expect(within(needsSection).queryByText(/Buy groceries/i)).toBeNull();
    expect(within(needsSection).queryByText(/Scheduled medicine pickup/i)).toBeNull();
    expect(within(needsSection).queryByText(/Rate /i)).toBeNull();
    const comingSection = document.querySelector('[aria-labelledby="ow-coming"]') as HTMLElement;
    expect(comingSection).toBeTruthy();
    expect(within(comingSection).getByText(/Scheduled medicine pickup/i)).toBeInTheDocument();
    const goSection = document.querySelector('[aria-labelledby="ow-go"]') as HTMLElement;
    expect(within(goSection).getByText(/Buy groceries/i)).toBeInTheDocument();
    expect(within(goSection).queryByText(/Urgent baby formula/i)).toBeNull();

    // "Not needed" clears the decline from Needs you and remembers it.
    fireEvent.click(within(needsSection).getByRole('button', { name: /Not needed/i }));
    await waitFor(() => {
      expect(within(needsSection).queryByText(/Deliver spare tyre to Ruringu/i)).toBeNull();
    });
    expect(localStorage.getItem(`nec_needs_dismissed:${customer.id}`)).toContain('err_ws_declined');

    // Clicking "Re-match" navigates to /errands/new with prefilled fields
    fireEvent.click(screen.getByRole('button', { name: /Re-match/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Post an errand/i })).toBeInTheDocument();
      expect(screen.getByText(/Re-matching errand/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Short title/i), {
      target: { value: 'Fresh vegetables from Mudavadi market' },
    });
    fireEvent.change(screen.getByLabelText(/What should be done/i), {
      target: { value: 'Pick 2kg tomatoes and 1kg onions and bring to CBD stage.' },
    });

    // Two-step customer choice flow: submitting navigates to /errands/matches before creating any errand
    const beforeCount = useAppStore.getState().errands.length;
    fireEvent.click(screen.getByRole('button', { name: /Find matching providers/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Choose your provider/i })).toBeInTheDocument();
    });
    expect(useAppStore.getState().errands.length).toBe(beforeCount);

    fireEvent.click(screen.getAllByRole('button', { name: /Select & request/i })[0]);

    await waitFor(() => {
      expect(useAppStore.getState().errands.length).toBe(beforeCount + 1);
    });
  }, 30000);

  it('polls Daraja STK Push pending commission payment until settled in ProviderWorkspace', async () => {
    useAppStore.getState().setSession({ user: provider, token: 'tok_prov' });

    const pendingPay = createTestCommissionPayment({
      id: 'pay_stk_pending_1',
      providerId: provider.id,
      amount: 120,
      phone: '+254722000001',
      checkoutRequestId: 'ws_CO_TEST_999',
      status: 'pending',
      mpesaReceipt: null,
    });

    vi.spyOn(mockApi, 'payCommission').mockResolvedValueOnce(pendingPay);

    let pollCount = 0;
    vi.spyOn(mockApi, 'getCommission').mockImplementation(async () => {
      pollCount += 1;
      if (pollCount <= 2) {
        return {
          commissionOwed: 120,
          commissionBlocked: false,
          threshold: 500,
          payments: [pendingPay],
        };
      }
      return {
        commissionOwed: 0,
        commissionBlocked: false,
        threshold: 500,
        payments: [
          {
            ...pendingPay,
            status: 'success',
            mpesaReceipt: 'QJK1234567',
            completedAt: new Date().toISOString(),
          },
        ],
      };
    });

    render(
      <MemoryRouter initialEntries={['/provider/earnings']}>
        <Routes>
          <Route path="/provider/earnings" element={<ProviderWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Settle balance/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Settle balance/i }));

    await waitFor(() => {
      expect(document.querySelector('#dlg-pay')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Pay with M-Pesa/i }));

    await waitFor(() => {
      expect(screen.getByText(/STK Push sent to your phone/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Waiting for PIN/i })).toBeDisabled();
    });

    // The 2.5s STK polling interval observes 'success' and shows the receipt.
    await waitFor(
      () => {
        expect(screen.getByText(/Payment successful/i)).toBeInTheDocument();
      },
      { timeout: 6000 },
    );
    expect(screen.getAllByText(/QJK1234567/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /^Done$/ }));
    await waitFor(() => {
      expect(document.querySelector('#dlg-pay')).toBeNull();
    });
  }, 25000);

  it('flags expired Express requests, displays customer ratings on Errand Detail, and filters Customers in AdminWorkspace', async () => {
    const expiredExpress = createTestErrand({
      id: 'err_ws_admin_exp',
      customerId: customer.id,
      providerId: provider.id,
      serviceType: 'Delivery',
      area: 'Nyeri CBD',
      urgency: 'express',
      description: 'Deliver urgent legal envelope in CBD',
      status: 'pending',
      serviceFee: 500,
      commissionAmount: 50,
      createdAt: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
    });
    useAppStore.setState((s) => ({
      errands: [expiredExpress, ...s.errands],
      currentSession: { user: admin, token: 'tok_admin' },
    }));

    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin/errands']}>
        <Routes>
          <Route path="/admin/errands" element={<AdminWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    // An expired reply window changes the errand's status itself (no extra icon); actions live on the errand page.
    await waitFor(() => {
      expect(screen.getAllByText(/^Reply window expired$/i).length).toBeGreaterThan(0);
    });
    const expiredRow = screen.getByText(/Deliver urgent legal envelope in CBD/i).closest('tr')!;
    expect(within(expiredRow).getByText(/^Reply window expired$/i)).toHaveClass('ar-st', 'late');
    expect(within(expiredRow).queryByText(/^Awaiting reply$/i)).toBeNull();
    unmount();

    // Errand detail renders customer rating & review note
    const { unmount: unmountDetail } = render(
      <MemoryRouter initialEntries={['/admin/errands/err_ws_confirmed']}>
        <Routes>
          <Route path="/admin/errands/:id" element={<AdminWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Fast and polite runner!/i)).toBeInTheDocument();
      expect(screen.getByText(/5★ \/ 5/i)).toBeInTheDocument();
    });
    unmountDetail();

    // Customers have their own page in the side menu (/admin/customers)
    render(
      <MemoryRouter initialEntries={['/admin/customers']}>
        <Routes>
          <Route path="/admin/customers" element={<AdminWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Customers' })).toBeInTheDocument();
      expect(screen.getByText('John Mwangi')).toBeInTheDocument();
      expect(screen.getByText('customer1@gmail.com')).toBeInTheDocument();
    });
  }, 15000);

  it('syncs saved providers with the Saved filter tab, renders provider avatars, and parses itemized checklists on Provider & Admin views', async () => {
    const structuredErrand = createTestErrand({
      id: 'err_ws_structured',
      customerId: customer.id,
      providerId: provider.id,
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      urgency: 'standard',
      description:
        'Naivas market run - Pick fresh groceries and drop at stage\n- Wholegrain bread · 2 loaves\n- Fresh milk · 3 packets\nBudget: KES 1450',
      status: 'accepted',
      serviceFee: 350,
      commissionAmount: 35,
    });

    useAppStore.setState((s) => ({
      profiles: s.profiles.map((p) =>
        p.userId === provider.id
          ? { ...p, avatarUrl: 'https://cdn.example.com/samuel-avatar.jpg' }
          : p,
      ),
      errands: [structuredErrand, ...s.errands],
      currentSession: { user: customer, token: 'tok_cust' },
    }));

    // 1. Customer saves Samuel on /providers/:id, sees avatar on /providers and on /errands rows
    const { unmount: unmountCust } = render(
      <MemoryRouter initialEntries={[`/providers/${provider.id}`]}>
        <Routes>
          <Route path="/providers/:id" element={<CustomerWorkspace />} />
          <Route path="/providers" element={<CustomerWorkspace />} />
          <Route path="/errands" element={<CustomerWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    const hasSamuelPhoto = () =>
      Array.from(document.querySelectorAll<HTMLElement>('.wz-av')).some((el) =>
        (el.getAttribute('style') || '').includes('https://cdn.example.com/samuel-avatar.jpg'),
      );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Save runner$/i })).toBeInTheDocument();
      expect(hasSamuelPhoto()).toBe(true);
    });

    fireEvent.click(screen.getByRole('button', { name: /^Save runner$/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Unsave runner$/i })).toHaveAttribute('aria-pressed', 'true');
    });

    fireEvent.click(screen.getByRole('button', { name: /^Back$/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Find a runner/i })).toBeInTheDocument();
      expect(screen.getAllByText(/Samuel Kariuki/i).length).toBeGreaterThan(0);
      expect(screen.getByRole('button', { name: /^Unsave runner$/i })).toHaveAttribute('aria-pressed', 'true');
      expect(hasSamuelPhoto()).toBe(true);
    });

    const sideLinks = document.getElementById('side-links') as HTMLElement;
    fireEvent.click(within(sideLinks).getByText(/My errands/i).closest('button')!);
    await waitFor(() => {
      expect(
        document.querySelector(
          '.desk-row .request-avatar img.profile-avatar-img[src="https://cdn.example.com/samuel-avatar.jpg"]',
        ),
      ).toBeTruthy();
    });
    unmountCust();

    // 2. Provider Job Detail renders itemized checklist & purchase budget
    useAppStore.getState().setSession({ user: provider, token: 'tok_prov' });
    const { unmount: unmountProv } = render(
      <MemoryRouter initialEntries={['/provider/jobs/err_ws_structured']}>
        <Routes>
          <Route path="/provider/jobs/:id" element={<ProviderWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Naivas market run')).toBeInTheDocument();
      expect(screen.getByText('Wholegrain bread')).toBeInTheDocument();
      expect(screen.getByText('2 loaves')).toBeInTheDocument();
      expect(screen.getByText('KES 1,450')).toBeInTheDocument();
    });
    unmountProv();

    // 3. Admin Errand Detail also renders itemized checklist & purchase budget
    useAppStore.getState().setSession({ user: admin, token: 'tok_admin' });
    render(
      <MemoryRouter initialEntries={['/admin/errands/err_ws_structured']}>
        <Routes>
          <Route path="/admin/errands/:id" element={<AdminWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Naivas market run')).toBeInTheDocument();
      expect(screen.getByText('Fresh milk')).toBeInTheDocument();
      expect(screen.getByText('3 packets')).toBeInTheDocument();
      expect(screen.getByText('KES 1,450')).toBeInTheDocument();
    });
  }, 30000);

  it('allows Customers and Providers to submit support tickets, prefill from an errand, and lets Admin reply and resolve them', async () => {
    // 1. Customer visits /support, sees formal errand report, and submits a general support ticket
    useAppStore.getState().setSession({ user: customer, token: 'tok_cust' });
    const { unmount: unmountCust } = render(
      <MemoryRouter initialEntries={['/support']}>
        <Routes>
          <Route path="/support" element={<CustomerWorkspace />} />
          <Route path="/support/:id" element={<CustomerWorkspace />} />
          <Route path="/errands/:id" element={<CustomerWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /Support & issue reporting/i }),
      ).toBeInTheDocument();
      expect(screen.getByText(/Package seal was slightly torn on arrival/i)).toBeInTheDocument();
    }, { timeout: 8000 });

    fireEvent.change(screen.getByLabelText(/Subject/i), {
      target: { value: 'Receipt copy needed for reimbursement' },
    });
    fireEvent.change(screen.getByLabelText(/Describe what happened/i), {
      target: { value: 'Please share a clear copy of the pharmacy receipt from my Tuesday errand.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Submit to support/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /Receipt copy needed for reimbursement/i }),
      ).toBeInTheDocument();
      expect(useAppStore.getState().supportTickets.length).toBe(1);
    }, { timeout: 8000 });
    unmountCust();

    // 2. Provider clicks "Report issue" on Job Detail -> pre-fills /provider/support?errandId=...
    useAppStore.getState().setSession({ user: provider, token: 'tok_prov' });
    const { unmount: unmountProv } = render(
      <MemoryRouter initialEntries={['/provider/jobs/err_ws_completed']}>
        <Routes>
          <Route path="/provider/jobs/:id" element={<ProviderWorkspace />} />
          <Route path="/provider/support" element={<ProviderWorkspace />} />
          <Route path="/provider/support/:id" element={<ProviderWorkspace />} />
          <Route path="/errands/:id" element={<ProviderWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Report issue/i })).toBeInTheDocument();
    }, { timeout: 8000 });

    fireEvent.click(screen.getByRole('button', { name: /Report issue/i }));

    await waitFor(() => {
      const errandPicker = screen.getByLabelText(/Related errand/i);
      expect(errandPicker.getAttribute('data-value')).toBe('err_ws_completed');
    }, { timeout: 8000 });

    fireEvent.change(screen.getByLabelText(/Subject/i), {
      target: { value: 'Customer unreachable at delivery gate' },
    });
    fireEvent.change(screen.getByLabelText(/Describe what happened/i), {
      target: { value: 'Waited 15 minutes at the hospital reception and called twice without answer.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Submit to support/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /Customer unreachable at delivery gate/i }),
      ).toBeInTheDocument();
      expect(useAppStore.getState().supportTickets.length).toBe(2);
    }, { timeout: 8000 });
    unmountProv();

    const providerTicket = useAppStore
      .getState()
      .supportTickets.find((t) => t.requesterId === provider.id)!;
    expect(providerTicket.errandId).toBe('err_ws_completed');

    // 3. Admin views both tickets on /admin/support, opens the provider ticket, replies & resolves it
    useAppStore.getState().setSession({ user: admin, token: 'tok_admin' });
    render(
      <MemoryRouter initialEntries={['/admin/support']}>
        <Routes>
          <Route path="/admin/support" element={<AdminWorkspace />} />
          <Route path="/admin/support/:id" element={<AdminWorkspace />} />
          <Route path="/admin/support/tickets/:id" element={<AdminWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getAllByText('Receipt copy needed for reimbursement').length,
      ).toBeGreaterThan(0);
      expect(
        screen.getAllByText('Customer unreachable at delivery gate').length,
      ).toBeGreaterThan(0);
    }, { timeout: 8000 });

    const rowOpenBtn = screen
      .getAllByText('Customer unreachable at delivery gate')
      .map((el) => el.closest('button.sd-row'))
      .find(Boolean) as HTMLButtonElement;
    expect(rowOpenBtn).toBeTruthy();
    fireEvent.click(rowOpenBtn);

    await waitFor(() => {
      expect(screen.getByLabelText(/Reply to Samuel Kariuki/i)).toBeInTheDocument();
    }, { timeout: 8000 });

    fireEvent.change(screen.getByLabelText(/Reply to Samuel Kariuki/i), {
      target: { value: 'Ops desk called the client and confirmed gate handover.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send reply/i }));

    await waitFor(() => {
      expect(
        screen.getByText('Ops desk called the client and confirmed gate handover.'),
      ).toBeInTheDocument();
    }, { timeout: 8000 });

    fireEvent.click(screen.getByRole('button', { name: /Resolve ticket/i }));

    await waitFor(() => {
      const updated = useAppStore
        .getState()
        .supportTickets.find((t) => t.id === providerTicket.id);
      expect(updated?.status).toBe('resolved');
    }, { timeout: 8000 });
  }, 60000);

  it('replaces bottom nav with a hamburger side drawer and supports customer avatar upload/removal and provider visibility', async () => {
    useAppStore.getState().setSession({ user: customer, token: 'tok_cust' });
    const { unmount: unmountCust } = render(
      <MemoryRouter initialEntries={['/home']}>
        <Routes>
          <Route path="/home" element={<CustomerWorkspace />} />
          <Route path="/errands" element={<CustomerWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Habari ya \w+, John/i })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: /Needs you/i })).toBeInTheDocument();
    });

    // Bottom nav is removed; hamburger menu controls slide-out side drawer
    expect(document.querySelector('#bottom-links, .bnav')).toBeNull();
    const menuBtn = screen.getByRole('button', { name: /Open navigation menu/i });
    const sideNav = document.getElementById('workspace-side-nav')!;
    expect(menuBtn.getAttribute('aria-expanded')).toBe('false');
    expect(sideNav.classList.contains('is-open')).toBe(false);

    fireEvent.click(menuBtn);
    expect(menuBtn.getAttribute('aria-expanded')).toBe('true');
    expect(sideNav.classList.contains('is-open')).toBe(true);

    fireEvent.click(screen.getAllByRole('button', { name: /Close navigation menu/i })[0]);
    expect(menuBtn.getAttribute('aria-expanded')).toBe('false');
    expect(sideNav.classList.contains('is-open')).toBe(false);

    // Overview hero offers Find a runner (no photo button); photo modal opens from the top-bar avatar
    expect(screen.queryByRole('button', { name: /Add photo/i })).toBeNull();
    expect(screen.getByRole('button', { name: /Find a runner/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Manage profile photo/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Profile photo/i })).toBeInTheDocument();
    });

    const fileInput = document.getElementById('customer-photo-file') as HTMLInputElement;
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'me.png', {
      type: 'image/png',
    });
    fireEvent.change(fileInput, { target: { files: [pngFile] } });

    await waitFor(() => {
      const savedAvatar = useAppStore.getState().currentSession?.user.avatarUrl;
      expect(savedAvatar).toBeTruthy();
      expect(document.querySelector('#who-avatar img.profile-avatar-img')).toBeTruthy();
      expect(document.querySelector('#rail-avatar img.profile-avatar-img')).toBeTruthy();
    });

    // Customer removes photo and restores initials
    fireEvent.click(screen.getByRole('button', { name: /Remove photo/i }));
    await waitFor(() => {
      expect(useAppStore.getState().currentSession?.user.avatarUrl).toBeNull();
      expect(document.querySelector('#who-avatar img.profile-avatar-img')).toBeNull();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Done$/i }));
    unmountCust();

    // Provider sees customer avatar on dashboard desk rows + Admin drawer also has no bottom nav
    useAppStore.getState().updateState((s) => ({
      users: s.users.map((u) =>
        u.id === customer.id
          ? { ...u, avatarUrl: 'https://cdn.example.com/john-cust-avatar.jpg' }
          : u,
      ),
      currentSession: { user: provider, token: 'tok_prov' },
    }));

    const { unmount: unmountProv } = render(
      <MemoryRouter initialEntries={['/provider/dashboard']}>
        <Routes>
          <Route path="/provider/dashboard" element={<ProviderWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Habari ya (asubuhi|mchana|jioni),\s*Samuel/i })).toBeInTheDocument();
      expect(document.querySelector('#bottom-links, .bnav')).toBeNull();
      expect(screen.getByRole('button', { name: /Open navigation menu/i })).toBeInTheDocument();
      expect(
        document.querySelector('img.profile-avatar-img[src="https://cdn.example.com/john-cust-avatar.jpg"]'),
      ).toBeTruthy();
    });
    unmountProv();

    useAppStore.getState().setSession({ user: admin, token: 'tok_admin' });
    render(
      <MemoryRouter initialEntries={['/admin/users']}>
        <Routes>
          <Route path="/admin/users" element={<AdminWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(document.querySelector('#bottom-links, .bnav')).toBeNull();
      expect(screen.getByRole('button', { name: /Open navigation menu/i })).toBeInTheDocument();
    });
  }, 60000);

  it('excludes removed Payments tab, pre-booking profile phone, 2h completed flag, and inaccurate copy across workspaces', async () => {
    const oldCompletedErrand = createTestErrand({
      id: 'err_ws_completed_4h',
      customerId: customer.id,
      providerId: provider.id,
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      urgency: 'standard',
      description: 'Completed 4h ago awaiting confirmation',
      status: 'completed',
      serviceFee: 350,
      commissionAmount: 35,
      completedAt: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
    });

    useAppStore.setState((s) => ({
      errands: [oldCompletedErrand, ...s.errands],
      currentSession: { user: customer, token: 'tok_cust' },
    }));

    // 1. Customer: no Payments nav item, Customer · since in sidebar, no Phone row on Provider Profile, and accurate Report copy
    const { unmount: unmountCust } = render(
      <MemoryRouter initialEntries={[`/providers/${provider.id}`]}>
        <Routes>
          <Route path="/providers/:id" element={<CustomerWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: /Samuel Kariuki/i })).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: /^Payments$/i })).toBeNull();
    expect(screen.queryByText(/^Phone$/i)).toBeNull();
    expect(screen.queryByText(/payments or a general issue/i)).toBeNull();
    expect(screen.getByText(/Customer · since/i)).toBeInTheDocument();
    // The Warm runner profile shows admin approval as "✓ Verified".
    expect(screen.getAllByText(/✓ Verified/i).length).toBeGreaterThan(0);
    unmountCust();

    // Delivery errand omits Shopping purchase instructions & Purchase budget
    const { unmount: unmountCustDelivery } = render(
      <MemoryRouter initialEntries={['/errands/err_ws_confirmed']}>
        <Routes>
          <Route path="/errands/:id" element={<CustomerWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Deliver parcel to Ruringu stage/i })).toBeInTheDocument();
    });
    expect(screen.queryByText(/Confirm any substitutions in Chat before purchase/i)).toBeNull();
    expect(screen.queryByText(/Purchase budget/i)).toBeNull();
    unmountCustDelivery();

    const { unmount: unmountCustErrand } = render(
      <MemoryRouter initialEntries={['/errands/err_ws_completed_4h']}>
        <Routes>
          <Route path="/errands/:id" element={<CustomerWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Report issue/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Report issue/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/using your statement and any proof photos/i),
      ).toBeInTheDocument();
    });
    expect(screen.queryByText(/against chat records/i)).toBeNull();
    unmountCustErrand();

    // 2. Provider: no 'payouts' copy and no 'unlock by merit' when Express fee is unset
    useAppStore.getState().setSession({ user: provider, token: 'tok_prov' });
    const { unmount: unmountProv } = render(
      <MemoryRouter initialEntries={['/provider/listing']}>
        <Routes>
          <Route path="/provider/listing" element={<ProviderWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/help with commissions, customers/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/help with payouts/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Edit listing$/i }));
    fireEvent.change(screen.getByLabelText(/Express fee/i), { target: { value: '' } });
    expect(screen.queryByText(/unlock by merit/i)).toBeNull();
    unmountProv();

    // 3. Admin: completed errand >2h old is NOT treated as a Flagged dispute or Triage alert;
    // Overview shows Errand fees · 24 h instead of GMV, and Verification queue omits fake ID/phone chips
    useAppStore.getState().setSession({ user: admin, token: 'tok_admin' });
    const { unmount: unmountAdminErrands } = render(
      <MemoryRouter initialEntries={['/admin/errands']}>
        <Routes>
          <Route path="/admin/errands" element={<AdminWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    // The Errands list shows problems in the status cell; this errand must not get one.
    await waitFor(() => {
      expect(screen.getByText(/Completed 4h ago awaiting confirmation/i)).toBeInTheDocument();
    });
    const oldRow = screen.getByText(/Completed 4h ago awaiting confirmation/i).closest('tr')!;
    expect(oldRow.querySelector('.ar-es-note, .ar-st.late')).toBeNull();
    expect(screen.queryByText(/Awaiting confirm ·/i)).toBeNull();
    unmountAdminErrands();

    const { unmount: unmountAdminOverview } = render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path="/admin" element={<AdminWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByText(/Errand fees · 24 h/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/GMV · 24 h/i)).toBeNull();
    unmountAdminOverview();

    render(
      <MemoryRouter initialEntries={['/admin/verification#express']}>
        <Routes>
          <Route path="/admin/verification" element={<AdminWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getAllByText(/Grace Wanjiku/i).length).toBeGreaterThan(0);
    });
    expect(screen.queryByText(/National ID check/i)).toBeNull();
    expect(screen.queryByText(/Kenyan phone check/i)).toBeNull();
  }, 60000);

  it('lets customers compare, filter, sort, and choose zero-rated new runners or lowest-fee providers on /errands/matches', async () => {
    const budgetNewProvider = createTestUser({
      id: 'usr_prov_new_zero',
      name: 'David Kimani',
      email: 'newrunner@gmail.com',
      phone: '+254722000099',
      role: 'provider',
      status: 'active',
      hasListing: true,
    });
    const midRatedProvider = createTestUser({
      id: 'usr_prov_mid_rated',
      name: 'Lucy Muthoni',
      email: 'lucy@gmail.com',
      phone: '+254722000088',
      role: 'provider',
      status: 'active',
      hasListing: true,
    });

    const newZeroProfile = createTestProfile({
      userId: budgetNewProvider.id,
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      price: 150,
      expressFee: null,
      isAvailable: true,
      expressEligible: false,
      acceptsExpress: false,
      adminVerified: false,
      rating: 0,
      ratingCount: 0,
      completedCount: 0,
    });
    const midProfile = createTestProfile({
      userId: midRatedProvider.id,
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      price: 250,
      expressFee: 400,
      isAvailable: true,
      expressEligible: true,
      acceptsExpress: true,
      adminVerified: false,
      rating: 4.3,
      ratingCount: 6,
      completedCount: 7,
    });

    useAppStore.setState((s) => ({
      users: [...s.users, budgetNewProvider, midRatedProvider],
      profiles: [...s.profiles, newZeroProfile, midProfile],
      currentSession: { user: customer, token: 'tok_cust' },
    }));

    render(
      <MemoryRouter initialEntries={['/errands/new']}>
        <Routes>
          <Route path="/errands/new" element={<CustomerWorkspace />} />
          <Route path="/errands/matches" element={<CustomerWorkspace />} />
          <Route path="/errands/:id" element={<CustomerWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Short title/i)).toBeInTheDocument();
    });

    // Shows range across all 3 runners before committing (KES 150 – KES 350)
    expect(screen.getByText(/KES 150 – KES 350/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Short title/i), {
      target: { value: 'Daily bread and milk' },
    });
    fireEvent.change(screen.getByLabelText(/What should be done/i), {
      target: { value: 'Buy fresh loaves and milk at Nyeri CBD supermarket.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Find matching providers/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Choose your provider/i })).toBeInTheDocument();
      const mainScope = within(document.getElementById('main')!);
      expect(mainScope.getByText(/Samuel Kariuki/i)).toBeInTheDocument();
      expect(mainScope.getByText(/Lucy Muthoni/i)).toBeInTheDocument();
      expect(mainScope.getByText(/David Kimani/i)).toBeInTheDocument();
    });

    const mainScope = within(document.getElementById('main')!);

    // Filter to New runners -> surfaces 0-rated newcomer cleanly
    fireEvent.click(mainScope.getByRole('button', { name: /^New runners/i }));
    expect(mainScope.getByText(/David Kimani/i)).toBeInTheDocument();
    expect(mainScope.queryByText(/Samuel Kariuki/i)).toBeNull();
    expect(mainScope.queryByText(/Lucy Muthoni/i)).toBeNull();

    // Filter All + apply max fee cap KES 260 -> excludes KES 350 veteran
    fireEvent.click(mainScope.getByRole('button', { name: /^All/i }));
    fireEvent.change(mainScope.getByLabelText(/Maximum fee in KES/i), {
      target: { value: '260' },
    });
    expect(mainScope.queryByText(/Samuel Kariuki/i)).toBeNull();
    expect(mainScope.getByText(/Lucy Muthoni/i)).toBeInTheDocument();
    expect(mainScope.getByText(/David Kimani/i)).toBeInTheDocument();

    // Sort by Lowest fee -> David Kimani (KES 150) appears first, and customer can pick him
    fireEvent.change(mainScope.getByLabelText(/Sort matching providers/i), {
      target: { value: 'fee_asc' },
    });
    const matchRows = Array.from(document.querySelectorAll('#main ul.desk-list > li.desk-row'));
    expect(matchRows[0]?.textContent).toContain('David Kimani');

    const beforeErrands = useAppStore.getState().errands.length;
    fireEvent.click(mainScope.getAllByRole('button', { name: /Select & request/i })[0]);

    await waitFor(() => {
      const errandsNow = useAppStore.getState().errands;
      expect(errandsNow.length).toBe(beforeErrands + 1);
      const newest = errandsNow.find((e) => e.description.includes('Daily bread and milk'));
      expect(newest?.providerId).toBe(budgetNewProvider.id);
      expect(newest?.serviceFee).toBe(150);
    });
  }, 30000);

  it('admin incident reports: nearest deadline first, late in red, filters, and a clear detail page', async () => {
    const H = 3_600_000;
    useAppStore.setState(() => ({
      reports: [
        createTestReport({
          id: 'rep_ir_fresh',
          errandId: 'err_ws_confirmed',
          reporterId: provider.id,
          againstRole: 'customer',
          category: 'refused_to_pay',
          reason: 'Customer would not pay the fee at all.',
          createdAt: new Date(Date.now() - 2 * H).toISOString(),
        }),
        createTestReport({
          id: 'rep_ir_late',
          errandId: 'err_ws_confirmed',
          reporterId: customer.id,
          againstRole: 'provider',
          reason: 'Runner was rude at the gate. Very rude.',
          createdAt: new Date(Date.now() - 51 * H).toISOString(),
        }),
        createTestReport({
          id: 'rep_ir_done',
          errandId: 'err_ws_confirmed',
          reporterId: customer.id,
          againstRole: 'provider',
          reason: 'Never showed up for the errand.',
          status: 'upheld',
          severity: 'standard',
          createdAt: new Date(Date.now() - 100 * H).toISOString(),
          reviewedAt: new Date(Date.now() - 90 * H).toISOString(),
        }),
      ],
      currentSession: { user: admin, token: 'tok_admin' },
    }));

    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin/support#reports']}>
        <Routes>
          <Route path="/admin/support" element={<AdminWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );
    const section = await screen.findByRole('region', { name: 'Incident reports' }).catch(() => null);
    const panel = (section || document.querySelector('[aria-labelledby="h-support-reports"]')) as HTMLElement;
    await waitFor(() => expect(within(panel).getAllByRole('button', { name: /Runner was rude at the gate/ }).length).toBe(1));

    // To review: only open ones, the late one first, in red with "Late by".
    const rows = () => Array.from(panel.querySelectorAll('.ir-row')) as HTMLElement[];
    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toHaveTextContent('Runner was rude at the gate.');
    expect(rows()[0]!.querySelector('.ir-state.is-bad')).toHaveTextContent(/^Late by 3 h$/);
    expect(rows()[0]).toHaveTextContent('about runner');
    expect(rows()[1]).toHaveTextContent('Refused to pay');
    expect(rows()[1]).toHaveTextContent('about customer');
    expect(rows()[1]).toHaveTextContent(/John Mwangi · reported by Samuel Kariuki/);
    expect(rows()[1]!.querySelector('.ir-state.is-warn')).toHaveTextContent(/^Review by /);

    fireEvent.click(within(panel).getByRole('button', { name: /Upheld/ }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent('Upheld · 1 strike');
    fireEvent.click(within(panel).getByRole('button', { name: /About customers/ }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent('Refused to pay');
    unmount();

    // Detail: who it is about, the deadline, the runner's record and what upholding does.
    render(
      <MemoryRouter initialEntries={['/admin/support/rep_ir_late']}>
        <Routes>
          <Route path="/admin/support/:id" element={<AdminWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Runner was rude at the gate.' })).toBeInTheDocument();
    expect(screen.getByText(/About Samuel Kariuki \(runner\) · reported by John Mwangi/)).toBeInTheDocument();
    expect(screen.getByText(/Late by 3 h\. The 48-hour review time has passed/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/Samuel's record: \d+ strikes? in the last 90 days/)).toBeInTheDocument());
    expect(screen.getByText(/John is told the outcome, not the penalty\./)).toBeInTheDocument();
  }, 30000);
});
