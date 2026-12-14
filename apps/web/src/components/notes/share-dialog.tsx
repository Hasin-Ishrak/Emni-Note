'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Link2, Linkedin, MessageCircle, Share2, Twitter } from 'lucide-react';
import { toast } from 'sonner';
import type { ShareChannel } from '@emni/shared';
import { errorMessage, recordShare } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { READ_ONLY_COPY } from '@/lib/labels';
import { WhyDisabled } from '@/components/account/why-disabled';
import { CountUp } from '@/components/motion/count-up';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface ShareDialogProps {
  noteId: string;
  title: string;
  initialCount: number;
}

export function ShareDialog({ noteId, title, initialCount }: ShareDialogProps) {
  const { isBanned } = useAuth();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sharedDelta, setSharedDelta] = useState(0);
  const queryClient = useQueryClient();

  const shareMutation = useMutation({
    mutationFn: (channel: ShareChannel) => recordShare(noteId, channel),
    onSuccess: (notice) => {
      setSharedDelta((current) => current + 1);
      if (notice?.text) toast.success(notice.text);
      void queryClient.invalidateQueries({ queryKey: ['notes', 'public'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const getUrl = () =>
    typeof window === 'undefined' ? '' : `${window.location.origin}/notes/${noteId}`;

  const openShareWindow = (url: string, channel: ShareChannel) => {
    window.open(url, '_blank', 'noopener,noreferrer');
    shareMutation.mutate(channel);
    setOpen(false);
  };

  const handleCopy = async () => {
    const url = getUrl();
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      shareMutation.mutate('LINK');
      toast.success('Link copied to your clipboard.');
      window.setTimeout(() => setCopied(false), 2000);
      setOpen(false);
    } catch {
      toast.error(
        'The link could not be copied. Select it in the address bar and copy it by hand.',
      );
    }
  };

  const handleNative = async () => {
    const url = getUrl();
    if (typeof navigator.share !== 'function') {
      toast.error('This browser cannot share directly. Copy the link instead.');
      return;
    }
    try {
      await navigator.share({ title, url });
      shareMutation.mutate('NATIVE');
      setOpen(false);
    } catch {
      // The person dismissed the native share sheet; nothing to report.
    }
  };

  const encodedUrl = encodeURIComponent(getUrl());
  const encodedText = encodeURIComponent(title);

  const options: {
    channel: ShareChannel;
    label: string;
    icon: typeof Link2;
    onClick: () => void;
  }[] = [
    {
      channel: 'LINK',
      label: 'Copy link',
      icon: Copy,
      onClick: () => void handleCopy(),
    },
    {
      channel: 'X',
      label: 'Share on X',
      icon: Twitter,
      onClick: () =>
        openShareWindow(
          `https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedText}`,
          'X',
        ),
    },
    {
      channel: 'LINKEDIN',
      label: 'Share on LinkedIn',
      icon: Linkedin,
      onClick: () =>
        openShareWindow(
          `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
          'LINKEDIN',
        ),
    },
    {
      channel: 'WHATSAPP',
      label: 'Share on WhatsApp',
      icon: MessageCircle,
      onClick: () =>
        openShareWindow(`https://wa.me/?text=${encodedText}%20${encodedUrl}`, 'WHATSAPP'),
    },
    {
      channel: 'NATIVE',
      label: 'Use device share',
      icon: Share2,
      onClick: () => void handleNative(),
    },
  ];

  return (
    <div className="flex items-center gap-2">
      <WhyDisabled reason={isBanned ? READ_ONLY_COPY.share : null}>
        <Button
          variant="outline"
          onClick={() => setOpen(true)}
          disabled={isBanned}
          className="gap-2"
          aria-label="Share this note"
        >
          <Share2 className="size-4" aria-hidden="true" />
          <span className="tabular">
            <CountUp value={initialCount + sharedDelta} />
          </span>
          <span className="text-xs font-normal text-muted-foreground">
            {initialCount + sharedDelta === 1 ? 'share' : 'shares'}
          </span>
        </Button>
      </WhyDisabled>

      <Dialog open={open && !isBanned} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Pass it on</DialogTitle>
            <DialogDescription>Send “{title}” to someone who would read it well.</DialogDescription>
          </DialogHeader>

          <div className="grid gap-1.5">
            {options.map((option) => {
              const Icon = option.icon;
              return (
                <button
                  key={option.channel}
                  type="button"
                  onClick={option.onClick}
                  disabled={shareMutation.isPending}
                  className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-transparent px-3 text-left text-sm transition-colors hover:border-border hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-brand">
                    {option.channel === 'LINK' && copied ? (
                      <Check className="size-4" aria-hidden="true" />
                    ) : (
                      <Icon className="size-4" aria-hidden="true" />
                    )}
                  </span>
                  {option.label}
                </button>
              );
            })}
          </div>

          <p className="border-t border-border pt-4 text-2xs leading-relaxed text-muted-foreground">
            We count shares by channel and nothing more. No outside trackers are loaded here.
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
