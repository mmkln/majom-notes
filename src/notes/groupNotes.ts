import type { Note } from './types.ts';

export const groupLabels = {
  pinned: 'Закріплені',
  today: 'Сьогодні',
  yesterday: 'Вчора',
  earlier: 'Раніше',
};

export type NoteGroup = keyof typeof groupLabels;

export function groupNotes(notes: readonly Note[], now = new Date()) {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  const groups: Record<NoteGroup, Note[]> = {
    pinned: [],
    today: [],
    yesterday: [],
    earlier: [],
  };
  for (const note of notes) {
    const updated = new Date(note.updated_at);
    if (note.is_pinned) groups.pinned.push(note);
    else if (updated >= today) groups.today.push(note);
    else if (updated >= yesterday) groups.yesterday.push(note);
    else groups.earlier.push(note);
  }
  return groups;
}
