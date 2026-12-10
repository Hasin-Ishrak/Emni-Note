import Link from 'next/link';
import { ArrowLeft, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';

export const metadata = { title: 'Not found' };

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-start justify-center px-6">
      <span className="label">404 · Off the shelf</span>
      <h1 className="mt-3 font-serif text-4xl font-medium tracking-tight sm:text-5xl">
        This page is not on the desk.
      </h1>
      <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
        The note may have been unpublished, removed, or never written. The public shelf only shows
        work that has been approved.
      </p>
      <div className="mt-7 flex flex-wrap gap-3">
        <Button asChild>
          <Link href="/">
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to reading
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/dashboard">
            <SearchX className="size-4" aria-hidden="true" />
            Open your desk
          </Link>
        </Button>
      </div>
    </main>
  );
}
