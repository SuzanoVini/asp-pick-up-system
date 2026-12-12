import { findInvalidSettings, parseSettings, SETTINGS, validateSettings } from '../definitions';

describe('parseSettings', () => {
  it('uses saved values', () => {
    const rows = [
      { key: 'default_dismissal_time', value: '15:10' },
      { key: 'booster_age', value: 10 },
    ];
    expect(parseSettings(rows)).toMatchObject({ defaultDismissalTime: '15:10', boosterAge: 10 });
  });

  it.each([
    ['missing', []],
    ['invalid', [{ key: 'default_dismissal_time', value: 'soon' }]],
    ['saved with extra quotes', [{ key: 'default_dismissal_time', value: '"15:10"' }]],
  ])('falls back to the default when %s', (_label, rows) => {
    expect(parseSettings(rows).defaultDismissalTime).toBe('15:00');
  });

  it('has a valid default for every setting', () => {
    for (const { schema, fallback } of Object.values(SETTINGS)) {
      expect(schema.safeParse(fallback).success).toBe(true);
    }
  });

  it('stores every setting under its own key', () => {
    const keys = Object.values(SETTINGS).map((definition) => definition.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('validateSettings', () => {
  it('returns the values by storage key', () => {
    const form = { boosterAge: '10', plainTime: '15:30' };
    expect(validateSettings('attendance', form)).toEqual({
      values: { booster_age: 10, plain_time: '15:30' },
    });
  });

  it('explains what is wrong, and saves nothing', () => {
    const result = validateSettings('attendance', { boosterAge: '0', plainTime: '15:30' });
    expect(result).toEqual({ errors: { boosterAge: [expect.any(String)] } });
  });

  it("ignores another tab's settings", () => {
    expect(validateSettings('schools', { boosterAge: '10' })).toEqual({ values: {} });
  });
});

describe('findInvalidSettings', () => {
  it('names saved values that cannot be used, but not missing ones', () => {
    const rows = [
      { key: 'default_dismissal_time', value: 'soon' },
      { key: 'booster_age', value: 10 },
    ];
    expect(findInvalidSettings(rows)).toEqual(['defaultDismissalTime']);
  });
});

describe('rule type settings', () => {
  it('keeps new names and drops blank ones', () => {
    const form = { ruleTypeNames: { 'School Pro-D Day': 'Teacher day', 'Extra Pickup Day': ' ' } };
    expect(validateSettings('rules', form)).toEqual({
      values: { rule_type_names: { 'School Pro-D Day': 'Teacher day' } },
    });
  });

  it('must offer at least one type', () => {
    expect(validateSettings('rules', { ruleTypesOffered: [] })).toHaveProperty('errors');
  });
});
