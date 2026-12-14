'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  ArrowUpRight,
  ClipboardCheck,
  Files,
  Hourglass,
  ScrollText,
  UserRound,
  Users,
  UserX,
  type LucideIcon,
} from 'lucide-react';
import type { DashboardOverviewDto, UserRole } from '@emni/shared';
import { fadeRise, staggerContainer } from '@/lib/motion';
import { CountUp } from '@/components/motion/count-up';
import { SectionCard } from './section-card';

interface QuickLink {
  href: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  count?: number;
}

function linksFor(role: UserRole, overview: DashboardOverviewDto): QuickLink[] {
  const writing = overview.writing;
  const links: QuickLink[] = [
    {
      href: '/dashboard/queue',
      label: 'Waiting room',
      hint: 'Line notes up and send them',
      icon: Hourglass,
      count: writing?.queue.waiting,
    },
    {
      href: '/dashboard/posts',
      label: 'My posts',
      hint: 'Every note and its history',
      icon: Files,
      count: writing?.notes.total,
    },
    { href: '/profile', label: 'Profile', hint: 'Your name, city and password', icon: UserRound },
  ];
  if (role === 'MODERATOR' || role === 'ADMIN') {
    links.push(
      {
        href: '/moderation/review',
        label: 'Review desk',
        hint: 'Approve or send back',
        icon: ClipboardCheck,
        count: overview.moderation?.pendingReview,
      },
      {
        href: '/moderation/users',
        label: 'People',
        hint: 'Bans and read only accounts',
        icon: UserX,
      },
    );
  }
  if (role === 'ADMIN') {
    links.push(
      { href: '/admin/users', label: 'Users', hint: 'Roles, trust and accounts', icon: Users },
      {
        href: '/admin/audit-log',
        label: 'Audit log',
        hint: 'Everything that happened',
        icon: ScrollText,
      },
    );
  }
  return links;
}

export function QuickLinks({
  role,
  overview,
}: {
  role: UserRole;
  overview: DashboardOverviewDto;
}) {
  const links = linksFor(role, overview);
  return (
    <SectionCard title="Jump to" description="The places you visit most.">
      <motion.ul variants={staggerContainer(0.04)} className="grid gap-2 sm:grid-cols-2">
        {links.map((link) => {
          const Icon = link.icon;
          return (
            <motion.li key={link.href} variants={fadeRise} className="min-w-0">
              <Link
                href={link.href}
                className="group flex min-h-16 min-w-0 items-center gap-3 rounded-xl border border-border/70 bg-background/40 px-3 py-2.5 outline-none transition-[transform,border-color,background-color,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:border-brand/30 hover:bg-card hover:shadow-soft active:translate-y-0 active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-ring motion-reduce:hover:translate-y-0"
              >
                <span
                  className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand"
                  aria-hidden="true"
                >
                  <Icon className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <span className="truncate">{link.label}</span>
                    {link.count !== undefined && link.count > 0 && (
                      <span className="rounded-full bg-muted px-1.5 text-2xs font-medium text-muted-foreground">
                        <CountUp value={link.count} />
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-2xs text-muted-foreground">{link.hint}</span>
                </span>
                <ArrowUpRight
                  className="size-4 shrink-0 text-muted-foreground opacity-0 transition-[opacity,transform] duration-200 group-hover:translate-x-0.5 group-hover:opacity-100 group-focus-visible:opacity-100"
                  aria-hidden="true"
                />
              </Link>
            </motion.li>
          );
        })}
      </motion.ul>
    </SectionCard>
  );
}
