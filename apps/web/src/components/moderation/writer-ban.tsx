'use client';

import { useState } from 'react';
import { ShieldBan, UserRoundCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { cn } from '@/lib/utils';
import { WhyDisabled } from '@/components/account/why-disabled';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { BanDialog } from './ban-dialog';
import { banBlockReason } from './ban-rules';
import { useAccountLookup } from './use-account-lookup';
import type { BanTarget } from './use-ban-actions';

interface Writer {
  id: string;
  name: string;
}

const CHECKING = 'Checking their account…';

/**
 * A note's writer as a ban target: looks them up for role and ban state, then
 * applies the same who can ban whom rule as the People page.
 */
export function useWriterBan(author: Writer, enabled = true) {
  const { user: me } = useAuth();
  const lookup = useAccountLookup(author, enabled);
  const person = lookup.data ?? null;
  const target: BanTarget = person ?? { id: author.id, name: author.name };
  return {
    target,
    banned: Boolean(person?.bannedAt),
    checking: enabled && lookup.isLoading,
    blocked: banBlockReason(me, target),
  };
}

/**
 * "Ban writer" for the review sheet: a quiet destructive action kept apart from
 * Approve and Send back. Turns into "Unban writer" when they are already banned.
 */
export function BanWriterButton({ author, className }: { author: Writer; className?: string }) {
  const [open, setOpen] = useState(false);
  const { target, banned, checking, blocked } = useWriterBan(author);
  const reason = checking ? CHECKING : blocked;

  return (
    <>
      <WhyDisabled reason={reason}>
        <Button
          variant={banned ? 'outline' : 'ghost'}
          size="sm"
          disabled={Boolean(reason)}
          onClick={() => setOpen(true)}
          className={cn(
            !banned &&
              'text-destructive interactive:hover:bg-destructive/10 interactive:hover:text-destructive',
            className,
          )}
        >
          {banned ? <UserRoundCheck aria-hidden="true" /> : <ShieldBan aria-hidden="true" />}
          {banned ? 'Unban writer' : 'Ban writer'}
        </Button>
      </WhyDisabled>
      <BanDialog target={target} open={open} onOpenChange={setOpen} />
    </>
  );
}

/**
 * The same action as a row menu item. Mounts only while the menu is open, so
 * the lookup runs for the row someone is actually looking at.
 */
export function BanWriterMenuItem({
  author,
  onPick,
}: {
  author: Writer;
  onPick: (target: BanTarget) => void;
}) {
  const { target, banned, checking, blocked } = useWriterBan(author);
  return (
    <DropdownMenuItem
      disabled={checking || Boolean(blocked)}
      onSelect={() => onPick(target)}
      className={cn('items-start', !banned && 'text-destructive focus:text-destructive')}
    >
      {banned ? (
        <UserRoundCheck className="mt-0.5 size-4" aria-hidden="true" />
      ) : (
        <ShieldBan className="mt-0.5 size-4" aria-hidden="true" />
      )}
      <span className="flex min-w-0 flex-col">
        <span>{checking ? CHECKING : banned ? 'Unban writer' : 'Ban writer'}</span>
        {blocked && !checking && (
          <span className="text-2xs font-normal text-muted-foreground">{blocked}</span>
        )}
      </span>
    </DropdownMenuItem>
  );
}
