import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createTestErrand } from '../test/factories';
import { ProviderOverview, type ProviderOverviewProps } from './ProviderOverview';

const DAY = 86_400_000;
const rated = (i: number, comment: string | null, daysAgo: number) =>
  createTestErrand({
    id: `r${i}`,
    providerId: 'u_p0',
    customerId: `u_c${i}`,
    status: 'confirmed',
    description: `Errand number ${i}`,
    createdAt: new Date(Date.now() - (daysAgo + 1) * DAY).toISOString(),
    completedAt: new Date(Date.now() - daysAgo * DAY).toISOString(),
    rating: { score: 4, comment },
  });

function props(errands = [rated(1, 'Older review', 5), rated(2, 'Newest review', 1), rated(3, null, 0)]): ProviderOverviewProps {
  const noop = () => {};
  return {
    userName: 'Faith Wambui',
    rating: 4.6,
    ratingCount: 14,
    completedCount: 20,
    errands,
    requests: [],
    requestLeftMs: () => 0,
    isUpcoming: () => false,
    owedKes: 0,
    commLevel: 'ok',
    blockLimitKes: 500,
    busyKey: null,
    customerName: (e) => `Customer ${e.id}`,
    customerAvatar: () => null,
    earnings: null,
    onNavigate: vi.fn(),
    onAccept: noop,
    onDecline: noop,
    onStart: noop,
    onComplete: noop,
    onPay: noop,
    isAvailable: true,
    onGoOnline: noop,
    expressEligible: true,
    acceptsExpress: true,
    verificationRequested: false,
    onRequestExpress: noop,
    onToggleExpress: noop,
  };
}

describe('ProviderOverview "All reviews" panel', () => {
  it('opens a panel with every written review, newest first, and closes with Escape', () => {
    // All-time counts from the stats API win over the few rated errands loaded on the page.
    const p = { ...props(), ratingDistribution: [{ score: 5, count: 7 }, { score: 4, count: 7 }] };
    render(<ProviderOverview {...p} />);
    const trigger = screen.getByRole('button', { name: /All reviews/ });
    trigger.focus(); // a real click focuses the button
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'What customers say' });
    expect(within(dialog).getByText('14')).toBeInTheDocument(); // Ratings tile
    expect(within(dialog).getByText('4.6')).toBeInTheDocument(); // Average tile
    expect(within(dialog).getByText('50%')).toBeInTheDocument(); // 5-star share: 7 of 14
    const texts = within(dialog)
      .getAllByText(/review”$/)
      .map((n) => n.textContent);
    expect(texts).toEqual(['“Newest review”', '“Older review”']); // rating without a comment is left out
    expect(within(dialog).getByRole('button', { name: 'Close' })).toHaveFocus();
    expect(p.onNavigate).not.toHaveBeenCalled(); // no page change

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('shows 10 at a time with "Show more"', () => {
    const many = Array.from({ length: 13 }, (_, i) => rated(i, `Review ${i}`, i));
    render(<ProviderOverview {...props(many)} />);
    fireEvent.click(screen.getByRole('button', { name: /All reviews/ }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.querySelectorAll('.ow-reviews-card')).toHaveLength(10);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Show more (3 left)' }));
    expect(dialog.querySelectorAll('.ow-reviews-card')).toHaveLength(13);
    expect(within(dialog).queryByRole('button', { name: /Show more/ })).toBeNull();
  });
});
