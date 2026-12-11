'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  ChevronDown,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  SunMoon,
  UserRound,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import { useAuth } from '@/lib/auth-context';
import { errorMessage } from '@/lib/api';
import { canWriteRole, roleLabel } from '@/lib/labels';
import { initials } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export function UserMenu({ full = false }: { full?: boolean }) {
  const { user, logout } = useAuth();
  const { setTheme, resolvedTheme } = useTheme();
  const router = useRouter();

  if (!user) return null;

  const handleSignOut = async () => {
    try {
      await logout();
      toast.success('Signed out. Come back soon.');
      router.push('/');
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {full ? (
          <button
            type="button"
            className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Account menu for ${user.name}`}
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-brand-soft text-xs font-semibold text-brand">
              {initials(user.name)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{user.name}</span>
              <span className="block truncate text-2xs text-muted-foreground">
                {roleLabel(user.role)}
              </span>
            </span>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        ) : (
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full border border-border"
            aria-label={`Account menu for ${user.name}`}
          >
            <span className="text-xs font-semibold text-brand">{initials(user.name)}</span>
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 max-w-[calc(100vw-2rem)]">
        <DropdownMenuLabel>
          <span className="block truncate text-sm font-medium text-foreground">{user.name}</span>
          <span className="block truncate font-normal text-muted-foreground" title={user.email}>
            {user.email}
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
        <DropdownMenuItem asChild>
          <Link href="/profile">
            <UserRound className="size-4 text-muted-foreground" aria-hidden="true" />
            Profile
          </Link>
        </DropdownMenuItem>
        {(user.role === 'ADMIN' || user.role === 'MODERATOR') && (
          <DropdownMenuItem asChild>
            <Link href="/moderation/review">
              <ShieldCheck className="size-4 text-muted-foreground" aria-hidden="true" />
              Moderation desk
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="flex items-center gap-2">
          <SunMoon className="size-3.5" aria-hidden="true" />
          Theme
        </DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => setTheme('light')}>
          Light {resolvedTheme === 'light' && <span className="ml-auto text-2xs">Active</span>}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setTheme('dark')}>
          Dark {resolvedTheme === 'dark' && <span className="ml-auto text-2xs">Active</span>}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setTheme('system')}>Follow system</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem destructive onSelect={() => void handleSignOut()}>
          <LogOut className="size-4" aria-hidden="true" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
