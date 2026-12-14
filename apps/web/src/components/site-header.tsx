'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import { PenLine } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { canWriteRole } from '@/lib/labels';
import { springs } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { Button } from '@/components/ui/button';
import { UserMenu } from '@/components/user-menu';
import { NotificationBell } from '@/components/notifications/notification-bell';
import { BanBanner } from '@/components/account/ban-banner';

interface HeaderLink {
  href: string;
  label: string;
  active: boolean;
}

/**
 * Public header. Left: the wordmark. Right, in a fixed order on every page:
 * links, the bell (signed in), the theme menu, then the account avatar or
 * the sign in and register actions. The account ban notice sits right under it.
 */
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

  const links: HeaderLink[] = [{ href: '/', label: 'Read', active: pathname === '/' }];
  if (showDesk && user) {
    links.push({
      href: deskHref,
      label: user.role === 'ADMIN' ? 'Admin desk' : 'Your desk',
      active: pathname.startsWith(deskHref),
    });
  }

  return (
    <>
      <header
        className={cn(
          'sticky top-0 z-40 border-b transition-[background-color,border-color,box-shadow] duration-300',
          scrolled
            ? 'topbar-glass border-border/70 shadow-[0_8px_30px_-24px_hsl(var(--foreground)/0.4)]'
            : 'border-transparent bg-background',
        )}
      >
        <div className="mx-auto flex h-16 max-w-sheet items-center justify-between gap-3 px-4 sm:h-[4.5rem] sm:px-5 lg:px-8">
          <Link
            href="/"
            className="group flex min-w-0 items-baseline gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
            aria-label="Emni writing desk, home"
          >
            <span className="font-serif text-[1.75rem] font-medium leading-none tracking-tightest transition-colors duration-200 group-hover:text-brand sm:text-[1.9rem]">
              Emni
            </span>
            <span className="hidden border-l border-border pl-2.5 text-2xs leading-tight text-muted-foreground sm:block">
              writing
              <br />
              desk
            </span>
          </Link>

          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            <nav aria-label="Primary" className="hidden items-center gap-1 sm:flex">
              {links.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={link.active ? 'page' : undefined}
                  className={cn(
                    'relative inline-flex min-h-11 items-center rounded-lg px-3 text-sm transition-colors duration-200 hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    link.active ? 'text-foreground' : 'text-muted-foreground',
                  )}
                >
                  {link.label}
                  {link.active && (
                    <motion.span
                      layoutId="site-header-active"
                      transition={springs.snappy}
                      aria-hidden="true"
                      className="absolute inset-x-3 bottom-1.5 h-px bg-brand"
                    />
                  )}
                </Link>
              ))}
            </nav>

            {!isLoading && !user && (
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link href="/login">Sign in</Link>
              </Button>
            )}

            <div className="flex items-center gap-0.5">
              {user && <NotificationBell />}
              <ThemeToggle />
            </div>

            {isLoading ? (
              <div className="skeleton size-9 rounded-full" aria-hidden="true" />
            ) : user ? (
              <UserMenu />
            ) : (
              <Button asChild size="sm" className="rounded-full px-4">
                <Link href="/register">
                  <PenLine aria-hidden="true" />
                  Start writing
                </Link>
              </Button>
            )}
          </div>
        </div>
      </header>
      <BanBanner />
    </>
  );
}
