import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { ProviderCardItem } from '../types';
import { ProvidersDirectory } from './ProvidersDirectory';

const SERVICES = ['Shopping', 'Delivery', 'Document collection', 'Queueing'] as const;
const AREAS = ['Nyeri CBD', 'Karatina'] as const;

const makeProvider = (i: number, overrides: Partial<ProviderCardItem> = {}): ProviderCardItem => ({
  userId: `p${i}`,
  name: `Runner ${i}`,
  phone: '',
  serviceType: SERVICES[i % 4],
  area: AREAS[i % 2],
  price: 150 + i * 10,
  expressFee: 100,
  applicableFee: 150,
  isAvailable: i % 3 !== 2,
  expressEligible: i % 2 === 0,
  acceptsExpress: true,
  rating: 4 + (i % 10) / 10,
  ratingCount: i,
  completedCount: i * 3,
  adminVerified: i !== 4,
  ...overrides,
});

const renderDirectory = (savedIds: string[] = ['p1', 'p3']) => {
  const onToggleSave = vi.fn();
  const onRequest = vi.fn();
  const providers = Array.from({ length: 9 }, (_, i) => makeProvider(i));
  render(
    <MemoryRouter>
      <ProvidersDirectory
        providers={providers}
        savedIds={savedIds}
        onToggleSave={onToggleSave}
        onRequest={onRequest}
      />
    </MemoryRouter>,
  );
  return { onToggleSave, onRequest };
};

describe('ProvidersDirectory', () => {
  it('shows the summary, saved runners and every provider by default', () => {
    renderDirectory();
    expect(screen.getByRole('heading', { level: 1, name: 'Providers' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your saved runners' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^9 providers/ })).toBeInTheDocument();
    const pulse = document.querySelector('.pv-pulse') as HTMLElement;
    expect(pulse.textContent).toMatch(/of 9 online now/);
  });

  it('only shows Express for providers who are eligible and have switched it on', () => {
    const providers = [
      makeProvider(0, { name: 'Eligible On', expressEligible: true, acceptsExpress: true }),
      makeProvider(1, { name: 'Not Eligible', expressEligible: false, acceptsExpress: false }),
      makeProvider(2, { name: 'Eligible Off', expressEligible: true, acceptsExpress: false }),
    ];
    render(
      <MemoryRouter>
        <ProvidersDirectory
          providers={providers}
          savedIds={[]}
          onToggleSave={vi.fn()}
          onRequest={vi.fn()}
        />
      </MemoryRouter>,
    );
    const card = (name: string) => screen.getByText(name).closest('li') as HTMLElement;
    expect(within(card('Eligible On')).getByText(/Express/)).toBeInTheDocument();
    expect(within(card('Not Eligible')).queryByText(/Express/)).toBeNull();
    expect(within(card('Eligible Off')).queryByText(/Express/)).toBeNull();
    const items = [...document.querySelectorAll('.pv-pulse-item')].map((el) => el.textContent);
    expect(items.some((t) => /^1\s*Express-ready/.test(t ?? ''))).toBe(true);
  });

  it('filters by online status, search text and service, with a clearable empty state', () => {
    renderDirectory();
    fireEvent.click(screen.getByRole('switch', { name: 'Online only' }));
    expect(screen.getByRole('heading', { name: /^6 providers/ })).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/Search by name/), {
      target: { value: 'zzz' },
    });
    expect(screen.getByText('No providers match')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]!);
    expect(screen.getByRole('heading', { name: /^9 providers/ })).toBeInTheDocument();

    const tabs = screen.getByRole('group', { name: 'Filter by service' });
    fireEvent.click(within(tabs).getByRole('button', { name: /^Saved/ }));
    expect(screen.getByRole('heading', { name: /^2 providers/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Your saved runners' })).toBeNull();
  });

  it('switches to the list layout and wires Request and Save to the workspace', () => {
    const { onRequest, onToggleSave } = renderDirectory();
    fireEvent.click(screen.getByRole('button', { name: 'Save Runner 0' }));
    expect(onToggleSave).toHaveBeenCalledWith('p0', 'Runner 0');

    fireEvent.click(screen.getByRole('button', { name: 'List' }));
    const table = screen.getByRole('table');
    fireEvent.click(within(table).getAllByRole('button', { name: 'Request' })[0]!);
    expect(onRequest).toHaveBeenCalledTimes(1);
  });
});
