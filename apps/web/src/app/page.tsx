'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { ArrowRight, BookOpen, Feather, Search, Sparkles } from 'lucide-react';
import type { NoteCategory } from '@emni/shared';
import { getPublicNotes } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { queryKeys } from '@/lib/query-keys';
import { useCursorPager, useDebouncedValue } from '@/lib/use-cursor-pager';
import { canWriteRole, categoryLabel } from '@/lib/labels';
import { usePublicEvents, type Announcement } from '@/lib/public-events';
import { NewNotesPill } from '@/components/notifications/new-notes-pill';
import { Reveal } from '@/components/motion/reveal';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { NoteCard } from '@/components/note-card';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { springs } from '@/lib/motion';

const CATEGORY_OPTIONS: { value: NoteCategory | 'ALL'; label: string }[] = [
  { value: 'ALL', label: 'Everything' },
  { value: 'DAILY', label: categoryLabel('DAILY') },
  { value: 'LONG_TERM', label: categoryLabel('LONG_TERM') },
];

function FeedSkeleton() {
  return (
    <div className="space-y-4" aria-hidden="true">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="surface p-5 sm:p-7">
          <div className="flex items-center gap-2.5">
            <Skeleton className="size-7 rounded-full" />
            <Skeleton className="h-3 w-28" />
            <Skeleton className="ml-auto h-5 w-16 rounded-full" />
          </div>
          <Skeleton className="mt-5 h-7 w-4/5" />
          <Skeleton className="mt-3 h-4 w-full max-w-xl" />
          <Skeleton className="mt-2 h-4 w-2/3 max-w-md" />
          <div className="mt-5 flex gap-4 border-t border-border/60 pt-4">
            <Skeleton className="h-3 w-10" />
            <Skeleton className="h-3 w-10" />
            <Skeleton className="h-3 w-10" />
          </div>
        </div>
      ))}
    </div>
  );
}

function FeedContent() {
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const pager = useCursorPager({ defaultLimit: 10 });

  const initialCategory = (searchParams.get('category') ?? 'ALL') as NoteCategory | 'ALL';
  const [category, setCategory] = useState<NoteCategory | 'ALL'>(
    CATEGORY_OPTIONS.some((option) => option.value === initialCategory) ? initialCategory : 'ALL',
  );
  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const debouncedSearch = useDebouncedValue(search, 350);
  const lastQuery = useRef(searchParams.get('q') ?? '');
  const [today, setToday] = useState('');
  const queryClient = useQueryClient();
  const feedTop = useRef<HTMLElement>(null);
  const [freshCount, setFreshCount] = useState(0);

  // New notes announced while reading: offer them with a soft pill instead of
  // shifting the feed under the reader's eyes.
  const onAnnounced = useCallback((announcement: Announcement) => {
    setFreshCount((current) => current + announcement.count);
  }, []);
  usePublicEvents(user?.id ?? null, onAnnounced);

  useEffect(() => {
    setToday(
      new Intl.DateTimeFormat(undefined, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(new Date()),
    );
  }, []);

  const { updateQuery } = pager;
  useEffect(() => {
    const next = debouncedSearch.trim();
    if (next === lastQuery.current) return;
    lastQuery.current = next;
    updateQuery({ q: next || null });
  }, [debouncedSearch, updateQuery]);

  const params = {
    limit: pager.limit,
    cursor: pager.cursor,
    category: category === 'ALL' ? undefined : category,
    q: debouncedSearch.trim() || undefined,
  };

  const feed = useQuery({
    queryKey: queryKeys.publicNotes(params),
    queryFn: ({ signal }) => getPublicNotes(params, signal),
    placeholderData: keepPreviousData,
  });

  const hasFilters = category !== 'ALL' || search.trim().length > 0;

  const handleCategory = (next: NoteCategory | 'ALL') => {
    setCategory(next);
    updateQuery({ category: next === 'ALL' ? null : next });
  };

  const showFresh = () => {
    setFreshCount(0);
    if (pager.page > 1) pager.reset();
    void queryClient.invalidateQueries({ queryKey: ['notes', 'public'] });
    const top = feedTop.current;
    if (top) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const y = top.getBoundingClientRect().top + window.scrollY - 88;
      window.scrollTo({ top: Math.max(0, y), behavior: reduced ? 'auto' : 'smooth' });
    }
  };

  const clearFilters = () => {
    setCategory('ALL');
    setSearch('');
    lastQuery.current = '';
    updateQuery({ category: null, q: null });
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />

      <main id="main" className="flex-1">
        <section className="relative overflow-hidden border-b border-border/70">
          <div className="pointer-events-none absolute inset-0 hero-glow" aria-hidden="true" />
          <div
            className="pointer-events-none absolute inset-0 paper-grain opacity-60"
            aria-hidden="true"
          />
          <Reveal className="relative mx-auto max-w-sheet px-4 pb-14 pt-12 sm:px-5 lg:px-8 lg:pb-20 lg:pt-20">
            <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-16">
              <div className="min-w-0 max-w-3xl">
                <p data-reveal className="eyebrow">
                  {today ? today : 'The public desk'}
                </p>
                <h1
                  data-reveal
                  className="mt-6 font-serif text-display-lg font-medium text-balance"
                >
                  Small notes,
                  <br />
                  long thoughts,
                  <br />
                  <span className="serif-italic text-brand">kept in the open.</span>
                </h1>
                <p
                  data-reveal
                  className="mt-6 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg"
                >
                  A quiet desk for daily jottings and longer pieces. Read freely, stay a while, and
                  leave a kind word when something lands.
                </p>

                <form
                  data-reveal
                  className="mt-9 flex w-full max-w-xl flex-col gap-2 sm:flex-row"
                  role="search"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const next = search.trim();
                    lastQuery.current = next;
                    updateQuery({ q: next || null });
                  }}
                >
                  <div className="relative min-w-0 flex-1">
                    <Search
                      className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <label htmlFor="feed-search" className="sr-only">
                      Search notes
                    </label>
                    <Input
                      id="feed-search"
                      name="q"
                      type="search"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Search titles and notes…"
                      autoComplete="off"
                      spellCheck={false}
                      className="h-12 rounded-full bg-card/90 pl-11 pr-4 shadow-soft"
                    />
                  </div>
                  <Button type="submit" className="h-12 rounded-full px-7">
                    Search
                  </Button>
                </form>
              </div>

              <aside data-reveal className="hidden lg:block" aria-label="About this desk">
                <div className="surface surface-hover relative p-6">
                  <p className="serif-italic text-xl leading-snug text-foreground">
                    Two kinds of writing live here.
                  </p>
                  <dl className="mt-5 space-y-4 text-sm">
                    <div>
                      <dt className="flex items-center justify-between gap-2">
                        <span className="font-medium">{categoryLabel('DAILY')}</span>
                        <span className="text-2xs text-muted-foreground">A few minutes</span>
                      </dt>
                      <dd className="mt-1 leading-relaxed text-muted-foreground">
                        One small observation, kept brief. Most days bring one.
                      </dd>
                    </div>
                    <div className="border-t border-border/70 pt-4">
                      <dt className="flex items-center justify-between gap-2">
                        <span className="font-medium">{categoryLabel('LONG_TERM')}</span>
                        <span className="text-2xs text-muted-foreground">A cup of tea</span>
                      </dt>
                      <dd className="mt-1 leading-relaxed text-muted-foreground">
                        An idea given room to grow, shared when it is ready.
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-5 flex items-center gap-2 border-t border-border/70 pt-4 text-2xs leading-relaxed text-muted-foreground">
                    <Feather className="size-3.5 text-brand" aria-hidden="true" />
                    Every note here was written by a person, slowly.
                  </p>
                </div>
              </aside>
            </div>
          </Reveal>
        </section>

        <section
          ref={feedTop}
          className="mx-auto max-w-sheet px-4 py-10 sm:px-5 lg:px-8 lg:py-14"
          aria-labelledby="feed-title"
        >
          <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-16">
            <div className="min-w-0">
              <NewNotesPill count={freshCount} onShow={showFresh} className="-mt-4 mb-4" />
              <div className="flex flex-col gap-4 pb-6 sm:flex-row sm:items-end sm:justify-between">
                <div className="min-w-0">
                  <h2 id="feed-title" className="font-serif text-3xl font-medium tracking-tight">
                    Latest from the desk
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground" aria-live="polite">
                    {feed.isFetching && !feed.isPending
                      ? 'Turning the pages…'
                      : hasFilters
                        ? 'Showing the notes that match.'
                        : 'Newest first, still warm from the desk.'}
                  </p>
                </div>

                <div
                  role="group"
                  aria-label="Filter notes by category"
                  className="flex flex-wrap items-center gap-1 rounded-full border border-border/70 bg-card/70 p-1 shadow-soft"
                >
                  {CATEGORY_OPTIONS.map((option) => {
                    const active = category === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => handleCategory(option.value)}
                        aria-pressed={active}
                        className={cn(
                          'relative min-h-11 rounded-full px-4 text-sm transition-colors duration-200 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:active:scale-100',
                          active
                            ? 'font-medium text-brand-foreground'
                            : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
                        )}
                      >
                        {active && (
                          <motion.span
                            layoutId="feed-category-active"
                            transition={springs.snappy}
                            aria-hidden="true"
                            className="absolute inset-0 rounded-full bg-brand shadow-sm"
                          />
                        )}
                        <span className="relative">{option.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div aria-busy={feed.isFetching} className="mt-1">
                {feed.isPending && <FeedSkeleton />}

                {feed.isError && !feed.isPending && (
                  <QueryError
                    error={feed.error}
                    onRetry={() => void feed.refetch()}
                    className="my-8"
                  />
                )}

                {!feed.isPending && !feed.isError && feed.data && feed.data.items.length === 0 && (
                  <EmptyState
                    icon={hasFilters ? Search : BookOpen}
                    title={hasFilters ? 'Nothing matches, yet.' : 'The desk is quiet today.'}
                    description={
                      hasFilters
                        ? 'Try a softer phrase, or clear the filters to see everything shared so far.'
                        : 'No notes have been shared yet. The first one will settle here as soon as it is ready.'
                    }
                    className="my-8"
                    action={
                      hasFilters ? (
                        <Button variant="outline" onClick={clearFilters}>
                          Clear filters
                        </Button>
                      ) : (
                        <Button asChild variant="outline">
                          <Link href="/register">Write the first one</Link>
                        </Button>
                      )
                    }
                  />
                )}

                {!feed.isPending && !feed.isError && feed.data && feed.data.items.length > 0 && (
                  <>
                    <Reveal
                      className="space-y-4"
                      replayKey={`${pager.page}:${feed.data.items[0]?.id ?? ''}`}
                      stagger={0.07}
                    >
                      {feed.data.items.map((note, index) => (
                        <NoteCard
                          key={note.id}
                          note={note}
                          index={(pager.page - 1) * pager.limit + index}
                        />
                      ))}
                    </Reveal>
                    <Pagination
                      page={pager.page}
                      pageSize={pager.limit}
                      pageSizeOptions={[10, 20, 30]}
                      canPrev={pager.canPrev}
                      canNext={feed.data.pageInfo.hasNext}
                      onPrev={pager.prev}
                      onNext={() => pager.next(feed.data?.pageInfo.nextCursor ?? null)}
                      onPageSize={pager.setLimit}
                      disabled={feed.isFetching}
                      itemLabel="Notes"
                      className="mt-8"
                    />
                  </>
                )}
              </div>
            </div>

            <aside className="hidden lg:block" aria-label="Desk notes">
              <div className="sticky top-24 space-y-6">
                {!user ? (
                  <div className="surface p-5">
                    <p className="font-serif text-xl font-medium tracking-tight">
                      Have something to say?
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      Sign in to like, comment and share. Writers get a desk of their own, a gentle
                      queue and a record of everything they send.
                    </p>
                    <div className="mt-4 flex flex-col gap-2">
                      <Button asChild size="sm">
                        <Link href="/login">
                          Sign in
                          <ArrowRight className="size-4" aria-hidden="true" />
                        </Link>
                      </Button>
                      <Button asChild variant="outline" size="sm">
                        <Link href="/register">Open a desk</Link>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="surface p-5">
                    <p className="font-serif text-xl font-medium tracking-tight [overflow-wrap:anywhere]">
                      Welcome back, {user.name.split(' ')[0]}.
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      {canWriteRole(user.role)
                        ? 'Your drafts, your queue and everything you have shared are waiting.'
                        : 'Read as long as you like. Your likes and comments are saved to you.'}
                    </p>
                    <Button asChild size="sm" className="mt-4">
                      <Link
                        href={
                          user.role === 'ADMIN'
                            ? '/moderation/review'
                            : canWriteRole(user.role)
                              ? '/dashboard'
                              : '/profile'
                        }
                      >
                        {user.role === 'ADMIN'
                          ? 'Open the admin desk'
                          : canWriteRole(user.role)
                            ? 'Open your desk'
                            : 'Your profile'}
                        <ArrowRight className="size-4" aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                )}

                <div className="rounded-2xl border border-dashed border-border p-5">
                  <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                    <Sparkles className="size-3.5 text-brand" aria-hidden="true" />A note on reading
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    Reading is open to everyone. Liking, commenting and sharing ask you to sign in,
                    so the writer knows who stopped by.
                  </p>
                </div>
              </div>
            </aside>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-sheet px-4 py-20 sm:px-5 lg:px-8">
          <FeedSkeleton />
        </div>
      }
    >
      <FeedContent />
    </Suspense>
  );
}
