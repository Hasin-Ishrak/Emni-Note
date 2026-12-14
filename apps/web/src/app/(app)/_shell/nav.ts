import {
  ClipboardCheck,
  EyeOff,
  Files,
  Hourglass,
  LayoutDashboard,
  ScrollText,
  UserRound,
  Users,
  UserX,
  type LucideIcon,
} from 'lucide-react';
import type { UserRole } from '@emni/shared';
// Relative on purpose: vitest has no @ alias here.
import { canModerateRole, canWriteRole } from '../../../lib/labels';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
}

export interface NavSection {
  id: string;
  title: string;
  items: NavItem[];
}

export interface Crumb {
  label: string;
  /** Set when the crumb leads somewhere; the last crumb never has one. */
  href?: string;
}

/** Which roles may open a desk path. Mirrors the API guards. */
export function canOpen(pathname: string, role: UserRole): boolean {
  const under = (prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);
  if (under('/profile')) return true;
  // /admin/review only redirects to /moderation/review, so moderators may pass.
  if (under('/moderation') || under('/admin/review')) return canModerateRole(role);
  if (under('/admin')) return role === 'ADMIN';
  return canWriteRole(role);
}

export function navSectionsFor(role: UserRole): NavSection[] {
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
        { href: '/moderation/users', label: 'People', icon: UserX },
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

export function isActive(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/**
 * The nav item a path belongs to: the longest matching href wins, so
 * /dashboard/posts beats /dashboard. Exact items also own their sub pages
 * here (for the breadcrumb), even though the nav only highlights them on an
 * exact match.
 */
export function findNavMatch(
  pathname: string,
  sections: readonly NavSection[],
): { section: NavSection; item: NavItem } | null {
  let best: { section: NavSection; item: NavItem } | null = null;
  for (const section of sections) {
    for (const item of section.items) {
      const matches = pathname === item.href || pathname.startsWith(`${item.href}/`);
      if (matches && (!best || item.href.length > best.item.href.length)) {
        best = { section, item };
      }
    }
  }
  return best;
}

/** Pages below a nav item that have a name of their own. */
const SUB_PAGES: { pattern: RegExp; label: string }[] = [
  { pattern: /^\/dashboard\/notes\/new\/?$/, label: 'New note' },
  { pattern: /^\/dashboard\/notes\/[^/]+\/edit\/?$/, label: 'Edit note' },
  { pattern: /^\/dashboard\/notes\/[^/]+\/?$/, label: 'Note' },
];

/**
 * Breadcrumb for the top bar: the section, the nav item, then a named sub
 * page when there is one. "Writing › Dashboard › New note".
 */
export function breadcrumbFor(pathname: string, sections: readonly NavSection[]): Crumb[] {
  const match = findNavMatch(pathname, sections);
  if (!match) return [{ label: 'Your desk' }];
  const crumbs: Crumb[] = [{ label: match.section.title }];
  const sub = pathname === match.item.href ? null : SUB_PAGES.find((page) => page.pattern.test(pathname));
  if (sub) {
    crumbs.push({ label: match.item.label, href: match.item.href });
    crumbs.push({ label: sub.label });
  } else {
    crumbs.push({ label: match.item.label });
  }
  return crumbs;
}
