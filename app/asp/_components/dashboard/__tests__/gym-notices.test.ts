import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { GymNotice } from '@/asp/_lib/supabase/gym';
import { GymNotices } from '../GymNotices';

const render = (today: string, ...notices: Partial<GymNotice>[]) =>
  renderToStaticMarkup(
    createElement(GymNotices, {
      today,
      notices: notices.map((notice) => ({
        kind: 'ended' as const,
        name: 'Kid One',
        on_date: '2026-12-31',
        student_id: 's1',
        ...notice,
      })),
    })
  );

it('says when a child leaves, and that they have left once the day has passed', () => {
  expect(render('2026-12-31', {})).toContain('Last day is Thu, Dec 31, then the seat opens.');
  expect(render('2027-01-04', {})).toContain('left the program. Last day was Thu, Dec 31.');
});

it('opens the child, or the students page for a sign-up that is not here yet', () => {
  expect(render('2026-12-23', { kind: 'not_linked', on_date: null })).toContain(
    'href="/asp/students?child=s1"'
  );
  expect(render('2026-12-23', { kind: 'signed_up', student_id: null })).toContain(
    'href="/asp/students"'
  );
});

it('shows nothing when there is nothing to say', () => {
  expect(render('2026-12-23')).toBe('');
});
