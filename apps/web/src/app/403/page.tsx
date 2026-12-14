import Link from 'next/link';
import { ArrowLeft, KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';

export const metadata = { title: 'Not your room' };

export default function ForbiddenPage() {
  return (
    <main id="main" className="relative flex min-h-dvh items-center overflow-hidden">
      <div className="pointer-events-none absolute inset-0 hero-glow" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-0 paper-grain opacity-50" aria-hidden="true" />
      <div className="relative mx-auto flex w-full max-w-xl animate-fade-up flex-col items-start px-4 py-20 sm:px-6 motion-reduce:animate-none">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-soft text-brand shadow-glow ring-1 ring-brand/15">
          <KeyRound className="size-5" aria-hidden="true" />
        </span>
        <p className="eyebrow mt-8">Error 403</p>
        <h1 className="mt-4 font-serif text-display-md font-medium text-balance">
          This room belongs to another desk.
        </h1>
        <p className="mt-5 text-base leading-relaxed text-muted-foreground">
          Your account cannot open this page. Viewers read and comment, authors write and send,
          moderators look after what gets shared, and admins look after everyone.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to reading
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/profile">Your profile</Link>
          </Button>
        </div>
        <p className="mt-8 text-sm leading-relaxed text-muted-foreground">
          Think this is a mistake? Ask an admin to check your role.
        </p>
      </div>
    </main>
  );
}
