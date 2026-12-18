import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { AdminProvidersList, type CalmProviderRow } from './AdminCalmLists';

const base: CalmProviderRow = {
  id: 'r1',
  name: 'Runner One',
  service: 'Shopping',
  area: 'Nyeri CBD',
  avatarUrl: null,
  userStatus: 'active',
  online: true,
  isBlocked: false,
  verified: false,
  verificationPending: false,
  expressEligible: false,
  idCheck: 'approved',
  hasListing: true,
  strikePaused: false,
  rating: 4.5,
  ratingCount: 10,
  owedKes: 0,
  completed: 10,
};

const rowOf = (name: string) => screen.getByText(name).closest('tr') as HTMLElement;

describe('AdminProvidersList (Users page, Runners side)', () => {
  it('shows the ID check in Verification, Express underneath, and strike pauses in Availability', () => {
    render(
      <AdminProvidersList
        warnKes={400}
        blockKes={500}
        onOpen={() => {}}
        rows={[
          { ...base, id: 'a', name: 'Approved Admin', verified: true, expressEligible: true },
          { ...base, id: 'b', name: 'Earned Merit', expressEligible: true },
          { ...base, id: 'c', name: 'Asked Express', verificationPending: true },
          { ...base, id: 'd', name: 'Struck Out', strikePaused: true, online: false },
          { ...base, id: 'e', name: 'Owes Lots', owedKes: 520, isBlocked: true, online: false },
          {
            ...base,
            id: 'f',
            name: 'New Signup',
            idCheck: 'pending',
            hasListing: false,
            online: false,
            ratingCount: 0,
            completed: 0,
          },
          { ...base, id: 'g', name: 'Re Upload', idCheck: 'reupload' },
          { ...base, id: 'h', name: 'Turned Down', idCheck: 'rejected' },
        ]}
      />,
    );

    const a = within(rowOf('Approved Admin'));
    expect(a.getByText(/ID approved/)).toBeInTheDocument();
    expect(a.getByText('Express · approved by admin')).toBeInTheDocument();
    expect(within(rowOf('Earned Merit')).getByText('Express · earned by rating')).toBeInTheDocument();
    expect(within(rowOf('Asked Express')).getByText('Express · request waiting')).toBeInTheDocument();

    expect(within(rowOf('Struck Out')).getByText('Paused · strikes')).toBeInTheDocument();
    expect(within(rowOf('Owes Lots')).getByText('Paused · commission')).toBeInTheDocument();

    const n = within(rowOf('New Signup'));
    expect(n.getByText(/ID waiting for review/)).toBeInTheDocument();
    expect(n.getByText('No listing yet')).toBeInTheDocument();
    expect(n.getByText('No listing')).toBeInTheDocument();
    expect(n.queryByText(/Shopping/)).not.toBeInTheDocument();

    expect(within(rowOf('Re Upload')).getByText(/Asked to re-upload ID/)).toBeInTheDocument();
    expect(within(rowOf('Turned Down')).getByText('ID rejected')).toBeInTheDocument();
  });
});
