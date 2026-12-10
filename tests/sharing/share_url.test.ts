import { describe, expect, it } from 'vitest';
import { buildShareUrl, generateShareToken, isShareToken } from '../../src/modules/sharing/share_url.js';

describe('share url', () => {
  it('generates url safe tokens that are accepted by the validator', () => {
    const token = generateShareToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(isShareToken(token)).toBe(true);
  });

  it('generates a different token every time', () => {
    const tokens = new Set(Array.from({ length: 50 }, generateShareToken));

    expect(tokens.size).toBe(50);
  });

  it.each(['', 'short', 'a'.repeat(25), `${'a'.repeat(23)}!`, `${'a'.repeat(23)} `])('refuses %j', (value) => {
    expect(isShareToken(value)).toBe(false);
  });

  it('builds the link from the app url', () => {
    expect(buildShareUrl('https://soakaly.app', 'abc')).toBe('https://soakaly.app/s/abc');
  });
});
