'use client';

import { useCallback, useDeferredValue, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MotionConfig, motion } from 'framer-motion';
import { AlertCircle, ArrowLeft, Eye, EyeOff, Hourglass, Info, Save, Send, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  MAX_NOTE_IMAGES,
  createNoteSchema,
  type NoteCategory,
  type NoteDto,
  type NoteSummaryDto,
} from '@emni/shared';
import {
  addNoteAttachment,
  createNote,
  errorHint,
  errorMessage,
  fieldErrorsFrom,
  getNote,
  getNoteAttachments,
  isApiError,
  postNote,
  signMediaUpload,
  updateNote,
} from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { queryKeys } from '@/lib/query-keys';
import { readingMinutes, wordCount } from '@/lib/format';
import { hasText, htmlToText, toExcerpt } from '@/lib/note-text';
import { useMediaQuery } from '@/lib/use-media-query';
import { cn } from '@/lib/utils';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { QueryError } from '@/components/query-error';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { describeMediaErrorParts } from '@/components/media/media-errors';
import { useStagedImages } from '@/components/media/use-staged-images';
import type { GalleryImage } from '@/components/notes/note-gallery';
import { ComposerStepper } from './composer-stepper';
import {
  UNTITLED,
  autosaveTitle,
  deriveSteps,
  imagesGate,
  isPostable,
  leaveCopy,
  postGate,
  shouldAutosave,
  updateGate,
  type ComposerFacts,
  type StepId,
} from './composer-state';
import { GatedButton } from './gated-button';
import { lockedWhileEditingMessage, reasonFromStatus, resolveLock } from './lock-copy';
import { LockedNoteView } from './locked-note-view';
import { NoteImages, attachmentsKey } from './note-images';
import { NotePreview, type PreviewArticle, type PreviewMode } from './note-preview';
import { RichTextEditor } from './rich-text-editor';
import { SaveState } from './save-state';
import { SegmentedControl } from './segmented-control';
import { TitleField } from './title-field';
import { useLeaveGuard } from './use-leave-guard';

interface Snapshot {
  title: string;
  content: string;
  category: NoteCategory;
}

const KINDS = [
  { value: 'DAILY', label: 'Daily note' },
  { value: 'LONG_TERM', label: 'Long read' },
] as const;

const KIND_HINTS: Record<NoteCategory, string> = {
  DAILY: 'A short note of the day.',
  LONG_TERM: 'A longer piece, kept for slower reading.',
};

/** Side by side preview needs room for two comfortable columns next to the sidebar. */
const WIDE_QUERY = '(min-width: 1400px)';
const PREVIEW_PREF_KEY = 'emni.composer.preview';

const SECTION_IDS: Record<StepId, string> = {
  write: 'compose-write',
  images: 'compose-images',
  post: 'compose-post',
};

/** How long typing must pause before a draft saves itself. */
const AUTOSAVE_DELAY_MS = 1200;

/** A placeholder title saved by autosave reads as an empty title field. */
function initialTitle(note?: NoteDto): string {
  if (!note) return '';
  return note.status === 'DRAFT' && note.title === UNTITLED ? '' : note.title;
}

/**
 * The composer: Write, add Images if you like, then Post. Drafts save quietly. Loads the note (polling while it
 * waits for review so a moderator's claim locks it promptly) and hands over to
 * the read only view whenever the server says the note cannot change.
 */
export function NoteEditor({ noteId }: { noteId?: string }) {
  const [createdId, setCreatedId] = useState<string | null>(null);
  const id = noteId ?? createdId ?? undefined;

  const noteQuery = useQuery({
    queryKey: queryKeys.note(id ?? 'new'),
    queryFn: ({ signal }) => getNote(id as string, signal),
    enabled: Boolean(id),
    retry: 1,
    refetchOnWindowFocus: true,
    refetchInterval: (query) => (query.state.data?.status === 'PENDING_REVIEW' ? 20_000 : false),
  });

  const onCreated = useCallback((note: NoteDto) => {
    setCreatedId(note.id);
    // Same screen, real address: a reload or a shared link opens this note.
    window.history.replaceState(null, '', `/dashboard/notes/${note.id}/edit`);
  }, []);

  if (noteId && noteQuery.isPending) return <ComposerSkeleton />;

  if (noteId && noteQuery.isError && !noteQuery.data) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-4">
        <Button asChild variant="ghost">
          <Link href="/dashboard">
            <ArrowLeft aria-hidden="true" />
            Back to your desk
          </Link>
        </Button>
        <QueryError error={noteQuery.error} onRetry={() => void noteQuery.refetch()} />
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <Composer key={noteId ?? 'new'} note={noteQuery.data} onCreated={onCreated} />
    </MotionConfig>
  );
}

function usePreviewPreference(): [boolean, (value: boolean) => void] {
  const [value, setValue] = useState(true);
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(PREVIEW_PREF_KEY);
      if (stored !== null) setValue(stored === '1');
    } catch {
      // Storage can be blocked; the default is fine.
    }
  }, []);
  const update = useCallback((next: boolean) => {
    setValue(next);
    try {
      window.localStorage.setItem(PREVIEW_PREF_KEY, next ? '1' : '0');
    } catch {
      // Ignore: the choice still holds for this visit.
    }
  }, []);
  return [value, update];
}

function Composer({ note, onCreated }: { note?: NoteDto; onCreated: (note: NoteDto) => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const noteId = note?.id;
  const statusId = useId();
  const postReasonId = useId();
  const focusEditor = useRef<(() => void) | null>(null);

  const [title, setTitle] = useState(() => initialTitle(note));
  const [content, setContent] = useState(note?.content ?? '');
  const [category, setCategory] = useState<NoteCategory>(note?.category ?? 'DAILY');
  const [baseline, setBaseline] = useState<Snapshot>(() => ({
    title: initialTitle(note),
    content: note?.content ?? '',
    category: note?.category ?? 'DAILY',
  }));
  const [saving, setSaving] = useState(false);
  const [posting, setPosting] = useState(false);
  const [autosaveFailed, setAutosaveFailed] = useState(false);
  const [imagesUnavailable, setImagesUnavailable] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [contentError, setContentError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [leaveHref, setLeaveHref] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<PreviewMode>('article');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sidePreview, setSidePreview] = usePreviewPreference();
  const [today, setToday] = useState<string | null>(null);
  const wide = useMediaQuery(WIDE_QUERY);

  useEffect(() => setToday(new Date().toISOString()), []);
  useEffect(() => {
    if (wide) setSheetOpen(false);
  }, [wide]);

  const staged = useStagedImages();
  const attachmentsQuery = useQuery({
    queryKey: attachmentsKey(noteId ?? 'new'),
    queryFn: ({ signal }) => getNoteAttachments(noteId as string, signal),
    enabled: Boolean(noteId),
  });
  const attachments = attachmentsQuery.data ?? note?.attachments ?? [];

  const lock = note ? resolveLock(note) : { locked: false, reason: null };
  const status = note?.status ?? null;
  const dirty =
    title.trim() !== baseline.title.trim() ||
    content !== baseline.content ||
    category !== baseline.category;
  const bodyHasText = hasText(content);

  /* ---------------------------------------------------------------- writes */

  const handleWriteError = useCallback(
    (error: unknown) => {
      if (isApiError(error) && (error.code === 'NOTE_IN_REVIEW' || error.code === 'NOTE_LOCKED')) {
        // Lock at once; the refetch brings the exact reason. The lock effect below tells the writer.
        if (noteId) {
          queryClient.setQueryData<NoteDto>(queryKeys.note(noteId), (previous) =>
            previous
              ? {
                  ...previous,
                  editable: false,
                  lockReason:
                    error.code === 'NOTE_IN_REVIEW'
                      ? 'IN_REVIEW'
                      : (previous.lockReason ?? reasonFromStatus(previous)),
                }
              : previous,
          );
          void queryClient.invalidateQueries({ queryKey: queryKeys.note(noteId) });
        }
        return;
      }
      if (isApiError(error) && error.code === 'USER_BANNED') {
        // The account banner explains the rest.
        toast.error(error.userMessage, { description: error.hint });
        return;
      }
      const fields = fieldErrorsFrom(error);
      if (fields) {
        setTitleError(fields.fieldErrors.title?.[0] ?? null);
        setContentError(fields.fieldErrors.content?.[0] ?? null);
      }
      const message = errorMessage(error);
      setFormError(message);
      toast.error(message, { description: errorHint(error) });
    },
    [noteId, queryClient],
  );

  const markStale = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['notes', 'mine'], refetchType: 'none' });
    void queryClient.invalidateQueries({ queryKey: queryKeys.queue });
    void queryClient.invalidateQueries({ queryKey: queryKeys.dashboardOverview });
  }, [queryClient]);

  /* ------------------------------------------------------------ saving */

  const idRef = useRef<string | undefined>(noteId);
  useEffect(() => {
    if (noteId) idRef.current = noteId;
  }, [noteId]);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const inflight = useRef<Promise<NoteDto> | null>(null);
  const posted = useRef(false);

  /**
   * Saves the note (creating it the first time) and waits for any save already
   * running, so two saves never race and a new note is created only once.
   */
  const persist = useCallback(
    async (snapshot: Snapshot, sendTitle: string): Promise<NoteDto> => {
      while (inflight.current) await inflight.current.catch(() => null);
      const id = idRef.current;
      const payload = {
        title: sendTitle,
        content: snapshot.content || '<p></p>',
        category: snapshot.category,
      };
      const run = (async () => {
        const { note: saved } = id ? await updateNote(id, payload) : await createNote(payload);
        queryClient.setQueryData(queryKeys.note(saved.id), saved);
        if (!id) {
          idRef.current = saved.id;
          // Only rewrite the address while the writer is still here.
          if (mounted.current) onCreated(saved);
        }
        if (mounted.current) {
          setBaseline(snapshot);
          setAutosaveFailed(false);
        }
        markStale();
        return saved;
      })();
      inflight.current = run;
      setSaving(true);
      try {
        return await run;
      } finally {
        if (inflight.current === run) {
          inflight.current = null;
          if (mounted.current) setSaving(false);
        }
      }
    },
    [markStale, onCreated, queryClient],
  );

  /* ------------------------------------------------------------ gates */

  const facts: ComposerFacts = {
    status,
    title,
    hasBody: bodyHasText,
    dirty,
    saving,
    posting,
    savedImages: attachments.length,
    stagedImages: staged.items.length,
    uploading: staged.busy,
  };
  const steps = deriveSteps(facts);
  const post = postGate(facts);
  const update = updateGate(facts);
  const images = imagesGate(facts);
  const onDesk = isPostable(status);
  const autosaveOn = !lock.locked && !posting && onDesk;

  /** Latest values for timers, unmount and page hide, which must never read stale text. */
  const latest = useRef({ title, content, category, facts, autosaveOn });
  latest.current = { title, content, category, facts, autosaveOn };

  const autosaveNow = useCallback(() => {
    const now = latest.current;
    if (posted.current || !now.autosaveOn || !shouldAutosave(now.facts)) return;
    persist(
      { title: now.title.trim(), content: now.content, category: now.category },
      autosaveTitle(now.title),
    ).catch((error: unknown) => {
      if (
        isApiError(error) &&
        ['NOTE_IN_REVIEW', 'NOTE_LOCKED', 'USER_BANNED'].includes(error.code)
      ) {
        handleWriteError(error);
        return;
      }
      if (mounted.current) setAutosaveFailed(true);
    });
  }, [handleWriteError, persist]);

  // Drafts save themselves a moment after typing stops.
  useEffect(() => {
    if (!autosaveOn || !shouldAutosave(facts) || saving) return;
    const timer = window.setTimeout(autosaveNow, AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
    // facts is rebuilt every render from these values.
  }, [autosaveOn, title, content, category, dirty, saving, autosaveNow]);

  // Going back or to another page keeps a half written note: it waits in the waiting room.
  useEffect(() => {
    const onHide = () => autosaveNow();
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      autosaveNow();
    };
  }, [autosaveNow]);

  /* ------------------------------------------------------------- post */

  const validate = useCallback((): Snapshot | null => {
    setTitleError(null);
    setContentError(null);
    setFormError(null);
    const payload: Snapshot = { title: title.trim(), content, category };
    const parsed = createNoteSchema.safeParse(payload);
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setTitleError(flat.title?.[0] ?? null);
      setContentError(flat.content?.[0] ?? null);
      return null;
    }
    return payload;
  }, [title, content, category]);

  const handlePost = useCallback(async () => {
    if (!post.enabled) return;
    const payload = validate();
    if (!payload) return;
    setPosting(true);
    try {
      const saved = await persist(payload, payload.title);
      const id = saved.id;

      if (staged.items.length > 0) {
        const summary = await staged.uploadAll({
          getSignature: async () => {
            try {
              return await signMediaUpload();
            } catch (error) {
              if (isApiError(error) && error.code === 'MEDIA_NOT_CONFIGURED') {
                setImagesUnavailable(true);
              }
              throw error;
            }
          },
          register: async (image) => {
            await addNoteAttachment(id, {
              publicId: image.publicId,
              originalName: image.originalName,
            });
            await queryClient.invalidateQueries({ queryKey: attachmentsKey(id) });
          },
        });
        if (summary.failed > 0) {
          toast.error(
            summary.failed === 1
              ? 'One photo did not upload.'
              : `${summary.failed} photos did not upload.`,
            { description: 'Your note is saved. Remove those photos or press Post again.' },
          );
          return;
        }
      }

      const notice = await postNote(id);
      posted.current = true;
      void queryClient.invalidateQueries({ queryKey: ['notes'] });
      markStale();
      toast.success(notice?.text ?? 'Posted. Your note is on its way to a moderator.');
      router.push('/dashboard/posts');
    } catch (error) {
      handleWriteError(error);
    } finally {
      if (mounted.current) setPosting(false);
    }
  }, [post.enabled, validate, persist, staged, queryClient, markStale, router, handleWriteError]);

  const handleUpdate = useCallback(async () => {
    if (!update.enabled) return;
    const payload = validate();
    if (!payload) return;
    try {
      await persist(payload, payload.title);
      toast.success('Changes saved. The moderator will see the new version.');
    } catch (error) {
      handleWriteError(error);
    }
  }, [update.enabled, validate, persist, handleWriteError]);

  // Ctrl S or Cmd S saves straight away.
  const saveNowRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    saveNowRef.current = onDesk ? autosaveNow : () => void handleUpdate();
  }, [onDesk, autosaveNow, handleUpdate]);
  useEffect(() => {
    if (lock.locked) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
      if (event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      saveNowRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lock.locked]);

  /* ------------------------------------------------- live lock handover */

  const wasLocked = useRef(lock.locked);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const textRef = useRef({ title, content });
  textRef.current = { title, content };
  const { clear: clearStaged } = staged;

  useEffect(() => {
    if (lock.locked && !wasLocked.current) {
      clearStaged();
      const message = lockedWhileEditingMessage(lock.reason);
      if (dirtyRef.current) {
        toast.info(message, {
          description: 'Your latest changes were not saved.',
          duration: 12_000,
          action: {
            label: 'Copy my text',
            onClick: () => {
              const { title: lastTitle, content: lastContent } = textRef.current;
              void navigator.clipboard
                ?.writeText(`${lastTitle.trim()}\n\n${htmlToText(lastContent)}`)
                .then(() => toast.success('Copied. Paste it wherever you like.'))
                .catch(() => toast.error('Copying did not work in this browser.'));
            },
          },
        });
      } else {
        toast.info(message);
      }
    }
    wasLocked.current = lock.locked;
  }, [lock.locked, lock.reason, clearStaged]);

  /* -------------------------------------------------------- leave guard */

  // Words save themselves on the desk. Only photos on this device, or unposted
  // changes to a note waiting for review, would be lost by leaving.
  const unsavedReviewEdits = !onDesk && dirty;
  useLeaveGuard(
    !lock.locked && !posting && (staged.items.length > 0 || unsavedReviewEdits),
    setLeaveHref,
  );

  /* ------------------------------------------------------------ preview */

  const previewTitle = useDeferredValue(title);
  const previewContent = useDeferredValue(content);
  const authorName = note?.author.name ?? user?.name ?? 'You';
  const previewDate = note?.publishedAt ?? today ?? note?.createdAt ?? null;
  const excerpt = toExcerpt(previewContent);
  const previewImages: GalleryImage[] = [
    ...attachments,
    ...staged.items.map((item, index) => ({
      id: item.localId,
      url: item.previewUrl,
      originalName: item.name,
      position: 1000 + index,
    })),
  ];
  const article: PreviewArticle = {
    title: previewTitle,
    content: previewContent,
    category,
    authorName,
    date: previewDate,
    excerpt,
    images: previewImages,
  };
  const card: NoteSummaryDto = {
    id: note?.id ?? 'preview',
    title: previewTitle.trim() || 'Your title',
    excerpt,
    category,
    status: note?.status ?? 'DRAFT',
    queuePosition: null,
    publishedAt: note?.publishedAt ?? today,
    createdAt: note?.createdAt ?? today ?? new Date(0).toISOString(),
    updatedAt: note?.updatedAt ?? today ?? new Date(0).toISOString(),
    author: { id: note?.author.id ?? user?.id ?? 'me', name: authorName },
    hiddenAt: null,
    hiddenReason: null,
    likeCount: note?.likeCount ?? 0,
    commentCount: note?.commentCount ?? 0,
    shareCount: note?.shareCount ?? 0,
    lastErrorCode: null,
    attachmentCount: previewImages.length,
    editable: true,
    lockReason: null,
    reviewStartedAt: null,
  };
  const previewEmpty = !previewTitle.trim() && !hasText(previewContent);

  if (note && lock.locked) {
    return (
      <LockedNoteView
        note={note}
        reason={lock.reason}
        attachments={attachments}
        article={{
          ...article,
          title: note.title,
          content: note.content,
          category: note.category,
          excerpt: note.excerpt,
          images: attachments,
        }}
        card={{ ...card, title: note.title, excerpt: note.excerpt, category: note.category }}
      />
    );
  }

  /* ------------------------------------------------------------- render */

  const sideOpen = wide && sidePreview;
  const words = wordCount(content);
  const minutes = readingMinutes(words);
  const failure =
    status === 'FAILED' && note?.lastErrorCode ? describeMediaErrorParts(note.lastErrorCode) : null;
  const showUpdateReason = !onDesk && !update.enabled && dirty && !saving;

  const goToStep = (step: StepId) => {
    const target = document.getElementById(SECTION_IDS[step]);
    if (!target) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    if (step === 'write') document.getElementById('note-title')?.focus({ preventScroll: true });
  };

  const togglePreview = () => {
    if (wide) setSidePreview(!sidePreview);
    else setSheetOpen(true);
  };

  const reveal = (index: number) => ({
    initial: { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.3, delay: 0.05 * index, ease: [0.22, 1, 0.36, 1] as const },
  });

  return (
    <div className={cn('mx-auto w-full', sideOpen ? 'max-w-none' : 'max-w-4xl')}>
      <h1 className="sr-only">{noteId ? 'Edit your note' : 'Write a new note'}</h1>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="ghost">
            <Link href="/dashboard">
              <ArrowLeft aria-hidden="true" />
              Your desk
            </Link>
          </Button>
          {status && <StatusBadge status={status} hiddenAt={note?.hiddenAt} />}
        </div>
        <Button
          variant="outline"
          onClick={togglePreview}
          aria-pressed={wide ? sidePreview : undefined}
          aria-haspopup={wide ? undefined : 'dialog'}
        >
          {sideOpen ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          {sideOpen ? 'Hide preview' : 'Preview'}
        </Button>
      </div>

      <motion.div
        {...reveal(0)}
        className="mt-4 rounded-2xl border border-border/70 bg-card/60 px-2 py-2 sm:px-4"
      >
        <ComposerStepper steps={steps} onSelect={goToStep} />
      </motion.div>

      {status === 'PENDING_REVIEW' && (
        <div
          role="status"
          className="mt-4 flex items-start gap-3 rounded-2xl border border-brand/25 bg-brand-soft/40 px-4 py-3 text-sm"
        >
          <Hourglass className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
          <p>
            <span className="font-medium">Waiting for review.</span>{' '}
            <span className="text-muted-foreground">
              You can still polish it until a moderator opens it.
            </span>
          </p>
        </div>
      )}

      {failure && (
        <div
          role="status"
          className="mt-4 flex items-start gap-3 rounded-2xl border border-signal/40 bg-signal-soft/50 px-4 py-3 text-sm"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-signal" aria-hidden="true" />
          <p>
            <span className="font-medium">This note did not send.</span> {failure.reason}{' '}
            <span className="text-muted-foreground">{failure.hint}</span>
          </p>
        </div>
      )}

      {formError && (
        <div
          role="alert"
          className="mt-4 flex items-start justify-between gap-3 rounded-2xl border border-destructive/35 bg-destructive/5 py-1 pl-4 pr-1 text-sm"
        >
          <p className="py-2">{formError}</p>
          <button
            type="button"
            onClick={() => setFormError(null)}
            aria-label="Dismiss this message"
            className="grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <div
        className={cn(
          'mt-6 grid items-start gap-8',
          sideOpen && 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)]',
        )}
      >
        <div className="min-w-0 space-y-6">
          {/* Write */}
          <motion.section
            {...reveal(1)}
            id={SECTION_IDS.write}
            aria-labelledby="compose-write-title"
            className="scroll-mt-28 rounded-[1.25rem] border border-border/80 bg-card shadow-paper"
          >
            <h2 id="compose-write-title" className="sr-only">
              Write
            </h2>
            <div className="px-4 pt-6 sm:px-8 sm:pt-8">
              <TitleField
                value={title}
                onChange={(value) => {
                  setTitle(value);
                  if (titleError) setTitleError(null);
                }}
                onEnter={() => focusEditor.current?.()}
                error={titleError}
              />
              <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <SegmentedControl
                  label="Kind"
                  value={category}
                  onChange={(value) => setCategory(value)}
                  options={KINDS}
                  disabled={posting}
                />
                <p className="text-xs text-muted-foreground">{KIND_HINTS[category]}</p>
              </div>
            </div>

            <div className="mt-6 px-2 sm:px-4">
              <RichTextEditor
                value={content}
                onChange={(html) => {
                  setContent(html);
                  if (contentError) setContentError(null);
                }}
                ariaLabel="Note content"
                focusRef={focusEditor}
                toolbarClassName="top-[4.5rem] lg:top-4"
              />
              {contentError && (
                <p
                  role="alert"
                  className="mx-auto mb-3 max-w-prose px-3 text-xs font-medium text-destructive"
                >
                  {contentError}
                </p>
              )}
            </div>

            <footer className="sticky bottom-0 z-10 rounded-b-[1.25rem] border-t border-border/70 bg-card/95 px-4 py-3 backdrop-blur-md supports-[backdrop-filter]:bg-card/85 sm:px-8">
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <SaveState
                    saving={saving}
                    dirty={dirty}
                    autosave={onDesk}
                    failed={autosaveFailed}
                    savedAt={idRef.current ? (note?.updatedAt ?? null) : null}
                  />
                  <p className="mt-0.5 flex flex-wrap gap-x-3 text-2xs tabular-nums text-muted-foreground">
                    <span>{words === 1 ? '1 word' : `${words} words`}</span>
                    <span>{minutes === 0 ? 'Under a minute to read' : `${minutes} min read`}</span>
                  </p>
                </div>
                {!onDesk && (
                  <GatedButton
                    gate={update}
                    pending={saving}
                    pendingLabel="Saving…"
                    onClick={() => void handleUpdate()}
                    describedBy={showUpdateReason ? statusId : undefined}
                    hint="Ctrl S saves too."
                    icon={<Save aria-hidden="true" />}
                  >
                    Update post
                  </GatedButton>
                )}
              </div>
              {showUpdateReason && (
                <p
                  id={statusId}
                  className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground"
                >
                  <Info className="size-3.5 shrink-0" aria-hidden="true" />
                  {update.reason}
                </p>
              )}
            </footer>
          </motion.section>

          {/* Images */}
          <motion.div {...reveal(2)}>
            <NoteImages
              noteId={noteId}
              gate={images}
              attachments={attachments}
              loading={Boolean(noteId) && attachmentsQuery.isPending && !note?.attachments}
              staged={staged}
              max={MAX_NOTE_IMAGES}
              unavailable={imagesUnavailable}
              onWriteError={handleWriteError}
            />
          </motion.div>

          {/* Post */}
          {onDesk && (
            <motion.section
              {...reveal(3)}
              id={SECTION_IDS.post}
              aria-labelledby="compose-post-title"
              className={cn(
                'scroll-mt-28 rounded-2xl border p-5 transition-colors duration-300 sm:p-6',
                post.enabled
                  ? 'border-brand/30 bg-brand-soft/30 shadow-soft'
                  : 'border-border/80 bg-card/50',
              )}
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h2
                    id="compose-post-title"
                    className="font-serif text-xl font-medium tracking-tight"
                  >
                    Post
                  </h2>
                  <p className="mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">
                    {staged.items.length > 0
                      ? 'Your photos upload, then your note goes to a moderator. Once approved, readers see it.'
                      : 'Your note goes to a moderator. Once approved, readers see it.'}
                  </p>
                </div>
                <GatedButton
                  gate={post}
                  pending={posting}
                  pendingLabel={staged.busy ? 'Uploading photos…' : 'Posting…'}
                  onClick={() => void handlePost()}
                  describedBy={post.enabled ? undefined : postReasonId}
                  hint="Sends it for review now. No other step needed."
                  icon={<Send aria-hidden="true" />}
                  className="w-full sm:w-auto"
                >
                  {status === 'FAILED' ? 'Post again' : 'Post'}
                </GatedButton>
              </div>
              {!post.enabled && post.reason && (
                <p
                  id={postReasonId}
                  className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"
                >
                  <Info className="size-3.5 shrink-0" aria-hidden="true" />
                  {post.reason}
                </p>
              )}
              <p className="mt-3 text-xs text-muted-foreground">
                Leaving before you post?{' '}
                <Link
                  href="/dashboard/queue"
                  className="text-brand underline decoration-brand/40 underline-offset-4 hover:decoration-brand"
                >
                  Your unfinished notes
                </Link>{' '}
                wait in the waiting room.
              </p>
            </motion.section>
          )}
        </div>

        {sideOpen && (
          <aside
            aria-labelledby="composer-preview-title"
            className="sticky top-6 max-h-[calc(100dvh-3rem)] min-w-0 overflow-y-auto overscroll-contain rounded-2xl pr-1 scroll-slim"
          >
            <NotePreview
              mode={previewMode}
              onModeChange={setPreviewMode}
              article={article}
              card={card}
              empty={previewEmpty}
              headingId="composer-preview"
              heading={
                <h2 id="composer-preview-title" className="font-serif text-lg font-medium">
                  Preview
                </h2>
              }
              headerAside={
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setSidePreview(false)}
                  aria-label="Hide preview"
                >
                  <X aria-hidden="true" />
                </Button>
              }
            />
          </aside>
        )}
      </div>

      <Sheet open={sheetOpen && !wide} onOpenChange={setSheetOpen}>
        <SheetContent
          side="right"
          className="w-full max-w-full gap-4 p-4 sm:w-[min(46rem,92vw)] sm:max-w-none sm:p-6 motion-reduce:animate-none"
        >
          <SheetDescription className="sr-only">
            How your note will look to readers. It updates as you write.
          </SheetDescription>
          <div className="pr-10">
            <NotePreview
              mode={previewMode}
              onModeChange={setPreviewMode}
              article={article}
              card={card}
              empty={previewEmpty}
              headingId="sheet-preview"
              heading={<SheetTitle className="text-xl">Preview</SheetTitle>}
            />
          </div>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={leaveHref !== null}
        onOpenChange={(open) => !open && setLeaveHref(null)}
        title={staged.items.length > 0 ? 'Leave your photos behind?' : 'Leave without saving?'}
        description={
          staged.items.length > 0
            ? leaveCopy({ staged: staged.items.length })
            : 'Your latest changes have not been saved. The version waiting for review stays as it is.'
        }
        confirmLabel="Leave anyway"
        cancelLabel="Keep writing"
        destructive
        onConfirm={() => {
          const href = leaveHref;
          setLeaveHref(null);
          if (href) router.push(href);
        }}
      />
    </div>
  );
}

function ComposerSkeleton() {
  return (
    <div
      className="mx-auto w-full max-w-4xl space-y-5"
      aria-busy="true"
      aria-label="Loading your note"
    >
      <div className="flex items-center justify-between">
        <Skeleton className="h-11 w-32" />
        <Skeleton className="h-11 w-28" />
      </div>
      <Skeleton className="h-24 w-full rounded-2xl" />
      <div className="rounded-[1.25rem] border border-border/70 bg-card p-6 sm:p-8">
        <Skeleton className="mx-auto h-20 w-full rounded-2xl" />
        <Skeleton className="mt-5 h-11 w-64" />
        <Skeleton className="mt-6 h-12 w-full rounded-xl" />
        <div className="mx-auto mt-6 max-w-prose space-y-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className={index % 3 === 2 ? 'h-4 w-3/4' : 'h-4 w-full'} />
          ))}
        </div>
      </div>
      <Skeleton className="h-32 w-full rounded-2xl" />
    </div>
  );
}
