import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router';
import { RegisterPage } from './RegisterPage';
import { useAppStore } from '../store';
import { mockApi, setMockDelay } from '../services/mockApi';

describe('RegisterPage (T-2.3)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    setMockDelay(false);
    useAppStore.getState().clearState();
    useAppStore.getState().setSession(null);
  });

  const renderComponent = () => {
    return render(
      <BrowserRouter>
        <RegisterPage />
      </BrowserRouter>,
    );
  };

  it('renders role toggle and shows dual role notice', () => {
    renderComponent();
    expect(screen.getByRole('button', { name: /Customer/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Provider/i })).toBeInTheDocument();
    expect(
      screen.getByText(/Note: Accounts are single-role/i),
    ).toBeInTheDocument();
  });

  it('makes phone required with no hint when toggling to Provider', () => {
    renderComponent();
    expect(screen.getByText(/Shown to your runner only while/i)).toBeInTheDocument();
    const providerToggle = screen.getByRole('button', { name: /Provider/i });
    fireEvent.click(providerToggle);

    expect(screen.getByText('Phone number').parentElement).toHaveTextContent('*');
    expect(screen.queryByText(/Shown to your runner only while/i)).not.toBeInTheDocument();
  });

  it('shows inline validation error when passwords do not match', async () => {
    renderComponent();

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Dedan Kimathi' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'dedan@example.com' } });
    fireEvent.change(screen.getByLabelText(/^Password/i), { target: { value: 'Password123' } });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), { target: { value: 'PasswordDifferent' } });

    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));

    await waitFor(() => {
      expect(screen.getByText('Passwords do not match.')).toBeInTheDocument();
    });
  });

  it('creates new account and logs in on valid submission', async () => {
    renderComponent();

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Mumbi Wambui' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'mumbi@example.com' } });
    fireEvent.change(screen.getByLabelText(/^Phone number/i), { target: { value: '0712345678' } });
    fireEvent.change(screen.getByLabelText(/^Password/i), { target: { value: 'SecretPass@123' } });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), { target: { value: 'SecretPass@123' } });

    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));

    await waitFor(() => {
      expect(useAppStore.getState().currentSession?.user.email).toBe('mumbi@example.com');
    });
  });

  it('shows Supabase email activation screen and supports resending link when confirmationRequired is true', async () => {
    vi.spyOn(mockApi, 'register').mockResolvedValueOnce({
      user: {
        id: 'usr_unverified_1',
        name: 'Kariuki Njuguna',
        email: 'kariuki@example.com',
        phone: '+254712345678',
        role: 'customer',
        status: 'active',
        createdAt: new Date().toISOString(),
      },
      token: '',
      confirmationRequired: true,
      message: 'We sent an activation link to kariuki@example.com.',
    });
    const resendSpy = vi.spyOn(mockApi, 'resendConfirmation').mockResolvedValueOnce({
      sent: true,
      message: 'Activation link sent to kariuki@example.com.',
    });

    renderComponent();

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Kariuki Njuguna' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'kariuki@example.com' } });
    fireEvent.change(screen.getByLabelText(/^Phone number/i), {
      target: { value: '0712345678' },
    });
    fireEvent.change(screen.getByLabelText(/^Password/i), { target: { value: 'SecretPass@123' } });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), { target: { value: 'SecretPass@123' } });

    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Check your email to activate your account/i),
      ).toBeInTheDocument();
    });

    expect(useAppStore.getState().currentSession).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Resend activation email/i }));
    await waitFor(() => {
      expect(resendSpy).toHaveBeenCalledWith('kariuki@example.com');
      expect(screen.getByText(/Activation link sent to kariuki@example.com/i)).toBeInTheDocument();
    });
  });
});

