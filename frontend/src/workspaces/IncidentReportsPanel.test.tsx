import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { IncidentReportsPanel } from './IncidentReportsPanel';
import { reportTitle, spanText } from './incidentReports';
import { createTestReport } from '../test/factories';
import type { Report } from '../types';

const HOUR = 3_600_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

const fromCustomer = (over: Partial<Report> = {}): Report =>
  createTestReport({
    againstRole: 'provider',
    errand: { id: 'e1', serviceType: 'Delivery', area: 'Nyeri CBD' },
    provider: { userId: 'p1', name: 'Peter Maina', rating: 4.6, expressEligible: true },
    customer: { id: 'c1', name: 'Wanjiru Kamau' },
    ...over,
  });

const fromRunner = (over: Partial<Report> = {}): Report =>
  createTestReport({
    againstRole: 'customer',
    category: 'refused_to_pay',
    errand: { id: 'e2', serviceType: 'Shopping', area: 'Ruringu' },
    provider: { userId: 'p1', name: 'Faith Wambui', rating: 4.8, expressEligible: true },
    customer: { id: 'c1', name: 'Wanjiru Kamau' },
    ...over,
  });

const row = (title: RegExp) => screen.getByRole('button', { name: title });

describe('IncidentReportsPanel', () => {
  it('customer: one row per report with plain status words, and a filter', () => {
    render(
      <IncidentReportsPanel
        role="customer"
        onNavigate={() => {}}
        reports={[
          fromCustomer({ id: 'a', reason: 'He shouted at me at the gate. Then left.', createdAt: ago(2 * HOUR) }),
          fromCustomer({ id: 'b', reason: 'Never showed up at all.', status: 'upheld', reviewedAt: ago(HOUR), createdAt: ago(80 * HOUR) }),
          fromCustomer({ id: 'c', reason: 'Bought the wrong items.', status: 'dismissed', reviewedAt: ago(HOUR), createdAt: ago(90 * HOUR) }),
        ]}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Your incident reports' })).toBeInTheDocument();
    expect(within(row(/He shouted at me at the gate\./)).getByText('Being reviewed')).toBeInTheDocument();
    expect(within(row(/Never showed up/)).getByText('Action taken')).toBeInTheDocument();
    expect(within(row(/wrong items/)).getByText('No action')).toBeInTheDocument();
    expect(within(row(/He shouted/)).getByText(/Peter Maina · Delivery · Nyeri CBD/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Waiting/ }));
    expect(screen.queryByText('Never showed up at all.')).toBeNull();
    expect(row(/He shouted/)).toBeInTheDocument();
  });

  it('customer: opening a report shows what was sent, the 3 steps and what happens next', () => {
    const nav = vi.fn();
    render(<IncidentReportsPanel role="customer" onNavigate={nav} reports={[fromCustomer({ id: 'a', errandId: 'e1', reason: 'He threw the parcel on the ground.' })]} />);
    const btn = row(/He threw the parcel/);
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(btn);
    expect(btn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('“He threw the parcel on the ground.”')).toBeInTheDocument();
    expect(screen.getByText('1. Sent')).toBeInTheDocument();
    expect(screen.getByText(/^by /)).toBeInTheDocument();
    expect(screen.getByText(/we'll tell you here and in your bell/)).toBeInTheDocument();
    // No promise of anonymity on the customer side.
    expect(screen.queryByText(/isn't told who reported/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open errand' }));
    expect(nav).toHaveBeenCalledWith('/errands/e1');
  });

  it('runner: titled by category, about the customer, anonymous, and opens the job page', () => {
    const nav = vi.fn();
    render(<IncidentReportsPanel role="provider" onNavigate={nav} reports={[fromRunner({ id: 'r', errandId: 'e2', reason: 'Would not pay the fee.' })]} />);
    expect(screen.getByRole('heading', { name: 'Reports you filed' })).toBeInTheDocument();
    fireEvent.click(row(/Refused to pay/));
    expect(screen.getByText(/Wanjiru isn't told who reported them\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open errand' }));
    expect(nav).toHaveBeenCalledWith('/provider/jobs/e2');
  });

  it('decided reports explain the outcome but never the penalty', () => {
    render(
      <IncidentReportsPanel
        role="provider"
        onNavigate={() => {}}
        reports={[fromRunner({ id: 'u', status: 'upheld', reviewedAt: ago(HOUR), severity: 'severe' })]}
      />,
    );
    fireEvent.click(row(/Refused to pay/));
    expect(screen.getByText(/What was done stays private/)).toBeInTheDocument();
    expect(screen.queryByText(/suspend|strike|severe/i)).toBeNull();
  });

  it('a report past its 48 hours says it is running late', () => {
    render(<IncidentReportsPanel role="customer" onNavigate={() => {}} reports={[fromCustomer({ id: 'l', reason: 'Late one here.', createdAt: ago(50 * HOUR) })]} />);
    fireEvent.click(row(/Late one here/));
    expect(screen.getByText(/Running late\. Still with the team/)).toBeInTheDocument();
  });

  it('empty states tell each person how to report', () => {
    const { unmount } = render(<IncidentReportsPanel role="customer" onNavigate={() => {}} reports={[]} />);
    expect(screen.getByText(/open it and tap Report issue/)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Filter reports' })).toBeNull();
    unmount();
    render(<IncidentReportsPanel role="provider" onNavigate={() => {}} reports={[]} />);
    expect(screen.getByText(/report a customer from the job page/)).toBeInTheDocument();
  });

  it('from the bell: opens the newest decided report', () => {
    Element.prototype.scrollIntoView = vi.fn();
    render(
      <IncidentReportsPanel
        role="customer"
        focus
        onNavigate={() => {}}
        reports={[
          fromCustomer({ id: 'old', reason: 'Older decided one.', status: 'dismissed', reviewedAt: ago(30 * HOUR) }),
          fromCustomer({ id: 'new', reason: 'Newer decided one.', status: 'upheld', reviewedAt: ago(HOUR) }),
        ]}
      />,
    );
    expect(row(/Newer decided one/)).toHaveAttribute('aria-expanded', 'true');
    expect(row(/Older decided one/)).toHaveAttribute('aria-expanded', 'false');
  });

  it('helpers: titles and time spans', () => {
    expect(reportTitle(fromRunner({ category: 'no_show' }))).toBe('No-show');
    expect(reportTitle(fromCustomer({ reason: 'x'.repeat(90) }))).toHaveLength(62);
    expect(spanText(3 * HOUR)).toBe('3 h');
    expect(spanText(26 * HOUR)).toBe('1 d 2 h');
    expect(spanText(25 * 60_000)).toBe('25 min');
  });
});
