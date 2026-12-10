import Link from 'next/link';
import { ArrowUpRight, Heart, MessageSquare, Share2 } from 'lucide-react';
import type { NoteSummaryDto } from '@emni/shared';
import { formatDate, formatCount } from '@/lib/format';
import { CategoryBadge } from '@/components/status-badge';

export function NoteCard({ note, index }: { note: NoteSummaryDto; index?: number }) {
  const published = note.publishedAt ?? note.createdAt;

  return (
    <article className="group relative border-b border-border/80">
      <Link
        href={`/notes/${note.id}`}
        className="-mx-3 grid gap-3 rounded-xl px-3 py-7 transition-all duration-200 hover:bg-card/70 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:grid-cols-[4.5rem_minmax(0,1fr)] sm:gap-6 lg:grid-cols-[6rem_minmax(0,1fr)]"
        aria-label={`Read “${note.title}”`}
      >
        <div className="flex items-center gap-3 pt-1 sm:block">
          <time
            dateTime={published}
            className="block text-xs tabular-nums tracking-wide text-muted-foreground"
          >
            {formatDate(published)}
          </time>
          {typeof index === 'number' && (
            <span className="hidden text-2xs tabular-nums text-muted-foreground/60 sm:mt-2 sm:block">
              No. {String(index + 1).padStart(2, '0')}
            </span>
          )}
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <CategoryBadge category={note.category} />
            <span className="text-2xs text-muted-foreground">
              {note.author.name}
            </span>
          </div>

          <h2 className="mt-2.5 max-w-2xl font-serif text-[1.65rem] font-medium leading-[1.12] tracking-tight text-balance transition-colors duration-200 group-hover:text-brand sm:text-[1.85rem]">
            {note.title}
          </h2>

          {note.excerpt && (
            <p className="mt-2.5 line-clamp-3 max-w-2xl text-[0.95rem] leading-relaxed text-muted-foreground">
              {note.excerpt}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Heart className="size-3.5" aria-hidden="true" />
              <span className="tabular">{formatCount(note.likeCount)}</span>
              <span className="sr-only">likes</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MessageSquare className="size-3.5" aria-hidden="true" />
              <span className="tabular">{formatCount(note.commentCount)}</span>
              <span className="sr-only">comments</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Share2 className="size-3.5" aria-hidden="true" />
              <span className="tabular">{formatCount(note.shareCount)}</span>
              <span className="sr-only">shares</span>
            </span>
            <span className="ml-auto hidden items-center gap-1 text-brand opacity-0 transition-opacity duration-200 group-hover:opacity-100 sm:inline-flex">
              Read note
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </span>
          </div>
        </div>
      </Link>
    </article>
  );
}
