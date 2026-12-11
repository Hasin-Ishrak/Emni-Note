'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, BookX, CalendarDays, UserRound } from 'lucide-react';
import { getPublicNote, isApiError } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import { formatCount, formatDate, readingMinutes, wordCount } from '@/lib/format';
import { initials } from '@/lib/utils';
import { categoryLongLabel } from '@/lib/labels';
import { fadeUpStagger, gsap, motionTokens, useMotion } from '@/lib/motion';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { CategoryBadge } from '@/components/status-badge';
import { LikeButton } from '@/components/notes/like-button';
import { ShareDialog } from '@/components/notes/share-dialog';
import { CommentsSection } from '@/components/notes/comments-section';
import { NoteGallery } from '@/components/notes/note-gallery';
import { HideNoteButton } from '@/components/moderation/hide-note-button';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

function ArticleSkeleton() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-14 sm:px-5 lg:px-8" aria-hidden="true">
      <div className="flex gap-2">
        <Skeleton className="h-5 w-20 rounded-full" />
        <Skeleton className="h-5 w-24 rounded-full" />
      </div>
      <Skeleton className="mt-8 h-12 w-full" />
      <Skeleton className="mt-3 h-12 w-4/5" />
      <Skeleton className="mt-8 h-5 w-2/3" />
      <div className="mt-8 flex items-center gap-3 border-t border-border/60 pt-5">
        <Skeleton className="size-9 rounded-full" />
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-4 w-24" />
      </div>
      <div className="mt-12 max-w-prose space-y-4">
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
  const articleRef = useRef<HTMLElement>(null);

  useMotion(
    ({ reduced }) => {
      if (!articleRef.current) return;
      const timeline = fadeUpStagger('[data-motion="head"]', { reduced, stagger: 0.08, y: 16 });
      if (!reduced) {
        timeline.fromTo(
          '[data-motion="rule"]',
          { scaleX: 0, transformOrigin: '0% 50%' },
          { scaleX: 1, duration: 0.8, ease: motionTokens.ease },
          '-=0.4',
        );
        gsap.fromTo(
          '[data-motion="body"]',
          { autoAlpha: 0, y: 10 },
          {
            autoAlpha: 1,
            y: 0,
            duration: 0.7,
            delay: 0.25,
            ease: motionTokens.easeSoft,
            clearProps: 'transform',
          },
        );
      }
    },
    { scope: articleRef, dependencies: [note?.id] },
  );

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
          <div className="mx-auto flex max-w-xl flex-col items-start px-4 py-24 sm:px-5 lg:px-8">
            <span className="flex size-12 items-center justify-center rounded-full bg-brand-soft text-brand ring-1 ring-brand/15">
              <BookX className="size-5" aria-hidden="true" />
            </span>
            <h1 className="mt-6 font-serif text-display-sm font-medium">
              This note has slipped off the desk.
            </h1>
            <p className="mt-3 text-base leading-relaxed text-muted-foreground">
              It may have been taken down, or the link may have a letter out of place. Everything
              else is still here to read.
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
          <div className="mx-auto max-w-2xl px-4 py-16 sm:px-5 lg:px-8">
            <QueryError error={noteQuery.error} onRetry={() => void noteQuery.refetch()} />
          </div>
        )}

        {note && (
          <div className="mx-auto max-w-sheet px-4 pb-16 pt-6 sm:px-5 lg:px-8 lg:pt-10">
            <nav
              aria-label="Breadcrumb"
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <Link
                href="/"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                All notes
              </Link>
              <span className="text-2xs text-muted-foreground">
                {categoryLongLabel(note.category)}
              </span>
            </nav>

            <div className="mt-6 grid gap-12 lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-20">
              <article ref={articleRef} aria-labelledby="note-title" className="min-w-0">
                <header className="max-w-3xl">
                  <div data-motion="head" className="flex flex-wrap items-center gap-2.5">
                    <CategoryBadge category={note.category} />
                    <span className="text-2xs text-muted-foreground">
                      {readingMinutes(wordCount(note.content))} min read
                    </span>
                  </div>
                  <h1
                    id="note-title"
                    data-motion="head"
                    className="mt-5 font-serif text-display-md font-medium text-balance [overflow-wrap:anywhere]"
                  >
                    {note.title}
                  </h1>
                  {note.excerpt && (
                    <p
                      data-motion="head"
                      className="mt-5 max-w-2xl font-serif text-lg italic leading-relaxed text-muted-foreground [overflow-wrap:anywhere] sm:text-xl"
                    >
                      {note.excerpt}
                    </p>
                  )}

                  <span
                    data-motion="rule"
                    aria-hidden="true"
                    className="mt-8 block h-px w-full bg-border"
                  />
                  <div
                    data-motion="head"
                    className="flex flex-wrap items-center gap-x-5 gap-y-3 pt-5 text-sm"
                  >
                    <span className="inline-flex min-w-0 max-w-full items-center gap-2.5">
                      <span
                        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-2xs font-semibold text-brand ring-1 ring-brand/15"
                        aria-hidden="true"
                      >
                        {initials(note.author.name)}
                      </span>
                      <span className="min-w-0 truncate font-medium">{note.author.name}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <CalendarDays className="size-3.5" aria-hidden="true" />
                      <time dateTime={note.publishedAt ?? note.createdAt}>
                        {formatDate(note.publishedAt ?? note.createdAt)}
                      </time>
                    </span>
                  </div>
                </header>

                <div
                  data-motion="body"
                  className="mt-6 flex flex-wrap items-center gap-2 rounded-2xl border border-border/70 bg-card/60 p-2 sm:inline-flex"
                >
                  <LikeButton noteId={note.id} initialCount={note.likeCount} />
                  <ShareDialog noteId={note.id} title={note.title} initialCount={note.shareCount} />
                  <HideNoteButton noteId={note.id} title={note.title} />
                </div>

                <div
                  data-motion="body"
                  className="prose-note mt-10 max-w-prose"
                  dangerouslySetInnerHTML={{ __html: note.content }}
                />
                <NoteGallery images={note.attachments} title={note.title} />

                <div className="mt-14 flex max-w-prose flex-col gap-3 border-t border-border pt-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                  <p className="min-w-0 [overflow-wrap:anywhere]">
                    Written by{' '}
                    <span className="font-medium text-foreground">{note.author.name}</span>
                    {note.publishedAt ? `, published ${formatDate(note.publishedAt)}` : ''}.
                  </p>
                  <Link
                    href="/"
                    className="inline-flex min-h-11 items-center gap-2 text-brand underline decoration-brand/40 underline-offset-4 hover:decoration-brand"
                  >
                    Keep reading
                    <ArrowLeft className="size-4 rotate-180" aria-hidden="true" />
                  </Link>
                </div>

                <div className="mt-14 max-w-prose">
                  <CommentsSection
                    noteId={note.id}
                    commentCount={note.commentCount}
                    notePath={`/notes/${note.id}`}
                  />
                </div>
              </article>

              <aside className="hidden lg:block" aria-label="Note details">
                <div className="sticky top-24 space-y-6">
                  <div className="border-t-2 border-brand pt-4">
                    <p className="text-2xs text-muted-foreground">Filed under</p>
                    <p className="mt-1 font-serif text-lg">{categoryLongLabel(note.category)}</p>
                  </div>
                  <dl className="space-y-4 border-t border-border pt-4 text-sm">
                    <div>
                      <dt className="flex items-center gap-1.5 text-2xs text-muted-foreground">
                        <UserRound className="size-3" aria-hidden="true" />
                        Author
                      </dt>
                      <dd className="mt-1 font-medium [overflow-wrap:anywhere]">
                        {note.author.name}
                      </dd>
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
                        <p className="font-serif text-xl tabular">{formatCount(Number(value))}</p>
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
