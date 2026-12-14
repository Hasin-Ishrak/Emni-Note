import type { Metadata, Viewport } from 'next';
import { Instrument_Sans, Newsreader } from 'next/font/google';
import { ThemeProvider } from 'next-themes';
import { NuqsAdapter } from 'nuqs/adapters/next/app';
import { Toaster } from 'sonner';
import { QueryProvider } from '@/lib/query-client';
import { AuthProvider } from '@/lib/auth-context';
import { TooltipProvider } from '@/components/ui/tooltip';
import { SendDeskProvider } from '@/components/send-desk/send-desk-provider';
import { MotionProvider } from '@/components/motion/motion-provider';
import './globals.css';

const newsreader = Newsreader({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  style: ['normal', 'italic'],
  display: 'swap',
  variable: '--font-newsreader',
});

const instrument = Instrument_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  display: 'swap',
  variable: '--font-instrument',
});

export const metadata: Metadata = {
  title: {
    default: 'Emni, a quiet writing desk',
    template: '%s · Emni',
  },
  description:
    'Daily notes and long reads, written slowly and published with care. Read along, or open a desk of your own.',
  applicationName: 'Emni',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F4EFE4' },
    { media: '(prefers-color-scheme: dark)', color: '#131210' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      data-scroll-behavior="smooth"
      className={`${newsreader.variable} ${instrument.variable}`}
    >
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <NuqsAdapter>
            <QueryProvider>
              <AuthProvider>
                <MotionProvider>
                  <TooltipProvider delayDuration={250} skipDelayDuration={150}>
                    <a
                      href="#main"
                      className="fixed left-4 top-4 z-[100] -translate-y-24 rounded-lg bg-brand px-4 py-3 text-sm font-medium text-brand-foreground shadow-lift transition-transform duration-200 ease-out focus:translate-y-0 motion-reduce:transition-none"
                    >
                      Skip to content
                    </a>
                    <SendDeskProvider>{children}</SendDeskProvider>
                    <Toaster
                      position="top-center"
                      closeButton
                      theme="system"
                      toastOptions={{
                        style: {
                          background: 'hsl(var(--card))',
                          color: 'hsl(var(--card-foreground))',
                          border: '1px solid hsl(var(--border))',
                          fontFamily: 'var(--font-instrument), system-ui, sans-serif',
                          borderRadius: '0.875rem',
                          boxShadow: '0 18px 40px -24px hsl(var(--foreground) / 0.35)',
                        },
                      }}
                    />
                  </TooltipProvider>
                </MotionProvider>
              </AuthProvider>
            </QueryProvider>
          </NuqsAdapter>
        </ThemeProvider>
      </body>
    </html>
  );
}
