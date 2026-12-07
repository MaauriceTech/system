import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { StrikeSummary } from '../types';
import { AdminStrikeCard, StrikeNotice, StrikeRecord } from './StrikePanels';

const strike = (id: string, active = true) => ({
  id,
  providerId: 'u_p0',
  reportId: null,
  errandId: null,
  reason: `Reason ${id}`,
  createdAt: '2026-11-24T08:00:00.000Z',
  expiresAt: active ? '2027-02-22T08:00:00.000Z' : '2026-10-27T08:00:00.000Z',
  removedAt: null,
  active,
});

const two: StrikeSummary = {
  activeCount: 2,
  level: 2,
  expressOffUntil: '2026-12-24T08:00:00.000Z',
  pausedUntil: null,
  reviewPending: false,
  hidden: false,
  strikes: [strike('a'), strike('b'), strike('old', false)],
};

describe('strike panels', () => {
  it('hides the Overview notice with no strikes', () => {
    const { container } = render(
      <StrikeNotice summary={{ ...two, activeCount: 0, level: 0, expressOffUntil: null, strikes: [] }} onOpen={() => {}} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('shows Express off until a date at 2 strikes', () => {
    render(<StrikeNotice summary={two} onOpen={() => {}} />);
    expect(screen.getByText(/2 strikes · Express off/)).toBeInTheDocument();
    expect(screen.getByText(/Express is off until 24 Dec/)).toBeInTheDocument();
  });

  it('lists every strike with its expiry for the runner', () => {
    render(<StrikeRecord summary={two} />);
    expect(screen.getByText('Reason a')).toBeInTheDocument();
    expect(screen.getAllByText(/Expires 22 Feb/)).toHaveLength(2);
    expect(screen.getByText(/Expired 27 Oct/)).toBeInTheDocument();
  });

  it('states the runner status first and keeps the rules folded until opened', () => {
    const { container } = render(<StrikeRecord summary={two} />);
    expect(screen.getByText(/You have 2 strikes/)).toBeInTheDocument();
    expect(container.querySelector('.strike-badge')?.textContent).toBe('Express off');
    const howto = container.querySelector('details.strike-howto') as HTMLDetailsElement;
    expect(howto.open).toBe(false);
    expect(screen.getByText('How strikes work').tagName).toBe('SUMMARY');
    // The rung tagged "You are here" is the runner's level.
    expect(container.querySelector('.strike-ladder li.is-now .num')?.textContent).toBe('2 strikes');
    expect(container.querySelectorAll('.strike-here')).toHaveLength(1);
  });

  it('a paused runner stays on the Paused rung', () => {
    const paused: StrikeSummary = { ...two, hidden: true, reviewPending: true, pausedUntil: '2026-12-13T08:00:00.000Z' };
    const { container } = render(<StrikeRecord summary={paused} />);
    expect(container.querySelector('.strike-badge')?.textContent).toBe('Listing paused');
    expect(container.querySelector('.strike-ladder li.is-now .num')?.textContent).toBe('3 strikes');
  });

  it('3 strikes after the 7 days: runner sees "waiting for review", admin gets a Clear button', () => {
    const waiting: StrikeSummary = { ...two, activeCount: 3, level: 3, pausedUntil: null, reviewPending: true, hidden: true };
    render(<StrikeNotice summary={waiting} onOpen={() => {}} />);
    expect(screen.getByText(/Waiting for review/)).toBeInTheDocument();
    expect(screen.getByText(/comes back as soon as the Nyeri team finishes reviewing/)).toBeInTheDocument();
    const onClear = vi.fn();
    render(<AdminStrikeCard summary={waiting} busyId={null} onRemove={() => {}} onClearReview={onClear} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cleared after review' }));
    expect(onClear).toHaveBeenCalled();
  });

  it('dates use Nairobi time (01:30 Nairobi on 2 Dec is still 2 Dec)', () => {
    render(<StrikeNotice summary={{ ...two, expressOffUntil: '2026-12-01T22:30:00.000Z' }} onOpen={() => {}} />);
    expect(screen.getByText(/Express is off until 2 Dec/)).toBeInTheDocument();
  });

  it('lets an admin remove only active strikes', () => {
    const onRemove = vi.fn();
    render(<AdminStrikeCard summary={two} busyId={null} onRemove={onRemove} />);
    const buttons = screen.getAllByRole('button', { name: 'Remove' });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[0]!);
    expect(onRemove).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
  });
});
