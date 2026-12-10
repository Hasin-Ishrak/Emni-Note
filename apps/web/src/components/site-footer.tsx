import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t border-border/80">
      <div className="mx-auto flex max-w-sheet flex-col gap-4 px-5 py-10 sm:flex-row sm:items-end sm:justify-between lg:px-8">
        <div>
          <p className="font-serif text-2xl font-medium tracking-tight">Emni</p>
          <p className="mt-1 max-w-sm text-sm leading-relaxed text-muted-foreground">
            Notes written at one desk and published with care. Daily jottings and longer work, in
            the open.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
          <Link href="/" className="rounded-md px-0.5 transition-colors hover:text-foreground">
            Reading
          </Link>
          <Link href="/login" className="rounded-md px-0.5 transition-colors hover:text-foreground">
            Sign in
          </Link>
          <Link href="/register" className="rounded-md px-0.5 transition-colors hover:text-foreground">
            Open a desk
          </Link>
          <span className="tabular">{new Date().getFullYear()}</span>
        </div>
      </div>
    </footer>
  );
}
