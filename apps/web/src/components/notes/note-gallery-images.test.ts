import { describe, expect, it } from 'vitest';
import { galleryImages, type GalleryImage } from './note-gallery-images';

function image(id: string, overrides: Partial<GalleryImage> = {}): GalleryImage {
  return {
    id,
    url: `https://res.cloudinary.com/demo/image/upload/${id}.png`,
    originalName: `${id}.png`,
    status: 'VERIFIED',
    ...overrides,
  };
}

describe('galleryImages', () => {
  it('returns an empty list for missing or empty images', () => {
    expect(galleryImages(null)).toEqual([]);
    expect(galleryImages(undefined)).toEqual([]);
    expect(galleryImages([])).toEqual([]);
  });

  it('keeps usable images and orders them by position', () => {
    const images = [
      image('third', { position: 2, status: 'UPLOADED' }),
      image('first', { position: 0 }),
      image('second', { position: 1 }),
    ];
    expect(galleryImages(images).map((item) => item.id)).toEqual(['first', 'second', 'third']);
  });

  it('falls back to input order when position is missing', () => {
    expect(galleryImages([image('b'), image('a')]).map((item) => item.id)).toEqual(['b', 'a']);
  });

  it('drops failed images and images without a url', () => {
    const images = [
      image('ok'),
      image('failed', { status: 'FAILED' }),
      image('missing-url', { url: '' }),
    ];
    expect(galleryImages(images).map((item) => item.id)).toEqual(['ok']);
  });
});
