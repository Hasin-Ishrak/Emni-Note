'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { ArrowRight, BookOpen, Search, Sparkles } from 'lucide-react';
import type { NoteCategory } from '@emni/shared';
import { getPublicNotes } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { queryKeys } from '@/lib/query-keys';
import { useCursorPager, useDebouncedValue } from '@/lib/use-cursor-pager';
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

const CATEGORY_OPTIONS: { value: NoteCategory | 'ALL'; label: string }[] = [
  { value: 'ALL', label: 'Everything' },
  { value: 'DAILY', label: 'Daily' },
  { value: 'LONG_TERM', label: 'Long-term' },
];

function FeedSkeleton() {
  return (
    <div aria-hidden="true">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="border-b border-border/80 py-7">
          <div className="grid gap-3 sm:grid-cols-[6rem_minmax(0,1fr)] sm:gap-6">
            <Skeleton className="h-3 w-20" />
            <div className="space-y-3">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-7 w-4/5" />
              <Skeleton className="h-4 w-full max-w-xl" />
              <Skeleton className="h-4 w-2/3 max-w-md" />
            </div>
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
        <section className="relative overflow-hidden border-b border-border/80">
          <div className="pointer-events-none absolute inset-0 paper-grain opacity-70" aria-hidden="true" />
          <div className="relative mx-auto max-w-sheet px-5 pb-12 pt-14 lg:px-8 lg:pb-16 lg:pt-20">
            <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-16">
              <div className="max-w-3xl">
                <p className="flex items-center gap-3 text-xs font-medium text-muted-foreground">
                  <span aria-hidden="true" className="h-px w-8 bg-brand" />
                  The public desk
                </p>
                <h1 className="mt-5 font-serif text-[2.75rem] font-medium leading-[0.98] tracking-tightest text-balance sm:text-6xl lg:text-[4.6rem]">
                  Small notes,
                  <br />
                  long thoughts,
                  <br />
                  kept in the open.
                </h1>
                <p className="mt-6 max-w-xl text-base leading-relaxed text-muted-foreground">
                  A working desk for daily jottings and long-form pieces, written and published
                  with care.
                </p>

                <form
                  className="mt-8 flex w-full max-w-xl flex-col gap-2 sm:flex-row"
                  role="search"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const next = search.trim();
                    lastQuery.current = next;
                    updateQuery({ q: next || null });
                  }}
                >
                  <div className="relative flex-1">
                    <Search
                      className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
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
                      className="h-12 bg-card/80 pl-10"
                    />
                  </div>
                  <Button type="submit" className="h-12 px-6">
                    Search
                  </Button>
                </form>
              </div>

              <aside className="hidden lg:block" aria-label="About this desk">
                <div className="relative rounded-xl border border-border bg-card/70 p-6 shadow-paper transition-all duration-300 hover:-translate-y-1 hover:shadow-lift">
                  <span
                    aria-hidden="true"
                    className="absolute -top-[7px] left-6 h-[13px] w-[13px] rotate-45 rounded-tl-[2px] border-l border-t border-border bg-card"
                  />
                  <p className="serif-italic text-lg leading-snug text-foreground">
                    Two kinds of work live here.
                  </p>
                  <dl className="mt-5 space-y-4 text-sm">
                    <div>
                      <dt className="flex items-center justify-between gap-2">
                        <span className="font-medium">Daily</span>
                        <span className="text-2xs text-muted-foreground">Short</span>
                      </dt>
                      <dd className="mt-1 leading-relaxed text-muted-foreground">
                        One observation, kept brief. Published most days.
                      </dd>
                    </div>
                    <div className="border-t border-border/70 pt-4">
                      <dt className="flex items-center justify-between gap-2">
                        <span className="font-medium">Long-term</span>
                        <span className="text-2xs text-muted-foreground">Longer</span>
                      </dt>
                      <dd className="mt-1 leading-relaxed text-muted-foreground">
                        An idea given room to develop, published when it is ready.
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-5 border-t border-border/70 pt-4 text-2xs leading-relaxed text-muted-foreground">
                    {today ? `Today is ${today}.` : '\u00A0'}
                  </p>
                </div>
              </aside>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-sheet px-5 py-10 lg:px-8 lg:py-14" aria-labelledby="feed-title">
          <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-16">
            <div className="min-w-0">
              <div className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 id="feed-title" className="font-serif text-2xl font-medium tracking-tight">
                    Latest from the desk
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground" aria-live="polite">
                    {feed.isFetching && !feed.isPending
                      ? 'Updating the shelf…'
                      : hasFilters
                        ? 'Showing filtered notes.'
                        : 'Fresh from the desk.'}
                  </p>
                </div>

                <div
                  role="group"
                  aria-label="Filter notes by category"
                  className="flex flex-wrap items-center gap-1"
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
                          'min-h-11 rounded-lg border px-3.5 text-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                          active
                            ? 'border-brand bg-brand-soft font-medium text-brand shadow-sm'
                            : 'border-transparent text-muted-foreground hover:border-border hover:bg-muted/50 hover:text-foreground',
                        )}
                      >
                        {option.label}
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
                    title={hasFilters ? 'Nothing on the shelf matches.' : 'The desk is quiet.'}
                    description={
                      hasFilters
                        ? 'Try a different phrase, or clear the filters to see everything published so far.'
                        : 'No notes have been published yet. The first one will appear here as soon as it is ready.'
                    }
                    className="my-8"
                    action={
                      hasFilters ? (
                        <Button variant="outline" onClick={clearFilters}>
                          Clear filters
                        </Button>
                      ) : (
                        <Button asChild variant="outline">
                          <Link href="/login">Sign in to your desk</Link>
                        </Button>
                      )
                    }
                  />
                )}

                {!feed.isPending && !feed.isError && feed.data && feed.data.items.length > 0 && (
                  <>
                    <div className="border-t border-border/80">
                      {feed.data.items.map((note, index) => (
                        <NoteCard key={note.id} note={note} index={index} />
                      ))}
                    </div>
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
              <div className="sticky top-8 space-y-8">
                {!user ? (
                  <div className="border-t-2 border-brand pt-5">
                    <p className="font-serif text-xl font-medium tracking-tight">
                      Have notes of your own?
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      Sign in to like, comment, and share. Authors get a desk of their own and a
                      publishing history.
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
                  <div className="border-t-2 border-brand pt-5">
                    <p className="font-serif text-xl font-medium tracking-tight">
                      Back to your desk.
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      Drafts, notes in review, and everything you have published.
                    </p>
                    <Button asChild size="sm" className="mt-4">
                      <Link href={user.role === 'ADMIN' ? '/admin/review' : '/dashboard'}>
                        {user.role === 'ADMIN' ? 'Open administration' : 'Open your desk'}
                        <ArrowRight className="size-4" aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                )}

                <div className="border border-border bg-card/50 p-5">
                  <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                    <Sparkles className="size-3.5 text-brand" aria-hidden="true" />
                    A note on reading
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    Reading is open to everyone. Liking, commenting, and sharing need a sign-in so
                    the desk knows who stopped by.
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
        <div className="mx-auto max-w-sheet px-5 py-20 lg:px-8">
          <FeedSkeleton />
        </div>
      }
    >
      <FeedContent />
    </Suspense>
  );
}
