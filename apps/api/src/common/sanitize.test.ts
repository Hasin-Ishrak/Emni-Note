import { describe, expect, it } from 'vitest';
import { sanitizeNoteHtml, toExcerpt } from './sanitize';

describe('note sanitizer', () => {
  it('strips scripts, event handlers, and javascript URLs', () => {
    const dirty =
      '<p onclick="steal()">Hello</p><script>alert(1)</script><a href="javascript:alert(1)">x</a>';
    const clean = sanitizeNoteHtml(dirty);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('javascript:');
    expect(clean).toContain('<p>Hello</p>');
  });

  it('keeps the allowed editorial formatting', () => {
    const html =
      '<h2>Title</h2><p><strong>bold</strong> <em>italic</em></p><ul><li>one</li></ul><blockquote>q</blockquote><pre><code>const a = 1;</code></pre>';
    const clean = sanitizeNoteHtml(html);
    expect(clean).toContain('<h2>Title</h2>');
    expect(clean).toContain('<strong>bold</strong>');
    expect(clean).toContain('<li>one</li>');
    expect(clean).toContain('<pre><code>const a = 1;</code></pre>');
  });

  it('hardens links opened from a note', () => {
    const clean = sanitizeNoteHtml('<a href="https://example.com">link</a>');
    expect(clean).toContain('rel="noopener noreferrer nofollow"');
    expect(clean).toContain('target="_blank"');
  });

  it('builds a plain-text excerpt and truncates long text', () => {
    expect(toExcerpt('<p>Hello <strong>there</strong></p>')).toBe('Hello there');
    const long = toExcerpt(`<p>${'word '.repeat(100)}</p>`, 60);
    expect(long.length).toBeLessThanOrEqual(60);
    expect(long.endsWith('…')).toBe(true);
  });
});
