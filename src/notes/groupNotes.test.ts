import { expect, it } from 'vitest';
import { formatNoteDate, formatUpdatedAt } from './noteDate.ts';
import { groupNotes } from './groupNotes.ts';
import type { Note } from './types.ts';

it('groups in local calendar time across a year boundary without duplicating pins', () => {
  const now = new Date(2027, 0, 1, 0, 45);
  const notes = [
    { is_pinned: true, updated_at: now.toISOString() },
    { updated_at: now.toISOString() },
    { updated_at: new Date(2027, 0, 1, 0).toISOString() },
    { updated_at: new Date(2026, 11, 31, 23).toISOString() },
    { updated_at: new Date(2026, 11, 30, 23).toISOString() },
  ] as Note[];
  expect(groupNotes(notes, now)).toEqual({
    pinned: notes.slice(0, 1), today: notes.slice(1, 3),
    yesterday: [notes[3]], earlier: [notes[4]],
  });
});

it('shows times for today and yesterday, short dates for earlier notes and no dates for pins', () => {
  const now = new Date(2027, 0, 1, 0, 45);
  const yesterday = new Date(2026, 11, 31, 23, 58).toISOString();
  expect(formatNoteDate(yesterday, 'pinned')).toBe('');
  expect(formatNoteDate(yesterday, 'yesterday')).toBe('23:58');
  expect(formatNoteDate(now.toISOString(), 'today')).toBe('00:45');
  expect(formatNoteDate(yesterday, 'earlier')).toMatch(/^31\s+груд/);
  expect(formatUpdatedAt(now.toISOString(), now)).toBe('Сьогодні, 00:45');
  expect(formatUpdatedAt(yesterday, now)).toBe('Вчора, 23:58');
  expect(formatNoteDate('invalid', 'earlier')).toBe('');
  expect(formatUpdatedAt('invalid', now)).toBe('');
});
