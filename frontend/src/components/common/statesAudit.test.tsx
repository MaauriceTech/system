import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EmptyState } from './EmptyState';
import { Skeleton } from './Skeleton';
import { HelpCircle } from 'lucide-react';

describe('T-8.2: Empty, Loading, and Error States Audit', () => {
  describe('EmptyState Component', () => {
    it('renders title, description, and default icon properly', () => {
      render(
        <EmptyState
          title="No Errands Found"
          description="You do not have any pending or completed errands."
        />,
      );

      expect(screen.getByText('No Errands Found')).toBeInTheDocument();
      expect(
        screen.getByText('You do not have any pending or completed errands.'),
      ).toBeInTheDocument();
    });

    it('renders custom icon and triggers action callback when button is clicked', () => {
      const handleAction = vi.fn();
      render(
        <EmptyState
          icon={<HelpCircle data-testid="custom-icon" />}
          title="No Matching Providers"
          description="Try broadening your filters or searching in a neighboring area."
          actionText="Clear Filters"
          onAction={handleAction}
        />,
      );

      expect(screen.getByTestId('custom-icon')).toBeInTheDocument();
      const button = screen.getByRole('button', { name: 'Clear Filters' });
      expect(button).toBeInTheDocument();

      fireEvent.click(button);
      expect(handleAction).toHaveBeenCalledTimes(1);
    });

    it('does not render action button if actionText or onAction is omitted', () => {
      render(
        <EmptyState
          title="Queue Empty"
          description="Everything is up to date."
        />,
      );

      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });
  });

  describe('Skeleton Component', () => {
    it('renders text variant with accessible aria-hidden attribute', () => {
      const { container } = render(<Skeleton variant="text" className="w-32" />);
      const skeletonEl = container.firstChild as HTMLElement;
      expect(skeletonEl).toHaveAttribute('aria-hidden', 'true');
      expect(skeletonEl).toHaveClass('animate-pulse');
      expect(skeletonEl).toHaveClass('h-4');
    });

    it('renders circular variant for avatar loaders', () => {
      const { container } = render(
        <Skeleton variant="circular" className="w-12 h-12" />,
      );
      const skeletonEl = container.firstChild as HTMLElement;
      expect(skeletonEl).toHaveClass('rounded-full');
      expect(skeletonEl).toHaveClass('w-12');
      expect(skeletonEl).toHaveClass('h-12');
    });

    it('renders rectangular variant for cards and chart placeholders', () => {
      const { container } = render(
        <Skeleton variant="rectangular" className="h-48 w-full rounded-2xl" />,
      );
      const skeletonEl = container.firstChild as HTMLElement;
      expect(skeletonEl).toHaveClass('rounded-2xl');
      expect(skeletonEl).toHaveClass('h-48');
    });
  });
});
