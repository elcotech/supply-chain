// ===== Password protection =====
//
// The application historically stored account passwords verbatim in the shared
// users collection (and therefore also in the cloud key/value row). This module
// replaces that with a salted, iterated SHA-256 digest. It is deliberately a
// pure-JS implementation so it works in every runtime the app supports (modern
// browsers, the Android WebView, and the Jest/jsdom test environment, where
// `crypto.subtle` is not available).
//
// Stored format:  escon1$<iterations>$<saltHex>$<hashHex>
//
// Verification still accepts a legacy plain-text value so existing installs can
// sign in once and be upgraded in place. Every call site hashes new/updated
// passwords before they are persisted.

const PREFIX = 'escon1';
const DEFAULT_ITERATIONS = 2048;
const SALT_BYTES = 16;

const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

const rotr = (value: number, bits: number): number =>
  ((value >>> bits) | (value << (32 - bits))) >>> 0;

const utf8Bytes = (input: string): number[] => {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    let code = input.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        const point = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        bytes.push(
          0xf0 | (point >> 18),
          0x80 | ((point >> 12) & 0x3f),
          0x80 | ((point >> 6) & 0x3f),
          0x80 | (point & 0x3f)
        );
        i++;
        continue;
      }
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return bytes;
};

const sha256 = (input: number[]): number[] => {
  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const message = input.slice();
  const bitLength = message.length * 8;
  message.push(0x80);
  while (message.length % 64 !== 56) message.push(0);
  const high = Math.floor(bitLength / 0x100000000);
  const low = bitLength >>> 0;
  message.push(
    (high >>> 24) & 0xff, (high >>> 16) & 0xff, (high >>> 8) & 0xff, high & 0xff,
    (low >>> 24) & 0xff, (low >>> 16) & 0xff, (low >>> 8) & 0xff, low & 0xff
  );

  const w = new Array<number>(64);
  for (let offset = 0; offset < message.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      const j = offset + i * 4;
      w[i] = ((message[j] << 24) | (message[j + 1] << 16) | (message[j + 2] << 8) | message[j + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 = (rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)) >>> 0;
      const s1 = (rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)) >>> 0;
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
      const ch = ((e & f) ^ (~e & g)) >>> 0;
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  const out: number[] = [];
  H.forEach(word => {
    out.push((word >>> 24) & 0xff, (word >>> 16) & 0xff, (word >>> 8) & 0xff, word & 0xff);
  });
  return out;
};

const toHex = (bytes: number[]): string =>
  bytes.map(byte => byte.toString(16).padStart(2, '0')).join('');

const fromHex = (hex: string): number[] => {
  const out: number[] = [];
  for (let i = 0; i + 1 < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
  return out;
};

const randomSalt = (): string => {
  const bytes: number[] = [];
  const webCrypto = (globalThis as any).crypto;
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    const buffer = new Uint8Array(SALT_BYTES);
    webCrypto.getRandomValues(buffer);
    return toHex(Array.from(buffer));
  }
  for (let i = 0; i < SALT_BYTES; i++) bytes.push(Math.floor(Math.random() * 256));
  return toHex(bytes);
};

const derive = (password: string, salt: number[], iterations: number): string => {
  let digest = sha256([...salt, ...utf8Bytes(password)]);
  for (let i = 1; i < iterations; i++) digest = sha256([...digest, ...salt]);
  return toHex(digest);
};

const constantTimeEqual = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

/** True when a stored value predates hashing (i.e. is a plain-text password). */
export const isLegacyStoredPassword = (stored: string | undefined | null): boolean =>
  typeof stored === 'string' && stored.length > 0 && !stored.startsWith(`${PREFIX}$`);

export const isHashedPassword = (stored: string | undefined | null): boolean =>
  typeof stored === 'string' && stored.startsWith(`${PREFIX}$`);

/** Hash a password for storage. Returns an empty string for an empty input. */
export const hashPassword = (password: string): string => {
  if (!password) return '';
  const salt = randomSalt();
  const iterations = DEFAULT_ITERATIONS;
  return `${PREFIX}$${iterations}$${salt}$${derive(password, fromHex(salt), iterations)}`;
};

/**
 * Verify a candidate password against a stored value. Supports the legacy
 * plain-text format so accounts created before this change can still sign in.
 */
export const verifyPassword = (candidate: string, stored: string | undefined | null): boolean => {
  if (!stored) return false;
  if (!isHashedPassword(stored)) return stored === candidate;
  const parts = stored.split('$');
  if (parts.length !== 4) return false;
  const iterations = parseInt(parts[1], 10);
  if (!Number.isFinite(iterations) || iterations < 1) return false;
  const saltHex = parts[2];
  const expected = parts[3].toLowerCase();
  const actual = derive(candidate, fromHex(saltHex), iterations);
  return constantTimeEqual(actual, expected);
};

/**
 * Return a copy of the account with a legacy plain-text password upgraded to a
 * digest. Already-protected (or empty) passwords are returned unchanged and the
 * original object reference is preserved so React state updates only when
 * something actually changed.
 */
export const protectStoredPassword = <T extends { password?: string }>(account: T): T => {
  if (!isLegacyStoredPassword(account.password)) return account;
  return { ...account, password: hashPassword(account.password as string) };
};

/** Exposed for regression tests (SHA-256 known-answer vectors). */
export const __sha256HexForTests = (value: string): string => toHex(sha256(utf8Bytes(value)));
