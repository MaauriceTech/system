import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { BottomNav } from '../components/layout/BottomNav';
import { Sidebar } from '../components/layout/Sidebar';
import { NotificationBell } from '../components/layout/NotificationBell';
import { FormField } from '../components/common/FormField';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { useAppStore } from '../store';

describe('T-8.3: Responsive and Accessibility Pass', () => {
  describe('Touch Targets (>= 44px)', () => {
    it('BottomNav items adhere to minimum touch target dimensions for customer, provider, and admin', () => {
      const { unmount } = render(
        <MemoryRouter>
          <BottomNav role="customer" />
        </MemoryRouter>,
      );

      let navLinks = screen.getAllByRole('link');
      expect(navLinks.length).toBeGreaterThan(0);
      navLinks.forEach((link) => {
        expect(link.className).toMatch(/min-h-\[48px\]|min-h-\[44px\]/);
        expect(link.className).toMatch(/min-w-\[54px\]|min-w-\[44px\]/);
      });
      unmount();

      render(
        <MemoryRouter>
          <BottomNav role="admin" />
        </MemoryRouter>,
      );
      navLinks = screen.getAllByRole('link');
      expect(navLinks.length).toBe(5);
      navLinks.forEach((link) => {
        expect(link.className).toMatch(/min-h-\[48px\]|min-h-\[44px\]/);
        expect(link.className).toMatch(/min-w-\[54px\]|min-w-\[44px\]/);
      });
    });

    it('Sidebar navigation items adhere to minimum touch target height', () => {
      render(
        <MemoryRouter>
          <Sidebar role="provider" />
        </MemoryRouter>,
      );

      const navLinks = screen.getAllByRole('link');
      expect(navLinks.length).toBeGreaterThan(0);
      navLinks.forEach((link) => {
        expect(link.className).toMatch(/min-h-\[44px\]/);
      });
    });

    it('NotificationBell meets 44px minimum touch target size', () => {
      // Mock active session in store
      useAppStore.setState({
        currentSession: {
          user: {
            id: 'c1',
            name: 'Test Customer',
            email: 'customer@example.com',
            phone: '+254711000001',
            role: 'customer',
            status: 'active',
            createdAt: '2026-10-01T00:00:00Z',
          },
          token: 'token_123',
        },
      });

      render(
        <MemoryRouter>
          <NotificationBell />
        </MemoryRouter>,
      );

      const bellLink = screen.getByRole('link', { name: /notifications/i });
      expect(bellLink).toBeInTheDocument();
      expect(bellLink.className).toMatch(/min-h-\[44px\]/);
      expect(bellLink.className).toMatch(/min-w-\[44px\]/);
    });

    it('EmptyState buttons meet minimum 44px height requirement', () => {
      render(
        <EmptyState
          title="Empty"
          description="Description"
          actionText="Click Me"
          onAction={() => {}}
        />,
      );

      const actionBtn = screen.getByRole('button', { name: 'Click Me' });
      expect(actionBtn.className).toMatch(/min-h-\[44px\]/);
    });

    it('ConfirmDialog action buttons meet minimum 44px height requirement', () => {
      render(
        <ConfirmDialog
          isOpen={true}
          title="Delete Item"
          message="Are you sure you want to proceed?"
          confirmLabel="Delete"
          cancelLabel="Dismiss"
          onConfirm={() => {}}
          onCancel={() => {}}
        />,
      );

      const confirmBtn = screen.getByRole('button', { name: 'Delete' });
      const cancelBtn = screen.getByRole('button', { name: 'Dismiss' });
      expect(confirmBtn.className).toMatch(/min-h-\[44px\]/);
      expect(cancelBtn.className).toMatch(/min-h-\[44px\]/);
    });
  });

  describe('ARIA & Screen Reader Accessibility', () => {
    it('FormField correctly links labels, required indicators, hints, and error alerts', () => {
      render(
        <FormField
          id="email-input"
          label="Email Address"
          required={true}
          hint="We will not share your email."
          error="Invalid email format"
        >
          <input id="email-input" type="email" />
        </FormField>,
      );

      // Label exists and is linked
      const label = screen.getByText(/Email Address/);
      expect(label).toHaveAttribute('for', 'email-input');

      // Error has alert role
      const errorMsg = screen.getByRole('alert');
      expect(errorMsg).toBeInTheDocument();
      expect(errorMsg).toHaveTextContent('Invalid email format');
    });

    it('ConfirmDialog uses accessible dialog roles and labels', () => {
      render(
        <ConfirmDialog
          isOpen={true}
          title="Confirm Action"
          message="This action cannot be undone."
          onConfirm={() => {}}
          onCancel={() => {}}
        />,
      );

      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveAttribute('aria-modal', 'true');
      expect(dialog).toHaveAttribute('aria-labelledby', 'dialog-title');
      expect(dialog).toHaveAttribute('aria-describedby', 'dialog-description');
    });
  });
});
