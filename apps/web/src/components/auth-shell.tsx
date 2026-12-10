import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { ThemeToggle } from '@/components/ui/theme-toggle';

interface AuthShellProps {
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
  sideTitle?: string;
}

export function AuthShell({ title, description, children, footer }: AuthShellProps) {
  return (
    <main id="main" className="relative flex min-h-dvh flex-col overflow-hidden">
      <div className="pointer-events-none absolute inset-0 paper-grain opacity-70" aria-hidden="true" />

      <div className="relative flex items-center justify-between gap-4 px-5 py-5 sm:px-8">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to reading
        </Link>
        <ThemeToggle />
      </div>

      <div className="relative flex flex-1 items-center justify-center px-5 pb-16 pt-4 sm:px-8">
        <div className="w-full max-w-md">
          <div className="rounded-2xl border border-border bg-card/85 p-6 shadow-paper sm:p-9">
            <div className="flex flex-col items-center text-center">
              <Link
                href="/"
                className="inline-flex items-baseline gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
                aria-label="Emni notes desk, home"
              >
                <span className="font-serif text-3xl font-medium leading-none tracking-tightest">
                  Emni
                </span>
                <span className="border-l border-border pl-2.5 text-2xs leading-tight text-muted-foreground">
                  notes
                  <br />
                  desk
                </span>
              </Link>

              <span className="mt-6 block h-1 w-10 rounded-full bg-brand" aria-hidden="true" />

              <h1 className="mt-5 font-serif text-[2.1rem] font-medium leading-[1.05] tracking-tightest text-balance">
                {title}
              </h1>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground">
                {description}
              </p>
            </div>

            <div className="mt-8 text-left">{children}</div>

            <div className="mt-7 border-t border-border pt-5 text-center text-sm leading-relaxed text-muted-foreground">
              {footer}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
