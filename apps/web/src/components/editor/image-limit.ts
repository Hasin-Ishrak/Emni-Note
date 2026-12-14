/**
 * What happens when a writer picks more photos than the note can hold.
 * Pure helpers, so the rules are tested apart from the dialog.
 *
 * Copy rule: no underscores, hyphens or dashes in any sentence below.
 */

export interface PickCounts {
  /** Images already attached to the note. */
  saved: number;
  /** Photos picked earlier and waiting to be saved. */
  staged: number;
  /** Most images a note may hold. */
  max: number;
}

/** Room left for new photos. Never below zero. */
export function slotsLeft({ saved, staged, max }: PickCounts): number {
  return Math.max(0, max - Math.max(0, saved) - Math.max(0, staged));
}

export type PickPlan<T> =
  /** Everything fits: stage all of it. */
  | { kind: 'fits'; keep: T[] }
  /** The note is already full: nothing can be added. */
  | { kind: 'full'; drop: T[] }
  /** Too many: the writer chooses up to `slots` of them. */
  | { kind: 'choose'; slots: number; picked: T[] };

/** Decides whether a new pick fits, is refused, or needs the writer to choose. */
export function planPick<T>(picked: readonly T[], counts: PickCounts): PickPlan<T> {
  const slots = slotsLeft(counts);
  if (picked.length === 0) return { kind: 'fits', keep: [] };
  if (slots === 0) return { kind: 'full', drop: [...picked] };
  if (picked.length <= slots) return { kind: 'fits', keep: [...picked] };
  return { kind: 'choose', slots, picked: [...picked] };
}

/**
 * Which picks stay and which are let go. `chosen` is the list of ids the writer
 * kept; null or empty means the dialog was closed, so the first `slots` stay.
 * The original pick order is kept either way.
 */
export function resolveChoice<T extends { localId: string }>(
  picked: readonly T[],
  chosen: readonly string[] | null,
  slots: number,
): { keep: T[]; drop: T[] } {
  const limit = Math.max(0, slots);
  const wanted = chosen && chosen.length > 0 ? new Set(chosen) : null;
  const keep: T[] = [];
  const drop: T[] = [];
  for (const item of picked) {
    const isWanted = wanted ? wanted.has(item.localId) : true;
    if (isWanted && keep.length < limit) keep.push(item);
    else drop.push(item);
  }
  return { keep, drop };
}

/** Adds or removes one id. Adding is ignored once `slots` are taken. */
export function toggleChoice(chosen: readonly string[], id: string, slots: number): string[] {
  if (chosen.includes(id)) return chosen.filter((value) => value !== id);
  if (chosen.length >= slots) return [...chosen];
  return [...chosen, id];
}

/** The confirm button works for 1 up to `slots` choices. */
export function canConfirmChoice(count: number, slots: number): boolean {
  return count >= 1 && count <= slots;
}

function photos(count: number): string {
  return count === 1 ? '1 photo' : `${count} photos`;
}

export function limitDialogCopy(picked: number, slots: number, max: number) {
  const title = slots === 1 ? 'Choose 1 photo to keep' : `Choose up to ${slots} photos to keep`;
  const room =
    slots >= max
      ? `A note holds up to ${max}.`
      : `A note holds up to ${max}, so there is room for ${slots} more.`;
  return {
    title,
    description: `You picked ${photos(picked)}. ${room} The ones you do not choose will be let go.`,
    counter: (chosen: number) => `${chosen} of ${slots} chosen`,
    confirm: (chosen: number) => (chosen === 0 ? 'Keep photos' : `Keep ${photos(chosen)}`),
    fallback: slots === 1 ? 'Keep the first one' : `Keep the first ${slots}`,
  };
}

/** Toast after the dialog was closed without choosing. */
export function keptFirstMessage(kept: number): string {
  return kept === 1
    ? 'Kept the first photo. The rest were let go.'
    : `Kept the first ${kept}. The rest were let go.`;
}

/** Toast when the note has no room at all. */
export function fullMessage(max: number): string {
  return `This note already holds ${max} images. Remove one to add another.`;
}
