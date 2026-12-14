'use client';

import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

/**
 * One image in a note's gallery. Saved attachments fit this shape as they are;
 * the composer's preview also passes local photos that are not saved yet.
 */
export interface GalleryImage {
  id: string;
  url: string;
  originalName?: string | null;
  width?: number | null;
  height?: number | null;
  position?: number | null;
  status?: string | null;
}

function nameOf(image: GalleryImage, index: number): string {
  return image.originalName?.trim() || `Image ${index + 1}`;
}

/**
 * The images of a note, shown beneath the text as a small gallery. One image
 * runs full width; with three, the first takes the larger frame. Each opens
 * larger in a quiet dialog.
 */
export function NoteGallery({
  images,
  title,
  className,
}: {
  images: readonly GalleryImage[] | null | undefined;
  title: string;
  className?: string;
}) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const shown = (images ?? [])
    .map((image, index) => ({ image, order: image.position ?? index }))
    .filter(({ image }) => image.status !== 'FAILED' && image.url)
    .sort((a, b) => a.order - b.order)
    .map(({ image }) => image);

  if (shown.length === 0) return null;

  const active = openIndex === null ? null : shown[openIndex];
  const layout =
    shown.length === 1
      ? 'grid-cols-1'
      : shown.length === 2
        ? 'grid-cols-2'
        : 'grid-cols-2 sm:grid-cols-3 sm:grid-rows-2';
  const label = title.trim() || 'this note';

  return (
    <figure className={cn('mt-12 max-w-prose', className)} aria-label={`Images from ${label}`}>
      <ul className={cn('grid gap-2 sm:gap-3', layout)}>
        {shown.map((image, index) => {
          const name = nameOf(image, index);
          const feature = shown.length >= 3 && index === 0;
          return (
            <li
              key={image.id}
              className={cn(
                feature && 'col-span-2 sm:row-span-2',
                shown.length >= 3 && !feature && 'sm:col-span-1',
              )}
            >
              <button
                type="button"
                onClick={() => setOpenIndex(index)}
                aria-label={`Open ${name} larger`}
                className="group block size-full overflow-hidden rounded-2xl border border-border/70 bg-muted shadow-soft transition-shadow duration-300 hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <img
                  src={image.url}
                  alt={name}
                  loading="lazy"
                  decoding="async"
                  width={image.width ?? undefined}
                  height={image.height ?? undefined}
                  className={cn(
                    'size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100',
                    shown.length === 1 ? 'max-h-[32rem]' : 'aspect-[4/3]',
                    feature && 'sm:aspect-auto',
                  )}
                />
              </button>
            </li>
          );
        })}
      </ul>
      <figcaption className="mt-3 text-xs text-muted-foreground">
        {shown.length === 1 ? 'One image from this note.' : `${shown.length} images from this note.`}{' '}
        Tap one to see it larger.
      </figcaption>

      <Dialog
        open={active !== null && active !== undefined}
        onOpenChange={(open) => !open && setOpenIndex(null)}
      >
        <DialogContent className="max-w-4xl p-3 motion-reduce:animate-none sm:p-4">
          {active && openIndex !== null && (
            <>
              <DialogTitle className="sr-only">{nameOf(active, openIndex)}</DialogTitle>
              <DialogDescription className="sr-only">An image from {label}.</DialogDescription>
              <img
                src={active.url}
                alt={nameOf(active, openIndex)}
                className="max-h-[80dvh] w-full rounded-xl object-contain"
              />
            </>
          )}
        </DialogContent>
      </Dialog>
    </figure>
  );
}
