import { Skeleton } from '@/components/ui/skeleton';

export default function Loading() {
  return (
    <div className="mx-auto max-w-sheet px-4 py-16 sm:px-5 lg:px-8" aria-busy="true">
      <span className="sr-only" role="status">
        Loading…
      </span>
      <Skeleton className="h-3 w-28" />
      <Skeleton className="mt-5 h-12 w-2/3 max-w-xl" />
      <Skeleton className="mt-4 h-4 w-1/2 max-w-md" />
      <div className="mt-12 space-y-4">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="surface p-5 sm:p-7">
            <div className="flex items-center gap-2.5">
              <Skeleton className="size-7 rounded-full" />
              <Skeleton className="h-3 w-28" />
            </div>
            <Skeleton className="mt-5 h-7 w-4/5" />
            <Skeleton className="mt-3 h-4 w-full max-w-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}
