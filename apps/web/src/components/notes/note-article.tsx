import type { ReactNode, Ref } from 'react';
import { CalendarDays } from 'lucide-react';
import type { NoteCategory } from '@emni/shared';
import { formatDate, readingMinutes, wordCount } from '@/lib/format';
import { hasText } from '@/lib/note-text';
import { cn, initials } from '@/lib/utils';
import { CategoryBadge } from '@/components/status-badge';
import { NoteGallery, type GalleryImage } from '@/components/notes/note-gallery';

export interface NoteArticleProps {
  title: string;
  /** Sanitized note HTML. */
  content: string;
  category: NoteCategory;
  authorName: string;
  /** ISO date shown in the byline: published date, or today for a preview. */
  date: string | null;
  excerpt?: string | null;
  images?: readonly GalleryImage[] | null;
  /** Id of the heading, used for aria-labelledby. */
  headingId?: string;
  /** The public page uses h1; previews inside other pages use h2. Both look the same. */
  headingLevel?: 1 | 2;
  /** Reader actions (like, share) shown between the byline and the text. */
  actions?: ReactNode;
  /** Anything that follows the gallery, inside the article (footer, comments). */
  children?: ReactNode;
  className?: string;
  ref?: Ref<HTMLElement>;
  /** Shown in the title's place while it is empty (previews only). */
  emptyTitle?: string;
  /** Shown in the body's place while it is empty (previews only). */
  emptyBody?: ReactNode;
}

/**
 * A note as readers see it: kind, reading time, title, lead, byline, the text
 * and its images. The public page and the composer's preview both render this,
 * so the preview is the real thing. Purely presentational.
 *
 * The data-motion attributes let a page animate the parts; without that, they
 * simply render.
 */
export function NoteArticle({
  title,
  content,
  category,
  authorName,
  date,
  excerpt,
  images,
  headingId,
  headingLevel = 1,
  actions,
  children,
  className,
  ref,
  emptyTitle = 'Your title',
  emptyBody,
}: NoteArticleProps) {
  const Heading = headingLevel === 1 ? 'h1' : 'h2';
  const minutes = Math.max(1, readingMinutes(wordCount(content)));
  const shownTitle = title.trim();
  const showBody = hasText(content) || !emptyBody;

  return (
    <article ref={ref} aria-labelledby={headingId} className={cn('min-w-0', className)}>
      <header className="max-w-3xl">
        <div data-motion="head" className="flex flex-wrap items-center gap-2.5">
          <CategoryBadge category={category} />
          <span className="text-2xs text-muted-foreground">{minutes} min read</span>
        </div>
        <Heading
          id={headingId}
          data-motion="head"
          className={cn(
            'mt-5 font-serif text-display-md font-medium text-balance [overflow-wrap:anywhere]',
            !shownTitle && 'text-muted-foreground/55',
          )}
        >
          {shownTitle || emptyTitle}
        </Heading>
        {excerpt && (
          <p
            data-motion="head"
            className="mt-5 max-w-2xl font-serif text-lg italic leading-relaxed text-muted-foreground [overflow-wrap:anywhere] sm:text-xl"
          >
            {excerpt}
          </p>
        )}

        <span data-motion="rule" aria-hidden="true" className="mt-8 block h-px w-full bg-border" />
        <div data-motion="head" className="flex flex-wrap items-center gap-x-5 gap-y-3 pt-5 text-sm">
          <span className="inline-flex min-w-0 max-w-full items-center gap-2.5">
            <span
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-2xs font-semibold text-brand ring-1 ring-brand/15"
              aria-hidden="true"
            >
              {initials(authorName)}
            </span>
            <span className="min-w-0 truncate font-medium">{authorName}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <CalendarDays className="size-3.5" aria-hidden="true" />
            <time dateTime={date ?? undefined}>{formatDate(date)}</time>
          </span>
        </div>
      </header>

      {actions && (
        <div
          data-motion="body"
          className="mt-6 flex flex-wrap items-center gap-2 rounded-2xl border border-border/70 bg-card/60 p-2 sm:inline-flex"
        >
          {actions}
        </div>
      )}

      {showBody ? (
        <div
          data-motion="body"
          className="prose-note mt-10 max-w-prose"
          dangerouslySetInnerHTML={{ __html: content }}
        />
      ) : (
        <div data-motion="body" className="mt-10 max-w-prose">
          {emptyBody}
        </div>
      )}
      <NoteGallery images={images} title={title} />

      {children}
    </article>
  );
}
