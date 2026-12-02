import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Avatar } from './Avatar';
import { StatusChip } from './StatusChip';
import { RatingStars } from './RatingStars';
import { FormField } from './FormField';
import { StatCard } from './StatCard';
import { ErrandStatusBar } from './ErrandStatusBar';
import { EmptyState } from './EmptyState';
import { ConfirmDialog } from './ConfirmDialog';
import { Accordion } from './Accordion';

describe('Base Components (T-1.3)', () => {
  it('renders Avatar with calculated initials and role="img"', () => {
    render(<Avatar name="Wangari Maathai" />);
    const avatar = screen.getByRole('img');
    expect(avatar).toHaveAttribute('aria-label', 'Wangari Maathai');
    expect(avatar).toHaveTextContent('WM');
  });

  it('renders StatusChip for each status correctly', () => {
    const { rerender } = render(<StatusChip status="pending" />);
    expect(screen.getByText('Pending Response')).toBeInTheDocument();

    rerender(<StatusChip status="completed" />);
    expect(screen.getByText('Completed - Awaiting Confirm')).toBeInTheDocument();

    rerender(<StatusChip status="confirmed" />);
    expect(screen.getByText('Confirmed & Closed')).toBeInTheDocument();
  });

  it('renders interactive RatingStars and calls onChange', () => {
    const onChange = vi.fn();
    render(<RatingStars score={4} interactive onChange={onChange} />);
    const stars = screen.getAllByRole('radio');
    expect(stars).toHaveLength(5);
    fireEvent.click(stars[4]); // Click 5th star
    expect(onChange).toHaveBeenCalledWith(5);
  });

  it('renders FormField with accessible error alerts', () => {
    render(
      <FormField id="test-field" label="Test Field" error="Field is required" required>
        <input id="test-field" type="text" />
      </FormField>,
    );
    expect(screen.getByLabelText(/Test Field/)).toBeInTheDocument();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Field is required');
  });

  it('renders StatCard with title, value, and subtitle', () => {
    render(
      <StatCard
        title="Active Errands"
        value={12}
        subtitle="3 pending acceptance"
      />,
    );
    expect(screen.getByText('Active Errands')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('3 pending acceptance')).toBeInTheDocument();
  });

  it('renders ErrandStatusBar with auto-confirmed notice when true', () => {
    render(<ErrandStatusBar status="confirmed" autoConfirmed={true} />);
    expect(
      screen.getByText(/Errand automatically confirmed after the 48-hour inspection period/),
    ).toBeInTheDocument();
  });

  it('renders EmptyState and triggers action', () => {
    const onAction = vi.fn();
    render(
      <EmptyState
        title="No items found"
        description="Try searching again."
        actionText="Post Errand"
        onAction={onAction}
      />,
    );
    expect(screen.getByText('No items found')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Post Errand'));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('renders ConfirmDialog and responds to confirm and cancel', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const { rerender } = render(
      <ConfirmDialog
        isOpen={true}
        title="Are you sure?"
        message="This action cannot be undone."
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    expect(screen.getByText('Are you sure?')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Confirm'));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('Cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);

    rerender(
      <ConfirmDialog
        isOpen={false}
        title="Are you sure?"
        message="This action cannot be undone."
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    expect(screen.queryByText('Are you sure?')).not.toBeInTheDocument();
  });

  it('renders Accordion and expands item on click', () => {
    const items = [
      { id: 'q1', question: 'How much does it cost?', answer: 'From KES 150.' },
    ];
    render(<Accordion items={items} />);
    const button = screen.getByRole('button', { name: /How much does it cost?/i });
    expect(screen.queryByText('From KES 150.')).not.toBeInTheDocument();

    fireEvent.click(button);
    expect(screen.getByText('From KES 150.')).toBeInTheDocument();
  });
});

