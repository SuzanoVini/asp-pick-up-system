import { waitlistEntrySchema } from '../waitlist';

describe('waitlist entry', () => {
  const entry = { child_name: 'Kid One', school_id: '', school_name: 'School New', notes: '' };

  it('keeps blank fields as empty and drops any status sent', () => {
    expect(waitlistEntrySchema.parse({ ...entry, status: 'enrolled' })).toEqual({
      child_name: 'Kid One',
      school_id: null,
      school_name: 'School New',
      notes: null,
    });
  });

  it('keeps one school: a school from the list clears the typed one', () => {
    const id = '20000000-0000-4000-8000-000000000001';
    expect(waitlistEntrySchema.parse({ ...entry, school_id: id })).toMatchObject({
      school_id: id,
      school_name: null,
    });
  });
});
