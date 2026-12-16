import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WeekdayTimes } from '../WeekdayTimes';

const render = (value: Record<string, string>) =>
  renderToStaticMarkup(
    createElement(WeekdayTimes, { schoolName: 'School One', value, onChange: () => undefined })
  );

describe('WeekdayTimes', () => {
  it('stays one unticked box for a school with the same time every day', () => {
    const html = render({});
    expect(html).toContain('Finishes at a different time on some days');
    expect(html).not.toContain('Wednesday');
    expect(html).not.toContain('type="time"');
  });

  it('shows the ticked days, each with its time', () => {
    const html = render({ Wed: '14:00' });
    expect(html).toContain('Wednesday');
    expect(html).toContain('value="14:00"');
    // Only Wednesday has a time box.
    expect(html.match(/type="time"/g)).toHaveLength(1);
  });
});
