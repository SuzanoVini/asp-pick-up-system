import { openingIsNear, seasonMessages } from '../season';

const before = { starts_on: '2026-09-08', ends_on: '2027-06-30', renewals_opened_on: null };
const next = { starts_on: '2027-09-07', ends_on: '2028-06-30', renewals_opened_on: null };
const open = { ...next, renewals_opened_on: '2027-04-10' };
const answers = [
  { status: 'active', reply_by: null },
  { status: 'pending', reply_by: '2027-06-15' },
];
const texts = (today: string, year: typeof next | typeof open, left: number | null = null) =>
  seasonMessages({ today, year, before, answers, waiting: 3 }, left).map(({ text }) => text);

it('says nothing until about 90 days before the year ends, then suggests starting the next', () => {
  expect(texts('2027-03-31', next)).toEqual([]);
  expect(texts('2027-04-02', next)[0]).toContain('Time to ask families about 2027-28');
});

it('counts answers, overdue ones and families waiting', () => {
  expect(texts('2027-06-16', open)).toEqual([
    '2027-28: 1 of 2 children have an answer, 1 overdue. 3 waiting for a place.',
  ]);
});

it('keeps the count in the summer, with what is left before opening', () => {
  const settled = answers.slice(0, 1);
  const messages = (today: string) =>
    seasonMessages({ today, year: open, before, answers: settled, waiting: 0 }, 1);
  expect(messages('2027-08-01').map(({ text }) => text)).toEqual([
    '2027-28: 1 of 1 children have an answer.',
    '1 thing left to do for 2027-28, which starts on 2027-09-07.',
  ]);
  expect(messages('2027-06-20')).toHaveLength(1);
});

it('shows the checklist from 60 days before the first day to two weeks after', () => {
  const near = (today: string) => openingIsNear(today, next);
  expect([near('2027-07-08'), near('2027-07-09')]).toEqual([false, true]);
  expect([near('2027-09-21'), near('2027-09-22')]).toEqual([true, false]);
});
