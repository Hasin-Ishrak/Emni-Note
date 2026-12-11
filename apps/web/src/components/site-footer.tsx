import Link from 'next/link';

const LINKS = [
  { href: '/', label: 'Read' },
  { href: '/login', label: 'Sign in' },
  { href: '/register', label: 'Open a desk' },
];

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-border/70 bg-card/40">
      <div className="mx-auto grid max-w-sheet gap-10 px-4 py-12 sm:px-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-end lg:px-8">
        <div className="min-w-0">
          <p className="flex items-baseline gap-2.5">
            <span className="font-serif text-3xl font-medium leading-none tracking-tightest">
              Emni
            </span>
            <span className="text-2xs text-muted-foreground">a quiet writing desk</span>
          </p>
          <p className="mt-4 max-w-md font-serif text-lg italic leading-snug text-muted-foreground">
            Small notes and long reads, written slowly and shared with care.
          </p>
        </div>

        <div className="flex flex-col gap-4 md:items-end">
          <nav aria-label="Footer">
            <ul className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
              {LINKS.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="inline-flex min-h-11 items-center rounded-md transition-colors hover:text-foreground"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <p className="text-2xs text-muted-foreground/80">
            © <span className="tabular">{new Date().getFullYear()}</span> Emni. Made for reading.
          </p>
        </div>
      </div>
    </footer>
  );
}
