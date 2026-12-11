'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BookOpen,
  ClipboardCheck,
  EyeOff,
  Files,
  Hourglass,
  LayoutDashboard,
  Menu,
  ScrollText,
  Shield,
  UserRound,
  Users,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import type { UserRole } from '@emni/shared';
import { canModerateRole, canWriteRole, roleLabel } from '@/lib/labels';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { UserMenu } from '@/components/user-menu';
import { NotificationBell } from '@/components/notifications/notification-bell';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
}

interface NavSection {
  id: string;
  title: string;
  items: NavItem[];
}

/** Which roles may open a desk path. Mirrors the API guards. */
function canOpen(pathname: string, role: UserRole): boolean {
  const under = (prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);
  if (under('/profile')) return true;
  // /admin/review only redirects to /moderation/review, so moderators may pass.
  if (under('/moderation') || under('/admin/review')) return canModerateRole(role);
  if (under('/admin')) return role === 'ADMIN';
  return canWriteRole(role);
}

function navSectionsFor(role: UserRole): NavSection[] {
  const sections: NavSection[] = [];
  if (canWriteRole(role)) {
    sections.push({
      id: 'writing',
      title: 'Writing',
      items: [
        { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, exact: true },
        { href: '/dashboard/posts', label: 'My posts', icon: Files },
        { href: '/dashboard/queue', label: 'Waiting room', icon: Hourglass },
      ],
    });
  }
  if (canModerateRole(role)) {
    sections.push({
      id: 'moderation',
      title: 'Moderation',
      items: [
        { href: '/moderation/review', label: 'Review', icon: ClipboardCheck },
        { href: '/moderation/hidden', label: 'Hidden', icon: EyeOff },
      ],
    });
  }
  if (role === 'ADMIN') {
    sections.push({
      id: 'administration',
      title: 'Administration',
      items: [
        { href: '/admin/users', label: 'Users', icon: Users },
        { href: '/admin/audit-log', label: 'Audit log', icon: ScrollText },
      ],
    });
  }
  sections.push({
    id: 'account',
    title: 'Account',
    items: [{ href: '/profile', label: 'Profile', icon: UserRound, exact: true }],
  });
  return sections;
}

function NavSections({
  sections,
  pathname,
  onNavigate,
  firstPadding = 'pt-0',
}: {
  sections: NavSection[];
  pathname: string;
  onNavigate?: () => void;
  firstPadding?: string;
}) {
  return (
    <>
      {sections.map((section, index) => (
        <div key={section.id}>
          <p
            className={cn(
              'px-3 pb-2 text-2xs font-medium text-muted-foreground',
              index === 0 ? firstPadding : 'pt-6',
            )}
          >
            {section.title}
          </p>
          <NavList items={section.items} pathname={pathname} onNavigate={onNavigate} />
        </div>
      ))}
    </>
  );
}

function isActive(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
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
    <ul className="space-y-1">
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
                'group relative flex min-h-11 min-w-0 items-center gap-3 rounded-xl px-3 text-sm transition-colors duration-200',
                active
                  ? 'bg-brand-soft font-medium text-brand'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'absolute inset-y-1 left-0 w-0.5 rounded-full bg-brand transition-opacity',
                  active ? 'opacity-100' : 'opacity-0',
                )}
              />
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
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
      className="inline-flex items-baseline gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
      aria-label="Emni writing desk, back to reading"
    >
      <span
        className={cn(
          'font-serif font-medium leading-none tracking-tightest',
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

function ShellSkeleton() {
  return (
    <div className="flex min-h-dvh" aria-busy="true" aria-label="Loading your desk">
      <div className="hidden w-64 shrink-0 border-r border-border p-5 lg:block">
        <Skeleton className="h-8 w-24" />
        <div className="mt-10 space-y-2">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-11 w-full" />
          ))}
        </div>
      </div>
      <div className="flex-1 p-5 lg:p-10">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-4 h-10 w-64" />
        <Skeleton className="mt-8 h-64 w-full" />
      </div>
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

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

  if (isLoading || !user || !allowed) return <ShellSkeleton />;

  const canModerate = canModerateRole(user.role);
  const areaLabel = `${roleLabel(user.role)} desk`;
  const sections = navSectionsFor(user.role);

  return (
    <div className="flex min-h-dvh bg-background">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-border/70 bg-card/50 lg:flex">
        <div className="px-5 pb-5 pt-6">
          <Brand />
          <p className="mt-4 flex items-center gap-1.5 text-2xs text-muted-foreground">
            {canModerate ? (
              <Shield className="size-3" aria-hidden="true" />
            ) : user.role === 'VIEWER' ? (
              <UserRound className="size-3" aria-hidden="true" />
            ) : (
              <BookOpen className="size-3" aria-hidden="true" />
            )}
            {areaLabel}
          </p>
        </div>

        <nav aria-label="Desk navigation" className="flex-1 overflow-y-auto px-3 pb-4 scroll-slim">
          <NavSections sections={sections} pathname={pathname} />

          <div className="mt-6 border-t border-border pt-4">
            <Link
              href="/"
              className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <BookOpen className="size-4" aria-hidden="true" />
              Read the desk
            </Link>
          </div>
        </nav>

        <div className="border-t border-border p-3">
          <UserMenu full />
          <div className="mt-2 flex items-center justify-between px-2">
            <span className="text-2xs text-muted-foreground">Theme</span>
            <div className="flex items-center gap-1">
              <NotificationBell />
              <ThemeToggle />
            </div>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border/70 bg-background/85 px-3 backdrop-blur-md sm:px-4 lg:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setMobileOpen(true)}
              aria-label="Open desk navigation"
            >
              <Menu className="size-5" aria-hidden="true" />
            </Button>
            <Brand compact />
          </div>
          <div className="flex items-center gap-1">
            <NotificationBell />
            <ThemeToggle />
            <UserMenu />
          </div>
        </header>

        <main id="main" className="min-w-0 flex-1 px-4 py-7 sm:px-6 lg:px-10 lg:py-12">
          <div className="mx-auto w-full min-w-0 max-w-[76rem] animate-fade-up motion-reduce:animate-none">
            {children}
          </div>
        </main>
      </div>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-[min(20rem,88vw)] p-0">
          <SheetHeader className="px-5 pb-2 pt-6">
            <SheetTitle className="sr-only">Desk navigation</SheetTitle>
            <SheetDescription className="sr-only">
              Move between writing, moderation and your account.
            </SheetDescription>
            <Brand />
            <p className="mt-3 text-2xs text-muted-foreground">{areaLabel}</p>
          </SheetHeader>
          <nav aria-label="Desk navigation" className="flex-1 px-3">
            <NavSections
              sections={sections}
              pathname={pathname}
              onNavigate={() => setMobileOpen(false)}
              firstPadding="pt-4"
            />
            <div className="mt-6 border-t border-border pt-4">
              <Link
                href="/"
                onClick={() => setMobileOpen(false)}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <BookOpen className="size-4" aria-hidden="true" />
                Read the desk
              </Link>
            </div>
          </nav>
          <div className="mt-auto border-t border-border p-3">
            <UserMenu full />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
