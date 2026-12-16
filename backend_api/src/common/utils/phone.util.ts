/**
 * O'zbekiston telefon raqamlarini +998XXXXXXXXX shaklida normallashtirish.
 * Noto'g'ri formatda null qaytaradi.
 */
export function normalizeUzPhone(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('998')) {
    return `+${digits}`;
  }
  if (digits.length === 9) {
    return `+998${digits}`;
  }
  return null;
}

export function isValidUzPhone(raw?: string | null): boolean {
  return normalizeUzPhone(raw) !== null;
}

