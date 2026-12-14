/**
 * Small text helpers for note HTML, shared by the composer and its preview.
 * Pure on purpose (no DOM), so they run the same on the server, in the browser
 * and in unit tests.
 */

const ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
  '&apos;': "'",
};

/** Tags after which a reader would see a break, so words on either side never join. */
const BLOCK_BOUNDARY =
  /<\/?(p|div|br|h[1-6]|li|ul|ol|blockquote|pre|figure|figcaption|hr|table|tr|td|th)\b[^>]*>/gi;

/** Plain text of a note's HTML, with whitespace collapsed. */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return '';
  return html
    .replace(BLOCK_BOUNDARY, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&[a-z0-9#]+;/gi, (entity) => ENTITIES[entity.toLowerCase()] ?? ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** True when the HTML holds at least one visible character. Tiptap's empty `<p></p>` is false. */
export function hasText(html: string | null | undefined): boolean {
  return htmlToText(html).length > 0;
}

/** The same short lead the API stores with a note: plain text, at most `max` characters. */
export function toExcerpt(html: string | null | undefined, max = 180): string {
  const text = htmlToText(html);
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}
