import { formatTime } from '../times';

it.each([
  ['15:00:00', '3:00 PM'],
  ['14:30', '2:30 PM'],
  ['09:05', '9:05 AM'],
  ['12:00', '12:00 PM'],
  ['00:15', '12:15 AM'],
  [null, ''],
])('formats %s as "%s"', (time, expected) => {
  expect(formatTime(time)).toBe(expected);
});
