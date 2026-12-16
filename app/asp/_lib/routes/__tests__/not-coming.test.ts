import { notComingReason, notComingSeats } from '../not-coming';

const at = (status: 'P' | 'E' | 'ED' | 'A' | 'N' | 'D', schoolId: string | null = 'school') => ({
  status,
  schoolId,
});

describe('notComingReason', () => {
  it('says why a seated child should not be on the trip, from the day as it stands', () => {
    expect(notComingReason(at('P'), 'school')).toBeNull();
    expect(notComingReason(at('E'), 'school')).toBeNull();
    expect(notComingReason(at('ED'), 'school')).toBeNull();
    expect(notComingReason(at('A'), 'school')).toBe('Absent');
    expect(notComingReason(at('N'), 'school')).toBe('Not scheduled');
    expect(notComingReason(at('D'), 'school')).toBe('Drop-off only');
    expect(notComingReason(at('P', null), 'school')).toBe('No school set');
    // Coming, but the seat still collects them from their old school.
    expect(notComingReason(at('P', 'new school'), 'school')).toBe('Now at a different school');
    // No longer an active child: the engine has no result for them.
    expect(notComingReason(undefined, 'school')).toBe('No longer active');
  });

  it('flags only the seated children who should not be there, and hedges a past day', () => {
    const live = new Map([
      ['coming', at('P')],
      ['away', at('A')],
    ]);
    const seat = (studentId: string) => ({ studentId, schoolId: 'school' });
    expect([
      ...notComingSeats([seat('coming'), seat('away'), seat('former')], live, false),
    ]).toEqual([
      ['away', 'Absent'],
      ['former', 'No longer active'],
    ]);
    expect(notComingSeats([seat('away')], live, true).get('away')).toBe(
      'Absent, as things stand now'
    );
  });
});
