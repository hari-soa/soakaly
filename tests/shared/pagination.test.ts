import { describe, expect, it } from 'vitest';
import { buildPage, parsePageRequest } from '../../src/shared/http/pagination.js';

describe('pagination', () => {
  it('uses defaults', () => {
    expect(parsePageRequest({})).toEqual({ page: 1, limit: 20, offset: 0 });
  });

  it('computes the offset from the page', () => {
    expect(parsePageRequest({ page: '3', limit: '10' })).toEqual({ page: 3, limit: 10, offset: 20 });
  });

  it('rejects invalid values', () => {
    expect(() => parsePageRequest({ page: '0' })).toThrow();
    expect(() => parsePageRequest({ limit: '500' })).toThrow();
  });

  it('builds a page with the total number of pages', () => {
    const page = buildPage(['a', 'b'], 45, { page: 1, limit: 20, offset: 0 });

    expect(page.pagination).toEqual({ page: 1, limit: 20, total: 45, totalPages: 3 });
    expect(page.data).toEqual(['a', 'b']);
  });
});
