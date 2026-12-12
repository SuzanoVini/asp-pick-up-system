import { parseDate, parseTable, parseTime } from '../parse';
import { planRuleImport } from '../rules';
import { planStudentImport } from '../students';

// Invented children, schools and parents, laid out like the sheet's master list.
const MASTER = [
  'Name\tSchool\tMon\tTue\tWed\tThu\tFri\tAddress',
  [
    'Student  Alpha',
    'School One',
    'P',
    'P',
    'D',
    'N',
    'A',
    '1 Example Street',
    'Gate B',
    '3:00 PM',
    '9/2/2026',
    'TRUE',
    '9 Home Road',
    '',
    'Parent Alpha',
    '555-0100',
    'parent@example.test',
    'Parent Beta',
    '',
    '',
    '2018-04-05',
  ].join('\t'),
  ['Student Beta', 'School New', 'N', 'N', 'N', 'N', 'N', '2 Example Street'].join('\t'),
  ['Student Gamma', 'School New', 'P', '', 'P', 'P', 'P', '2 Example Street', '', 'soon'].join(
    '\t'
  ),
  ['Student Delta', 'School One', 'P', 'P', 'P', 'P', 'P'].join('\t'),
].join('\n');

describe('reading the sheet', () => {
  it('reads tabs, commas and quotes', () => {
    expect(parseTable('a\tb\n\nc\td')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(parseTable('a,"b, ""c"""\r\nd,e')).toEqual([
      ['a', 'b, "c"'],
      ['d', 'e'],
    ]);
  });

  it.each([
    ['3:00 PM', '15:00'],
    ['3 pm', '15:00'],
    ['12:30 PM', '12:30'],
    ['12:05 AM', '00:05'],
    ['14:45', '14:45'],
    ['soon', null],
  ])('reads the time %s', (text, time) => {
    expect(parseTime(text)).toBe(time);
  });

  it('reads dates month first, and refuses impossible ones', () => {
    expect(parseDate('9/2/2026')).toBe('2026-09-02');
    expect(parseDate('2026-09-02')).toBe('2026-09-02');
    expect(parseDate('2/30/2026')).toBeNull();
  });
});

describe('planStudentImport', () => {
  const plan = planStudentImport(parseTable(MASTER), {
    students: ['student delta'],
    schools: ['School One'],
  });

  it('holds back a child with a day that may be temporary, until the sheet is fixed', () => {
    expect(plan.toCheck).toEqual([
      { name: 'Student Alpha', questions: ['Friday is A: is it one of their usual days?'] },
      {
        name: 'Student Gamma',
        questions: [
          'Tuesday is blank: is it one of their usual days?',
          'Pickup time "soon" could not be read',
        ],
      },
    ]);
  });

  it('turns P and D into usual days', () => {
    const fixed = planStudentImport(parseTable(MASTER.replace('\tA\t', '\tN\t')), {
      students: [],
      schools: [],
    });
    const [alpha] = fixed.children;
    expect(alpha).toMatchObject({
      name: 'Student Alpha',
      contractDays: ['Mon', 'Tue', 'Wed'],
      dropOffDays: ['Wed'],
      review: [],
      student: {
        uses_home_drop_off: true,
        dismissal_time: '15:00',
        first_pickup_date: '2026-09-02',
        date_of_birth: '2018-04-05',
      },
    });
    expect(alpha?.parents).toEqual([
      { name: 'Parent Alpha', phone: '555-0100', email: 'parent@example.test' },
      { name: 'Parent Beta', phone: null, email: null },
    ]);
  });

  it('leaves out children already in the app or with no usual day, and adds new schools once', () => {
    expect(plan.skipped).toEqual([
      { name: 'Student Beta', reason: 'No school or no usual day' },
      { name: 'Student Delta', reason: 'Already in the app' },
    ]);
    expect(plan.newSchools).toEqual([]);
  });
});

describe('planRuleImport', () => {
  const known = {
    students: [{ id: '30000000-0000-4000-8000-000000000001', name: 'Student Alpha' }],
    schools: [{ id: '20000000-0000-4000-8000-000000000001', name: 'School One' }],
  };
  const rows = parseTable(
    [
      'Rule type,Applies to,Name,Start,End,Days,Description,Start week,Active',
      'District Pro-D Day,School,ALL,10/23/2026,10/23/2026,Fri,Pro-D,,TRUE',
      'Temporary Day Switch,Student, student alpha ,10/5/2026,10/9/2026,Mon>Wed,,,FALSE',
      'School Pro-D Day,School,Unknown School,11/20/2026,11/20/2026,Fri,,,TRUE',
      'Attends Every Other Week,Student,Student Alpha,9/1/2026,6/30/2027,"Tue,Thu",,,TRUE',
      'Student Temporary Absence,Student,ALL,10/1/2026,10/1/2026,,,,TRUE',
      'District Pro-D Day,,ALL,10/2/2026,10/2/2026,,,,TRUE',
    ].join('\n')
  );
  const plan = planRuleImport(rows, known);

  it('matches names as the sheet does and keeps whether a rule is on', () => {
    expect(plan.rules.map((rule) => [rule.rule_type, rule.target_type, rule.is_active])).toEqual([
      ['District Pro-D Day', 'all', true],
      ['Temporary Day Switch', 'student', false],
    ]);
    expect(plan.rules[1]).toMatchObject({ switch_from_to: 'Mon>Wed', start_date: '2026-10-05' });
  });

  it('leaves out what it cannot match or would do nothing', () => {
    expect(plan.skipped.map((skip) => skip.reason)).toEqual([
      '"Unknown School" was not found',
      'Choose whether the first week is absent or present',
      '"ALL" was not found',
      'Applies to must be School or Student',
    ]);
  });
});
