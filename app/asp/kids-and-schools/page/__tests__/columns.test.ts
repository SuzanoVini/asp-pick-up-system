import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TodaySummary } from '@/asp/_components/dashboard/TodaySummary';
import type { DailyStudent } from '../categorize';
import { StudentRow } from '../StudentRow';

jest.mock('@/asp/_actions/calendar-rules', () => ({}));

const student: DailyStudent = {
  studentId: 'student-1',
  studentName: 'Student One',
  schoolName: 'School One',
  schoolAddress: '1 School Way',
  responsible: 'Driver One',
  status: 'P',
  dismissalTime: '14:00',
  isUnusualTime: true,
  needsBooster: true,
  usesHomeDropOff: false,
  isOnRoute: true,
  trip: 'Van',
  isManualOverride: false,
  scheduledStatus: 'P',
  reason: null,
};

describe('display settings', () => {
  it('shows only the chosen columns on Kids & Schools', () => {
    const row = (columns: Parameters<typeof StudentRow>[0]['options']['columns']) =>
      renderToStaticMarkup(
        createElement(StudentRow, {
          student,
          options: { columns, date: '2026-12-07', siblings: {} },
        })
      );
    expect(row(['Responsible', 'Pickup time'])).toContain('Driver One');
    expect(row(['Responsible', 'Pickup time'])).toContain('2:00 PM');
    expect(row(['Address'])).not.toContain('Driver One');
    expect(row(['Address'])).toContain('1 School Way');
  });

  it('flags a child who is not coming but still has a seat', () => {
    const row = (overrides: Partial<DailyStudent>) =>
      renderToStaticMarkup(
        createElement(StudentRow, {
          student: { ...student, ...overrides },
          options: { columns: [], date: '2026-12-07', siblings: {} },
        })
      );
    expect(row({ status: 'A' })).toContain('Still on a route');
    expect(row({ status: 'P' })).not.toContain('Still on a route');
    expect(row({ status: 'A', isOnRoute: false, trip: null })).not.toContain('Still on a route');
  });

  it('shows only the chosen cards on the dashboard', () => {
    const counts = {
      schoolsServed: 1,
      presentCount: 2,
      absentCount: 3,
      dropOffCount: 4,
      totalExpected: 5,
      unroutedCount: 6,
    };
    const html = renderToStaticMarkup(
      createElement(TodaySummary, { cards: ['To seat'], ...counts })
    );
    expect(html).toContain('To seat');
    expect(html).not.toContain('Present');
  });
});
