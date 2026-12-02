import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FallbackBanner } from './FallbackBanner';
import { Errand } from '../../types';
import { clock } from '../../services/clock';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe('FallbackBanner (T-3.7)', () => {
  beforeEach(() => {
    mockNavigate.mockReset();
    clock.resetToRealTime();
  });

  const baseErrand: Errand = {
    id: 'err_test_1',
    customerId: 'usr_cust_1',
    providerId: 'usr_prov_1',
    retryOf: null,
    serviceType: 'Delivery',
    area: 'Nyeri CBD',
    urgency: 'standard',
    scheduledFor: null,
    description: 'Deliver medicines to hospital',
    status: 'pending',
    serviceFee: 300,
    commissionAmount: 30,
    completedAt: null,
    autoConfirmed: false,
    proofUrl: null,
    createdAt: clock.nowISO(),
  };

  it('does not render for active pending errand within time limit', () => {
    const { container } = render(
      <MemoryRouter>
        <FallbackBanner errand={baseErrand} />
      </MemoryRouter>,
    );

    expect(container.firstChild).toBeNull();
  });

  it('renders rejection banner when errand is rejected', () => {
    const rejectedErrand: Errand = {
      ...baseErrand,
      status: 'rejected',
    };

    render(
      <MemoryRouter>
        <FallbackBanner errand={rejectedErrand} />
      </MemoryRouter>,
    );

    expect(screen.getByText('This provider is unable to accept your errand')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /View Other Providers/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Edit Errand Details/i })).toBeInTheDocument();
  });

  it('renders unresponsive banner when pending express errand exceeds 30 minutes', () => {
    // Express errand created 40 minutes ago
    const oldExpressErrand: Errand = {
      ...baseErrand,
      urgency: 'express',
      status: 'pending',
      createdAt: new Date(Date.now() - 40 * 60 * 1000).toISOString(),
    };

    render(
      <MemoryRouter>
        <FallbackBanner errand={oldExpressErrand} />
      </MemoryRouter>,
    );

    expect(screen.getByText('This provider has not responded')).toBeInTheDocument();
    expect(screen.getByText(/30 minutes/i)).toBeInTheDocument();
  });

  it('navigates with retryOf when View Other Providers is clicked', () => {
    const rejectedErrand: Errand = {
      ...baseErrand,
      status: 'rejected',
    };

    render(
      <MemoryRouter>
        <FallbackBanner errand={rejectedErrand} />
      </MemoryRouter>,
    );

    const viewOtherBtn = screen.getByRole('button', { name: /View Other Providers/i });
    fireEvent.click(viewOtherBtn);

    expect(mockNavigate).toHaveBeenCalledWith(
      expect.stringContaining('/errands/matches?service=Delivery&area=Nyeri+CBD&urgency=standard'),
    );
    expect(mockNavigate).toHaveBeenCalledWith(
      expect.stringContaining('retryOf=err_test_1'),
    );
  });

  it('navigates with pre-filled details when Edit Errand Details is clicked', () => {
    const rejectedErrand: Errand = {
      ...baseErrand,
      status: 'rejected',
    };

    render(
      <MemoryRouter>
        <FallbackBanner errand={rejectedErrand} />
      </MemoryRouter>,
    );

    const editBtn = screen.getByRole('button', { name: /Edit Errand Details/i });
    fireEvent.click(editBtn);

    expect(mockNavigate).toHaveBeenCalledWith(
      expect.stringContaining('/errands/new?service=Delivery&area=Nyeri+CBD&urgency=standard'),
    );
    expect(mockNavigate).toHaveBeenCalledWith(
      expect.stringContaining('retryOf=err_test_1'),
    );
  });
});
