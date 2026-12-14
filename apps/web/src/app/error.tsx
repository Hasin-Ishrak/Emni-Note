'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeft, CloudAlert, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // The API log holds the full stack; this is the client side hint.
    console.error('Unhandled UI error', error);
  }, [error]);

  return (
    <main id="main" className="relative flex min-h-dvh items-center overflow-hidden">
      <div className="pointer-events-none absolute inset-0 hero-glow" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-0 paper-grain opacity-50" aria-hidden="true" />
      <div className="relative mx-auto flex w-full max-w-xl animate-fade-up flex-col items-start px-4 py-20 sm:px-6 motion-reduce:animate-none">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-soft text-brand shadow-glow ring-1 ring-brand/15">
          <CloudAlert className="size-5" aria-hidden="true" />
        </span>
        <p className="eyebrow mt-8">Something broke</p>
        <h1 className="mt-4 font-serif text-display-md font-medium text-balance">
          The desk hit a snag.
        </h1>
        <p className="mt-5 text-base leading-relaxed text-muted-foreground">
          Nothing was lost. Try again in a moment. If it keeps happening, share the reference below
          with an admin.
        </p>
        {error.digest ? (
          <p className="mt-3 font-mono text-2xs text-muted-foreground">Reference {error.digest}</p>
        ) : null}
        <div className="mt-8 flex flex-wrap gap-3">
          <Button onClick={reset}>
            <RotateCcw className="size-4" aria-hidden="true" />
            Try again
          </Button>
          <Button asChild variant="outline">
            <Link href="/">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to reading
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
