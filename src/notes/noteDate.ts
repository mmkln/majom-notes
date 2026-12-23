import type { NoteGroup } from './groupNotes.ts';

const time = new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit' });
const shortDate = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short' });

export function formatNoteDate(value: string, group: NoteGroup): string {
  if (group === 'pinned' || group === 'yesterday') return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return (group === 'today' ? time : shortDate).format(date);
}

export function formatUpdatedAt(value: string, now = new Date()): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const day = date.toDateString();
  const label = day === now.toDateString() ? 'Сьогодні'
    : day === yesterday.toDateString() ? 'Вчора' : shortDate.format(date);
  return label + ', ' + time.format(date);
}
