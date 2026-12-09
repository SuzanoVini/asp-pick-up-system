import { z } from 'zod';
import { define } from './define';

/** What a route PDF can show, in the default order. */
export const EXPORT_COLUMNS = [
  'Seat',
  'Booster',
  'Child',
  'School',
  'Order',
  'Responsible',
  'Pickup time',
  'Address',
] as const;
export type ExportColumn = (typeof EXPORT_COLUMNS)[number];

/** Warnings that can be made to stop an export, by the name shown. */
export const BLOCKABLE_WARNINGS = {
  'Too few boosters': 'booster_shortage',
  'Missing school address': 'missing_address',
  'No helper': 'missing_helper',
  'Missing birth date': 'missing_birth_date',
  'Staff not working': 'absent_staff',
} as const;
const WARNING_NAMES = Object.keys(BLOCKABLE_WARNINGS) as (keyof typeof BLOCKABLE_WARNINGS)[];

const columnList = z
  .string()
  .transform((text) => text.split(',').map((column) => column.trim()))
  .pipe(z.array(z.enum(EXPORT_COLUMNS)).min(1, 'Keep at least one column'));

/** How each trip's PDF looks, and what stops an export. */
export const EXPORT_SETTINGS = {
  exportTitle: define({
    key: 'export_title',
    scope: 'export',
    label: 'PDF title',
    help: 'Can use {trip}, {vehicle}, {driver}, {weekday}, {WEEKDAY} and {date}.',
    input: { type: 'text' },
    schema: z.string().trim().min(1).max(100),
    fallback: '{trip} {WEEKDAY} {date}',
  }),
  exportFileName: define({
    key: 'export_file_name',
    scope: 'export',
    label: 'File name',
    help: "The same words as the title. A trip's name is added when its vehicle makes several trips.",
    input: { type: 'text' },
    schema: z.string().trim().min(1).max(100),
    fallback: 'Route ({driver}) - {vehicle} - {date} - {WEEKDAY}',
  }),
  exportColumns: define<(typeof EXPORT_COLUMNS)[number][]>({
    key: 'export_columns',
    scope: 'export',
    label: 'Columns, in order',
    help: `Separate with commas. Choose from: ${EXPORT_COLUMNS.join(', ')}.`,
    input: { type: 'text' },
    schema: z.preprocess((value) => (Array.isArray(value) ? value.join(', ') : value), columnList),
    fallback: [...EXPORT_COLUMNS],
  }),
  exportEmptySeats: define<'yes' | 'no'>({
    key: 'export_empty_seats',
    scope: 'export',
    label: 'Print empty seats',
    input: {
      type: 'select',
      options: [
        { value: 'yes', label: 'Yes' },
        { value: 'no', label: 'No' },
      ],
    },
    schema: z.enum(['yes', 'no']),
    fallback: 'yes',
  }),
  paperSize: define<'LETTER' | 'LEGAL' | 'A4'>({
    key: 'paper_size',
    scope: 'export',
    label: 'Paper size',
    input: {
      type: 'select',
      options: [
        { value: 'LETTER', label: 'Letter' },
        { value: 'LEGAL', label: 'Legal' },
        { value: 'A4', label: 'A4' },
      ],
    },
    schema: z.enum(['LETTER', 'LEGAL', 'A4']),
    fallback: 'LETTER',
  }),
  warningsThatBlock: define<(keyof typeof BLOCKABLE_WARNINGS)[]>({
    key: 'warnings_that_block',
    scope: 'export',
    label: 'Warnings that also stop an export',
    input: { type: 'checkboxes', items: WARNING_NAMES },
    schema: z.array(z.enum(WARNING_NAMES)),
    fallback: [],
  }),
};
