'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, BookX, CalendarDays, Clock, UserRound } from 'lucide-react';
import { getPublicNote, isApiError } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import { formatDate, readingMinutes, wordCount } from '@/lib/format';
import { initials } from '@/lib/utils';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { CategoryBadge } from '@/components/status-badge';
import { LikeButton } from '@/components/notes/like-button';
import { ShareDialog } from '@/components/notes/share-dialog';
import { CommentsSection } from '@/components/notes/comments-section';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

function ArticleSkeleton() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-14 lg:px-8" aria-hidden="true">
      <Skeleton className="h-3 w-28" />
      <Skeleton className="mt-8 h-12 w-full" />
      <Skeleton className="mt-3 h-12 w-4/5" />
      <Skeleton className="mt-8 h-5 w-2/3" />
      <div className="mt-12 space-y-4">
        {Array.from({ length: 7 }).map((_, index) => (
          <Skeleton key={index} className={index % 3 === 2 ? 'h-4 w-3/4' : 'h-4 w-full'} />
        ))}
      </div>
    </div>
  );
}

export default function NotePage() {
  const params = useParams<{ id: string }>();
  const noteId = params.id;

  const noteQuery = useQuery({
    queryKey: queryKeys.publicNote(noteId),
    queryFn: ({ signal }) => getPublicNote(noteId, signal),
    retry: (failureCount, error) => {
      if (isApiError(error) && error.status === 404) return false;
      return failureCount < 1;
    },
  });

  const note = noteQuery.data;

  useEffect(() => {
    if (note) document.title = `${note.title} · Emni`;
  }, [note]);

  const notFound = isApiError(noteQuery.error) && noteQuery.error.status === 404;

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />

      <main id="main" className="flex-1">
        {noteQuery.isPending && <ArticleSkeleton />}

        {notFound && (
          <div className="mx-auto flex max-w-xl flex-col items-start px-5 py-24 lg:px-8">
            <span className="flex size-12 items-center justify-center rounded-xl border border-border bg-card text-brand shadow-sm">
              <BookX className="size-5" aria-hidden="true" />
            </span>
            <h1 className="mt-6 font-serif text-4xl font-medium tracking-tight">
              This note isn’t on the desk.
            </h1>
            <p className="mt-3 text-base leading-relaxed text-muted-foreground">
              It may have been removed, or the link may have a character out of place. The rest of
              the shelf is still here.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Button asChild>
                <Link href="/">
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  Back to reading
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/dashboard">Your desk</Link>
              </Button>
            </div>
          </div>
        )}

        {noteQuery.isError && !notFound && (
          <div className="mx-auto max-w-2xl px-5 py-16 lg:px-8">
            <QueryError error={noteQuery.error} onRetry={() => void noteQuery.refetch()} />
          </div>
        )}

        {note && (
          <div className="mx-auto max-w-sheet px-5 pb-16 pt-8 lg:px-8 lg:pt-12">
            <nav aria-label="Breadcrumb" className="flex flex-wrap items-center justify-between gap-3">
              <Link
                href="/"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                Reading
              </Link>
              <span className="text-2xs text-muted-foreground">
                {note.category === 'DAILY' ? 'Daily note' : 'Long-term work'}
              </span>
            </nav>

            <div className="mt-6 grid gap-12 lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-16">
              <article aria-labelledby="note-title" className="min-w-0">
                <header className="max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <CategoryBadge category={note.category} />
                    <span className="text-2xs text-muted-foreground">
                      {readingMinutes(wordCount(note.content))} min read
                    </span>
                  </div>
                  <h1
                    id="note-title"
                    className="mt-4 font-serif text-[2.4rem] font-medium leading-[1.03] tracking-tightest text-balance sm:text-5xl lg:text-[3.4rem]"
                  >
                    {note.title}
                  </h1>
                  {note.excerpt && (
                    <p className="mt-5 max-w-2xl font-serif text-lg leading-relaxed text-muted-foreground sm:text-xl">
                      {note.excerpt}
                    </p>
                  )}

                  <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-border pt-5 text-sm">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="flex size-8 items-center justify-center rounded-full border border-border bg-brand-soft text-2xs font-semibold text-brand"
                        aria-hidden="true"
                      >
                        {initials(note.author.name)}
                      </span>
                      <span className="font-medium">{note.author.name}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <CalendarDays className="size-3.5" aria-hidden="true" />
                      <time dateTime={note.publishedAt ?? note.createdAt}>
                        {formatDate(note.publishedAt ?? note.createdAt)}
                      </time>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <Clock className="size-3.5" aria-hidden="true" />
                      {readingMinutes(wordCount(note.content))} min
                    </span>
                  </div>
                </header>

                <div className="mt-7 flex flex-wrap items-center gap-2 border-y border-border py-4">
                  <LikeButton noteId={note.id} initialCount={note.likeCount} />
                  <ShareDialog
                    noteId={note.id}
                    title={note.title}
                    initialCount={note.shareCount}
                  />
                </div>

                <div
                  className="prose-note mt-10 max-w-prose"
                  dangerouslySetInnerHTML={{ __html: note.content }}
                />

                <div className="mt-12 flex flex-col gap-3 border-t border-border pt-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                  <p>
                    Written by <span className="font-medium text-foreground">{note.author.name}</span>
                    {note.publishedAt ? `, published ${formatDate(note.publishedAt)}` : ''}.
                  </p>
                  <Link
                    href="/"
                    className="inline-flex min-h-11 items-center gap-2 text-brand underline decoration-brand/40 underline-offset-4 hover:decoration-brand"
                  >
                    More from the desk
                    <ArrowLeft className="size-4 rotate-180" aria-hidden="true" />
                  </Link>
                </div>

                <div className="mt-12">
                  <CommentsSection
                    noteId={note.id}
                    commentCount={note.commentCount}
                    notePath={`/notes/${note.id}`}
                  />
                </div>
              </article>

              <aside className="hidden lg:block" aria-label="Note details">
                <div className="sticky top-8 space-y-6">
                  <div className="border-t-2 border-brand pt-4">
                    <p className="text-2xs text-muted-foreground">Filed under</p>
                    <p className="mt-1 font-serif text-lg">
                      {note.category === 'DAILY' ? 'Daily note' : 'Long-term work'}
                    </p>
                  </div>
                  <dl className="space-y-4 border-t border-border pt-4 text-sm">
                    <div>
                      <dt className="flex items-center gap-1.5 text-2xs text-muted-foreground">
                        <UserRound className="size-3" aria-hidden="true" />
                        Author
                      </dt>
                      <dd className="mt-1 font-medium">{note.author.name}</dd>
                    </div>
                    <div>
                      <dt className="text-2xs text-muted-foreground">Published</dt>
                      <dd className="mt-1">
                        <time dateTime={note.publishedAt ?? note.createdAt}>
                          {formatDate(note.publishedAt ?? note.createdAt)}
                        </time>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-2xs text-muted-foreground">Last edited</dt>
                      <dd className="mt-1">{formatDate(note.updatedAt)}</dd>
                    </div>
                  </dl>
                  <div className="grid grid-cols-3 gap-2 border-t border-border pt-4 text-center">
                    {[
                      ['Likes', note.likeCount],
                      ['Comments', note.commentCount],
                      ['Shares', note.shareCount],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <p className="font-serif text-xl tabular">{value}</p>
                        <p className="text-2xs text-muted-foreground">{label}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </aside>
            </div>
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
