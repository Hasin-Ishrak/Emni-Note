'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // The API log holds the full stack; this is the client-side hint.
    console.error('Unhandled UI error', error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-start justify-center px-6">
      <span className="label">Something broke</span>
      <h1 className="mt-3 font-serif text-4xl font-medium tracking-tight sm:text-5xl">
        The desk hit a snag.
      </h1>
      <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
        Nothing was lost. Try the action again; if it keeps failing, quote this reference to an
        administrator.
      </p>
      {error.digest ? (
        <p className="mt-2 font-mono text-2xs text-muted-foreground">reference {error.digest}</p>
      ) : null}
      <div className="mt-7 flex flex-wrap gap-3">
        <Button onClick={reset}>
          <RotateCcw className="size-4" aria-hidden="true" />
          Try again
        </Button>
        <Button asChild variant="outline">
          <Link href="/">Back to the shelf</Link>
        </Button>
      </div>
    </main>
  );
}
