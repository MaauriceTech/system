import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { Menu, X } from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';
import { PublicThemePicker, usePublicTheme } from '../public/publicTheme';
import { PublicFontPicker } from '../public/PublicFontPicker';
import { PublicTextSizePicker } from '../public/PublicTextSizePicker';

const PUBLIC_NAV_LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/services', label: 'Services', end: false },
  { to: '/how-it-works', label: 'How it works', end: false },
  { to: '/for-providers', label: 'For providers', end: false },
  { to: '/about', label: 'About & FAQ', end: false },
] as const;

export const PublicHeader: React.FC<{ solidBlack?: boolean }> = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const location = useLocation();
  const { themeId, setThemeId } = usePublicTheme();

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Fit the header to the screen. Bigger text, a wide font or a narrow screen can make the
  // row too wide, so step down until it fits: 0 = full, 1 = Themes / Fonts / Text size as
  // icons only, 2 = the menu button instead of the links, 3 = logo without the name.
  const rowRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(0);
  const [measureKey, setMeasureKey] = useState(0);
  useEffect(() => {
    const remeasure = () => setMeasureKey((k) => k + 1);
    window.addEventListener('resize', remeasure);
    const obs = typeof MutationObserver === 'undefined' ? null : new MutationObserver(remeasure);
    obs?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-text-size', 'data-font'] });
    // Web fonts can finish loading after the first measure.
    void document.fonts?.ready.then(remeasure);
    return () => {
      window.removeEventListener('resize', remeasure);
      obs?.disconnect();
    };
  }, []);
  useLayoutEffect(() => {
    setFit(0);
  }, [measureKey]);
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (row && fit < 3 && row.scrollWidth > row.clientWidth + 1) setFit(fit + 1);
  }, [fit, measureKey]);
  const menuMode = fit >= 2;
  useEffect(() => {
    if (!menuMode && window.matchMedia?.('(min-width: 768px)').matches) setMobileMenuOpen(false);
  }, [menuMode]);

  const isLogin = location.pathname === '/login';
  const isRegister = location.pathname === '/register';
  // Sign-in and register pages stay exactly as they were (no font choice there).
  const isAuthPage = /^\/(login|register|forgot-password|reset-password)(\/|$)/.test(location.pathname);

  return (
    <header className={`pub-header${isScrolled ? ' is-scrolled' : ''}`}>
      <div
        ref={rowRef}
        data-fit={fit}
        className="pub-header-row max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 h-16 sm:h-[70px] flex items-center justify-between gap-2 md:gap-4 relative"
      >
        {/* Brand Wordmark + Bag Runner Mark */}
        <Link
          to="/"
          className="inline-flex items-center gap-2 sm:gap-2.5 font-bold text-base tracking-tight pub-ink whitespace-nowrap rounded-lg min-h-[44px] shrink-0"
        >
          <BrandLogo className="w-7 h-7 shrink-0" />
          <span className={fit >= 3 ? 'sr-only' : undefined}>Nyeri Errands</span>
        </Link>

        {/* Desktop & Tablet Primary Links (md+) */}
        <nav className={`${menuMode ? 'hidden' : 'hidden md:flex'} items-center gap-0.5 lg:gap-1`} aria-label="Primary">
          {PUBLIC_NAV_LINKS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `px-2.5 lg:px-3.5 py-1.5 rounded-full text-xs lg:text-[13.5px] whitespace-nowrap min-h-[36px] inline-flex items-center font-semibold pub-nav-link ${
                  isActive ? 'pub-nav-link--active' : ''
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Right Actions: System Theme Toggle + Auth Links + Mobile Hamburger */}
        <div className="flex items-center gap-2 shrink-0">
          <PublicThemePicker themeId={themeId} onSelect={setThemeId} />
          {!isAuthPage && <PublicFontPicker />}
          {!isAuthPage && <PublicTextSizePicker />}

          <div className={`${menuMode ? 'hidden' : 'hidden md:flex'} items-center gap-2`}>
            <Link
              to="/login"
              aria-current={isLogin ? 'page' : undefined}
              className={`px-3.5 py-1.5 rounded-full text-xs lg:text-[13px] border transition-colors whitespace-nowrap min-h-[36px] inline-flex items-center font-semibold ${
                isLogin
                  ? 'pub-nav-link--active border-[var(--pub-line-strong)]'
                  : 'border-[var(--pub-line)] pub-ink-soft hover:border-[var(--pub-line-strong)] hover:bg-[var(--pub-surface-raised)]'
              }`}
            >
              Sign in
            </Link>
            <Link
              to="/register?role=customer"
              aria-current={isRegister ? 'page' : undefined}
              className="px-4 py-1.5 rounded-full text-xs lg:text-[13px] font-bold transition-all whitespace-nowrap min-h-[36px] inline-flex items-center bg-[var(--pub-primary)] text-[var(--pub-primary-ink)] hover:-translate-y-0.5 hover:brightness-105"
            >
              Join now
            </Link>
          </div>

          {/* Mobile Hamburger (< md) */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
            className={`${menuMode ? '' : 'md:hidden '}inline-flex items-center justify-center w-10 h-10 rounded-full border border-[var(--pub-line)] bg-[var(--pub-surface-raised)] pub-ink transition-colors shrink-0`}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className={`${menuMode ? '' : 'md:hidden '}pub-mobile-drawer px-4 sm:px-6 pt-3 pb-6 flex flex-col gap-1.5 shadow-2xl max-h-[calc(100vh-4rem)] overflow-y-auto`}>
          {PUBLIC_NAV_LINKS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `px-3.5 py-3 rounded-xl text-base min-h-[46px] flex items-center transition-colors ${
                  isActive
                    ? 'bg-[var(--pub-lime-soft)] pub-ink font-bold border border-[var(--pub-line-strong)]'
                    : 'pub-ink-soft font-semibold hover:bg-[var(--pub-surface-raised)]'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}

          <div className="grid grid-cols-2 gap-2.5 mt-3 pt-3 border-t border-[var(--pub-line-soft)]">
            <Link
              to="/login"
              onClick={() => setMobileMenuOpen(false)}
              className="px-4 py-3 rounded-full text-sm font-semibold border border-[var(--pub-line)] bg-[var(--pub-surface-raised)] pub-ink text-center min-h-[44px] flex items-center justify-center"
            >
              Sign in
            </Link>
            <Link
              to="/register?role=customer"
              onClick={() => setMobileMenuOpen(false)}
              className="px-4 py-3 rounded-full text-sm font-bold bg-[var(--pub-primary)] text-[var(--pub-primary-ink)] text-center min-h-[44px] flex items-center justify-center"
            >
              Join now →
            </Link>
          </div>
        </div>
      )}
    </header>
  );
};
