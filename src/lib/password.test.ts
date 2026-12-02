import {
  __sha256HexForTests,
  hashPassword,
  isHashedPassword,
  isLegacyStoredPassword,
  protectStoredPassword,
  verifyPassword,
} from './password';

describe('password protection', () => {
  it('matches SHA-256 known-answer vectors', () => {
    expect(__sha256HexForTests('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    );
    expect(__sha256HexForTests('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
    expect(__sha256HexForTests('The quick brown fox jumps over the lazy dog')).toBe(
      'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592'
    );
  });

  it('hashes with a per-password salt and verifies correctly', () => {
    const first = hashPassword('correct horse');
    const second = hashPassword('correct horse');
    expect(isHashedPassword(first)).toBe(true);
    expect(first).not.toBe(second);
    expect(verifyPassword('correct horse', first)).toBe(true);
    expect(verifyPassword('wrong password', first)).toBe(false);
  });

  it('still accepts legacy plain-text passwords', () => {
    expect(isLegacyStoredPassword('admin123')).toBe(true);
    expect(isHashedPassword('admin123')).toBe(false);
    expect(verifyPassword('admin123', 'admin123')).toBe(true);
    expect(verifyPassword('nope', 'admin123')).toBe(false);
    expect(verifyPassword('', '')).toBe(false);
  });

  it('upgrades only legacy passwords and preserves already-protected accounts', () => {
    const legacy = { id: 'u1', password: 'admin123' };
    const upgraded = protectStoredPassword(legacy);
    expect(upgraded).not.toBe(legacy);
    expect(isHashedPassword(upgraded.password)).toBe(true);
    expect(verifyPassword('admin123', upgraded.password)).toBe(true);

    const already = { id: 'u2', password: upgraded.password };
    expect(protectStoredPassword(already)).toBe(already);

    const blank = { id: 'u3', password: '' };
    expect(protectStoredPassword(blank)).toBe(blank);
  });

  it('returns an empty hash for an empty password', () => {
    expect(hashPassword('')).toBe('');
  });
});
