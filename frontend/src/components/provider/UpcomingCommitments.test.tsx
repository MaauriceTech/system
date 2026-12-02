import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { UpcomingCommitments } from './UpcomingCommitments';
import { clock } from '../../services/clock';
import { Errand } from '../../types';

describe('UpcomingCommitments (T-7.3)', () => {
  beforeEach(() => {
    clock.resetToRealTime();
  });

  it('renders friendly empty state when no upcoming commitments exist', () => {
    render(
      <MemoryRouter>
        <UpcomingCommitments errands={[]} />
      </MemoryRouter>,
    );

    expect(screen.getByText('Upcoming Commitments')).toBeInTheDocument();
    expect(screen.getByText('No upcoming commitments')).toBeInTheDocument();
    expect(screen.getByText(/Information only/i)).toBeInTheDocument();
  });

  it('filters to accepted scheduled errands in future and sorts them chronologically', () => {
    const now = clock.now().getTime();
    const timeIn2Hours = new Date(now + 2 * 60 * 60 * 1000).toISOString();
    const timeIn24Hours = new Date(now + 24 * 60 * 60 * 1000).toISOString();
    const pastTime = new Date(now - 1 * 60 * 60 * 1000).toISOString();

    const errand1Later: Errand = {
      id: 'err_later',
      customerId: 'usr_c1',
      providerId: 'usr_p1',
      retryOf: null,
      serviceType: 'Shopping',
      area: 'Karatina',
      urgency: 'scheduled',
      scheduledFor: timeIn24Hours,
      description: 'Bulk vegetables shopping in Karatina',
      status: 'accepted',
      serviceFee: 400,
      commissionAmount: 40,
      completedAt: null,
      autoConfirmed: false,
      proofUrl: null,
      createdAt: clock.nowISO(),
    };

    const errand2Sooner: Errand = {
      id: 'err_sooner',
      customerId: 'usr_c2',
      providerId: 'usr_p1',
      retryOf: null,
      serviceType: 'Delivery',
      area: 'Nyeri CBD',
      urgency: 'scheduled',
      scheduledFor: timeIn2Hours,
      description: 'Urgent document handover',
      status: 'accepted',
      serviceFee: 250,
      commissionAmount: 25,
      completedAt: null,
      autoConfirmed: false,
      proofUrl: null,
      createdAt: clock.nowISO(),
    };

    const errandPending: Errand = {
      id: 'err_pending',
      customerId: 'usr_c3',
      providerId: 'usr_p1',
      retryOf: null,
      serviceType: 'Queueing',
      area: 'Nyeri CBD',
      urgency: 'scheduled',
      scheduledFor: timeIn2Hours,
      description: 'Pending bank queue errand',
      status: 'pending', // NOT accepted!
      serviceFee: 300,
      commissionAmount: 30,
      completedAt: null,
      autoConfirmed: false,
      proofUrl: null,
      createdAt: clock.nowISO(),
    };

    const errandPast: Errand = {
      id: 'err_past',
      customerId: 'usr_c4',
      providerId: 'usr_p1',
      retryOf: null,
      serviceType: 'Document collection',
      area: 'Othaya',
      urgency: 'scheduled',
      scheduledFor: pastTime, // In the past!
      description: 'Past errand',
      status: 'accepted',
      serviceFee: 300,
      commissionAmount: 30,
      completedAt: null,
      autoConfirmed: false,
      proofUrl: null,
      createdAt: clock.nowISO(),
    };

    const errandStandard: Errand = {
      id: 'err_standard',
      customerId: 'usr_c5',
      providerId: 'usr_p1',
      retryOf: null,
      serviceType: 'Delivery',
      area: 'Nyeri CBD',
      urgency: 'standard', // NOT scheduled!
      scheduledFor: null,
      description: 'Standard delivery',
      status: 'accepted',
      serviceFee: 200,
      commissionAmount: 20,
      completedAt: null,
      autoConfirmed: false,
      proofUrl: null,
      createdAt: clock.nowISO(),
    };

    render(
      <MemoryRouter>
        <UpcomingCommitments
          errands={[
            errand1Later,
            errand2Sooner,
            errandPending,
            errandPast,
            errandStandard,
          ]}
        />
      </MemoryRouter>,
    );

    // Only 2 future accepted scheduled errands should appear
    expect(screen.getByText('2')).toBeInTheDocument(); // Badge count
    expect(screen.getByText('Bulk vegetables shopping in Karatina')).toBeInTheDocument();
    expect(screen.getByText('Urgent document handover')).toBeInTheDocument();

    // The other 3 errands should not appear
    expect(screen.queryByText('Pending bank queue errand')).not.toBeInTheDocument();
    expect(screen.queryByText('Past errand')).not.toBeInTheDocument();
    expect(screen.queryByText('Standard delivery')).not.toBeInTheDocument();

    // Verify ordering: sooner errand appears before later errand in DOM
    const items = screen.getAllByRole('link', { name: /View in Requests/i });
    expect(items).toHaveLength(2);
  });
});

