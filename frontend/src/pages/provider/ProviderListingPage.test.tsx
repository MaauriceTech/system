import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ProviderListingPage } from './ProviderListingPage';
import { useAppStore } from '../../store';
import { mockApi } from '../../services/mockApi';
import { createTestUser, createTestProfile } from '../../test/factories';

describe('ProviderListingPage (T-3.1)', () => {
  beforeEach(() => {
    useAppStore.getState().clearState();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders welcome banner when provider has no existing listing', () => {
    const newProviderUser = createTestUser({
      id: 'usr_new_provider',
      name: 'Fresh Rider',
      role: 'provider',
    });

    vi.spyOn(mockApi, 'getMyProfile').mockRejectedValue(new Error('No profile yet'));

    useAppStore.setState({
      currentSession: {
        user: newProviderUser,
        token: 'token_fresh',
      },
      users: [newProviderUser],
      profiles: [],
    });

    render(
      <MemoryRouter initialEntries={['/provider/listing']}>
        <Routes>
          <Route path="/provider/listing" element={<ProviderListingPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Welcome to Nyeri Errands Connect!')).toBeInTheDocument();
    expect(screen.getByText('Create Your Errand Listing')).toBeInTheDocument();
    expect(screen.getByLabelText(/Standard Service Fee/i)).toBeInTheDocument();
  });

  it('shows provider choices summary with edit icon buttons instead of direct editing when listing exists', () => {
    const provider1 = createTestUser({
      id: 'usr_prov_1',
      name: 'Wanjiku Mwangi',
      role: 'provider',
    });
    const profile1 = createTestProfile({
      userId: provider1.id,
      serviceType: 'Shopping',
      area: 'Karatina',
      price: 350,
      expressFee: 550,
      isAvailable: true,
      adminVerified: true,
      rating: 4.8,
      ratingCount: 6,
      completedCount: 7,
    });

    vi.spyOn(mockApi, 'getMyProfile').mockResolvedValue(profile1);

    useAppStore.setState({
      users: [provider1],
      profiles: [profile1],
      currentSession: {
        user: provider1,
        token: 'token_p1',
      },
    });

    render(
      <MemoryRouter initialEntries={['/provider/listing']}>
        <Routes>
          <Route path="/provider/listing" element={<ProviderListingPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('My Errand Listing')).toBeInTheDocument();
    expect(screen.getAllByText('Shopping').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Karatina').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/KES 350/i)).toBeInTheDocument();
    expect(screen.getByText(/KES 550/i)).toBeInTheDocument();
    expect(screen.getByText('Admin Verified')).toBeInTheDocument();
    expect(screen.getByText('Available to Accept Errands')).toBeInTheDocument();

    // Edit icon actions exist, while direct edit inputs are hidden until clicked
    expect(screen.getByRole('button', { name: 'Edit listing' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit service category' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit operating area' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit pricing' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit availability' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save Listing/i })).not.toBeInTheDocument();
  });

  it('opens pre-filled edit form when clicking edit icon and cancels back to showcase view', () => {
    const provider1 = createTestUser({
      id: 'usr_prov_1',
      name: 'Samuel Provider',
      role: 'provider',
    });
    const profile1 = createTestProfile({
      userId: provider1.id,
      serviceType: 'Delivery',
      area: 'Nyeri CBD',
      price: 350,
    });

    vi.spyOn(mockApi, 'getMyProfile').mockResolvedValue(profile1);

    useAppStore.setState({
      users: [provider1],
      profiles: [profile1],
      currentSession: {
        user: provider1,
        token: 'token_p1',
      },
    });

    render(
      <MemoryRouter initialEntries={['/provider/listing']}>
        <Routes>
          <Route path="/provider/listing" element={<ProviderListingPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Edit listing' }));

    expect(screen.getByText('Edit Errand Listing')).toBeInTheDocument();
    const priceInput = screen.getByLabelText(/Standard Service Fee/i);
    expect(priceInput).toHaveValue(350);

    fireEvent.change(priceInput, { target: { value: '450' } });
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));

    expect(screen.getByText('My Errand Listing')).toBeInTheDocument();
    expect(screen.getByText(/KES 350/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save Listing/i })).not.toBeInTheDocument();
  });

  it('validates price outside KES 50 to KES 5,000 bounds in edit mode', async () => {
    const provider1 = createTestUser({ role: 'provider' });
    const profile1 = createTestProfile({ userId: provider1.id, price: 350 });

    vi.spyOn(mockApi, 'getMyProfile').mockResolvedValue(profile1);

    useAppStore.setState({
      users: [provider1],
      profiles: [profile1],
      currentSession: { user: provider1, token: 'token_p1' },
    });

    render(
      <MemoryRouter initialEntries={['/provider/listing']}>
        <Routes>
          <Route path="/provider/listing" element={<ProviderListingPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Edit pricing' }));

    const priceInput = screen.getByLabelText(/Standard Service Fee/i);
    const submitBtn = screen.getByRole('button', { name: /Save Listing/i });

    fireEvent.change(priceInput, { target: { value: '20' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/Price must be between KES 50 and KES 5,?00/i)).toBeInTheDocument();
    });
  });

  it('saves updated choices and displays them back in showcase view', async () => {
    const provider1 = createTestUser({
      id: 'usr_prov_save',
      name: 'Wanjiku Mwangi',
      role: 'provider',
    });
    const initialProfile = createTestProfile({
      userId: provider1.id,
      serviceType: 'Delivery',
      area: 'Nyeri CBD',
      price: 250,
      expressFee: 400,
    });
    const updatedProfile = {
      ...initialProfile,
      serviceType: 'Shopping' as const,
      area: 'Karatina' as const,
      price: 420,
      expressFee: 600,
    };

    vi.spyOn(mockApi, 'getMyProfile').mockResolvedValue(initialProfile);
    const saveSpy = vi.spyOn(mockApi, 'saveListing').mockResolvedValue(updatedProfile);

    useAppStore.setState({
      users: [provider1],
      profiles: [initialProfile],
      currentSession: { user: provider1, token: 'token_p1' },
    });

    render(
      <MemoryRouter initialEntries={['/provider/listing']}>
        <Routes>
          <Route path="/provider/listing" element={<ProviderListingPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Edit listing' }));

    fireEvent.click(screen.getByRole('button', { name: /Shopping/i }));
    fireEvent.change(screen.getByLabelText(/Operating Area in Nyeri/i), {
      target: { value: 'Karatina' },
    });
    fireEvent.change(screen.getByLabelText(/Standard Service Fee/i), {
      target: { value: '420' },
    });
    fireEvent.change(screen.getByLabelText(/Express Errand Fee/i), {
      target: { value: '600' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Listing/i }));

    await waitFor(() => {
      expect(
        screen.getByText('Your listing details have been saved successfully.'),
      ).toBeInTheDocument();
    });

    expect(saveSpy).toHaveBeenCalledWith({
      serviceType: 'Shopping',
      area: 'Karatina',
      price: 420,
      expressFee: 600,
      isAvailable: true,
    });

    expect(screen.getByText('My Errand Listing')).toBeInTheDocument();
    expect(screen.getByText(/KES 420/i)).toBeInTheDocument();
    expect(screen.getByText(/KES 600/i)).toBeInTheDocument();
    expect(screen.getAllByText('Karatina').length).toBeGreaterThanOrEqual(1);
  });
});
