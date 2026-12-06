import { describe, it, expect, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { PublicHeader } from './PublicHeader';
import { FONT_KEY } from '../../lib/fonts';

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <PublicHeader />
    </MemoryRouter>,
  );

describe('Public header fonts', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.font;
  });

  it.each(['/', '/services', '/how-it-works', '/for-providers', '/about'])('shows the Fonts button on %s', (path) => {
    at(path);
    expect(screen.getByLabelText(/Choose font/)).toBeInTheDocument();
  });

  it.each(['/login', '/register', '/forgot-password', '/reset-password'])('keeps %s as it was (no Fonts button)', (path) => {
    at(path);
    expect(screen.queryByLabelText(/Choose font/)).toBeNull();
    expect(document.documentElement.dataset.font).toBeUndefined();
  });

  it('applies the pick at once and saves it for the dashboard too', () => {
    at('/');
    fireEvent.click(screen.getByRole('button', { name: /Poppins/ }));
    expect(document.documentElement.dataset.font).toBe('poppins');
    expect(localStorage.getItem(FONT_KEY)).toBe('poppins');
    fireEvent.click(screen.getByRole('button', { name: /Inter/ }));
    expect(document.documentElement.dataset.font).toBeUndefined();
  });

  it('remembers a font picked earlier (for example in the dashboard)', () => {
    localStorage.setItem(FONT_KEY, 'lora');
    at('/about');
    expect(document.documentElement.dataset.font).toBe('lora');
    expect(screen.getByLabelText('Choose font. Current font: Lora')).toBeInTheDocument();
  });

  it('drops the font when leaving for the sign-in page', () => {
    localStorage.setItem(FONT_KEY, 'lora');
    const { unmount } = at('/');
    unmount();
    expect(document.documentElement.dataset.font).toBeUndefined();
  });
});
