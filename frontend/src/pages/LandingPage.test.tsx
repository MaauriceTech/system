import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { BrowserRouter } from 'react-router';
import { LandingPage } from './LandingPage';
import { ServicesPage } from './ServicesPage';
import { HowItWorksPage } from './HowItWorksPage';
import { ProvidersInfoPage } from './ProvidersInfoPage';
import { AboutPage } from './AboutPage';

describe('Public Pages Suite & LandingPage (T-2.2)', () => {
  const renderLanding = () => {
    return render(
      <BrowserRouter>
        <LandingPage />
      </BrowserRouter>,
    );
  };

  it('renders obsidian framed split hero and customer/provider action links', () => {
    renderLanding();
    expect(
      screen.getByText('Where everyday errands across Nyeri get handled right.'),
    ).toBeInTheDocument();

    const postLink = screen.getByRole('link', { name: /Post an errand/i });
    expect(postLink).toHaveAttribute('href', '/register?role=customer');

    const providerLinks = screen.getAllByRole('link', { name: /Become a provider/i });
    expect(providerLinks.length).toBeGreaterThanOrEqual(2);
    expect(providerLinks[0]).toHaveAttribute('href', '/register?role=provider');

    expect(screen.queryByText(/Already registered\?/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Browse services/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reverse sides/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/\*Paid directly at store cost/i)).not.toBeInTheDocument();

    expect(screen.getByText('Active Nyeri zones')).toBeInTheDocument();
    expect(screen.getByText('Core errand services')).toBeInTheDocument();
    expect(screen.getByText('Express response window')).toBeInTheDocument();
    expect(screen.getByText('Confirmation window')).toBeInTheDocument();
    expect(screen.getByText('15 min')).toBeInTheDocument();
    expect(screen.getByText('48 hrs')).toBeInTheDocument();
  });

  it('renders all four core services and places Explore all services link below', () => {
    renderLanding();
    expect(screen.getByRole('heading', { name: 'Shopping' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Delivery' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Document collection' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Queueing' })).toBeInTheDocument();
  });

  it('hero service buttons match the four services and open each on the Services page', () => {
    renderLanding();
    const nav = screen.getByRole('navigation', { name: /services/i });
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual([
      'Shopping',
      'Delivery',
      'Document collection',
      'Queueing',
    ]);
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      '/services#shopping',
      '/services#delivery',
      '/services#documents',
      '/services#queueing',
    ]);
    expect(screen.getByRole('link', { name: /Explore all services & tips/i })).toHaveAttribute(
      'href',
      '/services',
    );
  });

  it('omits removed Home links and closing banner while preserving story CTA', () => {
    renderLanding();
    expect(screen.queryByText(/See the platform rules/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/View all 12 FAQs & About page/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Provider handbook & 90% payout/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Read full rules & ethics/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Full lifecycle & rules/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Simplify how Nyeri gets done\./i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Read our story & FAQ/i })).toHaveAttribute(
      'href',
      '/about',
    );
  });

  it('switches customer/provider journey tabs with matching CTA and toggles FAQ accordion', () => {
    renderLanding();
    const customerCta = screen.getByRole('link', { name: /Start your first errand/i });
    expect(customerCta).toHaveAttribute('href', '/register?role=customer');

    const provTab = screen.getByRole('tab', { name: /Provider journey/i });
    fireEvent.click(provTab);
    expect(screen.getByText('Register as runner')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Apply as a runner/i })).toHaveAttribute(
      'href',
      '/register?role=provider',
    );

    const faqBtn = screen.getByRole('button', {
      name: /How do payments and fees work on Nyeri Errands Connect\?/i,
    });
    fireEvent.click(faqBtn);
    expect(screen.getByText(/Customers pay KES 0 platform fees/i)).toBeInTheDocument();
  });

  it('renders Services, HowItWorks, ProvidersInfo, and About pages with interactive controls', () => {
    const { unmount } = render(
      <BrowserRouter>
        <ServicesPage />
      </BrowserRouter>,
    );
    expect(screen.getByText('Errands we help with')).toBeInTheDocument();
    const shoppingLink = screen.getByRole('link', { name: 'Shopping' });
    const pricingLink = screen.getByRole('link', { name: 'Pricing' });
    expect(shoppingLink).toHaveAttribute('aria-current', 'location');
    expect(pricingLink).not.toHaveAttribute('aria-current');
    fireEvent.click(pricingLink);
    expect(pricingLink).toHaveAttribute('aria-current', 'location');
    expect(shoppingLink).not.toHaveAttribute('aria-current');
    unmount();

    const { unmount: unmountHow } = render(
      <BrowserRouter>
        <HowItWorksPage />
      </BrowserRouter>,
    );
    expect(screen.getByText('Exactly what happens, step by step')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /I want to earn/i }));
    expect(screen.getByText('Keep 90% & build merit')).toBeInTheDocument();
    unmountHow();

    const { unmount: unmountProv } = render(
      <BrowserRouter>
        <ProvidersInfoPage />
      </BrowserRouter>,
    );
    expect(screen.getByText('Turn your time into steady income')).toBeInTheDocument();
    const slider = screen.getByLabelText(/Errand fee/i);
    fireEvent.change(slider, { target: { value: '500' } });
    expect(screen.getByText('KES 450')).toBeInTheDocument();
    unmountProv();

    render(
      <BrowserRouter>
        <AboutPage />
      </BrowserRouter>,
    );
    expect(screen.getByText('Everything you need to know')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Privacy & Safety/i }));
    expect(screen.getByText(/Who can read my messages and see my name\?/i)).toBeInTheDocument();
  });
});
