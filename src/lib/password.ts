const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const SYMBOLS = "@#$%&*!?";
const ALL = UPPER + LOWER + DIGITS + SYMBOLS;

function pickRandomChar(charset: string): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return charset[buf[0] % charset.length];
}

/**
 * Generates a URL-safe cryptographically secure random token (192 bits).
 */
export function generateSecureToken(byteLength = 24): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Generates a cryptographically secure random temporary password
 * (guaranteed to include uppercase, lowercase, digit, and symbol,
 * avoiding ambiguous characters like 0/O/1/l/I).
 */
export function generateTemporaryPassword(length = 12): string {
  const targetLen = Math.max(10, length);
  const chars = [
    pickRandomChar(UPPER),
    pickRandomChar(UPPER),
    pickRandomChar(LOWER),
    pickRandomChar(LOWER),
    pickRandomChar(DIGITS),
    pickRandomChar(DIGITS),
    pickRandomChar(SYMBOLS),
  ];

  while (chars.length < targetLen) {
    chars.push(pickRandomChar(ALL));
  }

  // Fisher-Yates shuffle using crypto.getRandomValues
  for (let i = chars.length - 1; i > 0; i--) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join("");
}
