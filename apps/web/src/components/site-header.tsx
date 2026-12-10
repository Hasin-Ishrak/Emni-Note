'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { cn } from '@/lib/utils';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { Button } from '@/components/ui/button';
import { UserMenu } from '@/components/user-menu';

export function SiteHeader() {
  const pathname = usePathname();
  const { user, isLoading } = useAuth();

  const deskHref = user?.role === 'ADMIN' ? '/admin/review' : '/dashboard';

  return (
    <header className="border-b border-border/80">
      <div className="mx-auto flex min-h-20 max-w-sheet items-center justify-between gap-4 px-5 py-3 lg:px-8">
        <Link
          href="/"
          className="group flex items-baseline gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
          aria-label="Emni notes desk, home"
        >
          <span className="font-serif text-[1.9rem] font-medium leading-none tracking-tightest">
            Emni
          </span>
          <span className="hidden border-l border-border pl-2.5 text-2xs leading-tight text-muted-foreground sm:block">
            notes
            <br />
            desk
          </span>
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-1 sm:gap-2">
          <Link
            href="/"
            aria-current={pathname === '/' ? 'page' : undefined}
            className={cn(
              'hidden min-h-11 items-center rounded-lg px-3 text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground sm:inline-flex',
              pathname === '/' && 'text-foreground',
            )}
          >
            Reading
          </Link>
          {user && user.role !== 'VIEWER' && (
            <Link
              href={deskHref}
              className="hidden min-h-11 items-center rounded-lg px-3 text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground sm:inline-flex"
            >
              {user.role === 'ADMIN' ? 'Administration' : 'Your desk'}
            </Link>
          )}
          <ThemeToggle />
          {isLoading ? (
            <div className="size-11 animate-pulse rounded-full bg-muted" aria-hidden="true" />
          ) : user ? (
            <UserMenu />
          ) : (
            <>
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link href="/login">Sign in</Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/register">Open a desk</Link>
              </Button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
