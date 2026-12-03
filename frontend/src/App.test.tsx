import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from './App';

describe('App', () => {
  it('renders landing page for unauthenticated guest', async () => {
    render(<App />);
    // Pages are lazy-loaded, so the landing page appears after its chunk resolves.
    expect((await screen.findAllByText('Nyeri Errands Connect'))[0]).toBeInTheDocument();
  });
});
