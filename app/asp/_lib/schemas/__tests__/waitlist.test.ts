import { waitlistEntrySchema } from '../waitlist';

describe('waitlist entry', () => {
  const id = '20000000-0000-4000-8000-000000000001';
  const entry = { child_name: 'Kid One', school_id: id, prospect_id: '', notes: '' };

  it('keeps blank fields as empty and drops any status sent', () => {
    expect(waitlistEntrySchema.parse({ ...entry, status: 'enrolled' })).toEqual({
      child_name: 'Kid One',
      school_id: id,
      prospect_id: null,
      newSchool: null,
      notes: null,
    });
  });

  it('keeps one school: a new one wins over a picked one', () => {
    const newSchool = { name: 'School New', address: '1 Test Street', dismissal_time: '15:05' };
    expect(waitlistEntrySchema.parse({ ...entry, new_school: newSchool })).toMatchObject({
      school_id: null,
      prospect_id: null,
      newSchool,
    });
  });

  it("needs a new school's address and dismissal time", () => {
    const missing = { name: 'School New', address: '', dismissal_time: '' };
    expect(waitlistEntrySchema.safeParse({ ...entry, new_school: missing }).success).toBe(false);
  });
});
