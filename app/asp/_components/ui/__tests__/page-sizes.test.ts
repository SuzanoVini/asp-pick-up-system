import { pageFromParams } from '../page-sizes';

describe('pageFromParams', () => {
  it('reads a valid page and page size', () => {
    expect(pageFromParams({ page: '3', perPage: '100' })).toEqual({ page: 3, perPage: 100 });
  });

  it('falls back to page 1 of 50 for missing or odd values', () => {
    expect(pageFromParams({})).toEqual({ page: 1, perPage: 50 });
    expect(pageFromParams({ page: '-2', perPage: '7' })).toEqual({ page: 1, perPage: 50 });
    expect(pageFromParams({ page: 'abc', perPage: '1e3' })).toEqual({ page: 1, perPage: 50 });
    expect(pageFromParams({ page: '2.9' })).toEqual({ page: 2, perPage: 50 });
  });
});
