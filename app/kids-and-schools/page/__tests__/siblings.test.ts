import { findSiblings } from '../siblings';

const parent = (
  student_id: string,
  name: string,
  phone: string | null = null,
  email: string | null = null
) => ({
  student_id,
  name,
  phone,
  email,
});

describe('findSiblings', () => {
  it('links children who share a parent by phone, email or name', () => {
    const siblings = findSiblings([
      parent('a', 'Parent One', '(555) 010-0001'),
      parent('b', 'Someone Else', '555 010 0001'),
      parent('c', 'Parent Two', null, 'Two@Example.com'),
      parent('d', 'Other', null, 'two@example.com '),
      parent('e', ' parent three '),
      parent('f', 'Parent Three'),
      parent('g', 'Parent Four', '1'),
      parent('h', 'Parent Five', '1'),
    ]);
    expect(siblings.get('a')).toEqual(['b']);
    expect(siblings.get('c')).toEqual(['d']);
    expect(siblings.get('f')).toEqual(['e']);
    expect(siblings.get('g')).toEqual([]);
  });
});
