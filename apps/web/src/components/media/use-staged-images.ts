'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isRetryableMediaError } from './media-errors';
import {
  UploadFailure,
  codeFromError,
  uploadToCloudinary,
  type UploadSignature,
  type UploadedImage,
} from './upload';

/**
 * Photos picked for a note but not saved yet. Picking only stages a local
 * preview; nothing leaves the device until `uploadAll` runs (the composer's Post
 * button). Every object URL made here is revoked when the photo is let go,
 * saved, or the composer closes.
 */

export type StagedStatus = 'staged' | 'uploading' | 'saving' | 'error';

/** A picked file with its local preview, before it is staged or let go. */
export interface PhotoCandidate {
  localId: string;
  file: File;
  name: string;
  previewUrl: string;
}

export interface StagedImage extends PhotoCandidate {
  status: StagedStatus;
  /** Upload progress, 0 to 100. */
  progress: number;
  errorCode?: string;
}

export interface UploadHandlers {
  getSignature: () => Promise<UploadSignature>;
  /** Registers the uploaded file with the note. Resolve once the saved list shows it. */
  register: (image: UploadedImage) => Promise<unknown>;
}

export interface UploadSummary {
  saved: number;
  failed: number;
}

export interface StagedImages {
  items: StagedImage[];
  /** Photos the Save button would send right now (staged, or failed but worth a retry). */
  ready: number;
  /** Some photos are uploading or being registered. */
  busy: boolean;
  /** Makes previews for freshly picked files. Stage or release every candidate. */
  createCandidates: (files: readonly File[]) => PhotoCandidate[];
  /** Lets go of candidates that were not staged and frees their previews. */
  release: (candidates: readonly PhotoCandidate[]) => void;
  stage: (candidates: readonly PhotoCandidate[]) => void;
  remove: (localId: string) => void;
  clear: () => void;
  uploadAll: (handlers: UploadHandlers) => Promise<UploadSummary>;
}

let counter = 0;
function nextLocalId(): string {
  counter += 1;
  return `photo${Date.now().toString(36)}${counter}`;
}

function isSendable(item: StagedImage): boolean {
  return item.status === 'staged' || (item.status === 'error' && isRetryableMediaError(item.errorCode));
}

export function useStagedImages(): StagedImages {
  const [items, setItems] = useState<StagedImage[]>([]);
  const itemsRef = useRef<StagedImage[]>([]);
  const requests = useRef(new Map<string, XMLHttpRequest>());
  const urls = useRef(new Set<string>());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const xhrs = requests.current;
    const previews = urls.current;
    return () => {
      mounted.current = false;
      xhrs.forEach((xhr) => xhr.abort());
      xhrs.clear();
      previews.forEach((url) => URL.revokeObjectURL(url));
      previews.clear();
    };
  }, []);

  /** Updates the list from its latest value, so async work never reads a stale copy. */
  const commit = useCallback((update: (previous: StagedImage[]) => StagedImage[]) => {
    const next = update(itemsRef.current);
    itemsRef.current = next;
    if (mounted.current) setItems(next);
  }, []);

  const patch = useCallback(
    (localId: string, next: Partial<StagedImage>) => {
      commit((previous) =>
        previous.map((item) => (item.localId === localId ? { ...item, ...next } : item)),
      );
    },
    [commit],
  );

  const revoke = useCallback((url: string) => {
    if (!urls.current.has(url)) return;
    URL.revokeObjectURL(url);
    urls.current.delete(url);
  }, []);

  const createCandidates = useCallback((files: readonly File[]): PhotoCandidate[] => {
    return files.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      urls.current.add(previewUrl);
      return { localId: nextLocalId(), file, name: file.name, previewUrl };
    });
  }, []);

  const release = useCallback(
    (candidates: readonly PhotoCandidate[]) => {
      candidates.forEach((candidate) => revoke(candidate.previewUrl));
    },
    [revoke],
  );

  const stage = useCallback(
    (candidates: readonly PhotoCandidate[]) => {
      if (candidates.length === 0) return;
      commit((previous) => [
        ...previous,
        ...candidates.map((candidate) => ({ ...candidate, status: 'staged' as const, progress: 0 })),
      ]);
    },
    [commit],
  );

  /** Drops one photo from the list, stops its upload and frees its preview. */
  const drop = useCallback(
    (localId: string) => {
      const item = itemsRef.current.find((entry) => entry.localId === localId);
      if (!item) return;
      const xhr = requests.current.get(localId);
      if (xhr) {
        xhr.abort();
        requests.current.delete(localId);
      }
      commit((previous) => previous.filter((entry) => entry.localId !== localId));
      revoke(item.previewUrl);
    },
    [commit, revoke],
  );

  const clear = useCallback(() => {
    itemsRef.current.forEach((item) => drop(item.localId));
  }, [drop]);

  const uploadAll = useCallback(
    async ({ getSignature, register }: UploadHandlers): Promise<UploadSummary> => {
      const targets = itemsRef.current.filter(isSendable);
      if (targets.length === 0) return { saved: 0, failed: 0 };
      const ids = new Set(targets.map((item) => item.localId));
      commit((previous) =>
        previous.map((item) =>
          ids.has(item.localId)
            ? { ...item, status: 'uploading', progress: 0, errorCode: undefined }
            : item,
        ),
      );

      let saved = 0;
      let failed = 0;
      // Files travel to storage together, but are registered one after another
      // so the gallery keeps the order they were picked in.
      let chain: Promise<unknown> = Promise.resolve();

      const runs = targets.map((item) => {
        const uploaded = (async () => {
          const signature = await getSignature();
          return uploadToCloudinary(
            item.file,
            signature,
            (percent) => patch(item.localId, { progress: percent }),
            (xhr) => requests.current.set(item.localId, xhr),
          );
        })();
        // Handled below through `step`; this only keeps the runtime from warning early.
        uploaded.catch(() => undefined);

        const step = chain.then(async () => {
          const result = await uploaded;
          requests.current.delete(item.localId);
          const still = itemsRef.current.some((entry) => entry.localId === item.localId);
          if (!still || !mounted.current) throw new UploadFailure('ABORTED');
          patch(item.localId, { status: 'saving', progress: 100 });
          await register(result);
        });
        chain = step.catch(() => undefined);

        return step.then(
          () => {
            saved += 1;
            drop(item.localId);
          },
          (error: unknown) => {
            requests.current.delete(item.localId);
            const code = codeFromError(error);
            if (code === 'ABORTED') return;
            failed += 1;
            patch(item.localId, { status: 'error', errorCode: code, progress: 0 });
          },
        );
      });

      await Promise.all(runs);
      return { saved, failed };
    },
    [commit, drop, patch],
  );

  return useMemo(
    () => ({
      items,
      ready: items.filter(isSendable).length,
      busy: items.some((item) => item.status === 'uploading' || item.status === 'saving'),
      createCandidates,
      release,
      stage,
      remove: drop,
      clear,
      uploadAll,
    }),
    [items, createCandidates, release, stage, drop, clear, uploadAll],
  );
}
