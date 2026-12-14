import { describe, expect, it } from 'vitest';
import { hasText, htmlToText, toExcerpt } from './note-text';

describe('htmlToText', () => {
  it('keeps words apart across blocks and joins inline marks', () => {
    expect(htmlToText('<p>Hello <strong>wo</strong>rld</p><p>Again</p>')).toBe('Hello world Again');
  });

  it('decodes the common entities', () => {
    expect(htmlToText('<p>Tea &amp; toast&nbsp;at&nbsp;noon</p>')).toBe('Tea & toast at noon');
  });

  it('handles empty input', () => {
    expect(htmlToText('')).toBe('');
    expect(htmlToText(null)).toBe('');
  });
});

describe('hasText', () => {
  it('treats the empty editor as empty', () => {
    expect(hasText('<p></p>')).toBe(false);
    expect(hasText('<p> &nbsp; </p>')).toBe(false);
    expect(hasText('<p>a</p>')).toBe(true);
  });
});

describe('toExcerpt', () => {
  it('returns short text as it is', () => {
    expect(toExcerpt('<p>Short one.</p>')).toBe('Short one.');
  });

  it('cuts long text with an ellipsis inside the limit', () => {
    const long = `<p>${'word '.repeat(80)}</p>`;
    const excerpt = toExcerpt(long, 40);
    expect(excerpt.length).toBeLessThanOrEqual(40);
    expect(excerpt.endsWith('…')).toBe(true);
  });
});
