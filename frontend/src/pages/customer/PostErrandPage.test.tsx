import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { PostErrandPage } from './PostErrandPage';
import { useAppStore } from '../../store';
import { createTestUser, createTestProfile } from '../../test/factories';

describe('PostErrandPage (T-3.4)', () => {
  const customer = createTestUser({ id: 'usr_cust_post_test', role: 'customer' });
  const provider = createTestUser({
    id: 'usr_prov_1',
    name: 'Samuel Kariuki',
    role: 'provider',
  });
  const profile = createTestProfile({
    userId: provider.id,
    serviceType: 'Delivery',
    area: 'Nyeri CBD',
    price: 350,
  });

  beforeEach(() => {
    useAppStore.setState({
      users: [customer, provider],
      profiles: [profile],
      currentSession: {
        user: customer,
        token: 'token_customer_test',
      },
    });
  });

  it('renders errand form controls and character counter', () => {
    render(
      <MemoryRouter initialEntries={['/errands/new']}>
        <Routes>
          <Route path="/errands/new" element={<PostErrandPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Post an Errand')).toBeInTheDocument();
    expect(screen.getByText('Service Category')).toBeInTheDocument();
    expect(screen.getByLabelText(/Errand Area in Nyeri/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Errand Instructions & Details/i)).toBeInTheDocument();
    expect(screen.getByText(/0 \/ 500/)).toBeInTheDocument();
  });

  it('validates description length less than 10 characters', async () => {
    render(
      <MemoryRouter initialEntries={['/errands/new']}>
        <Routes>
          <Route path="/errands/new" element={<PostErrandPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const descInput = screen.getByLabelText(/Errand Instructions & Details/i);
    const submitBtn = screen.getByRole('button', { name: /Find Matching Providers/i });

    fireEvent.change(descInput, { target: { value: 'Too short' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/Description must be between 10 and 500 characters/i)).toBeInTheDocument();
    });
  });

  it('validates scheduled datetime is at least 1 hour in future', async () => {
    render(
      <MemoryRouter initialEntries={['/errands/new']}>
        <Routes>
          <Route path="/errands/new" element={<PostErrandPage />} />
        </Routes>
      </MemoryRouter>,
    );

    // Select Scheduled urgency
    fireEvent.click(screen.getByRole('button', { name: /Scheduled/i }));

    const dateInput = screen.getByLabelText(/Select Date and Time/i);
    const descInput = screen.getByLabelText(/Errand Instructions & Details/i);
    const submitBtn = screen.getByRole('button', { name: /Find Matching Providers/i });

    // Set valid description
    fireEvent.change(descInput, {
      target: { value: 'Collect parcel from postal office in Nyeri town.' },
    });

    // Set time in the past or now
    const pastTime = new Date(Date.now() - 3600000).toISOString().slice(0, 16);
    fireEvent.change(dateInput, { target: { value: pastTime } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/Scheduled time must be at least 1 hour in the future/i)).toBeInTheDocument();
    });
  });

  it('shows direct request banner when providerId is provided', () => {
    render(
      <MemoryRouter initialEntries={['/errands/new?providerId=usr_prov_1']}>
        <Routes>
          <Route path="/errands/new" element={<PostErrandPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Direct Request to Samuel K\./i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Confirm & Send Request/i })).toBeInTheDocument();
  });

  it('prefills service, area, urgency, and description from URL query parameters', () => {
    render(
      <MemoryRouter
        initialEntries={[
          '/errands/new?service=Queueing&area=Othaya&urgency=express&description=Hold%20hospital%20queue%20number%20early&retryOf=err_missing_local',
        ]}
      >
        <Routes>
          <Route path="/errands/new" element={<PostErrandPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect((screen.getByLabelText(/Errand Area in Nyeri/i) as HTMLSelectElement).value).toBe('Othaya');
    expect(
      (screen.getByLabelText(/Errand Instructions & Details/i) as HTMLTextAreaElement).value,
    ).toBe('Hold hospital queue number early');
    expect(screen.getByRole('button', { name: /Queueing/i }).className).toContain('border-brand-primary');
    expect(screen.getByRole('button', { name: /Express/i }).className).toContain('border-amber-400');
  });
});
