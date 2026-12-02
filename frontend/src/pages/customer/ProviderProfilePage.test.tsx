import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ProviderProfilePage } from './ProviderProfilePage';
import { useAppStore } from '../../store';
import { createTestUser, createTestProfile, createTestRating } from '../../test/factories';

describe('ProviderProfilePage (T-3.3)', () => {
  const customer = createTestUser({ id: 'usr_cust_prof_test', role: 'customer' });
  const provider = createTestUser({
    id: 'usr_prov_prof_test',
    name: 'Samuel Kariuki',
    role: 'provider',
  });
  const profile = createTestProfile({
    userId: provider.id,
    serviceType: 'Delivery',
    area: 'Nyeri CBD',
    price: 350,
  });
  const rating = createTestRating({
    errandId: 'err_test_rev',
    providerId: provider.id,
    customerId: customer.id,
    score: 5,
    comment: 'Great verified errand!',
  });

  beforeEach(() => {
    useAppStore.setState({
      users: [customer, provider],
      profiles: [profile],
      ratings: [rating],
      currentSession: {
        user: customer,
        token: 'token_cust_test',
      },
    });
  });

  it('renders provider profile with details, fees, and stats', async () => {
    render(
      <MemoryRouter initialEntries={[`/providers/${provider.id}`]}>
        <Routes>
          <Route path="/providers/:id" element={<ProviderProfilePage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Samuel K.')).toBeInTheDocument();
    });

    expect(screen.getByText('Standard Fee')).toBeInTheDocument();
    expect(screen.getByText('Completed Errands')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Request This Provider/i })).toBeInTheDocument();
  });

  it('renders customer reviews list with ratings and comments', async () => {
    render(
      <MemoryRouter initialEntries={[`/providers/${provider.id}`]}>
        <Routes>
          <Route path="/providers/:id" element={<ProviderProfilePage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Customer Reviews/i)).toBeInTheDocument();
    });

    expect(screen.getAllByText(/Verified Errand/i).length).toBeGreaterThan(0);
  });

  it('shows not found empty state when provider does not exist', async () => {
    render(
      <MemoryRouter initialEntries={['/providers/usr_non_existent']}>
        <Routes>
          <Route path="/providers/:id" element={<ProviderProfilePage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Provider Not Found')).toBeInTheDocument();
    });
  });
});
