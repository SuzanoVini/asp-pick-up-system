import { z } from 'zod';
import { define } from './define';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time');
const minutes = (label: string, help: string, fallback: number, max = 60) =>
  define({
    key: label,
    scope: 'waitlist',
    label: help,
    input: { type: 'number', min: 0, max },
    schema: z.coerce.number().int().min(0).max(max),
    fallback,
  });

/** The waitlist's own settings, and the rules its route check uses. */
export const WAITLIST_SETTINGS = {
  waitlistReplyDays: define({
    key: 'waitlist_reply_days',
    scope: 'waitlist',
    label: 'Days a family has to answer an offer',
    help: 'Offers past their date are marked Overdue.',
    input: { type: 'number', min: 1, max: 60 },
    schema: z.coerce.number().int().min(1).max(60),
    fallback: 7,
  }),
  waitlistOrder: define<'added' | 'siblings_first'>({
    key: 'waitlist_order',
    scope: 'waitlist',
    label: 'Families who fit equally well',
    help: 'The list puts families who fit the routes best first. This decides between equals.',
    input: {
      type: 'select',
      options: [
        { value: 'added', label: 'Oldest first' },
        { value: 'siblings_first', label: 'With a child already enrolled first, then oldest' },
      ],
    },
    schema: z.enum(['added', 'siblings_first']),
    fallback: 'added',
  }),
  newSchoolMinimum: define({
    key: 'new_school_minimum',
    scope: 'waitlist',
    label: 'Children needed to start a new school',
    help: 'A school that is not on the current routes starts once this many children fit, counting those already enrolled.',
    input: { type: 'number', min: 1, max: 20 },
    schema: z.coerce.number().int().min(1).max(20),
    fallback: 3,
  }),
  classStart: define({
    key: 'class_start',
    scope: 'waitlist',
    label: 'Class starts at',
    help: 'Every van must be back before this, less the time to get ready.',
    input: { type: 'time' },
    schema: time,
    fallback: '15:45',
  }),
  readyMinutes: minutes('ready_minutes', 'Minutes at the gym to get ready before class', 5),
  loadMinutesPerStop: minutes('load_minutes_per_stop', 'Minutes to load the children at a stop', 3),
  turnaroundMinutes: minutes('turnaround_minutes', 'Minutes at the gym between two trips', 5),
  maxWaitMinutes: minutes('max_wait_minutes', 'Longest a child waits after dismissal', 15),
  trafficPaddingPercent: minutes(
    'traffic_padding_percent',
    'Extra % on every drive time for traffic',
    0,
    100
  ),
  rangeCheckLookups: define({
    key: 'range_check_lookups',
    scope: 'waitlist',
    label: 'Drive times looked up per click',
    input: { type: 'number', min: 1, max: 100 },
    schema: z.coerce.number().int().min(1).max(100),
    fallback: 30,
  }),
  mapDailyLimit: define({
    key: 'map_daily_limit',
    scope: 'waitlist',
    label: 'Google Maps requests a day',
    help: "Counted for drive times and for addresses separately, everywhere in the app. 100 is the most Google's free key allows.",
    input: { type: 'number', min: 0, max: 100 },
    schema: z.coerce.number().int().min(0).max(100),
    fallback: 100,
  }),
};
