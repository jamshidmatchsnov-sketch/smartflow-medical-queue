import { randomInt } from 'crypto';

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%&*';
const ALL = UPPER + LOWER + DIGITS + SYMBOLS;

/**
 * Bir martalik kuchli vaqtinchalik parol yaratadi (kamida 12 belgi, har xil turdagi belgilar).
 * Hech qachon loglarga yozilmasligi shart.
 */
export function generateTemporaryPassword(length = 12): string {
  const safeLen = Math.max(12, length);
  const chars: string[] = [
    UPPER[randomInt(0, UPPER.length)],
    LOWER[randomInt(0, LOWER.length)],
    DIGITS[randomInt(0, DIGITS.length)],
    SYMBOLS[randomInt(0, SYMBOLS.length)],
  ];
  while (chars.length < safeLen) {
    chars.push(ALL[randomInt(0, ALL.length)]);
  }
  // Fisher-Yates shuffle with crypto.randomInt
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

