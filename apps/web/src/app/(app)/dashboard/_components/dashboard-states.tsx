'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { Feather, Hourglass, PenLine, Send } from 'lucide-react';
import { fadeRise } from '@/lib/motion';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { WriteNoteButton } from './write-note-button';

const STEPS = [
  {
    icon: PenLine,
    title: 'Write',
    text: 'A daily note or a long read. Keep it as a draft as long as you like.',
  },
  {
    icon: Hourglass,
    title: 'Line it up',
    text: 'Put it in the waiting room, in the order you want it shared.',
  },
  {
    icon: Send,
    title: 'Send',
    text: 'Notes go out one by one. A moderator reads the first few.',
  },
];

/** A new writer with no notes yet: an invitation instead of a wall of zeros. */
export function WelcomePanel({ blocked }: { blocked: boolean }) {
  return (
    <motion.section
      variants={fadeRise}
      aria-labelledby="welcome-title"
      className="panel relative overflow-hidden p-6 sm:p-10"
    >
      <div className="pointer-events-none absolute inset-0 hero-glow" aria-hidden="true" />
      <div className="relative grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-center">
        <div className="min-w-0">
          <span
            className="flex size-12 items-center justify-center rounded-full bg-brand-soft text-brand ring-1 ring-brand/15"
            aria-hidden="true"
          >
            <Feather className="size-5" />
          </span>
          <h2 id="welcome-title" className="mt-5 font-serif text-display-sm font-medium">
            Your desk is ready.
          </h2>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
            Start with one small observation. Nobody sees it until you send it, and you can
            change it as often as you like before then.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href="/">Read others first</Link>
            </Button>
            <WriteNoteButton blocked={blocked} label="Write your first note" />
          </div>
        </div>
        <ol className="grid gap-3">
          {STEPS.map((step, index) => {
            const Icon = step.icon;
            return (
              <li
                key={step.title}
                className="flex gap-4 rounded-xl border border-border/70 bg-card/80 p-4"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-sm font-semibold">
                  {index + 1}
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <Icon className="size-4 text-brand" aria-hidden="true" />
                    {step.title}
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                    {step.text}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </motion.section>
  );
}

/** Mirrors the real layout so nothing jumps when the data lands. */
export function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <span className="sr-only" role="status">
        Loading your dashboard…
      </span>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[1.25rem] border border-border/75 bg-border/70 sm:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="space-y-3 bg-card p-5">
            <Skeleton className="size-8 rounded-full" />
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-8 w-12" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <Skeleton className="h-80 rounded-[1.25rem] lg:col-span-8" />
        <div className="space-y-6 lg:col-span-4">
          <Skeleton className="h-36 rounded-[1.25rem]" />
          <Skeleton className="h-36 rounded-[1.25rem]" />
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <Skeleton className="h-64 rounded-[1.25rem] lg:col-span-5" />
        <Skeleton className="h-64 rounded-[1.25rem] lg:col-span-7" />
      </div>
    </div>
  );
}
