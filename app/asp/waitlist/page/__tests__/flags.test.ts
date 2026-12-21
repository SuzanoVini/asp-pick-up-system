import { type Neighbours, queuePlaces, waitlistTags, withListedSchool } from '../flags';

const entry = (id: string, child_name: string, more: object = {}) => ({
  id,
  child_name,
  status: 'waiting',
  parent_email: null,
  parent_phone: null,
  waitlisted_on: '2026-11-01',
  created_at: `2026-11-01T00:00:0${id}`,
  ...more,
});

describe('waitlist tags and queue', () => {
  const entries = [
    entry('1', 'Kid One'),
    entry('2', ' kid  one ', { waitlisted_on: '2026-10-01' }),
    entry('3', 'Kid Three', { parent_phone: '(604) 555-0100' }),
    entry('4', 'Kid Four', { status: 'enrolled' }),
    entry('5', 'Kid Five', { status: 'offered', parent_email: 'Parent@Example.com' }),
  ];
  const tags = waitlistTags(entries, {
    students: [
      { name: 'Kid Three', status: 'former' },
      { name: 'Kid Four', status: 'active' },
    ],
    parents: [
      { email: null, phone: '604 555 0100' },
      { email: 'parent@example.com', phone: null },
    ],
    members: [
      // Same name and the same email: a gym member.
      {
        name: 'KID FIVE',
        status: 'Active',
        membership_type: 'Integrity - Kids/Youth',
        email: 'parent@example.com',
        phone: null,
      },
      // Same name, no longer a member.
      {
        name: 'Kid One',
        status: 'Inactive',
        membership_type: 'Legacy - Kids/Youth',
        email: null,
        phone: null,
      },
      // Same name and phone, but on an after-school plan.
      {
        name: 'Kid Three',
        status: 'Active',
        membership_type: 'After School Program - 2 Days',
        email: null,
        phone: '6045550100',
      },
      // Same name, a different phone: not enough.
      {
        name: 'Kid Three',
        status: 'Active',
        membership_type: 'Legacy - Kids/Youth',
        email: null,
        phone: '604 555 0199',
      },
    ],
  });

  it('tags open entries only, matching names ignoring case and spaces', () => {
    expect(tags.get('1')).toEqual(['Listed twice']);
    expect(tags.get('2')).toEqual(['Listed twice']);
    expect(tags.get('3')).toEqual(['Same name as a former student', 'Sibling enrolled']);
    expect(tags.has('4')).toBe(false);
    expect(tags.get('5')).toEqual(['Sibling enrolled', 'Gym member']);
  });

  it('names an active student over a former one with the same name', () => {
    const both = waitlistTags([entry('9', 'Kid Nine')], {
      students: [
        { name: 'Kid Nine', status: 'former' },
        { name: 'Kid Nine', status: 'active' },
      ],
      parents: [],
      members: [],
    });
    expect(both.get('9')).toEqual(['Same name as a student']);
  });

  it('numbers waiting entries oldest first, siblings first only when asked', () => {
    expect([...queuePlaces(entries, tags, false)]).toEqual([
      ['2', 1],
      ['1', 2],
      ['3', 3],
    ]);
    expect(queuePlaces(entries, tags, true).get('3')).toBe(1);
  });
});

describe('withListedSchool', () => {
  const schools = [{ id: 's1', name: 'School One' }];

  it('treats a typed name that is in the list as that school', () => {
    expect(withListedSchool({ school_id: null, school_name: ' school  one' }, schools)).toEqual({
      school_id: 's1',
      school_name: null,
    });
  });

  it('leaves a new school and a picked school alone', () => {
    const typed = { school_id: null, school_name: 'School New' };
    const picked = { school_id: 's2', school_name: null };
    expect(withListedSchool(typed, schools)).toBe(typed);
    expect(withListedSchool(picked, schools)).toBe(picked);
  });
});

describe('the gym member tag', () => {
  const member: Neighbours['members'][number] = {
    name: 'Kid Gym',
    status: 'Active',
    membership_type: 'Integrity - Kids/Youth',
    email: null,
    phone: '+1 (604) 555-0142',
  };
  const tag = (child: string, contact: object, members = [member]) =>
    waitlistTags([entry('7', child, contact)], { students: [], parents: [], members }).get('7');

  it('needs the name and the email or phone to match', () => {
    expect(tag('kid gym', { parent_phone: '604-555-0142' })).toEqual(['Gym member']);
    expect(tag('Kid Gym', { parent_phone: '604-555-0999' })).toEqual([]);
    expect(tag('Kid Gym', {})).toEqual([]);
    expect(tag('Kid Other', { parent_phone: '604-555-0142' })).toEqual([]);
  });

  it('matches an email ignoring case and spaces', () => {
    const byEmail = { ...member, phone: null, email: 'Family@Example.com ' };
    expect(tag('Kid Gym', { parent_email: 'family@example.com' }, [byEmail])).toEqual([
      'Gym member',
    ]);
  });
});

describe('one queue per school', () => {
  it("numbers a typed entry matched to a listed school in that school's queue", () => {
    const schools = [{ id: 's1', name: 'School One' }];
    const both = [
      {
        ...entry('1', 'Kid One', { waitlisted_on: '2026-10-01' }),
        school_id: null,
        school_name: 'school one',
      },
      { ...entry('2', 'Kid Two'), school_id: 's1', school_name: null },
    ].map((e) => withListedSchool(e, schools));
    expect([...queuePlaces(both, new Map(), false)]).toEqual([
      ['1', 1],
      ['2', 2],
    ]);
  });
});
