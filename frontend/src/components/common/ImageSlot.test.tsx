import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ImageSlot } from './ImageSlot';
import { IMAGE_REGISTRY } from '../../data/images';

describe('ImageSlot Component (T-2.1)', () => {
  it('renders registered hero image with descriptor dimensions and alt text', () => {
    render(<ImageSlot slot="hero" />);
    const img = screen.getByRole('img');
    expect(img).toHaveAttribute('src', IMAGE_REGISTRY.hero.src);
    expect(img).toHaveAttribute('alt', IMAGE_REGISTRY.hero.alt);
    expect(img).toHaveAttribute('width', '1920');
    expect(img).toHaveAttribute('height', '1080');
  });

  it('renders decorative image with empty alt attribute', () => {
    render(<ImageSlot slot="service_shopping" isDecorative />);
    const img = screen.getByRole('presentation', { hidden: true });
    expect(img).toHaveAttribute('alt', '');
  });

  it('supports lazy loading below the fold', () => {
    render(<ImageSlot slot="cta_highlands" />);
    const img = screen.getByRole('img');
    expect(img).toHaveAttribute('loading', 'lazy');
  });
});

