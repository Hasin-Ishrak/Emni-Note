'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  BookOpen,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { errorMessage } from '@/lib/api';
import { canModerateRole, canWriteRole, roleLabel } from '@/lib/labels';
import { cn, initials } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-brand-soft font-semibold text-brand ring-1 ring-brand/15',
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

/**
 * Account menu behind the avatar. `full` shows the name and role beside the
 * avatar (for side panels); the default is a round avatar button for top bars.
 */
export function UserMenu({ full = false }: { full?: boolean }) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  if (!user) return null;

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await logout();
      toast.success('Signed out. Come back soon.');
      router.push('/');
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSigningOut(false);
    }
  };

  const trigger = full ? (
    <button
      type="button"
      className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors duration-200 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted"
      aria-label={`Account menu for ${user.name}`}
    >
      <Avatar name={user.name} className="size-9 text-xs" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{user.name}</span>
        <span className="block truncate text-2xs text-muted-foreground">{roleLabel(user.role)}</span>
      </span>
      <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  ) : (
    <button
      type="button"
      className="group inline-flex size-11 items-center justify-center rounded-full transition-transform duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-95 motion-reduce:active:scale-100"
      aria-label={`Account menu for ${user.name}`}
    >
      <Avatar
        name={user.name}
        className="size-9 text-xs transition-[box-shadow] duration-200 group-hover:ring-2 group-hover:ring-brand/40 group-data-[state=open]:ring-2 group-data-[state=open]:ring-brand/60"
      />
    </button>
  );

  return (
    <DropdownMenu>
      {full ? (
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom">Your account</TooltipContent>
        </Tooltip>
      )}
      <DropdownMenuContent align="end" className="w-64 max-w-[calc(100vw-2rem)]">
        <DropdownMenuLabel className="flex items-center gap-3 py-2.5">
          <Avatar name={user.name} className="size-9 text-xs" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-foreground">{user.name}</span>
            <span className="block truncate font-normal text-muted-foreground" title={user.email}>
              {user.email}
            </span>
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {canWriteRole(user.role) && (
          <DropdownMenuItem asChild>
            <Link href="/dashboard">
              <LayoutDashboard className="size-4 text-muted-foreground" aria-hidden="true" />
              Your desk
            </Link>
          </DropdownMenuItem>
        )}
        {canModerateRole(user.role) && (
          <DropdownMenuItem asChild>
            <Link href="/moderation/review">
              <ShieldCheck className="size-4 text-muted-foreground" aria-hidden="true" />
              Review desk
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link href="/profile">
            <UserRound className="size-4 text-muted-foreground" aria-hidden="true" />
            Profile
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/">
            <BookOpen className="size-4 text-muted-foreground" aria-hidden="true" />
            Read the feed
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          destructive
          disabled={signingOut}
          onSelect={(event) => {
            event.preventDefault();
            void handleSignOut();
          }}
        >
          <LogOut className="size-4" aria-hidden="true" />
          {signingOut ? 'Signing out…' : 'Sign out'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
