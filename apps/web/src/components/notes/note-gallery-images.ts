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

/** Images ready to show: has a URL, not failed, in position order. */
export function galleryImages(images: readonly GalleryImage[] | null | undefined): GalleryImage[] {
  return (images ?? [])
    .map((image, index) => ({ image, order: image.position ?? index }))
    .filter(({ image }) => image.status !== 'FAILED' && Boolean(image.url))
    .sort((a, b) => a.order - b.order)
    .map(({ image }) => image);
}
