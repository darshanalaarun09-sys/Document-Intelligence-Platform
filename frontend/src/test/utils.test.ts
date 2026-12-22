import { describe, expect, it } from 'vitest';
import {
  formatBytes,
  formatPageRange,
  formatRelativeTime,
  isValidEmail,
  validateName,
  validatePassword,
  validatePdfFile,
} from '../lib/utils';

describe('utils', () => {
  it('formats byte sizes cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
  });

  it('formats page ranges', () => {
    expect(formatPageRange(4, 4)).toBe('p. 4');
    expect(formatPageRange(9, 11)).toBe('pp. 9–11');
  });

  it('formats relative time', () => {
    const nowIso = new Date().toISOString();
    expect(formatRelativeTime(nowIso)).toBe('just now');
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString();
    expect(formatRelativeTime(twoDaysAgo)).toBe('2d ago');
  });

  it('validates email addresses', () => {
    expect(isValidEmail('user@example.com')).toBe(true);
    expect(isValidEmail('bad-email')).toBe(false);
  });

  it('validates password rules', () => {
    expect(validatePassword('short')).not.toBeNull();
    expect(validatePassword('onlyletters')).not.toBeNull();
    expect(validatePassword('12345678')).not.toBeNull();
    expect(validatePassword('ValidPass1')).toBeNull();
  });

  it('validates names', () => {
    expect(validateName('A')).not.toBeNull();
    expect(validateName('Arun Tej')).toBeNull();
  });

  it('validates PDF files', () => {
    const txt = new File(['abc'], 'notes.txt', { type: 'text/plain' });
    expect(validatePdfFile(txt)).toMatch(/PDF/i);

    const empty = new File([], 'empty.pdf', { type: 'application/pdf' });
    expect(validatePdfFile(empty)).toMatch(/empty/i);

    const ok = new File(['%PDF-1.4'], 'lecture.pdf', { type: 'application/pdf' });
    expect(validatePdfFile(ok)).toBeNull();
  });
});
