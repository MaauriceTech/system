import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from './App';

describe('App', () => {
  it('renders landing page for unauthenticated guest', () => {
    render(<App />);
    expect(screen.getByText('Nyeri Errands Connect')).toBeInTheDocument();
  });
});
