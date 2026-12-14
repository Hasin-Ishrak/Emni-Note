'use client';

import Link from 'next/link';
import { Feather } from 'lucide-react';
import type { PublicUserDto } from '@emni/shared';
import { useAuth } from '@/lib/auth-context';
import { canModerateRole, canWriteRole } from '@/lib/labels';
import { cn } from '@/lib/utils';

interface FooterLink {
  href: string;
  label: string;
}

interface FooterColumn {
  id: string;
  title: string;
  links: FooterLink[];
}

/** Link columns, shaped by who is reading. Only pages of this app, no outside links. */
function columnsFor(user: PublicUserDto | null): FooterColumn[] {
  const columns: FooterColumn[] = [
    {
      id: 'read',
      title: 'Read',
      links: [
        { href: '/', label: 'Latest notes' },
        { href: '/?category=DAILY', label: 'Daily notes' },
        { href: '/?category=LONG_TERM', label: 'Long reads' },
      ],
    },
  ];

  if (!user) {
    columns.push({
      id: 'write',
      title: 'Write',
      links: [
        { href: '/register', label: 'Open a desk' },
        { href: '/login?next=%2Fdashboard%2Fnotes%2Fnew', label: 'Write a note' },
      ],
    });
  } else if (canWriteRole(user.role)) {
    columns.push({
      id: 'write',
      title: 'Write',
      links: [
        { href: '/dashboard/notes/new', label: 'Write a note' },
        { href: '/dashboard', label: 'Dashboard' },
        { href: '/dashboard/queue', label: 'Waiting room' },
        { href: '/dashboard/posts', label: 'My posts' },
      ],
    });
  }

  const account: FooterLink[] = user
    ? [{ href: '/profile', label: 'Profile' }]
    : [
        { href: '/login', label: 'Sign in' },
        { href: '/register', label: 'Create an account' },
      ];
  if (user && canModerateRole(user.role)) {
    account.push({ href: '/moderation/review', label: 'Review desk' });
  }
  if (user?.role === 'ADMIN') {
    account.push({ href: '/admin/users', label: 'Users' });
    account.push({ href: '/admin/audit-log', label: 'Audit log' });
  }
  columns.push({ id: 'account', title: 'Account', links: account });

  return columns;
}

/** Text link whose underline draws in from the left on hover and focus. */
function FooterNavLink({ href, label }: FooterLink) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center rounded-md text-sm text-muted-foreground transition-colors duration-200 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9"
    >
      <span className="bg-gradient-to-r from-current to-current bg-[length:0%_1px] bg-left-bottom bg-no-repeat pb-0.5 transition-[background-size] duration-300 ease-out hover:bg-[length:100%_1px] [a:focus-visible_&]:bg-[length:100%_1px]">
        {label}
      </span>
    </Link>
  );
}

function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-baseline gap-2.5', className)}>
      <span className="font-serif text-3xl font-medium leading-none tracking-tightest">Emni</span>
      <span className="border-l border-border pl-2.5 text-2xs leading-tight text-muted-foreground">
        writing
        <br />
        desk
      </span>
    </span>
  );
}

export function SiteFooter() {
  const { user } = useAuth();
  const columns = columnsFor(user);
  const year = new Date().getFullYear();

  return (
    <footer className="relative mt-24 bg-card/40">
      <hr className="rule-fade" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 hero-glow opacity-50" aria-hidden="true" />

      <div className="relative mx-auto max-w-sheet px-4 pb-8 pt-14 sm:px-5 lg:px-8">
        <div className="grid gap-12 md:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)] md:gap-16">
          <div className="min-w-0">
            <Link
              href="/"
              aria-label="Emni writing desk, home"
              className="inline-flex rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
            >
              <Wordmark />
            </Link>
            <p className="mt-5 max-w-sm font-serif text-lg italic leading-snug text-muted-foreground">
              Small notes and long reads, written slowly and shared with care.
            </p>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground">
              Reading is open to everyone. Writers get a desk of their own, a waiting room and a
              calm way to share.
            </p>
          </div>

          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3">
            {columns.map((column) => (
              <div key={column.id} className="min-w-0">
                <h2 className="text-xs font-medium text-foreground">{column.title}</h2>
                <ul className="mt-3 space-y-0.5">
                  {column.links.map((link) => (
                    <li key={link.href}>
                      <FooterNavLink {...link} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <div className="mt-14 flex flex-col gap-3 border-t border-border/60 pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            © <span className="tabular">{year}</span> Emni Note. Made for reading.
          </p>
          <p className="inline-flex items-center gap-1.5">
            <Feather className="size-3.5 text-brand" aria-hidden="true" />
            Crafted by Hasin Ishrak
          </p>
        </div>
      </div>
    </footer>
  );
}

/** Slim footer at the bottom of the signed in desk. */
export function AppFooter({ className }: { className?: string }) {
  const year = new Date().getFullYear();
  return (
    <footer
      className={cn(
        'border-t border-border/60 px-4 py-5 text-xs text-muted-foreground sm:px-6 lg:px-10',
        className,
      )}
    >
      <div className="mx-auto flex w-full max-w-[76rem] flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p>
          © <span className="tabular">{year}</span> Emni Note. A quiet desk for daily notes.
        </p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center transition-colors hover:text-foreground sm:min-h-0"
          >
            Read the feed
          </Link>
          <span className="inline-flex items-center gap-1.5">
            <Feather className="size-3.5 text-brand" aria-hidden="true" />
            Crafted by Hasin Ishrak
          </span>
        </div>
      </div>
    </footer>
  );
}
