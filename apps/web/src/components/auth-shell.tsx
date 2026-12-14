'use client';

import Link from 'next/link';
import { useRef, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { fadeUpStagger, gsap, motionTokens, useMotion } from '@/lib/motion';

interface AuthShellProps {
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
  sideTitle?: string;
}

export function AuthShell({ title, description, children, footer }: AuthShellProps) {
  const scope = useRef<HTMLDivElement>(null);

  useMotion(
    ({ reduced }) => {
      const timeline = gsap.timeline();
      if (!reduced) {
        timeline.fromTo(
          '[data-motion="card"]',
          { autoAlpha: 0, y: 18, scale: 0.985 },
          {
            autoAlpha: 1,
            y: 0,
            scale: 1,
            duration: 0.45,
            ease: motionTokens.ease,
            clearProps: 'transform',
          },
        );
      }
      fadeUpStagger('[data-motion="item"]', {
        reduced,
        timeline,
        position: '-=0.3',
        y: 8,
        duration: 0.35,
        stagger: 0.045,
      });
    },
    { scope },
  );

  return (
    <main id="main" className="relative flex min-h-dvh flex-col overflow-hidden">
      <div className="pointer-events-none absolute inset-0 hero-glow" aria-hidden="true" />
      <div
        className="pointer-events-none absolute inset-0 paper-grain opacity-60"
        aria-hidden="true"
      />

      <div className="relative flex items-center justify-between gap-4 px-4 py-4 sm:px-8 sm:py-5">
        <Link
          href="/"
          className="group inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <ArrowLeft
            className="size-4 transition-transform duration-200 ease-out group-hover:-translate-x-0.5 motion-reduce:group-hover:translate-x-0"
            aria-hidden="true"
          />
          Back to reading
        </Link>
        <ThemeToggle />
      </div>

      <div
        ref={scope}
        className="relative flex flex-1 items-center justify-center px-4 pb-16 pt-2 sm:px-8 sm:pt-4"
      >
        <div className="w-full max-w-[27rem]">
          <div
            data-motion="card"
            className="relative overflow-hidden rounded-3xl border border-border/75 bg-card/90 p-6 shadow-lift backdrop-blur-sm sm:p-10"
          >
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/50 to-transparent"
              aria-hidden="true"
            />
            <div className="flex flex-col items-center text-center">
              <Link
                data-motion="item"
                href="/"
                className="inline-flex items-baseline gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
                aria-label="Emni writing desk, home"
              >
                <span className="font-serif text-3xl font-medium leading-none tracking-tightest">
                  Emni
                </span>
                <span className="border-l border-border pl-2.5 text-left text-2xs leading-tight text-muted-foreground">
                  writing
                  <br />
                  desk
                </span>
              </Link>

              <span
                data-motion="item"
                className="mt-6 block h-1 w-10 rounded-full bg-brand"
                aria-hidden="true"
              />

              <h1
                data-motion="item"
                className="mt-5 max-w-full font-serif text-display-sm font-medium text-balance [overflow-wrap:anywhere]"
              >
                {title}
              </h1>
              <p
                data-motion="item"
                className="mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground"
              >
                {description}
              </p>
            </div>

            <div data-motion="item" className="mt-8 text-left">
              {children}
            </div>

            <div
              data-motion="item"
              className="mt-8 border-t border-border/70 pt-5 text-center text-sm leading-relaxed text-muted-foreground"
            >
              {footer}
            </div>
          </div>
          <p
            data-motion="item"
            className="mt-6 text-center font-serif text-sm italic text-muted-foreground"
          >
            A quiet place to write, and to be read.
          </p>
        </div>
      </div>
    </main>
  );
}
