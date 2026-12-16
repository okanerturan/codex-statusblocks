import { describe, it, expect } from 'vitest';
import { isNewerVersion, isValidVersion } from './version.js';

describe('version', () => {
  it('validates semver strings and rejects shell metacharacters', () => {
    expect(isValidVersion('0.1.0')).toBe(true);
    expect(isValidVersion('1.2.3-beta.1')).toBe(true);
    expect(isValidVersion('0.1.0; rm -rf /')).toBe(false);
    expect(isValidVersion('')).toBe(false);
  });

  it('compares major.minor.patch versions accurately', () => {
    expect(isNewerVersion('0.2.0', '0.1.9')).toBe(true);
    expect(isNewerVersion('0.1.1', '0.1.0')).toBe(true);
    expect(isNewerVersion('0.1.0', '0.1.0')).toBe(false);
    expect(isNewerVersion('0.1.0', '0.1.1')).toBe(false);
  });
});
