import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { RateErrandPage } from './RateErrandPage';
import { useAppStore } from '../../store';
import { setMockDelay } from '../../services/mockApi';
import { Errand, ProviderProfile, User } from '../../types';

describe('RateErrandPage (T-5.2 & T-5.3)', () => {
  const customerId = 'usr_cust_rate_1';
  const providerId = 'usr_prov_rate_1';
  const errandId = 'err_rate_101';

  beforeEach(() => {
    setMockDelay(false);
    useAppStore.getState().clearState();

    const customer: User = {
      id: customerId,
      name: 'Alice Muthoni',
      email: 'alice.rate@example.com',
      phone: '+254711999888',
      role: 'customer',
      status: 'active',
      createdAt: new Date().toISOString(),
    };

    const provider: User = {
      id: providerId,
      name: 'Samuel Kariuki',
      email: 'samuel.rate@example.com',
      phone: '+254722888999',
      role: 'provider',
      status: 'active',
      createdAt: new Date().toISOString(),
    };

    const profile: ProviderProfile = {
      userId: providerId,
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      price: 250,
      expressFee: null,
      isAvailable: true,
      expressEligible: false,
      adminVerified: false,
      verificationRequested: false,
      verificationRequestedAt: null,
      acceptsExpress: false,
      commissionOwed: 50,
      commissionBlocked: false,
      rating: 4.2,
      ratingCount: 5,
      completedCount: 8,
    };

    const errand: Errand = {
      id: errandId,
      customerId,
      providerId,
      retryOf: null,
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      urgency: 'standard',
      scheduledFor: null,
      description: 'Buy groceries at Chaka market',
      status: 'confirmed',
      serviceFee: 250,
      commissionAmount: 25,
      completedAt: new Date().toISOString(),
      autoConfirmed: false,
      proofUrl: null,
      createdAt: new Date().toISOString(),
    };

    useAppStore.getState().updateState((state) => ({
      users: [...state.users, customer, provider],
      profiles: [...state.profiles, profile],
      errands: [...state.errands, errand],
      currentSession: {
        token: 'sess_alice',
        user: customer,
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      },
    }));
  });

  const renderComponent = (targetId: string = errandId) => {
    return render(
      <MemoryRouter initialEntries={[`/errands/${targetId}/rate`]}>
        <Routes>
          <Route path="/errands/:id/rate" element={<RateErrandPage />} />
        </Routes>
      </MemoryRouter>,
    );
  };

  it('renders errand summary, provider name, and interactive star rating options for confirmed errand', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Samuel K.')).toBeInTheDocument();
    });

    expect(screen.getByText(/Rate & Review Errand/i)).toBeInTheDocument();
    expect(screen.getByText('KES 250')).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: /Errand Rating/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Submit Review/i })).toBeDisabled();
  });

  it('allows customer to select star rating, enter review comment, and submit rating successfully', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Samuel K.')).toBeInTheDocument();
    });

    // Click 5th star
    const fiveStarBtn = screen.getByRole('radio', { name: /5 stars/i });
    fireEvent.click(fiveStarBtn);

    expect(screen.getByText(/5 stars - Excellent!/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Submit Review/i })).toBeEnabled();

    // Type optional comment
    const commentInput = screen.getByPlaceholderText(/Share details about Samuel K\.'s speed/i);
    fireEvent.change(commentInput, {
      target: { value: 'Very fast and handled all vegetables with great care!' },
    });

    // Submit review
    fireEvent.click(screen.getByRole('button', { name: /Submit Review/i }));

    // Should transition to Review Submitted state
    await waitFor(() => {
      expect(screen.getByText(/Review Submitted/i)).toBeInTheDocument();
      expect(screen.getByText(/5 \/ 5 stars/i)).toBeInTheDocument();
      expect(screen.getByText(/Very fast and handled all vegetables with great care!/i)).toBeInTheDocument();
    });

    // Check store updated
    const store = useAppStore.getState();
    const storedRating = store.ratings.find((r) => r.errandId === errandId);
    expect(storedRating).toBeDefined();
    expect(storedRating?.score).toBe(5);
  });

  it('displays existing review when errand was already rated', async () => {
    useAppStore.getState().updateState((state) => ({
      ratings: [
        ...state.ratings,
        {
          errandId,
          customerId,
          providerId,
          score: 4,
          comment: 'Good service, on time.',
          createdAt: new Date().toISOString(),
        },
      ],
    }));

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText(/Review Submitted/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/4 \/ 5 stars/i)).toBeInTheDocument();
    expect(screen.getByText(/Good service, on time./i)).toBeInTheDocument();
    expect(screen.getByText(/Return to Errand Details/i)).toBeInTheDocument();
  });

  it('prompts confirmation when errand is completed but not yet confirmed', async () => {
    const unconfirmedErrandId = 'err_unconfirmed_1';
    const completedErrand: Errand = {
      id: unconfirmedErrandId,
      customerId,
      providerId,
      retryOf: null,
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      urgency: 'standard',
      scheduledFor: null,
      description: 'Items',
      status: 'completed',
      serviceFee: 200,
      commissionAmount: 0,
      completedAt: new Date().toISOString(),
      autoConfirmed: false,
      proofUrl: null,
      createdAt: new Date().toISOString(),
    };

    useAppStore.getState().updateState((state) => ({
      errands: [...state.errands, completedErrand],
    }));

    renderComponent(unconfirmedErrandId);

    await waitFor(() => {
      expect(screen.getByText(/Confirmation Required/i)).toBeInTheDocument();
    });

    const confirmBtn = screen.getByRole('button', { name: /Confirm Completion Now/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.getByText(/Rate Provider Performance/i)).toBeInTheDocument();
    });
  });

  it('allows customer to submit a problem report on the errand', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Samuel K.')).toBeInTheDocument();
    });

    // Expand problem reporting accordion
    const reportAccordionBtn = screen.getByRole('button', {
      name: /Have an issue\? Report this errand/i,
    });
    fireEvent.click(reportAccordionBtn);

    // Verify textarea is visible
    const reasonInput = screen.getByPlaceholderText(/Describe the issue in detail/i);
    expect(reasonInput).toBeInTheDocument();

    // Type a valid report reason (>= 10 characters)
    fireEvent.change(reasonInput, {
      target: { value: 'The receipt amount was different from the requested items.' },
    });

    const submitReportBtn = screen.getByRole('button', { name: /Submit Report to Admin/i });
    fireEvent.click(submitReportBtn);

    await waitFor(() => {
      expect(screen.getByText(/REPORT STATUS: OPEN/i)).toBeInTheDocument();
      expect(screen.getByText(/The receipt amount was different from the requested items./i)).toBeInTheDocument();
    });

    const store = useAppStore.getState();
    const storedReport = store.reports.find((r) => r.errandId === errandId);
    expect(storedReport).toBeDefined();
    expect(storedReport?.status).toBe('open');
  });
});
