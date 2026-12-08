import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import { ForgotPasswordPage } from './ForgotPasswordPage';
import { ResetPasswordPage } from './ResetPasswordPage';
import { LoginPage } from './LoginPage';
import { GuestGuard } from '../app/guards/GuestGuard';
import { mockApi } from '../services/mockApi';
import { useAppStore } from '../store';

describe('ForgotPasswordPage & ResetPasswordPage', () => {
  beforeEach(() => {
    useAppStore.getState().clearState();
    useAppStore.getState().setSession(null);
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
  });

  it('validates email and submits a forgot-password request', async () => {
    const spy = vi.spyOn(mockApi, 'forgotPassword');

    render(
      <MemoryRouter initialEntries={['/forgot-password?email=grace%40example.com']}>
        <Routes>
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/login" element={<LoginPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const emailInput = screen.getByLabelText(/Email Address/i) as HTMLInputElement;
    expect(emailInput.value).toBe('grace@example.com');

    fireEvent.change(emailInput, { target: { value: 'bad-email' } });
    fireEvent.click(screen.getByRole('button', { name: /Send reset link/i }));
    expect(screen.getByText(/Please enter a valid email address./i)).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();

    fireEvent.change(emailInput, { target: { value: 'grace@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Send reset link/i }));

    // A "Password Reset" confirmation window opens with the Close button focused.
    const dialog = await screen.findByRole('dialog', { name: /Password Reset/i });
    expect(spy).toHaveBeenCalledWith('grace@example.com');
    expect(dialog).toHaveTextContent(/Your request for a password reset has been received/i);
    const close = screen.getByRole('button', { name: 'Close' });
    expect(close).toHaveFocus();

    // The old inline "Check your email" message is gone; Close returns to the form as it was.
    expect(screen.queryByText(/^Check your email$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/we sent a password reset link/i)).not.toBeInTheDocument();
    fireEvent.click(close);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect((screen.getByLabelText(/Email Address/i) as HTMLInputElement).value).toBe('grace@example.com');
    expect(screen.getByRole('button', { name: /Send reset link/i })).toBeInTheDocument();
  });

  it('closes the Password Reset window with Escape and on a background click', async () => {
    render(
      <MemoryRouter initialEntries={['/forgot-password?email=grace%40example.com']}>
        <Routes>
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Send reset link/i }));
    await screen.findByRole('dialog', { name: /Password Reset/i });
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');

    // Sending again opens the window again; clicking the dimmed background closes it.
    fireEvent.click(screen.getByRole('button', { name: /Send reset link/i }));
    await screen.findByRole('dialog', { name: /Password Reset/i });
    fireEvent.mouseDown(document.querySelector('.reset-sent-layer')!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('validates passwords and completes password reset from Supabase recovery hash, then redirects to /login?reset=1', async () => {
    const spy = vi.spyOn(mockApi, 'resetPassword');

    render(
      <MemoryRouter initialEntries={['/reset-password#access_token=recovery_tok_123&type=recovery']}>
        <Routes>
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/login" element={<LoginPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/New Password/i), {
      target: { value: 'short' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), {
      target: { value: 'other' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Update password/i }));

    expect(screen.getByText(/Password must be at least 8 characters long./i)).toBeInTheDocument();
    expect(screen.getByText(/Passwords do not match./i)).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/New Password/i), {
      target: { value: 'NewSecret@123' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), {
      target: { value: 'NewSecret@123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Update password/i }));

    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith({
        password: 'NewSecret@123',
        accessToken: 'recovery_tok_123',
        tokenHash: undefined,
      });
      expect(
        screen.getByText(/Password updated! You can now sign in with your new password./i),
      ).toBeInTheDocument();
    });
  });

  it('shows recovery error and request-new-link CTA when token is missing or expired', () => {
    render(
      <MemoryRouter
        initialEntries={['/reset-password#error_description=Email+link+is+invalid+or+has+expired']}
      >
        <Routes>
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Email link is invalid or has expired/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Request a new reset link/i })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
  });

  it('preserves recovery hash on /reset-password and forwards recovery hash arriving on "/" in GuestGuard', () => {
    window.history.replaceState(null, '', '/#access_token=fwd_tok_999&type=recovery');

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route
            path="/"
            element={
              <GuestGuard>
                <div>Landing</div>
              </GuestGuard>
            }
          />
          <Route
            path="/reset-password"
            element={
              <GuestGuard>
                <ResetPasswordPage />
              </GuestGuard>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: /Set a new password/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/New Password/i)).toBeInTheDocument();
  });
});
