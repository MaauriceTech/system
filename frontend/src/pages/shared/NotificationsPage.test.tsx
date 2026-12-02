import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NotificationsPage } from './NotificationsPage';
import { useAppStore } from '../../store';
import { setMockDelay } from '../../services/mockApi';
import { User, Notification } from '../../types';

describe('NotificationsPage (T-7.2)', () => {
  const mockCustomer: User = {
    id: 'usr_cust_notif_page',
    name: 'Faith Muthoni',
    email: 'faith.notif@example.com',
    phone: '0711554433',
    role: 'customer',
    status: 'active',
    createdAt: '2026-10-01T00:00:00Z',
  };

  const notif1: Notification = {
    id: 'notif_test_1',
    userId: mockCustomer.id,
    errandId: 'err_sched_1',
    kind: 'scheduled_reminder_24h',
    message: 'Reminder: Your scheduled Shopping errand is set for tomorrow at 10:00 AM.',
    readAt: null,
    createdAt: '2026-10-31T10:00:00Z',
  };

  const notif2: Notification = {
    id: 'notif_test_2',
    userId: mockCustomer.id,
    errandId: 'err_sched_2',
    kind: 'scheduled_reminder_1h',
    message: 'Upcoming: Your scheduled Delivery errand starts in less than 1 hour.',
    readAt: '2026-10-31T11:00:00Z', // already read
    createdAt: '2026-10-31T10:30:00Z',
  };

  beforeEach(() => {
    setMockDelay(false);
    useAppStore.setState({
      users: [mockCustomer],
      notifications: [{ ...notif1 }, { ...notif2 }],
      currentSession: {
        user: mockCustomer,
        token: 'token_notif_page',
      },
    });
  });

  it('renders page header, unread badge, and notification cards with formatted content', async () => {
    render(
      <MemoryRouter>
        <NotificationsPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: /Notifications & Alerts/i }),
    ).toBeInTheDocument();

    // 1 unread badge
    expect(screen.getByText('1 unread')).toBeInTheDocument();

    // Both notification messages displayed
    expect(screen.getByText(/Reminder: Your scheduled Shopping errand/i)).toBeInTheDocument();
    expect(screen.getByText(/Upcoming: Your scheduled Delivery errand/i)).toBeInTheDocument();

    // Kind badges
    expect(screen.getByText('24-Hour Reminder')).toBeInTheDocument();
    expect(screen.getByText('1-Hour Urgent Reminder')).toBeInTheDocument();
  });

  it('filters by unread tab', async () => {
    render(
      <MemoryRouter>
        <NotificationsPage />
      </MemoryRouter>,
    );

    await screen.findByText(/Reminder: Your scheduled Shopping errand/i);

    // Switch to Unread tab
    const unreadTabBtn = screen.getByRole('button', { name: /Unread Only/i });
    fireEvent.click(unreadTabBtn);

    // Unread notification (notif1) remains visible
    expect(screen.getByText(/Reminder: Your scheduled Shopping errand/i)).toBeInTheDocument();
    // Read notification (notif2) disappears from list
    expect(screen.queryByText(/Upcoming: Your scheduled Delivery errand/i)).not.toBeInTheDocument();
  });

  it('marks individual notification as read', async () => {
    render(
      <MemoryRouter>
        <NotificationsPage />
      </MemoryRouter>,
    );

    const markReadBtn = await screen.findByRole('button', { name: /Mark Read/i });
    fireEvent.click(markReadBtn);

    // Mark Read button disappears once read
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Mark Read/i })).not.toBeInTheDocument();
    });

    // Unread badge disappears
    expect(screen.queryByText('1 unread')).not.toBeInTheDocument();
  });

  it('marks all notifications as read', async () => {
    render(
      <MemoryRouter>
        <NotificationsPage />
      </MemoryRouter>,
    );

    const markAllBtn = await screen.findByRole('button', { name: /Mark all as read/i });
    fireEvent.click(markAllBtn);

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Mark Read/i })).not.toBeInTheDocument();
    });

    expect(screen.queryByText('1 unread')).not.toBeInTheDocument();
  });
});

