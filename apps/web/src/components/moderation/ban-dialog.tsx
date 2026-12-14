'use client';

import { useId, useState } from 'react';
import { motion } from 'framer-motion';
import { CirclePause, ShieldBan, UserRoundCheck } from 'lucide-react';
import { BAN_MESSAGE_MAX } from '@emni/shared';
import { fieldErrorsFrom } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatCount, formatDate } from '@/lib/format';
import { roleLabel } from '@/lib/labels';
import { durations, easings } from '@/lib/motion';
import { cn, initials } from '@/lib/utils';
import { WhyDisabled } from '@/components/account/why-disabled';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { banBlockReason, banMessageLine, firstName } from './ban-rules';
import { useBanActions, type BanTarget } from './use-ban-actions';

interface BanDialogProps {
  /** Who the dialog is about. Null closes it. Already banned people get the Unban confirm. */
  target: BanTarget | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Still looking the person up (role and ban state unknown yet). */
  resolving?: boolean;
}

/**
 * Ban, or lift a ban, in one place. Banning explains what changes, takes an
 * optional message the person will read, and stays open until the server
 * agrees, so a typed message is never lost. Unbanning is a small confirm that
 * closes at once while the row flips.
 */
export function BanDialog({ target, open, onOpenChange, resolving = false }: BanDialogProps) {
  const { ban, unban } = useBanActions();
  const busy = ban.isPending;

  return (
    <Dialog
      open={open && Boolean(target)}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-lg">
        {target &&
          (resolving ? (
            <ResolvingBody name={target.name} />
          ) : target.bannedAt ? (
            <UnbanBody
              key={`unban-${target.id}`}
              target={target}
              onCancel={() => onOpenChange(false)}
              onConfirm={() => {
                unban.mutate(target);
                onOpenChange(false);
              }}
            />
          ) : (
            <BanBody
              key={`ban-${target.id}`}
              target={target}
              pending={busy}
              onCancel={() => onOpenChange(false)}
              onConfirm={(message, onFieldError) =>
                ban.mutate(
                  { target, message },
                  {
                    onSuccess: () => onOpenChange(false),
                    onError: (error) => {
                      const field = fieldErrorsFrom(error)?.fieldErrors.message?.[0];
                      if (field) onFieldError(field);
                    },
                  },
                )
              }
            />
          ))}
      </DialogContent>
    </Dialog>
  );
}

function PersonCard({ target }: { target: BanTarget }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: durations.base, ease: easings.out }}
      className="flex min-w-0 items-center gap-3 rounded-xl border border-border/80 bg-muted/30 px-3.5 py-3"
    >
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand"
      >
        {initials(target.name)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{target.name}</p>
        {target.email && <p className="truncate text-xs text-muted-foreground">{target.email}</p>}
      </div>
      {target.role && (
        <Badge variant={target.role === 'ADMIN' ? 'default' : 'outline'} className="shrink-0">
          {roleLabel(target.role)}
        </Badge>
      )}
    </motion.div>
  );
}

function ResolvingBody({ name }: { name: string }) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>{`Checking ${firstName(name)}’s account`}</DialogTitle>
        <DialogDescription>One moment while we look up their role and status.</DialogDescription>
      </DialogHeader>
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-16 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    </>
  );
}

function BlockedNote({ reason }: { reason: string }) {
  return (
    <p
      role="note"
      className="rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-muted-foreground"
    >
      {reason}
    </p>
  );
}

function BanBody({
  target,
  pending,
  onCancel,
  onConfirm,
}: {
  target: BanTarget;
  pending: boolean;
  onCancel: () => void;
  onConfirm: (message: string, onFieldError: (message: string) => void) => void;
}) {
  const { user: me } = useAuth();
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const fieldId = useId();
  const countId = `${fieldId}-count`;
  const errorId = `${fieldId}-error`;
  const blocked = banBlockReason(me, target);
  const used = message.length;
  const nearLimit = used >= BAN_MESSAGE_MAX * 0.9;
  const name = firstName(target.name);

  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (blocked || pending) return;
        setError(null);
        onConfirm(message, setError);
      }}
    >
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <ShieldBan className="size-5 shrink-0 text-destructive" aria-hidden="true" />
          {`Ban ${target.name}?`}
        </DialogTitle>
        <DialogDescription>
          {`${name} can still sign in and read every note. Writing, commenting, liking and sharing pause until the ban is lifted.`}
        </DialogDescription>
      </DialogHeader>

      <PersonCard target={target} />

      {blocked ? (
        <BlockedNote reason={blocked} />
      ) : (
        <div className="space-y-2">
          <Label htmlFor={fieldId}>{`A message for ${name}`}</Label>
          <Textarea
            id={fieldId}
            name="message"
            rows={4}
            value={message}
            maxLength={BAN_MESSAGE_MAX}
            onChange={(event) => {
              setMessage(event.target.value);
              if (error) setError(null);
            }}
            placeholder="Optional. They will see this message."
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${errorId} ${countId}` : countId}
            disabled={pending}
            autoComplete="off"
          />
          <div className="flex items-start justify-between gap-3">
            {error ? (
              <p id={errorId} role="alert" className="text-xs text-destructive">
                {error}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                It sits at the top of every page while the ban lasts.
              </p>
            )}
            <p
              id={countId}
              className={cn(
                'shrink-0 text-xs tabular text-muted-foreground transition-colors duration-200',
                nearLimit && 'font-medium text-signal',
              )}
            >
              {`${formatCount(used)} of ${formatCount(BAN_MESSAGE_MAX)}`}
            </p>
          </div>
        </div>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <WhyDisabled reason={blocked}>
          <Button type="submit" variant="destructive" disabled={Boolean(blocked)} loading={pending}>
            {!pending && <ShieldBan aria-hidden="true" />}
            {pending ? 'Banning…' : 'Ban account'}
          </Button>
        </WhyDisabled>
      </DialogFooter>
    </form>
  );
}

function UnbanBody({
  target,
  onCancel,
  onConfirm,
}: {
  target: BanTarget;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { user: me } = useAuth();
  const blocked = banBlockReason(me, target);
  const by = target.bannedBy?.name?.trim();

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <UserRoundCheck className="size-5 shrink-0 text-brand" aria-hidden="true" />
          {`Unban ${target.name}?`}
        </DialogTitle>
        <DialogDescription>
          {`${firstName(target.name)} can write, comment, like and share again straight away.`}
        </DialogDescription>
      </DialogHeader>

      <PersonCard target={target} />

      {target.bannedAt && (
        <div className="flex gap-2.5 text-sm text-muted-foreground">
          <CirclePause className="mt-0.5 size-4 shrink-0 text-signal" aria-hidden="true" />
          <p className="min-w-0 [overflow-wrap:anywhere]">
            {`Banned on ${formatDate(target.bannedAt)}${by ? ` by ${by}` : ''}. ${banMessageLine(target.banReason)}`}
          </p>
        </div>
      )}

      {blocked && <BlockedNote reason={blocked} />}

      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          Keep the ban
        </Button>
        <WhyDisabled reason={blocked}>
          <Button onClick={onConfirm} disabled={Boolean(blocked)}>
            <UserRoundCheck aria-hidden="true" />
            Unban account
          </Button>
        </WhyDisabled>
      </DialogFooter>
    </>
  );
}
