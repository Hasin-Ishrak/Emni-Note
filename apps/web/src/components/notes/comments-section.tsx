'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, MessageSquare, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { createCommentSchema, type CommentDto } from '@emni/shared';
import {
  createComment,
  deleteComment,
  errorMessage,
  fieldErrorsFrom,
  getComments,
  isAbortError,
} from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatCount, relativeTime } from '@/lib/format';
import { initials } from '@/lib/utils';
import { queryKeys } from '@/lib/query-keys';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { QueryError } from '@/components/query-error';

export function CommentsSection({
  noteId,
  commentCount,
  notePath,
}: {
  noteId: string;
  commentCount: number;
  notePath: string;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CommentDto | null>(null);

  const commentsQuery = useInfiniteQuery({
    queryKey: [...queryKeys.comments(noteId), 'list'],
    queryFn: ({ pageParam, signal }) =>
      getComments(noteId, { limit: 10, cursor: pageParam || undefined }, signal),
    initialPageParam: '',
    getNextPageParam: (lastPage) => lastPage.pageInfo.nextCursor ?? undefined,
  });

  const createMutation = useMutation({
    mutationFn: (text: string) => createComment(noteId, text),
    onSuccess: (result) => {
      setBody('');
      setError(null);
      toast.success(result.notice?.text ?? 'Comment posted.');
      void queryClient.invalidateQueries({ queryKey: queryKeys.comments(noteId) });
      void queryClient.invalidateQueries({ queryKey: ['notes'] });
    },
    onError: (mutationError) => {
      if (isAbortError(mutationError)) return;
      const fields = fieldErrorsFrom(mutationError);
      const message = fields?.fieldErrors.body?.[0] ?? fields?.formErrors[0] ?? errorMessage(mutationError);
      setError(message);
      toast.error(message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (commentId: string) => deleteComment(commentId),
    onSuccess: (notice) => {
      setDeleteTarget(null);
      toast.success(notice?.text ?? 'Comment deleted.');
      void queryClient.invalidateQueries({ queryKey: queryKeys.comments(noteId) });
      void queryClient.invalidateQueries({ queryKey: ['notes'] });
    },
    onError: (mutationError) => {
      if (isAbortError(mutationError)) return;
      toast.error(errorMessage(mutationError));
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || createMutation.isPending) return;
    const parsed = createCommentSchema.safeParse({ body });
    if (!parsed.success) {
      setError(parsed.error.flatten().fieldErrors.body?.[0] ?? 'Write a comment first.');
      return;
    }
    createMutation.mutate(parsed.data.body);
  };

  const comments = commentsQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const total = commentsQuery.data ? comments.length : commentCount;

  return (
    <section aria-labelledby="comments-title" className="border-t border-border pt-10">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="comments-title" className="font-serif text-2xl font-medium tracking-tight">
          Conversation
        </h2>
        <p className="text-sm tabular text-muted-foreground">
          {formatCount(total)} {total === 1 ? 'comment' : 'comments'}
        </p>
      </div>

      {!user ? (
        <div className="mt-5 flex flex-col gap-3 rounded-sm border border-border bg-card/60 p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Reading is open. Sign in to add your voice to the conversation.
          </p>
          <Button asChild size="sm" className="shrink-0">
            <Link href={`/login?next=${encodeURIComponent(notePath)}`}>
              Sign in to comment
            </Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-6" noValidate>
          <div className="space-y-2">
            <Label htmlFor="comment-body">Leave a comment</Label>
            <Textarea
              id="comment-body"
              name="body"
              value={body}
              onChange={(event) => {
                setBody(event.target.value);
                if (error) setError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              maxLength={2000}
              rows={3}
              placeholder="Add something useful, kind, or curious…"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'comment-error' : 'comment-hint'}
              disabled={createMutation.isPending}
            />
          </div>
          <div className="mt-2 flex items-center justify-between gap-3">
            <p
              id={error ? 'comment-error' : 'comment-hint'}
              className={
                error
                  ? 'text-xs leading-relaxed text-destructive'
                  : 'text-xs tabular text-muted-foreground'
              }
              role={error ? 'alert' : undefined}
            >
              {error ?? `${body.length} / 2000 characters. Enter to post, Shift+Enter for a new line.`}
            </p>
            <Button type="submit" size="sm" disabled={createMutation.isPending || !body.trim()}>
              {createMutation.isPending && (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              )}
              {createMutation.isPending ? 'Posting…' : 'Post comment'}
            </Button>
          </div>
        </form>
      )}

      <div className="mt-8" aria-live="polite">
        {commentsQuery.isPending && (
          <div className="space-y-4">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="flex gap-3">
                <Skeleton className="size-9 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-32" />
                  <Skeleton className="h-4 w-3/4" />
                </div>
              </div>
            ))}
          </div>
        )}

        {commentsQuery.isError && !commentsQuery.isPending && (
          <QueryError error={commentsQuery.error} onRetry={() => void commentsQuery.refetch()} />
        )}

        {!commentsQuery.isPending && !commentsQuery.isError && comments.length === 0 && (
          <EmptyState
            icon={MessageSquare}
            title="No comments yet."
            description={
              user
                ? 'Be the first to respond. A specific thought is worth more than a compliment.'
                : 'Be the first to respond. Sign in when you are ready to join in.'
            }
            compact
          />
        )}

        {comments.length > 0 && (
          <ol className="divide-y divide-border border-y border-border">
            {comments.map((comment) => {
              const canDelete = user && (user.id === comment.author.id || user.role === 'ADMIN');
              return (
                <li key={comment.id} className="py-5">
                  <div className="flex gap-3">
                    <span
                      className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-brand-soft text-2xs font-semibold text-brand"
                      aria-hidden="true"
                    >
                      {initials(comment.author.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="text-sm font-medium">{comment.author.name}</span>
                        <time
                          dateTime={comment.createdAt}
                          className="text-2xs text-muted-foreground"
                        >
                          {relativeTime(comment.createdAt)}
                        </time>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(comment)}
                            className="ml-auto inline-flex size-9 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            aria-label={`Delete comment by ${comment.author.name}`}
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground/90">
                        {comment.body}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        {commentsQuery.hasNextPage && (
          <div className="mt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void commentsQuery.fetchNextPage()}
              disabled={commentsQuery.isFetchingNextPage}
            >
              {commentsQuery.isFetchingNextPage && (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              )}
              {commentsQuery.isFetchingNextPage ? 'Loading…' : 'Load more comments'}
            </Button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete this comment?"
        description="The comment will be removed for everyone. This cannot be undone."
        confirmLabel="Delete comment"
        destructive
        pending={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </section>
  );
}
