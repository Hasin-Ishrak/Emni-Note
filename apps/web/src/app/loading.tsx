export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl px-6 py-16" aria-busy="true" aria-label="Loading">
      <div className="h-3 w-28 animate-pulse rounded-sm bg-muted" />
      <div className="mt-4 h-12 w-2/3 animate-pulse rounded-sm bg-muted" />
      <div className="mt-3 h-4 w-1/2 animate-pulse rounded-sm bg-muted" />
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="h-52 animate-pulse rounded-md border border-border bg-muted/40" />
        ))}
      </div>
    </div>
  );
}
