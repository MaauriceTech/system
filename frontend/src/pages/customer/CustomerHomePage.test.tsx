import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { CustomerHomePage } from './CustomerHomePage';
import { useAppStore } from '../../store';
import { createTestUser, createTestErrand } from '../../test/factories';

describe('CustomerHomePage (T-3.7 & Home)', () => {
  const customer = createTestUser({
    id: 'usr_cust_test_home',
    name: 'John Mwangi',
    role: 'customer',
  });
  const provider = createTestUser({
    id: 'usr_prov_test_home',
    name: 'Samuel Provider',
    role: 'provider',
  });
  const activeErrand = createTestErrand({
    id: 'err_test_home_1',
    customerId: customer.id,
    providerId: provider.id,
    status: 'in_progress',
  });
  const pastErrand = createTestErrand({
    id: 'err_test_home_2',
    customerId: customer.id,
    providerId: provider.id,
    status: 'confirmed',
    completedAt: '2026-11-14T10:00:00Z',
  });

  beforeEach(() => {
    useAppStore.setState({
      users: [customer, provider],
      errands: [activeErrand, pastErrand],
      currentSession: {
        user: customer,
        token: 'token_customer_test',
      },
    });
  });

  it('renders customer greeting and the two big action buttons', () => {
    render(
      <MemoryRouter initialEntries={['/home']}>
        <Routes>
          <Route path="/home" element={<CustomerHomePage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Habari, John Mwangi!/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Browse Providers/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Post an Errand/i })).toBeInTheDocument();
  });

  it('renders active errands list for the logged-in customer', () => {
    render(
      <MemoryRouter initialEntries={['/home']}>
        <Routes>
          <Route path="/home" element={<CustomerHomePage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Active Errands/i)).toBeInTheDocument();
  });

  it('renders errand history list and rate prompt for confirmed past errands', () => {
    render(
      <MemoryRouter initialEntries={['/home']}>
        <Routes>
          <Route path="/home" element={<CustomerHomePage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Errand History/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Rate Provider/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /View full history/i })).toBeInTheDocument();
  });
});
