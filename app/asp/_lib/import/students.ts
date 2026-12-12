import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';
import { isTicked, parseDate, parseTime, sameName } from './parse';

type Weekday = (typeof WEEKDAYS)[number];

export interface ChildToImport {
  name: string;
  schoolName: string;
  schoolAddress: string;
  student: {
    date_of_birth: string | null;
    home_address: string | null;
    uses_home_drop_off: boolean;
    dismissal_time: string | null;
    first_pickup_date: string | null;
    comments_pickup: string | null;
    comments_dropoff: string | null;
  };
  contractDays: Weekday[];
  dropOffDays: Weekday[];
  parents: { name: string; phone: string | null; email: string | null }[];
  /** What the owner should check, such as a day marked A that may be a usual day. */
  review: string[];
}

export interface StudentImport {
  children: ChildToImport[];
  /** Schools that do not exist yet, by name, with the address from the sheet. */
  newSchools: { name: string; address: string }[];
  /** Rows left out, and why. */
  skipped: { name: string; reason: string }[];
  /** Children left out until the sheet answers these questions. */
  toCheck: { name: string; questions: string[] }[];
}

// The master list's columns, from column A (B1 in the replication spec).
const COLUMN = {
  name: 0,
  school: 1,
  days: 2,
  schoolAddress: 7,
  pickupComments: 8,
  time: 9,
  firstDay: 10,
  dropOff: 11,
  homeAddress: 12,
  dropOffComments: 13,
  parents: 14,
  birthDate: 20,
} as const;

const DAY_NAMES = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
};

/** P and D are usual days, D without a school pickup. N is not. Anything else may be temporary. */
function readWeek(cells: string[]) {
  const week = {
    contractDays: [] as Weekday[],
    dropOffDays: [] as Weekday[],
    review: [] as string[],
  };
  WEEKDAYS.forEach((day, index) => {
    const status = (cells[COLUMN.days + index] ?? '').toUpperCase();
    if (status === 'P' || status === 'D') {
      week.contractDays.push(day);
    }
    if (status === 'D') {
      week.dropOffDays.push(day);
    }
    if (status !== 'P' && status !== 'D' && status !== 'N') {
      const shown = status || 'blank';
      week.review.push(`${DAY_NAMES[day]} is ${shown}: is it one of their usual days?`);
    }
  });
  return week;
}

function readParents(cells: string[]) {
  return [0, 3].flatMap((offset) => {
    const [name = '', phone = '', email = ''] = cells.slice(
      COLUMN.parents + offset,
      COLUMN.parents + offset + 3
    );
    return name ? [{ name, phone: phone || null, email: email || null }] : [];
  });
}

/** A value that could not be read goes to review rather than being guessed. */
function readOptional(text: string, read: (value: string) => string | null, label: string) {
  const value = text ? read(text) : null;
  return { value, problem: text && !value ? [`${label} "${text}" could not be read`] : [] };
}

function readChild(cells: string[]): ChildToImport {
  const cell = (index: number) => cells[index] ?? '';
  const week = readWeek(cells);
  const time = readOptional(cell(COLUMN.time), parseTime, 'Pickup time');
  const firstDay = readOptional(cell(COLUMN.firstDay), parseDate, 'First day');
  const birthDate = readOptional(cell(COLUMN.birthDate), parseDate, 'Birth date');
  return {
    name: cell(COLUMN.name).replace(/\s+/g, ' '),
    schoolName: cell(COLUMN.school),
    schoolAddress: cell(COLUMN.schoolAddress),
    student: {
      date_of_birth: birthDate.value,
      home_address: cell(COLUMN.homeAddress) || null,
      // The drop-off checkbox. Never the drop-off-only switch, which would stop school pickups.
      uses_home_drop_off: isTicked(cell(COLUMN.dropOff)),
      dismissal_time: time.value,
      first_pickup_date: firstDay.value,
      comments_pickup: cell(COLUMN.pickupComments) || null,
      comments_dropoff: cell(COLUMN.dropOffComments) || null,
    },
    contractDays: week.contractDays,
    dropOffDays: week.dropOffDays,
    parents: readParents(cells),
    review: [...week.review, ...time.problem, ...firstDay.problem, ...birthDate.problem],
  };
}

/**
 * What importing the master list would do. Nothing is saved here. A child already in the app, with
 * no usual day, or with a day that may be temporary (A, E, ED or blank), is left out and listed:
 * once the sheet shows their usual week, importing again adds them.
 */
export function planStudentImport(
  rows: string[][],
  existing: { students: string[]; schools: string[] }
): StudentImport {
  const known = new Set(existing.students.map(sameName));
  const schools = new Set(existing.schools.map(sameName));
  const plan: StudentImport = { children: [], newSchools: [], skipped: [], toCheck: [] };
  for (const cells of rows) {
    const child = readChild(cells);
    if (!child.name || sameName(child.name) === 'name') {
      continue;
    }
    if (known.has(sameName(child.name))) {
      plan.skipped.push({ name: child.name, reason: 'Already in the app' });
    } else if (child.review.length > 0) {
      plan.toCheck.push({ name: child.name, questions: child.review });
    } else if (!child.schoolName || child.contractDays.length === 0) {
      plan.skipped.push({ name: child.name, reason: 'No school or no usual day' });
    } else {
      known.add(sameName(child.name));
      plan.children.push(child);
      if (!schools.has(sameName(child.schoolName))) {
        schools.add(sameName(child.schoolName));
        plan.newSchools.push({ name: child.schoolName, address: child.schoolAddress });
      }
    }
  }
  return plan;
}
