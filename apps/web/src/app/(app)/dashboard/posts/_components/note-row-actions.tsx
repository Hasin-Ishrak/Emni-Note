'use client';

import Link from 'next/link';
import {
  ArrowUpRight,
  BookOpenText,
  CopyPlus,
  Eye,
  ListPlus,
  Loader2,
  MoreHorizontal,
  Pencil,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { READ_ONLY_COPY } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { NoteActions } from '../_lib/note-actions';
import type { LifecycleNote, NoteLifecycleHandlers } from './use-note-lifecycle';

/** A write item in the row menu. Disabled items keep their reason on a second line. */
function WriteItem({
  icon: Icon,
  label,
  reason,
  destructive = false,
  onSelect,
}: {
  icon: LucideIcon;
  label: string;
  reason?: string | null;
  destructive?: boolean;
  onSelect: () => void;
}) {
  return (
    <DropdownMenuItem
      disabled={Boolean(reason)}
      onSelect={onSelect}
      className={cn('items-start', destructive && 'text-destructive focus:text-destructive')}
    >
      <Icon className="mt-0.5 size-4" aria-hidden="true" />
      <span className="flex min-w-0 flex-col">
        <span>{label}</span>
        {reason && <span className="text-2xs font-normal text-muted-foreground">{reason}</span>}
      </span>
    </DropdownMenuItem>
  );
}

/**
 * Row actions for one of the writer's notes. The quick button is Edit when the
 * note can change, and View when it is locked. Everything else sits in the menu:
 * Preview, the live page, Add to waiting room, a new draft from it, and Delete.
 */
export function NoteRowActions({
  note,
  actions,
  handlers,
  onView,
  busy = false,
}: {
  note: LifecycleNote;
  actions: NoteActions;
  handlers: NoteLifecycleHandlers;
  onView: (noteId: string) => void;
  busy?: boolean;
}) {
  const writeReason = actions.readOnly ? READ_ONLY_COPY.short : null;
  return (
    <div className="flex items-center justify-end gap-0.5">
      {actions.edit ? (
        <Button asChild variant="ghost" size="icon-sm" aria-label={`Edit ${note.title}`}>
          <Link href={`/dashboard/notes/${note.id}/edit`}>
            <Pencil aria-hidden="true" />
          </Link>
        </Button>
      ) : (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`View ${note.title}`}
          onClick={() => onView(note.id)}
        >
          <Eye aria-hidden="true" />
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`More for ${note.title}`}>
            {busy ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <MoreHorizontal aria-hidden="true" />
            )}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel className="truncate">{note.title}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {actions.edit && (
            <DropdownMenuItem onSelect={() => onView(note.id)}>
              <Eye className="size-4" aria-hidden="true" />
              View details
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => handlers.preview(note)}>
            <BookOpenText className="size-4" aria-hidden="true" />
            Preview
          </DropdownMenuItem>
          {actions.openLive && (
            <DropdownMenuItem asChild>
              <Link href={`/notes/${note.id}`}>
                <ArrowUpRight className="size-4" aria-hidden="true" />
                Open the live note
              </Link>
            </DropdownMenuItem>
          )}
          {(actions.queue || actions.duplicate) && <DropdownMenuSeparator />}
          {actions.queue && (
            <WriteItem
              icon={ListPlus}
              label="Add to waiting room"
              reason={writeReason}
              onSelect={() => handlers.queue(note)}
            />
          )}
          {actions.duplicate && (
            <WriteItem
              icon={CopyPlus}
              label="Start a new draft from this"
              reason={writeReason}
              onSelect={() => handlers.duplicate(note)}
            />
          )}
          <DropdownMenuSeparator />
          <WriteItem
            icon={Trash2}
            label="Delete"
            destructive
            reason={writeReason ?? (actions.delete ? null : 'Wait until it finishes sending.')}
            onSelect={() => handlers.remove(note)}
          />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
