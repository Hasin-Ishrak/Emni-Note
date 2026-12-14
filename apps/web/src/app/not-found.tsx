import Link from 'next/link';
import { ArrowLeft, Compass } from 'lucide-react';
import { Button } from '@/components/ui/button';

export const metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <main id="main" className="relative flex min-h-dvh items-center overflow-hidden">
      <div className="pointer-events-none absolute inset-0 hero-glow" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-0 paper-grain opacity-50" aria-hidden="true" />
      <div className="relative mx-auto flex w-full max-w-xl animate-fade-up flex-col items-start px-4 py-20 sm:px-6 motion-reduce:animate-none">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-soft text-brand shadow-glow ring-1 ring-brand/15">
          <Compass className="size-5" aria-hidden="true" />
        </span>
        <p className="eyebrow mt-8">Error 404</p>
        <h1 className="mt-4 font-serif text-display-md font-medium text-balance">
          This page wandered off.
        </h1>
        <p className="mt-5 text-base leading-relaxed text-muted-foreground">
          The note may have been taken down, or it was never written. Only notes that are live
          appear here, so the rest of the desk is just a click away.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to reading
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/dashboard">Open your desk</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
