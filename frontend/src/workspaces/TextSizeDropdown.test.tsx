import { describe, it, expect, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { TextSizeDropdown } from './workspaceCore';
import { TEXT_SIZE_KEY } from '../lib/textSize';

const open = () => {
  const details = document.getElementById('text-size-picker') as HTMLDetailsElement;
  act(() => {
    details.open = true;
    fireEvent(details, new Event('toggle'));
  });
};

describe('Workspace Text size button', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.textSize;
  });

  it('sits in the top bar with the current size in its label', () => {
    localStorage.setItem(TEXT_SIZE_KEY, 'large');
    render(<TextSizeDropdown />);
    expect(screen.getByLabelText('Choose text size. Current size: Large')).toBeInTheDocument();
  });

  it('offers Normal, Large and Extra large; a pick applies at once and is saved', () => {
    render(<TextSizeDropdown />);
    open();
    expect(screen.getByRole('button', { name: /^Normal/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: /^Large/ }));
    expect(document.documentElement.dataset.textSize).toBe('large');
    expect(localStorage.getItem(TEXT_SIZE_KEY)).toBe('large');
    fireEvent.click(screen.getByRole('button', { name: /^Extra large/ }));
    expect(document.documentElement.dataset.textSize).toBe('xl');
    expect(screen.getByRole('button', { name: /^Extra large/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Choose text size. Current size: Extra large')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Normal/ }));
    expect(document.documentElement.dataset.textSize).toBeUndefined();
  });
});
