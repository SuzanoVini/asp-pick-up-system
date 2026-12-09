import { addChildSchema, defaultStartDate, missingRequired } from '../add-child';

const child = {
  name: 'Student New',
  school_id: '20000000-0000-4000-8000-000000000001',
  date_of_birth: '',
  first_pickup_date: '',
  dismissal_time: '',
  early_dismissal_time: '',
  home_address: '',
  uses_home_drop_off: false,
  comments_pickup: '',
  start_date: '2026-09-02',
  end_date: '',
  contract_days: ['Mon'],
  drop_off_days: [],
  parents: [{ name: 'Parent One', phone: '', email: '' }],
};

describe('adding a child', () => {
  it('treats empty answers as missing', () => {
    expect(addChildSchema.parse(child)).toMatchObject({ date_of_birth: null, end_date: null });
  });

  it('requires what the owner chose', () => {
    const parsed = addChildSchema.parse(child);
    expect(missingRequired(parsed, [])).toBeNull();
    expect(missingRequired(parsed, ['Birth date', 'Parent phone'])).toEqual({
      date_of_birth: ['Birth date is required'],
      parents: ['Parent phone is required'],
    });
  });

  it('needs a usual day and an end after the start', () => {
    expect(addChildSchema.safeParse({ ...child, contract_days: [] }).success).toBe(false);
    expect(addChildSchema.safeParse({ ...child, end_date: '2026-09-01' }).success).toBe(false);
  });

  it('starts on the program start, or today once the program has begun', () => {
    expect(defaultStartDate('2026-08-01', '2026-09-02')).toBe('2026-09-02');
    expect(defaultStartDate('2026-10-01', '2026-09-02')).toBe('2026-10-01');
    expect(defaultStartDate('2026-10-01', '')).toBe('2026-10-01');
  });
});
