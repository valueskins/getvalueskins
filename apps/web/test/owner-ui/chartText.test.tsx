import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  breakdownSentence,
  funnelSentence,
  ownerTimeAxes,
  seriesWhen,
  trendSentence,
} from '@/components/owner/ownerChart';
import { rupeesText } from '@/components/owner/ownerNeeds';
import { ChartCard } from '@/components/owner/ui/ChartCard';

describe('the chart summaries for screen readers (SPEC 12a)', () => {
  const money = (values: number[]) =>
    values.map((value, i) => ({ start: `2026-${String(11 + i).padStart(2, '0')}`, value }));

  it('says a series rose, fell or stayed, from its first point to its last', () => {
    expect(trendSentence('ValueSkins revenue', money([75000, 150000]), 'month', rupeesText)).toBe(
      'ValueSkins revenue rose from ₹750 in Nov 2026 to ₹1,500 in Dec 2026.',
    );
    expect(trendSentence('Deal value', money([150000, 75050]), 'month', rupeesText)).toBe(
      'Deal value fell from ₹1,500 in Nov 2026 to ₹750.50 in Dec 2026.',
    );
    expect(trendSentence('Deal value', money([75000, 75000]), 'month', rupeesText)).toBe(
      'Deal value stayed at ₹750 in Nov 2026 and ₹750 in Dec 2026.',
    );
    expect(trendSentence('Deal value', money([75000]), 'month', rupeesText)).toBe(
      'Deal value was ₹750 in Nov 2026.',
    );
    expect(trendSentence('Deal value', [], 'month', rupeesText)).toBe(
      'Deal value: no data in this range.',
    );
  });

  it('names a day, a week and a month the way the charts do', () => {
    expect(seriesWhen('2026-10-09', 'day')).toBe('on 9 Oct 2026');
    expect(seriesWhen('2026-10-05', 'week')).toBe('in the week of 5 Oct 2026');
    expect(seriesWhen('2026-10', 'month')).toBe('in Oct 2026');
  });

  it('sums up the funnel from its first and last stage counts', () => {
    const stages = [
      { label: 'Created', count: 10 },
      { label: 'Published', count: 8 },
      { label: 'Completed', count: 3 },
    ];
    expect(funnelSentence(stages)).toBe('Of 10 deals created in the range, 3 reached Completed.');
    expect(funnelSentence([{ label: 'Created', count: 0 }])).toBe(
      'No deals were created in this range.',
    );
  });

  it('names the biggest line of a breakdown, and says so when there is a tie', () => {
    expect(
      breakdownSentence('creators', [
        { label: 'Pune', count: 7 },
        { label: 'Delhi', count: 2 },
      ]),
    ).toBe('Most creators: Pune, 7.');
    expect(
      breakdownSentence('creators', [
        { label: 'Pune', count: 1 },
        { label: 'Delhi', count: 1 },
        { label: 'Goa', count: 1 },
      ]),
    ).toBe('Most creators: Pune and 2 more, 1 each.');
    expect(breakdownSentence('creators', [{ label: 'Pune', count: 0 }])).toBe('No creators yet.');
  });

  it('points the chart card at its summary', () => {
    render(
      <ChartCard title="Sign-ups" pointCount={0} fallbackValue="3" summary="New creators rose.">
        <div />
      </ChartCard>,
    );
    const card = screen.getByRole('region', { name: 'Sign-ups' });
    expect(card).toHaveAccessibleDescription('New creators rose.');
    expect(screen.getByText('New creators rose.')).toHaveClass('sr-only');
  });
});

describe('the time chart axes', () => {
  it('uses fewer, smaller labels on a phone and keeps the first and last date', () => {
    const phone = ownerTimeAxes(true, 56);
    const wide = ownerTimeAxes(false, 56);
    expect(phone.x.tick.fontSize).toBe(11);
    expect(phone.x.minTickGap).toBeGreaterThan(wide.x.minTickGap);
    expect(phone.x.interval).toBe('preserveStartEnd');
    expect(phone.y.tickCount).toBeLessThan(wide.y.tickCount);
    expect(phone.y.width).toBeLessThan(wide.y.width);
    expect(wide.x.tick.fontSize).toBe(12);
  });
});
