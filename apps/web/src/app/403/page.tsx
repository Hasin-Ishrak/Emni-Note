import Link from 'next/link';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';

export const metadata = { title: 'Not allowed' };

export default function ForbiddenPage() {
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-start justify-center px-6">
      <span className="label">403 · Wrong desk</span>
      <h1 className="mt-3 font-serif text-4xl font-medium tracking-tight sm:text-5xl">
        This room is for another role.
      </h1>
      <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
        Your account does not have access to this page. Readers can browse the public shelf and
        comment; authors can write and queue; only administrators can review notes and manage
        people.
      </p>
      <div className="mt-7 flex flex-wrap gap-3">
        <Button asChild>
          <Link href="/">
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to the shelf
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/dashboard">Go to my desk</Link>
        </Button>
      </div>
      <p className="mt-6 inline-flex items-center gap-2 text-2xs text-muted-foreground">
        <ShieldAlert className="size-3.5" aria-hidden="true" />
        If you believe this is a mistake, ask an administrator to check your role.
      </p>
    </main>
  );
}
