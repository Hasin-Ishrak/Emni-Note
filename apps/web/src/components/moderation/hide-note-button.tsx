'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import { canModerate } from '@emni/shared';
import { errorHint, errorMessage, fieldErrorsFrom, hideNote, isAbortError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

interface HideNoteButtonProps {
  noteId: string;
  title: string;
  className?: string;
}

/**
 * "Hide" for moderators and admins on a public note. Renders nothing for
 * everyone else. After hiding, the note leaves public view, so this goes to
 * the moderation list of hidden notes.
 */
export function HideNoteButton({ noteId, title, className }: HideNoteButtonProps) {
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () => hideNote(noteId, reason.trim() || undefined),
    onSuccess: ({ notice }) => {
      setOpen(false);
      toast.success(notice?.text ?? `“${title}” is hidden from readers.`);
      void queryClient.invalidateQueries({ queryKey: ['notes'] });
      void queryClient.invalidateQueries({ queryKey: ['moderation'] });
      router.push('/moderation/hidden');
    },
    onError: (error) => {
      if (isAbortError(error)) return;
      const message = fieldErrorsFrom(error)?.fieldErrors.reason?.[0];
      if (message) {
        setReasonError(message);
        return;
      }
      toast.error(errorMessage(error), { description: errorHint(error) });
    },
  });

  if (!canModerate(user?.role)) return null;

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className={className}
        onClick={() => {
          setReason('');
          setReasonError(null);
          setOpen(true);
        }}
      >
        <EyeOff className="size-4" aria-hidden="true" />
        Hide
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={(next) => {
          if (!mutation.isPending) setOpen(next);
        }}
        title="Hide this note?"
        description="Readers will no longer see it. The writer keeps it, with your reason beside it, and their trust is reset."
        confirmLabel="Hide note"
        destructive
        pending={mutation.isPending}
        onConfirm={() => mutation.mutate()}
      >
        <div className="space-y-2">
          <Label htmlFor="hide-reason">Reason (optional)</Label>
          <Textarea
            id="hide-reason"
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              if (reasonError) setReasonError(null);
            }}
            rows={3}
            maxLength={500}
            placeholder="A short, kind word for the writer…"
            aria-invalid={Boolean(reasonError)}
            aria-describedby={reasonError ? 'hide-reason-error' : undefined}
            disabled={mutation.isPending}
          />
          {reasonError && (
            <p id="hide-reason-error" role="alert" className="text-xs text-destructive">
              {reasonError}
            </p>
          )}
        </div>
      </ConfirmDialog>
    </>
  );
}
