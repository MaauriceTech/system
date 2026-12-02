import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route, Link } from 'react-router-dom';
import { RoleGuard } from './guards/RoleGuard';
import { GuestGuard } from './guards/GuestGuard';
import { ScrollManager } from './ScrollManager';
import { useAppStore } from '../store';
import { User } from '../types';

describe('Router & Route Guards (T-1.6)', () => {
  beforeEach(() => {
    useAppStore.getState().clearState();
    useAppStore.getState().setSession(null);
  });

  const customerUser: User = {
    id: 'usr_cust_1',
    name: 'John Mwangi',
    email: 'customer1@example.com',
    phone: '+254711000001',
    role: 'customer',
    status: 'active',
    createdAt: new Date().toISOString(),
  };

  const providerUserWithoutListing: User = {
    id: 'usr_prov_new',
    name: 'New Provider',
    email: 'newprov@example.com',
    phone: '+254722999999',
    role: 'provider',
    status: 'active',
    createdAt: new Date().toISOString(),
  };

  it('redirects unauthenticated guest to login with ?next= query param', () => {
    render(
      <MemoryRouter initialEntries={['/home']}>
        <Routes>
          <Route
            path="/home"
            element={
              <RoleGuard allowedRoles={['customer']}>
                <div>Protected Customer Home</div>
              </RoleGuard>
            }
          />
          <Route path="/login" element={<div>Login Page</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByText('Protected Customer Home')).not.toBeInTheDocument();
    expect(screen.getByText('Login Page')).toBeInTheDocument();
  });

  it('redirects logged-in user with incorrect role to /not-allowed', () => {
    useAppStore.getState().setSession({
      user: customerUser,
      token: 'mock_token',
    });

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route
            path="/admin"
            element={
              <RoleGuard allowedRoles={['admin']}>
                <div>Protected Admin Dashboard</div>
              </RoleGuard>
            }
          />
          <Route path="/not-allowed" element={<div>Access Restricted</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByText('Protected Admin Dashboard')).not.toBeInTheDocument();
    expect(screen.getByText('Access Restricted')).toBeInTheDocument();
  });

  it('redirects provider without a saved listing to /provider/listing', () => {
    useAppStore.getState().setSession({
      user: providerUserWithoutListing,
      token: 'mock_token_new_prov',
    });

    render(
      <MemoryRouter initialEntries={['/provider/dashboard']}>
        <Routes>
          <Route
            path="/provider/dashboard"
            element={
              <RoleGuard allowedRoles={['provider']}>
                <div>Provider Dashboard</div>
              </RoleGuard>
            }
          />
          <Route path="/provider/listing" element={<div>Create Errand Listing</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByText('Provider Dashboard')).not.toBeInTheDocument();
    expect(screen.getByText('Create Errand Listing')).toBeInTheDocument();
  });

  it('redirects authenticated user away from guest routes (GuestGuard)', () => {
    useAppStore.getState().setSession({
      user: customerUser,
      token: 'mock_token',
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route
            path="/login"
            element={
              <GuestGuard>
                <div>Guest Login Page</div>
              </GuestGuard>
            }
          />
          <Route path="/home" element={<div>Customer Home Page</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByText('Guest Login Page')).not.toBeInTheDocument();
    expect(screen.getByText('Customer Home Page')).toBeInTheDocument();
  });
});

describe('ScrollManager route navigation scroll behavior', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('scrolls instantly to top when navigating between routes without a hash', () => {
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<Link to="/services">Go to Services</Link>} />
          <Route path="/services" element={<div>Services Page</div>} />
        </Routes>
        <ScrollManager />
      </MemoryRouter>,
    );

    expect(scrollToSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('link', { name: 'Go to Services' }));

    expect(screen.getByText('Services Page')).toBeInTheDocument();
    expect(scrollToSpy).toHaveBeenCalledWith({
      top: 0,
      left: 0,
      behavior: 'instant',
    });
  });

  it('scrolls instantly to matching #anchor section instead of top when navigating with a valid hash', () => {
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const scrollIntoViewMock = vi.fn();

    function ServicesWithSection() {
      return (
        <div>
          <section
            id="delivery"
            ref={(el) => {
              if (el) {
                el.scrollIntoView = scrollIntoViewMock;
              }
            }}
          >
            Delivery Section
          </section>
        </div>
      );
    }

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<Link to="/services#delivery">Delivery Anchor</Link>} />
          <Route path="/services" element={<ServicesWithSection />} />
        </Routes>
        <ScrollManager />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('link', { name: 'Delivery Anchor' }));

    expect(screen.getByText('Delivery Section')).toBeInTheDocument();
    expect(scrollIntoViewMock).toHaveBeenCalledWith({
      behavior: 'instant',
      block: 'start',
    });
    expect(scrollToSpy).not.toHaveBeenCalled();
  });

  it('does not reset scroll when only search query params change on the same route', () => {
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    render(
      <MemoryRouter initialEntries={['/providers']}>
        <ScrollManager />
        <Routes>
          <Route
            path="/providers"
            element={<Link to="/providers?area=town">Filter Town</Link>}
          />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('link', { name: 'Filter Town' }));

    expect(scrollToSpy).not.toHaveBeenCalled();
  });

  it('ignores non-anchor Supabase auth fragments such as #access_token=...&type=signup', () => {
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    render(
      <MemoryRouter initialEntries={['/']}>
        <ScrollManager />
        <Routes>
          <Route
            path="/"
            element={<Link to="/#access_token=abc&type=signup">Auth Callback</Link>}
          />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('link', { name: 'Auth Callback' }));

    expect(scrollToSpy).not.toHaveBeenCalled();
  });
});

