'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { canWriteRole } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { Button } from '@/components/ui/button';
import { UserMenu } from '@/components/user-menu';
import { NotificationBell } from '@/components/notifications/notification-bell';

export function SiteHeader() {
  const pathname = usePathname();
  const { user, isLoading } = useAuth();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const deskHref = user?.role === 'ADMIN' ? '/moderation/review' : '/dashboard';
  const showDesk = Boolean(user && (canWriteRole(user.role) || user.role === 'ADMIN'));

  return (
    <header
      className={cn(
        'sticky top-0 z-40 border-b transition-[background-color,border-color,box-shadow] duration-300',
        scrolled
          ? 'border-border/70 bg-background/85 shadow-[0_8px_30px_-24px_hsl(var(--foreground)/0.4)] backdrop-blur-md supports-[backdrop-filter]:bg-background/70'
          : 'border-transparent bg-background',
      )}
    >
      <div className="mx-auto flex h-16 max-w-sheet items-center justify-between gap-3 px-4 sm:h-[4.5rem] sm:px-5 lg:px-8">
        <Link
          href="/"
          className="group flex min-w-0 items-baseline gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
          aria-label="Emni writing desk, home"
        >
          <span className="font-serif text-[1.75rem] font-medium leading-none tracking-tightest transition-colors group-hover:text-brand sm:text-[1.9rem]">
            Emni
          </span>
          <span className="hidden border-l border-border pl-2.5 text-2xs leading-tight text-muted-foreground sm:block">
            writing
            <br />
            desk
          </span>
        </Link>

        <nav aria-label="Primary" className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <Link
            href="/"
            aria-current={pathname === '/' ? 'page' : undefined}
            className={cn(
              'relative hidden min-h-11 items-center rounded-lg px-3 text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground sm:inline-flex',
              pathname === '/' &&
                'text-foreground after:absolute after:inset-x-3 after:bottom-1.5 after:h-px after:bg-brand',
            )}
          >
            Read
          </Link>
          {showDesk && user && (
            <Link
              href={deskHref}
              className="hidden min-h-11 items-center rounded-lg px-3 text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground sm:inline-flex"
            >
              {user.role === 'ADMIN' ? 'Admin desk' : 'Your desk'}
            </Link>
          )}
          <ThemeToggle />
          {user && <NotificationBell />}
          {isLoading ? (
            <div className="size-11 animate-pulse rounded-full bg-muted" aria-hidden="true" />
          ) : user ? (
            <UserMenu />
          ) : (
            <>
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link href="/login">Sign in</Link>
              </Button>
              <Button asChild size="sm" className="rounded-full px-4">
                <Link href="/register">Start writing</Link>
              </Button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
