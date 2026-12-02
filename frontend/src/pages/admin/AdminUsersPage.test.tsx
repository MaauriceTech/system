import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminUsersPage } from './AdminUsersPage';
import { useAppStore } from '../../store';
import { setMockDelay } from '../../services/mockApi';
import { User, Report } from '../../types';

describe('AdminUsersPage (T-7.6)', () => {
  const mockAdmin: User = {
    id: 'usr_admin_users_1',
    name: 'Wanjiku Kamau',
    email: 'admin@example.com',
    phone: '0700000000',
    role: 'admin',
    status: 'active',
    createdAt: '2026-10-01T00:00:00Z',
  };

  const activeProvider: User = {
    id: 'usr_prov_users_1',
    name: 'Samuel Mwangi',
    email: 'samuel@example.com',
    phone: '0712345678',
    role: 'provider',
    status: 'active',
    createdAt: '2026-10-05T00:00:00Z',
  };

  const suspendedCustomer: User = {
    id: 'usr_cust_users_2',
    name: 'John Doe',
    email: 'john@example.com',
    phone: '0722112233',
    role: 'customer',
    status: 'suspended',
    createdAt: '2026-10-10T00:00:00Z',
  };

  const openReport: Report = {
    id: 'rep_users_test_1',
    errandId: 'err_report_target_1',
    reporterId: suspendedCustomer.id,
    reason: 'Provider was extremely late and unreachable by phone.',
    status: 'open',
    createdAt: '2026-10-31T10:00:00Z',
    reviewedAt: null,
  };

  beforeEach(() => {
    setMockDelay(false);
    useAppStore.setState({
      users: [mockAdmin, activeProvider, suspendedCustomer],
      profiles: [],
      errands: [],
      messages: [],
      ratings: [],
      reports: [openReport],
      commissionPayments: [],
      notifications: [],
      transactions: [],
      currentSession: {
        token: 'token_admin_users',
        user: mockAdmin,
      },
    });
  });

  afterEach(() => {
    setMockDelay(false);
    vi.restoreAllMocks();
  });

  it('renders users list with role badges and action buttons', async () => {
    render(
      <MemoryRouter>
        <AdminUsersPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Samuel Mwangi')).toBeInTheDocument();
    expect(screen.getByText('John Doe')).toBeInTheDocument();
    expect(screen.getByText('Wanjiku Kamau')).toBeInTheDocument();

    // Check actions available
    expect(screen.getByRole('button', { name: /Suspend/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reactivate/i })).toBeInTheDocument();
    expect(screen.getByText('Protected')).toBeInTheDocument(); // Admin row
  });

  it('allows suspending an active user via confirmation dialog', async () => {
    render(
      <MemoryRouter>
        <AdminUsersPage />
      </MemoryRouter>,
    );

    await screen.findByText('Samuel Mwangi');

    const suspendBtn = screen.getByRole('button', { name: /Suspend/i });
    fireEvent.click(suspendBtn);

    // Confirm dialog appears
    const confirmBtn = screen.getByRole('button', { name: 'Suspend Account' });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      const user = useAppStore
        .getState()
        .users.find((u) => u.id === activeProvider.id);
      expect(user?.status).toBe('suspended');
    });
  });

  it('allows reactivating a suspended user via confirmation dialog', async () => {
    render(
      <MemoryRouter>
        <AdminUsersPage />
      </MemoryRouter>,
    );

    await screen.findByText('John Doe');

    const johnRow = screen.getByText('John Doe').closest('tr')!;
    const reactivateBtn = within(johnRow).getByRole('button', { name: /Reactivate/i });
    fireEvent.click(reactivateBtn);

    // Confirm dialog appears
    const confirmBtn = screen.getByRole('button', { name: 'Reactivate Account' });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      const user = useAppStore
        .getState()
        .users.find((u) => u.id === suspendedCustomer.id);
      expect(user?.status).toBe('active');
    });
  });

  it('switches to reports tab and allows upholding an open incident report', async () => {
    render(
      <MemoryRouter>
        <AdminUsersPage />
      </MemoryRouter>,
    );

    await screen.findByText('Samuel Mwangi');

    const reportsTab = screen.getByRole('button', { name: /Problem Reports/i });
    fireEvent.click(reportsTab);

    expect(
      screen.getByText(/Provider was extremely late and unreachable by phone/i),
    ).toBeInTheDocument();

    const upholdBtn = screen.getByRole('button', { name: /Uphold Report/i });
    fireEvent.click(upholdBtn);

    // Confirm dialog
    const confirmBtn = screen.getAllByRole('button', { name: /Uphold Report/i })[1];
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      const rep = useAppStore
        .getState()
        .reports.find((r) => r.id === openReport.id);
      expect(rep?.status).toBe('upheld');
    });
  });

  it('opens reports tab from ?tab=reports and shows enriched provider, errand, and reporter info', async () => {
    useAppStore.setState({
      reports: [
        {
          ...openReport,
          errand: { id: openReport.errandId, serviceType: 'Shopping', area: 'Karatina' },
          provider: { userId: activeProvider.id, name: 'Samuel Mwangi', rating: 4.8, expressEligible: true },
          reporter: { id: suspendedCustomer.id, name: 'John Doe' },
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={['/admin/users?tab=reports']}>
        <AdminUsersPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Provider: Samuel Mwangi/i)).toBeInTheDocument();
    expect(screen.getByText(/Shopping · Karatina/i)).toBeInTheDocument();
    expect(screen.getByText(/John Doe/)).toBeInTheDocument();
  });
});

