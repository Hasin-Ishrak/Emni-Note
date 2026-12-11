'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  EyeOff,
  Eye,
  Hourglass,
  Loader2,
  Save,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  createNoteSchema,
  type ApiNotice,
  type NoteCategory,
  type NoteDto,
  type NoteStatus,
} from '@emni/shared';
import {
  createNote,
  errorMessage,
  getNote,
  queueNote,
  updateNote,
} from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import { formatDateTime, readingMinutes, wordCount } from '@/lib/format';
import { StatusBadge } from '@/components/status-badge';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { QueryError } from '@/components/query-error';
import { RichTextEditor } from '@/components/editor/rich-text-editor';
import { ReadingPreview } from '@/components/editor/reading-preview';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { categoryLongLabel } from '@/lib/labels';
import { describeMediaErrorParts } from '@/components/media/media-errors';
import { NoteImages } from '@/components/editor/note-images';

interface Snapshot {
  title: string;
  category: NoteCategory;
  content: string;
}

interface SaveResult {
  note: NoteDto;
  saveNotice?: ApiNotice;
  queueNotice?: ApiNotice;
  queueError?: string;
  queued: boolean;
}

const QUEUEABLE: NoteStatus[] = ['DRAFT', 'REJECTED', 'FAILED'];

function hasContent(html: string): boolean {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .trim().length > 0;
}

export function NoteEditor({ noteId }: { noteId?: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const noteQuery = useQuery({
    queryKey: queryKeys.note(noteId ?? 'new'),
    queryFn: ({ signal }) => getNote(noteId as string, signal),
    enabled: Boolean(noteId),
    retry: 1,
  });

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<NoteCategory>('DAILY');
  const [initial, setInitial] = useState<Snapshot>({ title: '', content: '', category: 'DAILY' });
  const [titleError, setTitleError] = useState<string | null>(null);
  const [contentError, setContentError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const initializedRef = useRef<string | null>(null);

  const note = noteQuery.data;
  const status = note?.status;
  const latestReview = note?.reviews.at(-1);

  useEffect(() => {
    if (!note) return;
    if (initializedRef.current === note.id) return;
    initializedRef.current = note.id;
    const snapshot: Snapshot = {
      title: note.title,
      content: note.content,
      category: note.category,
    };
    setTitle(snapshot.title);
    setContent(snapshot.content);
    setCategory(snapshot.category);
    setInitial(snapshot);
  }, [note]);

  const isDirty =
    title !== initial.title || content !== initial.content || category !== initial.category;

  useEffect(() => {
    if (!isDirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  const saveMutation = useMutation({
    mutationFn: async (intent: 'draft' | 'queue'): Promise<SaveResult> => {
      const payload = { title: title.trim(), content, category };
      const saved = noteId ? await updateNote(noteId, payload) : await createNote(payload);

      let queueNotice: ApiNotice | undefined;
      let queueError: string | undefined;
      if (intent === 'queue') {
        try {
          queueNotice = await queueNote(saved.note.id);
        } catch (error) {
          queueError = errorMessage(error);
        }
      }
      return {
        note: saved.note,
        saveNotice: saved.notice,
        queueNotice,
        queueError,
        queued: intent === 'queue',
      };
    },
    onSuccess: ({ note: saved, saveNotice, queueNotice, queueError, queued }) => {
      queryClient.setQueryData(queryKeys.note(saved.id), saved);
      void queryClient.invalidateQueries({ queryKey: ['notes'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.queue });

      const snapshot: Snapshot = {
        title: saved.title,
        content: saved.content,
        category: saved.category,
      };
      setTitle(saved.title);
      setContent(saved.content);
      setCategory(saved.category);
      setInitial(snapshot);

      if (queueNotice?.text) toast.success(queueNotice.text);
      else if (saveNotice?.text) toast.success(saveNotice.text);
      else toast.success('Saved. Your words are safe.');

      if (queueError) {
        toast.error(queueError);
        if (!noteId) router.replace(`/dashboard/notes/${saved.id}/edit`);
        return;
      }

      if (queued) {
        router.push('/dashboard/queue');
        return;
      }

      if (!noteId) router.replace(`/dashboard/notes/${saved.id}/edit`);
    },
    onError: (error) => {
      const message = errorMessage(error);
      setFormError(message);
      toast.error(message);
    },
  });

  const handleSave = (intent: 'draft' | 'queue') => {
    setTitleError(null);
    setContentError(null);
    setFormError(null);

    if (!hasContent(content)) {
      setContentError('Write something first. Even one sentence is enough.');
      return;
    }

    const parsed = createNoteSchema.safeParse({ title: title.trim(), content, category });
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setTitleError(flat.title?.[0] ?? null);
      setContentError(flat.content?.[0] ?? null);
      return;
    }

    saveMutation.mutate(intent);
  };

  const handleBack = () => {
    if (isDirty) setLeaveOpen(true);
    else router.push('/dashboard');
  };

  if (noteId && noteQuery.isPending) {
    return (
      <div className="space-y-5" aria-busy="true">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-14 w-3/4" />
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-[28rem] w-full" />
      </div>
    );
  }

  if (noteId && noteQuery.isError) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" onClick={handleBack}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to your desk
        </Button>
        <QueryError error={noteQuery.error} onRetry={() => void noteQuery.refetch()} />
      </div>
    );
  }

  const queueBlockedReason =
    status === 'QUEUED'
      ? 'This note is already in the waiting room.'
      : status === 'PUBLISHING'
        ? 'This note is on its way out right now.'
        : status === 'PENDING_REVIEW'
          ? 'This note is with a reviewer. You will hear back soon.'
          : status === 'PUBLISHED'
            ? 'This note is live. Changes you save go out with it.'
            : null;
  const failure =
    status === 'FAILED' && note?.lastErrorCode
      ? describeMediaErrorParts(note.lastErrorCode)
      : null;
  const canQueue = !queueBlockedReason && (!status || QUEUEABLE.includes(status));
  const words = wordCount(content);
  const saveLabel = status && status !== 'DRAFT' ? 'Save changes' : 'Save draft';

  return (
    <div>
      <div className="flex flex-col gap-4 border-b border-border pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="ghost" size="sm" onClick={handleBack}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              Your desk
            </Button>
            {status && <StatusBadge status={status} hiddenAt={note?.hiddenAt} />}
            {isDirty && (
              <span className="inline-flex items-center gap-1.5 text-2xs text-muted-foreground">
                <span className="size-1.5 rounded-full bg-signal" aria-hidden="true" />
                Unsaved changes
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPreviewOpen((value) => !value)}
              aria-pressed={previewOpen}
            >
              {previewOpen ? (
                <EyeOff className="size-4" aria-hidden="true" />
              ) : (
                <Eye className="size-4" aria-hidden="true" />
              )}
              {previewOpen ? 'Hide preview' : 'Show preview'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleSave('draft')}
              disabled={saveMutation.isPending}
            >
              {saveMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="size-4" aria-hidden="true" />
              )}
              {saveLabel}
            </Button>
            <Button
              size="sm"
              onClick={() => handleSave('queue')}
              disabled={saveMutation.isPending || !canQueue}
              title={queueBlockedReason ?? 'Save, then let this note wait its turn.'}
            >
              <Hourglass className="size-4" aria-hidden="true" />
              Add to the waiting room
            </Button>
          </div>
        </div>
        {queueBlockedReason && (
          <p className="text-xs text-muted-foreground">{queueBlockedReason}</p>
        )}
      </div>

      {note?.hiddenAt && (
        <div
          role="status"
          className="mt-5 rounded-xl border border-border bg-muted/50 px-4 py-3 text-sm"
        >
          <p className="font-medium">A moderator took this note out of view.</p>
          <p className="mt-1 text-muted-foreground">
            {note.hiddenReason?.trim() ? note.hiddenReason : 'No reason was left.'}
          </p>
        </div>
      )}

      {failure && (
        <div
          role="status"
          className="mt-5 flex items-start gap-3 rounded-xl border border-signal/40 bg-signal-soft/50 px-4 py-3 text-sm"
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
          className="mt-5 rounded-xl border border-destructive/35 bg-destructive/5 px-4 py-3 text-sm"
        >
          {formError}
        </div>
      )}

      {latestReview && (
        <div
          role="status"
          className={cn(
            'mt-5 rounded-xl border px-4 py-3',
            latestReview.decision === 'DECLINED'
              ? 'border-signal/40 bg-signal-soft/50'
              : 'border-brand/30 bg-brand-soft/40',
          )}
        >
          <p className="text-2xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
            {latestReview.decision === 'DECLINED'
              ? 'Sent back by an editor'
              : 'Approved by an editor'}
            , {formatDateTime(latestReview.createdAt)}
          </p>
          <p className="mt-1.5 text-sm leading-relaxed">
            {latestReview.message || 'No message was left with it.'}
          </p>
        </div>
      )}

      <div className={cn('mt-7 grid gap-8', previewOpen && 'xl:grid-cols-2')}>
        <div className="min-w-0">
          <div className="space-y-3">
            <label htmlFor="note-title" className="sr-only">
              Note title
            </label>
            <input
              id="note-title"
              name="title"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                if (titleError) setTitleError(null);
              }}
              maxLength={200}
              placeholder="A working title…"
              autoComplete="off"
              aria-invalid={Boolean(titleError)}
              aria-describedby={titleError ? 'note-title-error' : 'note-title-hint'}
              className="w-full rounded-sm border-0 border-b border-transparent bg-transparent pb-2 font-serif text-3xl font-medium tracking-tight text-foreground placeholder:text-muted-foreground/50 focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 sm:text-4xl lg:text-5xl"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <p id="note-title-hint">A title between 3 and 200 characters.</p>
              <p className="tabular">{title.length} / 200</p>
            </div>
            {titleError && (
              <p id="note-title-error" role="alert" className="text-xs text-destructive">
                {titleError}
              </p>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3 border-y border-border py-3">
            <div className="flex items-center gap-2">
              <label htmlFor="note-category" className="text-xs font-medium text-muted-foreground">
                Kind
              </label>
              <Select
                value={category}
                onValueChange={(value) => setCategory(value as NoteCategory)}
                disabled={saveMutation.isPending}
              >
                <SelectTrigger id="note-category" className="h-9 w-[9.5rem] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="DAILY">{categoryLongLabel('DAILY')}</SelectItem>
                  <SelectItem value="LONG_TERM">{categoryLongLabel('LONG_TERM')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="ml-auto flex flex-wrap items-center gap-4 text-2xs text-muted-foreground">
              <span className="tabular">{words === 1 ? '1 word' : `${words} words`}</span>
              <span className="tabular">about {readingMinutes(words)} min read</span>
              {note?.updatedAt && (
                <span className="hidden sm:inline">Saved {formatDateTime(note.updatedAt)}</span>
              )}
            </div>
          </div>

          <div className="mt-5">
            <RichTextEditor
              value={content}
              onChange={(html) => {
                setContent(html);
                if (contentError) setContentError(null);
              }}
              ariaLabel="Note content"
            />
            {contentError && (
              <p role="alert" className="mt-2 text-xs font-medium text-destructive">
                {contentError}
              </p>
            )}
          </div>

          <div className="mt-6 flex flex-col gap-2 border-t border-border pt-4 text-2xs leading-relaxed text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-1.5">
              <Sparkles className="size-3 text-brand" aria-hidden="true" />
              Formatting stays clean, and links open in a new tab.
            </p>
            <p>
              Ready notes wait their turn in the{' '}
              <Link href="/dashboard/queue" className="text-brand underline underline-offset-4">
                waiting room
              </Link>
              , then go out one by one.
            </p>
          </div>

          <div className="mt-8">
            <NoteImages
              noteId={noteId}
              status={status}
              onSaveFirst={() => handleSave('draft')}
              saving={saveMutation.isPending}
            />
          </div>
        </div>

        {previewOpen && (
          <aside aria-label="Reading preview" className="min-w-0 xl:sticky xl:top-6 xl:self-start">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs font-medium text-muted-foreground">Reading preview</p>
              <span className="text-2xs text-muted-foreground">Live</span>
            </div>
            <ReadingPreview content={content} />
          </aside>
        )}
      </div>

      <ConfirmDialog
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
        title="Leave without saving?"
        description="The words you wrote since your last save will be let go. The saved version stays on your desk."
        confirmLabel="Leave anyway"
        cancelLabel="Keep writing"
        destructive
        onConfirm={() => {
          setLeaveOpen(false);
          router.push('/dashboard');
        }}
      />
    </div>
  );
}
