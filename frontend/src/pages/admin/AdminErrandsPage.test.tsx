import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminErrandsPage } from './AdminErrandsPage';
import { useAppStore } from '../../store';
import { setMockDelay } from '../../services/mockApi';
import { User, Errand } from '../../types';

describe('AdminErrandsPage (T-7.6)', () => {
  const mockAdmin: User = {
    id: 'usr_admin_errands_1',
    name: 'Wanjiku Kamau',
    email: 'admin@example.com',
    phone: '0700000000',
    role: 'admin',
    status: 'active',
    createdAt: '2026-10-01T00:00:00Z',
  };

  const sampleErrand1: Errand = {
    id: 'err_admin_test_1',
    customerId: 'usr_cust_1',
    providerId: 'usr_prov_1',
    retryOf: null,
    serviceType: 'Delivery',
    area: 'Nyeri CBD',
    urgency: 'standard',
    scheduledFor: null,
    description: 'Hardware parts delivery from Chania',
    status: 'in_progress',
    serviceFee: 400,
    commissionAmount: 40,
    completedAt: null,
    autoConfirmed: false,
    proofUrl: null,
    createdAt: '2026-10-31T11:00:00Z',
  };

  const sampleErrand2: Errand = {
    id: 'err_admin_test_2',
    customerId: 'usr_cust_2',
    providerId: 'usr_prov_2',
    retryOf: null,
    serviceType: 'Shopping',
    area: 'Karatina',
    urgency: 'express',
    scheduledFor: null,
    description: 'Urgent vegetable market groceries',
    status: 'confirmed',
    serviceFee: 300,
    commissionAmount: 30,
    completedAt: '2026-10-31T13:00:00Z',
    autoConfirmed: false,
    proofUrl: null,
    createdAt: '2026-10-31T12:00:00Z',
  };

  beforeEach(() => {
    setMockDelay(false);
    useAppStore.setState({
      users: [mockAdmin],
      profiles: [],
      errands: [sampleErrand1, sampleErrand2],
      messages: [],
      ratings: [],
      reports: [],
      commissionPayments: [],
      notifications: [],
      transactions: [],
      currentSession: {
        token: 'token_admin_errands',
        user: mockAdmin,
      },
    });
  });

  afterEach(() => {
    setMockDelay(false);
    vi.restoreAllMocks();
  });

  it('renders errands list with fee and commission breakdowns', async () => {
    render(
      <MemoryRouter>
        <AdminErrandsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('County Errands Monitor')).toBeInTheDocument();
    expect(screen.getByText('Hardware parts delivery from Chania')).toBeInTheDocument();
    expect(screen.getByText('Urgent vegetable market groceries')).toBeInTheDocument();

    // Fees and commission checks
    expect(screen.getByText('KES 400')).toBeInTheDocument();
    expect(screen.getByText('KES 40')).toBeInTheDocument();
    expect(screen.getByText('KES 300')).toBeInTheDocument();
    expect(screen.getByText('KES 30')).toBeInTheDocument();
  });

  it('filters errands by status and search query', async () => {
    render(
      <MemoryRouter>
        <AdminErrandsPage />
      </MemoryRouter>,
    );

    await screen.findByText('County Errands Monitor');

    // Filter by status dropdown
    const statusSelect = screen.getByLabelText('Filter by status');
    fireEvent.change(statusSelect, { target: { value: 'confirmed' } });

    expect(screen.queryByText('Hardware parts delivery from Chania')).not.toBeInTheDocument();
    expect(screen.getByText('Urgent vegetable market groceries')).toBeInTheDocument();

    // Reset status filter and search query
    fireEvent.change(statusSelect, { target: { value: 'all' } });
    const searchInput = screen.getByPlaceholderText(/Search by ID, description/i);
    fireEvent.change(searchInput, { target: { value: 'Hardware' } });

    expect(screen.getByText('Hardware parts delivery from Chania')).toBeInTheDocument();
    expect(screen.queryByText('Urgent vegetable market groceries')).not.toBeInTheDocument();
  });

  it('shows pending confirm for null commission and filters by participant names', async () => {
    useAppStore.setState({
      errands: [
        {
          ...sampleErrand1,
          commissionAmount: null,
          customer: { id: 'usr_cust_1', name: 'Njeri Kamau' },
          provider: { id: 'usr_prov_1', name: 'Wanjiru Mwangi' },
        },
      ],
    });

    render(
      <MemoryRouter>
        <AdminErrandsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Pending confirm')).toBeInTheDocument();
    expect(screen.getByText(/Njeri Kamau → Wanjiru Mwangi/i)).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText(/Search by ID, description/i);
    fireEvent.change(searchInput, { target: { value: 'Wanjiru' } });
    expect(screen.getByText('Hardware parts delivery from Chania')).toBeInTheDocument();
  });
});

