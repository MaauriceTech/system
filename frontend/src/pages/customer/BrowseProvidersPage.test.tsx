import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { BrowseProvidersPage } from './BrowseProvidersPage';
import { useAppStore } from '../../store';
import { createTestUser, createTestProfile } from '../../test/factories';

describe('BrowseProvidersPage (T-3.2)', () => {
  const customer = createTestUser({ id: 'usr_cust_browse_1', role: 'customer' });
  const provider1 = createTestUser({ id: 'usr_prov_b1', role: 'provider', name: 'Provider One' });
  const provider2 = createTestUser({ id: 'usr_prov_b2', role: 'provider', name: 'Provider Two' });

  const profile1 = createTestProfile({
    userId: provider1.id,
    serviceType: 'Delivery',
    area: 'Nyeri CBD',
    price: 350,
  });
  const profile2 = createTestProfile({
    userId: provider2.id,
    serviceType: 'Shopping',
    area: 'Karatina',
    price: 400,
  });

  beforeEach(() => {
    useAppStore.setState({
      users: [customer, provider1, provider2],
      profiles: [profile1, profile2],
      currentSession: {
        user: customer,
        token: 'token_customer_test',
      },
    });
  });

  it('renders page header and two dropdown filters', async () => {
    render(
      <MemoryRouter initialEntries={['/providers']}>
        <Routes>
          <Route path="/providers" element={<BrowseProvidersPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Browse Service Providers')).toBeInTheDocument();
    expect(screen.getByLabelText(/Filter by Service Category/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Filter by Operating Area/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.queryByText('Loading providers...')).not.toBeInTheDocument();
    });
  });

  it('loads and renders provider cards with service, area, and prices', async () => {
    render(
      <MemoryRouter initialEntries={['/providers']}>
        <Routes>
          <Route path="/providers" element={<BrowseProvidersPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      const requestButtons = screen.getAllByRole('button', { name: /Request/i });
      expect(requestButtons.length).toBeGreaterThanOrEqual(1);
    });

    expect(screen.getAllByText(/Standard Errand Fee/i).length).toBeGreaterThanOrEqual(1);
  });

  it('filters providers by service type dropdown', async () => {
    render(
      <MemoryRouter initialEntries={['/providers']}>
        <Routes>
          <Route path="/providers" element={<BrowseProvidersPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const serviceSelect = screen.getByLabelText(/Filter by Service Category/i);
    fireEvent.change(serviceSelect, { target: { value: 'Delivery' } });

    await waitFor(() => {
      const deliveryChips = screen.getAllByText('Delivery');
      expect(deliveryChips.length).toBeGreaterThan(0);
    });
  });

  it('shows empty state when no providers match filter criteria', async () => {
    render(
      <MemoryRouter initialEntries={['/providers']}>
        <Routes>
          <Route path="/providers" element={<BrowseProvidersPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const areaSelect = screen.getByLabelText(/Filter by Operating Area/i);
    fireEvent.change(areaSelect, { target: { value: 'Mukurweini' } });

    await waitFor(() => {
      expect(screen.getByText('No providers found')).toBeInTheDocument();
    });
  });
});
