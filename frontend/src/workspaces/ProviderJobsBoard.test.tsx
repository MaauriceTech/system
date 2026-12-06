import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { Errand } from '../types';
import { requestDueMs } from '../services/rules/lifecycle';
import { createTestErrand } from '../test/factories';
import { ProviderJobsBoard, type ProviderJobsBoardProps } from './ProviderJobsBoard';

const MIN = 60_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const inMs = (ms: number) => new Date(Date.now() + ms).toISOString();
const cust = (name: string) => ({ customer: { id: `c_${name}`, name, avatarUrl: null } }) as unknown as Partial<Errand>;

function setup(errands: Errand[], over: Partial<ProviderJobsBoardProps> = {}) {
  const props: ProviderJobsBoardProps = {
    errands,
    tab: 'open',
    onTab: vi.fn(),
    isAvailable: true,
    busyKey: null,
    customerNameOf: (e) => (e as Errand & { customer?: { name: string } }).customer?.name || 'Customer',
    customerAvatarOf: () => null,
    effectiveStatus: (e) => (e.status === 'pending' && Date.now() >= requestDueMs(e) ? 'expired' : e.status),
    isUpcomingAppointment: (e) => e.status === 'accepted' && !!e.scheduledFor && Date.parse(e.scheduledFor) > Date.now(),
    requestExpiresMs: requestDueMs,
    StatusChip: ({ status }) => <span>{status}</span>,
    onOpen: vi.fn(),
    onChat: vi.fn(),
    onAccept: vi.fn(),
    onDecline: vi.fn(),
    onStart: vi.fn(),
    onComplete: vi.fn(),
    ...over,
  };
  const utils = render(<ProviderJobsBoard {...props} />);
  return { ...utils, props };
}

const card = (name: string) => screen.getByRole('button', { name }).closest('li') as HTMLElement;

describe('Provider Jobs page', () => {
  it('shows the three tiles, then the tabs with counts, and puts requests first', () => {
    setup([
      createTestErrand({ id: 'a', status: 'accepted', acceptedAt: ago(5 * MIN), serviceFee: 300, ...cust('Wanjiru Kamau') }),
      createTestErrand({ id: 'r', status: 'pending', urgency: 'express', createdAt: ago(2 * MIN), serviceFee: 420, ...cust('Peter Mwangi') }),
      createTestErrand({ id: 'f', status: 'confirmed', completedAt: ago(60 * MIN), ...cust('Grace Njeri') }),
    ]);
    const tiles = screen.getByRole('group', { name: 'Your jobs at a glance' });
    expect(within(tiles).getByText('In hand')).toBeInTheDocument();
    expect(within(tiles).getByText('KES 300')).toBeInTheDocument();
    expect(within(tiles).getByText('Next scheduled')).toBeInTheDocument();
    const tabs = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(tabs[0]).toMatch(/To do\s*2/);
    expect(tabs[1]).toMatch(/Requests\s*1/);
    expect(tabs[2]).toMatch(/Finished\s*1/);
    const names = [...document.querySelectorAll('.jc-name')].map((n) => n.textContent);
    expect(names).toEqual(['Peter Mwangi', 'Wanjiru Kamau']);
  });

  it('counts down with the real reply windows (Express 15 min, Standard 1 h 30)', () => {
    setup([
      createTestErrand({ status: 'pending', urgency: 'express', createdAt: ago(10 * MIN), ...cust('Express Customer') }),
      createTestErrand({ status: 'pending', urgency: 'standard', createdAt: ago(30 * MIN), ...cust('Standard Customer') }),
    ]);
    expect(within(card('Express Customer')).getByText(/5 min left to accept/)).toBeInTheDocument();
    expect(card('Express Customer').querySelector('.jc-timer.soon')).not.toBeNull();
    expect(within(card('Standard Customer')).getByText(/1 h left to accept|60 min left to accept/)).toBeInTheDocument();
    expect(card('Standard Customer').querySelector('.jc-timer.soon')).toBeNull();
  });

  it('shows "Start by" after accepting, and a late warning once the start time has passed (fix A)', () => {
    setup([
      createTestErrand({ status: 'accepted', urgency: 'standard', acceptedAt: ago(5 * MIN), ...cust('On Time') }),
      createTestErrand({ status: 'accepted', urgency: 'express', acceptedAt: ago(40 * MIN), ...cust('Mary Late') }),
    ]);
    expect(within(card('On Time')).getByText(/^Start by /)).toBeInTheDocument();
    const late = within(card('Mary Late')).getByText(/Late to start\. Mary has been told/);
    expect(late.closest('.jc-when')).toHaveClass('is-late');
  });

  it('errands underway say when the runner started', () => {
    setup([createTestErrand({ status: 'in_progress', acceptedAt: ago(30 * MIN), startedAt: ago(20 * MIN), ...cust('Under Way') })]);
    expect(within(card('Under Way')).getByText(/^Started /)).toBeInTheDocument();
    expect(screen.queryByText('No scheduled time')).toBeNull();
  });

  it('scheduled errands show their booked time and no Start button until then', () => {
    setup([createTestErrand({ status: 'accepted', urgency: 'scheduled', acceptedAt: ago(MIN), scheduledFor: inMs(6 * 3_600_000), ...cust('Booked Ahead') })]);
    const c = card('Booked Ahead');
    expect(within(c).getByText(/^Scheduled /)).toBeInTheDocument();
    expect(within(c).queryByRole('button', { name: 'Start errand' })).toBeNull();
  });

  it('the buttons call the right action and show busy states', () => {
    const r = createTestErrand({ id: 'r1', status: 'pending', createdAt: ago(MIN), ...cust('Req One') });
    const a = createTestErrand({ id: 'a1', status: 'accepted', acceptedAt: ago(MIN), ...cust('Acc One') });
    const w = createTestErrand({ id: 'w1', status: 'in_progress', acceptedAt: ago(9 * MIN), ...cust('Work One') });
    const { props, rerender } = setup([r, a, w]);
    fireEvent.click(within(card('Req One')).getByRole('button', { name: 'Accept' }));
    fireEvent.click(within(card('Req One')).getByRole('button', { name: 'Decline' }));
    fireEvent.click(within(card('Acc One')).getByRole('button', { name: 'Start errand' }));
    fireEvent.click(within(card('Work One')).getByRole('button', { name: 'Mark completed' }));
    fireEvent.click(within(card('Work One')).getByRole('button', { name: /Chat/ }));
    expect(props.onAccept).toHaveBeenCalledWith(r);
    expect(props.onDecline).toHaveBeenCalledWith(r);
    expect(props.onStart).toHaveBeenCalledWith(a);
    expect(props.onComplete).toHaveBeenCalledWith(w);
    expect(props.onChat).toHaveBeenCalledWith(w);
    expect(within(card('Req One')).queryByRole('button', { name: /Chat/ })).toBeNull();
    rerender(<ProviderJobsBoard {...props} busyKey="accept-r1" />);
    const accept = within(card('Req One')).getByRole('button', { name: 'Accept' });
    expect(accept).toBeDisabled();
    expect(accept).toHaveAttribute('aria-busy', 'true');
  });

  it('shows the "owes KES 500" banner passed in by the workspace', () => {
    setup([], { notice: <div role="status">Your listing is paused and you can’t accept new errands</div> });
    expect(screen.getByRole('status')).toHaveTextContent('Your listing is paused');
  });

  it('empty To do tells the runner whether they are Available', () => {
    const { rerender, props } = setup([]);
    expect(screen.getByText(/You’re Available/)).toBeInTheDocument();
    rerender(<ProviderJobsBoard {...props} isAvailable={false} />);
    expect(screen.getByText(/set to Unavailable/)).toBeInTheDocument();
  });

  it('Finished: earnings tiles, search, filter, and month groups', () => {
    const list = [
      createTestErrand({ status: 'confirmed', completedAt: ago(60 * MIN), serviceFee: 400, description: 'Gas cylinder refill', ...cust('Alice W') }),
      createTestErrand({ status: 'cancelled', createdAt: ago(90 * MIN), serviceFee: 300, description: 'Pharmacy pickup', ...cust('Ben K') }),
      createTestErrand({ status: 'pending', urgency: 'express', createdAt: ago(40 * MIN), description: 'Missed one', ...cust('Expired Cust') }),
    ];
    setup(list, { tab: 'done' });
    const tiles = screen.getByRole('group', { name: 'Your jobs at a glance' });
    expect(within(tiles).getByText('Earned this month')).toBeInTheDocument();
    expect(within(tiles).getByText('KES 400')).toBeInTheDocument();
    expect(within(tiles).getByText('1 by customers · 1 declined or expired')).toBeInTheDocument();
    expect(document.querySelectorAll('.jc').length).toBe(3);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'gas' } });
    expect([...document.querySelectorAll('.jc-name')].map((n) => n.textContent)).toEqual(['Alice W']);
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    fireEvent.click(screen.getByRole('button', { name: /^Cancelled/ }));
    expect([...document.querySelectorAll('.jc-name')].map((n) => n.textContent)).toEqual(['Ben K']);
    expect(document.querySelector('.jc-month-head')).toHaveTextContent(/1 job · KES 0 earned/);
  });
});
