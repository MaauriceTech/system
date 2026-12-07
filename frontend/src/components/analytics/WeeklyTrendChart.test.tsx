import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { WeeklyTrendChart } from './WeeklyTrendChart';

describe('WeeklyTrendChart', () => {
  it('draws one labelled point per week with an even axis top', () => {
    const { container } = render(<WeeklyTrendChart values={[8, 11, 10, 7, 8, 18, 25, 13]} label="Errands per week" />);
    expect(screen.getByRole('img', { name: 'Errands per week' })).toBeInTheDocument();
    expect(container.querySelectorAll('circle.an-trend-dot')).toHaveLength(8);
    const values = [...container.querySelectorAll('text.an-trend-value')].map((t) => t.textContent);
    expect(values).toEqual(['8', '11', '10', '7', '8', '18', '25', '13']);
    const axis = [...container.querySelectorAll('text.an-trend-axis')].map((t) => t.textContent);
    // 25 rounds up to 26 so the middle gridline (13) is a whole number.
    expect(axis).toEqual(expect.arrayContaining(['0', '13', '26', '7 wk ago', '1 wk ago', 'This week so far']));
  });

  it('keeps a readable scale when every week is empty', () => {
    const { container } = render(<WeeklyTrendChart values={[0, 0, 0]} label="Quiet" />);
    const axis = [...container.querySelectorAll('text.an-trend-axis')].map((t) => t.textContent);
    expect(axis).toEqual(expect.arrayContaining(['0', '2', '4']));
  });

  it('renders nothing with fewer than two weeks', () => {
    const { container } = render(<WeeklyTrendChart values={[3]} label="One" />);
    expect(container.firstChild).toBeNull();
  });
});
