'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LayoutGroup, motion } from 'framer-motion';
import { BookOpen, ChevronRight, Menu, Shield, UserRound } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { canModerateRole, roleLabel } from '@/lib/labels';
import { pageEnter, springs } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { UserMenu } from '@/components/user-menu';
import { NotificationBell } from '@/components/notifications/notification-bell';
import { BanBanner } from '@/components/account/ban-banner';
import { AppFooter } from '@/components/site-footer';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  breadcrumbFor,
  canOpen,
  isActive,
  navSectionsFor,
  type Crumb,
  type NavItem,
  type NavSection,
} from './_shell/nav';

function NavSections({
  sections,
  pathname,
  onNavigate,
  layoutId,
}: {
  sections: NavSection[];
  pathname: string;
  onNavigate?: () => void;
  /** Separate ids keep the desktop and mobile indicators from flying between panels. */
  layoutId: string;
}) {
  return (
    <LayoutGroup id={layoutId}>
      {sections.map((section, index) => (
        <div key={section.id} className={index === 0 ? undefined : 'pt-6'}>
          <p className="px-3 pb-2 text-2xs font-medium text-muted-foreground">{section.title}</p>
          <NavList items={section.items} pathname={pathname} onNavigate={onNavigate} />
        </div>
      ))}
    </LayoutGroup>
  );
}

function NavList({
  items,
  pathname,
  onNavigate,
}: {
  items: NavItem[];
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <ul className="space-y-0.5">
      {items.map((item) => {
        const Icon = item.icon;
        const active = isActive(pathname, item);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'group relative flex min-h-11 min-w-0 items-center gap-3 rounded-xl px-3 text-sm outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring',
                active
                  ? 'font-medium text-brand'
                  : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
              )}
            >
              {active && (
                <motion.span
                  layoutId="nav-active"
                  transition={springs.snappy}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-xl bg-brand-soft"
                >
                  <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-brand" />
                </motion.span>
              )}
              <Icon
                className="relative size-4 shrink-0 transition-transform duration-200 ease-out group-hover:scale-110 motion-reduce:group-hover:scale-100"
                aria-hidden="true"
              />
              <span className="relative truncate">{item.label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      href="/"
      className="group inline-flex items-baseline gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
      aria-label="Emni writing desk, back to reading"
    >
      <span
        className={cn(
          'font-serif font-medium leading-none tracking-tightest transition-colors duration-200 group-hover:text-brand',
          compact ? 'text-2xl' : 'text-[1.85rem]',
        )}
      >
        Emni
      </span>
      <span className="border-l border-border pl-2.5 text-2xs leading-tight text-muted-foreground">
        writing
        <br />
        desk
      </span>
    </Link>
  );
}

function ReadLink({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Link
      href="/"
      onClick={onNavigate}
      className="group flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm text-muted-foreground transition-colors duration-200 hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <BookOpen className="size-4" aria-hidden="true" />
      Read the feed
    </Link>
  );
}

function Breadcrumb({ crumbs }: { crumbs: Crumb[] }) {
  const last = crumbs[crumbs.length - 1];
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      {/* Small screens: just the page name. */}
      <p className="truncate font-serif text-lg font-medium tracking-tight sm:hidden">
        {last?.label}
      </p>
      <ol className="hidden min-w-0 items-center gap-1.5 text-sm sm:flex">
        {crumbs.map((crumb, index) => {
          const isLast = index === crumbs.length - 1;
          return (
            <li
              key={`${crumb.label}-${index}`}
              className={cn('flex min-w-0 items-center gap-1.5', isLast ? 'truncate' : 'shrink-0')}
            >
              {index > 0 && (
                <ChevronRight
                  className="size-3.5 shrink-0 text-muted-foreground/60"
                  aria-hidden="true"
                />
              )}
              <span className="min-w-0 truncate">
                {crumb.href ? (
                  <Link
                    href={crumb.href}
                    className="rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {crumb.label}
                  </Link>
                ) : (
                  <span
                    aria-current={isLast ? 'page' : undefined}
                    className={cn(
                      isLast ? 'font-medium text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {crumb.label}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function ShellSkeleton() {
  return (
    <div className="flex min-h-dvh" aria-busy="true">
      <span className="sr-only">Loading your desk…</span>
      <div className="hidden w-64 shrink-0 border-r border-border/70 bg-card/50 p-5 lg:block">
        <Skeleton className="h-8 w-28" />
        <Skeleton className="mt-4 h-3 w-24" />
        <div className="mt-10 space-y-2">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-11 w-full rounded-xl" />
          ))}
        </div>
      </div>
      <div className="flex-1">
        <div className="flex h-16 items-center justify-between border-b border-border/70 px-4 sm:px-6 lg:px-10">
          <Skeleton className="h-4 w-40" />
          <div className="flex items-center gap-2">
            <Skeleton className="size-9 rounded-full" />
            <Skeleton className="size-9 rounded-full" />
            <Skeleton className="size-9 rounded-full" />
          </div>
        </div>
        <div className="mx-auto max-w-[76rem] p-5 lg:p-10">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="mt-4 h-10 w-72" />
          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-28 rounded-2xl" />
            ))}
          </div>
          <Skeleton className="mt-6 h-64 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const allowed = user ? canOpen(pathname, user.role) : false;

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    if (!allowed) router.replace('/403');
  }, [isLoading, user, allowed, pathname, router]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (isLoading || !user || !allowed) return <ShellSkeleton />;

  const canModerate = canModerateRole(user.role);
  const areaLabel = `${roleLabel(user.role)} desk`;
  const sections = navSectionsFor(user.role);
  const crumbs = breadcrumbFor(pathname, sections);
  const AreaIcon = canModerate ? Shield : user.role === 'VIEWER' ? UserRound : BookOpen;

  return (
    <div className="flex min-h-dvh bg-background">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-border/70 bg-card/50 lg:flex">
        <div className="flex h-16 items-center px-5">
          <Brand />
        </div>
        <p className="flex items-center gap-1.5 px-5 pb-5 pt-2 text-2xs text-muted-foreground">
          <AreaIcon className="size-3" aria-hidden="true" />
          {areaLabel}
        </p>

        <nav aria-label="Desk navigation" className="flex-1 overflow-y-auto px-3 pb-4 scroll-slim">
          <NavSections sections={sections} pathname={pathname} layoutId="desk-nav" />
        </nav>

        <div className="border-t border-border/70 p-3">
          <ReadLink />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className={cn(
            'topbar-glass sticky top-0 z-30 border-b transition-[border-color,box-shadow] duration-300',
            scrolled
              ? 'border-border/70 shadow-[0_10px_30px_-26px_hsl(var(--foreground)/0.45)]'
              : 'border-border/40',
          )}
        >
          <div className="flex h-16 items-center justify-between gap-3 px-3 sm:px-6 lg:px-10">
            <div className="flex min-w-0 items-center gap-1.5">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setMobileOpen(true)}
                    aria-label="Open desk navigation"
                    aria-expanded={mobileOpen}
                    className="shrink-0 lg:hidden"
                  >
                    <Menu className="size-5" aria-hidden="true" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Menu</TooltipContent>
              </Tooltip>
              <Breadcrumb crumbs={crumbs} />
            </div>
            <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
              <NotificationBell />
              <ThemeToggle />
              <span className="mx-1 hidden h-6 w-px bg-border sm:block" aria-hidden="true" />
              <UserMenu />
            </div>
          </div>
        </header>

        <main id="main" className="min-w-0 flex-1 px-4 py-7 sm:px-6 lg:px-10 lg:py-10">
          <div className="mx-auto w-full min-w-0 max-w-[76rem]">
            <BanBanner />
            <motion.div key={pathname} variants={pageEnter} initial="hidden" animate="show">
              {children}
            </motion.div>
          </div>
        </main>

        <AppFooter />
      </div>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-[min(20rem,88vw)] gap-0 p-0">
          <SheetHeader className="px-5 pb-2 pt-6">
            <SheetTitle className="sr-only">Desk navigation</SheetTitle>
            <SheetDescription className="sr-only">
              Move between writing, moderation and your account.
            </SheetDescription>
            <Brand />
            <p className="mt-3 flex items-center gap-1.5 text-2xs text-muted-foreground">
              <AreaIcon className="size-3" aria-hidden="true" />
              {areaLabel}
            </p>
          </SheetHeader>
          <nav aria-label="Desk navigation" className="flex-1 px-3 pt-4">
            <NavSections
              sections={sections}
              pathname={pathname}
              onNavigate={() => setMobileOpen(false)}
              layoutId="desk-nav-mobile"
            />
          </nav>
          <div className="mt-auto border-t border-border/70 p-3">
            <ReadLink onNavigate={() => setMobileOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
