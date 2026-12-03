import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter, MemoryRouter, Route, Routes } from 'react-router';
import { LoginPage } from './LoginPage';
import { useAppStore } from '../store';
import { mockApi } from '../services/mockApi';
import { createTestUser } from '../test/factories';

describe('LoginPage (T-2.4)', () => {
  beforeEach(() => {
    useAppStore.getState().clearState();
    vi.restoreAllMocks();
  });

  const renderComponent = () => {
    return render(
      <BrowserRouter>
        <LoginPage />
      </BrowserRouter>,
    );
  };

  it('renders login form without demo buttons or demo hints', () => {
    renderComponent();
    expect(screen.getByLabelText(/Email Address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Password/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign In/i })).toBeInTheDocument();
    expect(screen.queryByText(/Quick Demo Logins/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/All demo accounts use password/i)).not.toBeInTheDocument();
  });

  it('shows validation error when email is empty', async () => {
    renderComponent();
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: 'Secret@123' },
    });
    const form = screen.getByRole('button', { name: /Sign In/i }).closest('form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(screen.getByText('Please enter your email address.')).toBeInTheDocument();
    });
  });

  it('authenticates successfully and sets session', async () => {
    const testUser = createTestUser({ email: 'john.doe@example.com', role: 'customer' });
    vi.spyOn(mockApi, 'login').mockResolvedValueOnce({
      user: testUser,
      token: 'jwt_mock_token_123',
    });

    renderComponent();
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'john.doe@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: 'Secret@123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(mockApi.login).toHaveBeenCalledWith('john.doe@example.com', 'Secret@123');
    });
  });

  it('shows error banner on invalid credentials', async () => {
    vi.spyOn(mockApi, 'login').mockRejectedValueOnce({
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid email or password.',
    });

    renderComponent();
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'nonexistent@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: 'WrongPass@123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(screen.getByText('Invalid email or password.')).toBeInTheDocument();
    });
  });

  it('rejects suspended accounts with error message', async () => {
    vi.spyOn(mockApi, 'login').mockRejectedValueOnce({
      code: 'ACCOUNT_SUSPENDED',
      message: 'Your account has been suspended. Please contact county administration.',
    });

    renderComponent();
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'suspended@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: 'AnyPass@123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(
        screen.getByText('Your account has been suspended. Please contact county administration.'),
      ).toBeInTheDocument();
    });
  });

  it('displays email verified banner when ?verified=1 is present and allows resending activation link on unverified login', async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/login?verified=1']}>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(
      screen.getByText(/Email verified! Your account is now active/i),
    ).toBeInTheDocument();
    unmount();

    vi.spyOn(mockApi, 'login').mockRejectedValueOnce({
      code: 'FORBIDDEN',
      message: 'Please activate your account using the verification link sent to your email before signing in.',
    });
    const resendSpy = vi.spyOn(mockApi, 'resendConfirmation').mockResolvedValueOnce({
      sent: true,
      message: 'Activation link sent to pending@example.com.',
    });

    renderComponent();
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'pending@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: 'Secret@123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Resend activation link/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Resend activation link/i }));
    await waitFor(() => {
      expect(resendSpy).toHaveBeenCalledWith('pending@example.com');
    });
  });

  it('links to forgot-password carrying entered email and shows ?reset=1 confirmation banner', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/login?reset=1']}>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(
      screen.getByText(/Password updated! You can now sign in with your new password./i),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'grace@example.com' },
    });
    const forgotLink = screen.getByRole('link', { name: /Forgot password\?/i });
    expect(forgotLink).toHaveAttribute('href', '/forgot-password?email=grace%40example.com');
    unmount();
  });
  describe('post-login ?next= redirect', () => {
    const loginAs = async (next: string) => {
      vi.spyOn(mockApi, 'login').mockResolvedValueOnce({
        user: createTestUser({ email: 'next.user@example.com', role: 'customer' }),
        token: 'jwt_next',
      });
      render(
        <MemoryRouter initialEntries={[`/login?next=${encodeURIComponent(next)}`]}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/home" element={<p>HOME PAGE</p>} />
            <Route path="/messages/:id" element={<p>MESSAGES PAGE</p>} />
          </Routes>
        </MemoryRouter>,
      );
      fireEvent.change(screen.getByLabelText(/Email Address/i), {
        target: { value: 'next.user@example.com' },
      });
      fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: 'Secret@123' } });
      fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));
    };

    it('returns the user to the in-app page they were trying to open', async () => {
      await loginAs('/messages/err_1');
      await waitFor(() => expect(screen.getByText('MESSAGES PAGE')).toBeInTheDocument());
    });

    it('ignores ?next= values that point to another site and goes to the dashboard', async () => {
      await loginAs('/\\evil.example.com'); // browsers read "/\" as "//" (another site)
      await waitFor(() => expect(screen.getByText('HOME PAGE')).toBeInTheDocument());
    });
  });
});
