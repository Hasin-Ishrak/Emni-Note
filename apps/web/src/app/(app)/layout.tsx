'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BookOpen,
  ClipboardCheck,
  LayoutDashboard,
  ListOrdered,
  Menu,
  ScrollText,
  Shield,
  UserRound,
  Users,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { UserMenu } from '@/components/user-menu';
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
                'group relative flex min-h-11 items-center gap-3 rounded-sm px-3 text-sm transition-colors duration-200',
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
              {item.label}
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
      className="inline-flex items-baseline gap-2.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
      aria-label="Emni notes desk, public reading"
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
        notes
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

  const isAdminArea = pathname.startsWith('/admin');
  const isProfileArea = pathname === '/profile' || pathname.startsWith('/profile/');
  const allowed = user
    ? isProfileArea
      ? true
      : isAdminArea
        ? user.role === 'ADMIN'
        : user.role === 'AUTHOR' || user.role === 'ADMIN'
    : false;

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

  const canWrite = user.role === 'AUTHOR' || user.role === 'ADMIN';
  const areaLabel =
    user.role === 'ADMIN'
      ? 'Administration'
      : user.role === 'VIEWER'
        ? 'Your account'
        : 'Your writing desk';

  const writingItems: NavItem[] = canWrite
    ? [
        { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, exact: true },
        { href: '/dashboard/queue', label: 'Queue', icon: ListOrdered },
      ]
    : [];

  const accountItems: NavItem[] = [
    { href: '/profile', label: 'Profile', icon: UserRound, exact: true },
  ];

  const adminItems: NavItem[] = [
    { href: '/admin/review', label: 'Review', icon: ClipboardCheck },
    { href: '/admin/users', label: 'Users', icon: Users },
    { href: '/admin/audit-log', label: 'Audit log', icon: ScrollText },
  ];

  return (
    <div className="flex min-h-dvh bg-background">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-border bg-card/35 lg:flex">
        <div className="px-5 pb-5 pt-6">
          <Brand />
          <p className="mt-4 flex items-center gap-1.5 text-2xs text-muted-foreground">
            {user.role === 'ADMIN' ? (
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
          {writingItems.length > 0 && (
            <>
              <p className="px-3 pb-2 text-2xs font-medium text-muted-foreground">Writing</p>
              <NavList items={writingItems} pathname={pathname} />
            </>
          )}

          <p
            className={cn(
              'px-3 pb-2 text-2xs font-medium text-muted-foreground',
              writingItems.length > 0 && 'pt-6',
            )}
          >
            Account
          </p>
          <NavList items={accountItems} pathname={pathname} />

          {user.role === 'ADMIN' && (
            <>
              <p className="px-3 pb-2 pt-6 text-2xs font-medium text-muted-foreground">
                Administration
              </p>
              <NavList items={adminItems} pathname={pathname} />
            </>
          )}

          <div className="mt-6 border-t border-border pt-4">
            <Link
              href="/"
              className="flex min-h-11 items-center gap-3 rounded-sm px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <BookOpen className="size-4" aria-hidden="true" />
              Public reading
            </Link>
          </div>
        </nav>

        <div className="border-t border-border p-3">
          <UserMenu full />
          <div className="mt-2 flex items-center justify-between px-2">
            <span className="text-2xs text-muted-foreground">Theme</span>
            <ThemeToggle />
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-background/95 px-4 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2">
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
            <ThemeToggle />
            <UserMenu />
          </div>
        </header>

        <main id="main" className="flex-1 px-4 py-7 sm:px-6 lg:px-10 lg:py-10">
          <div className="mx-auto w-full max-w-[76rem]">{children}</div>
        </main>
      </div>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-[min(20rem,88vw)] p-0">
          <SheetHeader className="px-5 pb-2 pt-6">
            <SheetTitle className="sr-only">Desk navigation</SheetTitle>
            <SheetDescription className="sr-only">
              Move between your account, dashboard, queue, and administration.
            </SheetDescription>
            <Brand />
            <p className="mt-3 text-2xs text-muted-foreground">
              {areaLabel}
            </p>
          </SheetHeader>
          <nav aria-label="Desk navigation" className="flex-1 px-3">
            {writingItems.length > 0 && (
              <>
                <p className="px-3 pb-2 pt-4 text-2xs font-medium text-muted-foreground">
                  Writing
                </p>
                <NavList
                  items={writingItems}
                  pathname={pathname}
                  onNavigate={() => setMobileOpen(false)}
                />
              </>
            )}
            <p
              className={cn(
                'px-3 pb-2 text-2xs font-medium text-muted-foreground',
                writingItems.length > 0 ? 'pt-6' : 'pt-4',
              )}
            >
              Account
            </p>
            <NavList
              items={accountItems}
              pathname={pathname}
              onNavigate={() => setMobileOpen(false)}
            />
            {user.role === 'ADMIN' && (
              <>
                <p className="px-3 pb-2 pt-6 text-2xs font-medium text-muted-foreground">
                  Administration
                </p>
                <NavList
                  items={adminItems}
                  pathname={pathname}
                  onNavigate={() => setMobileOpen(false)}
                />
              </>
            )}
            <div className="mt-6 border-t border-border pt-4">
              <Link
                href="/"
                onClick={() => setMobileOpen(false)}
                className="flex min-h-11 items-center gap-3 rounded-sm px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <BookOpen className="size-4" aria-hidden="true" />
                Public reading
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
