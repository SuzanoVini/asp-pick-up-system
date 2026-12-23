import type { WaitlistData } from '../page-data';
import { blockedText } from '../RouteStatus';

type Entry = Parameters<typeof blockedText>[0][number];
const entry = (fit: unknown, status = 'waiting') =>
  ({ status, fit: fit as WaitlistData['entries'][number]['fit'] }) as Entry;
const noTime = { days: [{ day: 'Mon', seat: null, problem: { reason: 'no-time' } }] };
const seated = { days: [{ day: 'Mon', seat: {}, problem: null }] };

describe('blockedText', () => {
  it('counts the families an owner has to fill something in for', () => {
    expect(blockedText([entry(null), entry(null), entry(noTime), entry(seated)])).toBe(
      "3 families can't be measured yet: 2 need a school picked, 1 needs its school's dismissal time."
    );
  });

  it('says nothing when every open family can be measured', () => {
    expect(blockedText([entry(seated), entry(null, 'declined')])).toBeNull();
  });
});
