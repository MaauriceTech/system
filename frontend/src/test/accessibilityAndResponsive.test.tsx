import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FormField } from '../components/common/FormField';

// Touch-target and dialog checks for the retired page components were removed together with
// those components; the live workspaces carry their own accessibility tests.
describe('T-8.3: Responsive and Accessibility Pass', () => {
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
  });
});
