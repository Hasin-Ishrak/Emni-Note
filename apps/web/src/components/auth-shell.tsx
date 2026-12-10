import Link from 'next/link';
import type { ReactNode } from 'react';
import { ThemeToggle } from '@/components/ui/theme-toggle';

interface AuthShellProps {
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
  sideTitle?: string;
}

export function AuthShell({ title, description, children, footer, sideTitle }: AuthShellProps) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden border-r border-border bg-card/40 lg:flex lg:flex-col lg:justify-between lg:p-10">
        <div className="pointer-events-none absolute inset-0 paper-grain opacity-80" aria-hidden="true" />
        <div className="relative">
          <Link
            href="/"
            className="inline-flex items-baseline gap-2.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
          >
            <span className="font-serif text-3xl font-medium tracking-tightest">Emni</span>
            <span className="border-l border-border pl-2.5 text-2xs leading-tight text-muted-foreground">
              notes
              <br />
              desk
            </span>
          </Link>
        </div>

        <div className="relative max-w-md">
          <p className="font-serif text-[2.9rem] font-medium leading-[1.02] tracking-tightest text-balance">
            {sideTitle ?? 'A quiet place for work that wants to be read.'}
          </p>
          <p className="mt-6 text-sm leading-relaxed text-muted-foreground">
            Write in a rich editor, send a note to your ten-slot queue, and watch it move through
            review to the public shelf. No dashboards full of noise.
          </p>
          <div className="mt-10 space-y-3 border-t border-border pt-6 text-sm">
            {[
              ['Write', 'Draft daily notes and longer essays in place.'],
              ['Queue', 'Ten slots, visible progress, no silent publishing.'],
              ['Review', 'An administrator reads every note before it goes live.'],
            ].map(([label, copy]) => (
              <div key={label} className="grid grid-cols-[5rem_1fr] gap-3">
                <span className="font-medium text-foreground">{label}</span>
                <span className="leading-relaxed text-muted-foreground">{copy}</span>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-2xs text-muted-foreground">
          Reading is open. Writing needs an account.
        </p>
      </aside>

      <main id="main" className="flex min-h-dvh flex-col px-5 py-6 sm:px-8 lg:px-14">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="font-serif text-2xl font-medium tracking-tight lg:invisible"
            aria-label="Emni home"
          >
            Emni
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="inline-flex min-h-11 items-center rounded-sm px-3 text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              Back to reading
            </Link>
            <ThemeToggle />
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          <div className="border-t-2 border-brand pt-6">
            <h1 className="font-serif text-4xl font-medium tracking-tight text-balance">{title}</h1>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{description}</p>
            <div className="mt-8">{children}</div>
            <div className="mt-7 border-t border-border pt-5 text-sm text-muted-foreground">
              {footer}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
