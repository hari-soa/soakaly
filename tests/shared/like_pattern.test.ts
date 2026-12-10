import { describe, expect, it } from 'vitest';
import { escapeLikePattern, toContainsPattern, toPrefixPattern } from '../../src/shared/sql/like_pattern.js';

describe('like pattern', () => {
  it('escapes the wildcard characters', () => {
    expect(escapeLikePattern('50%_off\\now')).toBe('50\\%\\_off\\\\now');
  });

  it('builds contains and prefix patterns from trimmed text', () => {
    expect(toContainsPattern('  cake ')).toBe('%cake%');
    expect(toPrefixPattern(' ca_ke')).toBe('ca\\_ke%');
  });
});
