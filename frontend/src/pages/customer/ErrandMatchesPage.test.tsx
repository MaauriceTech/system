import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ErrandMatchesPage } from './ErrandMatchesPage';
import { useAppStore } from '../../store';
import { createTestUser, createTestProfile } from '../../test/factories';

describe('ErrandMatchesPage (T-3.5 & T-3.6)', () => {
  const customer = createTestUser({ id: 'usr_cust_match_test', role: 'customer' });
  const provider = createTestUser({ id: 'usr_prov_match_test', role: 'provider', name: 'Best Runner' });
  const profile = createTestProfile({
    userId: provider.id,
    serviceType: 'Delivery',
    area: 'Nyeri CBD',
    price: 350,
    rating: 4.9,
    ratingCount: 15,
    isAvailable: true,
  });

  beforeEach(() => {
    useAppStore.setState({
      users: [customer, provider],
      profiles: [profile],
      currentSession: {
        user: customer,
        token: 'token_customer_test',
      },
    });
  });

  it('renders errand summary and ranked provider matches', async () => {
    render(
      <MemoryRouter
        initialEntries={[
          '/errands/matches?service=Delivery&area=Nyeri%20CBD&urgency=standard&description=Deliver%20important%20parcels%20to%20post%20office',
        ]}
      >
        <Routes>
          <Route path="/errands/matches" element={<ErrandMatchesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Delivery')).toBeInTheDocument();
    expect(screen.getByText('Nyeri CBD')).toBeInTheDocument();
    expect(screen.getByText(/Deliver important parcels/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getAllByText(/Best Match/i).length).toBeGreaterThan(0);
    });

    expect(screen.getAllByRole('button', { name: /Select Provider/i }).length).toBeGreaterThan(0);
  });

  it('shows 3 fallback suggestions when 0 matches found', async () => {
    render(
      <MemoryRouter
        initialEntries={[
          '/errands/matches?service=Queueing&area=Othaya&urgency=express&description=Queue%20at%20bank%20hall',
        ]}
      >
        <Routes>
          <Route path="/errands/matches" element={<ErrandMatchesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/No matching providers available right now/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/1. Try Nearby Area/i)).toBeInTheDocument();
    expect(screen.getByText(/2. Use Standard Urgency/i)).toBeInTheDocument();
    expect(screen.getByText(/3. Browse Directory/i)).toBeInTheDocument();
  });

  it('creates errand on selection and navigates to errand page', async () => {
    render(
      <MemoryRouter
        initialEntries={[
          '/errands/matches?service=Delivery&area=Nyeri%20CBD&urgency=standard&description=Deliver%20important%20parcels%20to%20post%20office',
        ]}
      >
        <Routes>
          <Route path="/errands/matches" element={<ErrandMatchesPage />} />
          <Route path="/errands/:id" element={<div>Errand Created Successfully</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /Select Provider/i }).length).toBeGreaterThan(0);
    });

    const selectBtn = screen.getAllByRole('button', { name: /Select Provider/i })[0];
    fireEvent.click(selectBtn);

    await waitFor(() => {
      expect(screen.getByText('Errand Created Successfully')).toBeInTheDocument();
    });
  });

  it('shows unavailable banner with action buttons and removes provider on stale availability error', async () => {
    render(
      <MemoryRouter
        initialEntries={[
          '/errands/matches?service=Delivery&area=Nyeri%20CBD&urgency=standard&description=Deliver%20important%20parcels%20to%20post%20office',
        ]}
      >
        <Routes>
          <Route path="/errands/matches" element={<ErrandMatchesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const selectBtn = await screen.findByRole('button', { name: /Select Provider/i });

    // Simulate another session turning provider availability off right before confirmation
    const targetProfile = useAppStore
      .getState()
      .profiles.find((p) => p.userId === provider.id);
    if (targetProfile) {
      targetProfile.isAvailable = false;
    }

    fireEvent.click(selectBtn);

    expect(await screen.findByText(/This provider is no longer available\./i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /View Other Providers/i })).toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: /Edit Errand Details/i }).length,
    ).toBeGreaterThanOrEqual(2);
    expect(screen.queryByRole('button', { name: /Select Provider/i })).not.toBeInTheDocument();
  });
});
