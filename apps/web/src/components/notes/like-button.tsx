'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Heart, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { errorMessage } from '@/lib/api';
import { likeNote, unlikeNote } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { READ_ONLY_COPY } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { WhyDisabled } from '@/components/account/why-disabled';
import { CountUp } from '@/components/motion/count-up';
import { Button } from '@/components/ui/button';

interface LikeButtonProps {
  noteId: string;
  initialCount: number;
}

export function LikeButton({ noteId, initialCount }: LikeButtonProps) {
  const { user, isBanned } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [liked, setLiked] = useState(false);
  const [count, setCount] = useState(initialCount);

  const mutation = useMutation({
    mutationFn: (nextLiked: boolean) => (nextLiked ? likeNote(noteId) : unlikeNote(noteId)),
    onMutate: (nextLiked) => {
      const previous = { liked, count };
      setLiked(nextLiked);
      setCount((current) => Math.max(0, current + (nextLiked ? 1 : -1)));
      return { previous };
    },
    onError: (error, _nextLiked, context) => {
      if (context?.previous) {
        setLiked(context.previous.liked);
        setCount(context.previous.count);
      }
      toast.error(errorMessage(error));
    },
    onSuccess: (_data, nextLiked) => {
      toast.success(nextLiked ? 'Liked. Thank you for reading.' : 'Like removed.');
      void queryClient.invalidateQueries({ queryKey: ['notes', 'public'] });
    },
  });

  const handleClick = () => {
    if (!user) {
      toast('Sign in to like this note.', {
        action: {
          label: 'Sign in',
          onClick: () => router.push(`/login?next=${encodeURIComponent(`/notes/${noteId}`)}`),
        },
      });
      return;
    }
    if (isBanned) return;
    mutation.mutate(!liked);
  };

  return (
    <WhyDisabled reason={isBanned ? READ_ONLY_COPY.like : null}>
      <Button
        variant="outline"
        onClick={handleClick}
        disabled={mutation.isPending || isBanned}
        aria-pressed={liked}
        aria-label={liked ? 'Remove your like' : 'Like this note'}
        className={cn('gap-2', liked && 'border-brand bg-brand-soft text-brand')}
      >
        {mutation.isPending ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <Heart className={cn('size-4', liked && 'fill-current')} aria-hidden="true" />
        )}
        <span className="tabular">
          <CountUp value={count} />
        </span>
        <span className="text-xs font-normal text-muted-foreground">
          {count === 1 ? 'like' : 'likes'}
        </span>
      </Button>
    </WhyDisabled>
  );
}
