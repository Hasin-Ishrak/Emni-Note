import Link from 'next/link';
import { ArrowUpRight, Heart, MessageSquare, Share2 } from 'lucide-react';
import type { NoteSummaryDto } from '@emni/shared';
import { formatDate } from '@/lib/format';
import { initials } from '@/lib/utils';
import { CategoryBadge } from '@/components/status-badge';
import { CountUp } from '@/components/motion/count-up';

export function NoteCard({ note, index }: { note: NoteSummaryDto; index?: number }) {
  const published = note.publishedAt ?? note.createdAt;

  return (
    <article data-reveal className="group relative min-w-0">
      <Link
        href={`/notes/${note.id}`}
        className="surface surface-hover flex min-w-0 flex-col gap-4 p-5 outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:p-7"
        aria-label={`Read ${note.title}`}
      >
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[0.625rem] font-semibold text-brand ring-1 ring-brand/10"
              aria-hidden="true"
            >
              {initials(note.author.name)}
            </span>
            <span className="min-w-0 truncate text-sm font-medium text-foreground/85">
              {note.author.name}
            </span>
            <span aria-hidden="true" className="h-3 w-px shrink-0 bg-border" />
            <time
              dateTime={published}
              className="shrink-0 text-xs tabular-nums text-muted-foreground"
            >
              {formatDate(published)}
            </time>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {typeof index === 'number' && (
              <span className="hidden text-2xs tabular-nums text-muted-foreground/60 sm:inline">
                No. {String(index + 1).padStart(2, '0')}
              </span>
            )}
            <CategoryBadge category={note.category} />
          </div>
        </div>

        <div className="min-w-0">
          <h2 className="line-clamp-3 max-w-2xl font-serif text-[1.5rem] font-medium leading-[1.14] tracking-tight text-balance transition-colors duration-200 [overflow-wrap:anywhere] group-hover:text-brand sm:text-[1.8rem]">
            {note.title}
          </h2>

          {note.excerpt && (
            <p className="mt-2.5 line-clamp-3 max-w-2xl text-[0.95rem] leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
              {note.excerpt}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-border/60 pt-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 transition-colors duration-200 group-hover:text-foreground/80">
            <Heart className="size-3.5 transition-transform duration-200 ease-out group-hover:scale-110 motion-reduce:group-hover:scale-100" aria-hidden="true" />
            <CountUp value={note.likeCount} />
            <span className="sr-only">likes</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MessageSquare className="size-3.5" aria-hidden="true" />
            <CountUp value={note.commentCount} />
            <span className="sr-only">comments</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Share2 className="size-3.5" aria-hidden="true" />
            <CountUp value={note.shareCount} />
            <span className="sr-only">shares</span>
          </span>
          <span className="ml-auto inline-flex items-center gap-1 font-medium text-brand opacity-70 transition-[opacity,transform] duration-200 ease-out group-hover:translate-x-0.5 group-hover:opacity-100 motion-reduce:transform-none">
            Read
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </span>
        </div>
      </Link>
    </article>
  );
}
