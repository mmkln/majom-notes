import { describe, expect, it, vi } from 'vitest';

import type { DraftRepository, StoredDraft } from './DraftStorage.ts';
import type { NoteListOptions, NotesApiClient } from './NotesApiClient.ts';
import { NotesStore } from './NotesStore.ts';
import type { Note, PaginatedResponse } from './types.ts';

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: '2db3cd30-5d10-4f74-8fe2-6680fa8605a2',
    title: 'Перша нотатка',
    body: 'Текст',
    status: 'active',
    is_pinned: false,
    meta: {},
    created_at: '2026-09-03T08:00:00Z',
    updated_at: '2026-09-03T09:00:00Z',
    ...overrides,
  };
}

function page(results: Note[]): PaginatedResponse<Note> {
  return { count: results.length, next: null, previous: null, results };
}

function createApi(overrides: Partial<NotesApiClient> = {}): NotesApiClient {
  return {
    list: vi.fn(async ({ status }: NoteListOptions) =>
      page(
        status === 'archived'
          ? [note({ id: '9d5a037b-6212-4743-a899-15f415620f32', status })]
          : [note()],
      ),
    ),
    create: vi.fn(async () => note()),
    patch: vi.fn(async (_id: string, payload: Partial<Note>) => note(payload)),
    delete: vi.fn(async () => undefined),
    pin: vi.fn(async () => note({ is_pinned: true })),
    unpin: vi.fn(async () => note({ is_pinned: false })),
    archive: vi.fn(async () => note({ status: 'archived' })),
    unarchive: vi.fn(async () => note({ status: 'active' })),
    ...overrides,
  } as unknown as NotesApiClient;
}

class MemoryDraftStorage implements DraftRepository {
  private readonly drafts = new Map<string, StoredDraft>();

  public load(noteId: string): StoredDraft | null {
    return this.drafts.get(noteId) ?? null;
  }

  public save(draft: StoredDraft): void {
    this.drafts.set(draft.noteId, { ...draft });
  }

  public remove(noteId: string): void {
    this.drafts.delete(noteId);
  }
}

describe('NotesStore', () => {
  it('opens the linked archive entry without first selecting an active note', async () => {
    const store = new NotesStore(createApi());
    const ids: string[] = [];
    store.subscribe(state => { if (state.currentNote) ids.push(state.currentNote.id); });
    const id = '9d5a037b-6212-4743-a899-15f415620f32';
    await store.initialize(id);
    expect(ids).toEqual([id]);
    expect(store.snapshot.listMode).toBe('archived');
  });

  it('does not substitute the first note for a missing link', async () => {
    const store = new NotesStore(createApi());
    await store.initialize('missing');
    expect(store.snapshot.currentNote).toBeNull();
    expect(store.snapshot.draftBody).toBe('');
  });

  it('loads active and archived notes and selects the first active note', async () => {
    const api = createApi();
    const store = new NotesStore(api);

    await store.initialize();

    expect(store.snapshot.activeNotes).toHaveLength(1);
    expect(store.snapshot.archivedNotes).toHaveLength(1);
    expect(store.snapshot.currentNote?.title).toBe('Перша нотатка');
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('loads every notes page instead of hiding notes after the first 100', async () => {
    const second = note({
      id: '65839c4f-f27f-48f8-90df-795cfe1fb0ae',
      title: 'Друга нотатка',
    });
    const list = vi.fn(async ({ status, page: pageNumber }: NoteListOptions) => {
      if (status === 'archived') return page([]);
      if (pageNumber === 1) {
        return {
          count: 2,
          next: 'https://api.example.test/notes/?page=2',
          previous: null,
          results: [note()],
        };
      }
      return {
        count: 2,
        next: null,
        previous: 'https://api.example.test/notes/?page=1',
        results: [second],
      };
    });
    const store = new NotesStore(
      createApi({ list } as Partial<NotesApiClient>),
    );

    await store.initialize();

    expect(store.snapshot.activeNotes).toHaveLength(2);
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'active', page: 2 }),
    );
  });

  it('serializes saves and preserves an edit made during an in-flight save', async () => {
    let resolveFirst!: (value: Note) => void;
    const firstSave = new Promise<Note>((resolve) => {
      resolveFirst = resolve;
    });
    const patch = vi
      .fn()
      .mockReturnValueOnce(firstSave)
      .mockImplementation(async (_id: string, payload: Partial<Note>) =>
        note(payload),
      );
    const store = new NotesStore(createApi({ patch } as Partial<NotesApiClient>));
    await store.initialize();

    store.updateDraft({ body: 'Версія 1' });
    const save = store.flush();
    store.updateDraft({ body: 'Версія 2' });
    resolveFirst(note({ body: 'Версія 1' }));

    await expect(save).resolves.toBe(true);
    expect(patch).toHaveBeenCalledTimes(2);
    expect(patch.mock.calls[1][1]).toMatchObject({ body: 'Версія 2' });
    expect(store.snapshot.currentNote?.body).toBe('Версія 2');
    expect(store.snapshot.saveState).toBe('saved');
  });

  it('preserves leading, trailing, and Markdown-significant whitespace', async () => {
    const patch = vi.fn(async (_id: string, payload: Partial<Note>) =>
      note(payload),
    );
    const store = new NotesStore(createApi({ patch } as Partial<NotesApiClient>));
    await store.initialize();
    const body = '\n  # Heading\n\nTrailing spaces stay.  \n';

    store.updateDraft({ body });
    await store.flush();

    expect(patch).toHaveBeenCalledWith(
      '2db3cd30-5d10-4f74-8fe2-6680fa8605a2',
      expect.objectContaining({ body }),
    );
    expect(store.snapshot.currentNote?.body).toBe(body);
  });

  it('restores and clears a recoverable local draft after saving it', async () => {
    const draftStorage = new MemoryDraftStorage();
    draftStorage.save({
      noteId: '2db3cd30-5d10-4f74-8fe2-6680fa8605a2',
      title: 'Локальна назва',
      body: 'Незбережений Markdown',
      baseUpdatedAt: '2026-09-03T09:00:00Z',
      editedAt: '2026-09-03T09:01:00Z',
    });
    const patch = vi.fn(async (_id: string, payload: Partial<Note>) =>
      note(payload),
    );
    const store = new NotesStore(
      createApi({ patch } as Partial<NotesApiClient>),
      draftStorage,
    );

    await store.initialize();

    expect(store.snapshot.draftTitle).toBe('Локальна назва');
    expect(store.snapshot.draftBody).toBe('Незбережений Markdown');
    expect(store.snapshot.saveState).toBe('queued');

    await store.flush();

    expect(patch).toHaveBeenCalledWith(
      '2db3cd30-5d10-4f74-8fe2-6680fa8605a2',
      expect.objectContaining({
        title: 'Локальна назва',
        body: 'Незбережений Markdown',
      }),
    );
    expect(draftStorage.load('2db3cd30-5d10-4f74-8fe2-6680fa8605a2')).toBeNull();
  });

  it('moves an archived note out of the active list', async () => {
    const api = createApi();
    const store = new NotesStore(api);
    await store.initialize();

    await store.toggleArchive();

    expect(api.archive).toHaveBeenCalledWith(
      '2db3cd30-5d10-4f74-8fe2-6680fa8605a2',
    );
    expect(store.snapshot.activeNotes).toHaveLength(0);
    expect(store.snapshot.archivedNotes).toHaveLength(2);
    expect(store.snapshot.currentNote).toBeNull();
    await store.setListMode('archived');
    expect(store.snapshot.currentNote?.status).toBe('archived');
  });

  it('restores each selection without reloading when switching unfiltered lists', async () => {
    const list = vi.fn(async ({ status }: NoteListOptions) => page([
      note({ status, id: status + '-1' }),
      note({ status, id: status + '-2' }),
    ]));
    const store = new NotesStore(createApi({ list }));
    await store.initialize();
    await store.selectNote('active-2');
    await store.setListMode('archived');
    await store.selectNote('archived-2');
    await store.setListMode('active');
    expect(store.snapshot.currentNote?.id).toBe('active-2');
    await store.setListMode('archived');
    expect(store.snapshot.currentNote?.id).toBe('archived-2');
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('keeps archive search independent and cancels a pending search on navigation', async () => {
    vi.useFakeTimers();
    const list = vi.fn(async ({ status, search }: NoteListOptions) =>
      page([note({ id: status + '-1', status, title: search || 'Усі' })]));
    const store = new NotesStore(createApi({ list }));
    try {
      await store.initialize();
      store.setSearch('плани');
      await store.setListMode('archived');
      expect(store.snapshot).toMatchObject({ search: '', draftTitle: 'Усі', listMode: 'archived' });
      await vi.advanceTimersByTimeAsync(500);
      expect(list).toHaveBeenCalledTimes(4);
      store.setSearch('зима');
      await vi.advanceTimersByTimeAsync(500);
      expect(store.snapshot.draftTitle).toBe('зима');
      await store.setListMode('active');
      expect(store.snapshot).toMatchObject({ search: 'плани', draftTitle: 'плани' });
      await store.setListMode('archived');
      expect(store.snapshot).toMatchObject({ search: 'зима', draftTitle: 'зима' });
    } finally {
      store.destroy();
      vi.useRealTimers();
    }
  });

  it('restores a document outside the active search when returning from the archive', async () => {
    vi.useFakeTimers();
    const list = vi.fn(async ({ status, search }: NoteListOptions) => {
      if (status === 'archived') return page([]);
      const other = note({ id: 'other', title: 'Книжкова полиця' });
      return page(search ? [other] : [note(), other]);
    });
    const store = new NotesStore(createApi({ list }));
    try {
      await store.initialize();
      store.setSearch('полиця');
      await vi.advanceTimersByTimeAsync(300);
      await store.setListMode('archived');
      expect(store.snapshot.currentNote).toBeNull();
      await store.setListMode('active');
      expect(store.snapshot.search).toBe('полиця');
      expect(store.visibleNotes().map(item => item.id)).toEqual(['other']);
      expect(store.snapshot.currentNote?.id).toBe(note().id);
      expect(store.snapshot.draftBody).toBe(note().body);
    } finally {
      store.destroy();
      vi.useRealTimers();
    }
  });

  it('switches lists and drafts atomically after saving', async () => {
    const api = createApi();
    const store = new NotesStore(api);
    await store.initialize();
    store.updateDraft({ body: 'Нове значення' });
    const selections: string[] = [];
    store.subscribe(state => selections.push(state.listMode + '/' + state.currentNote?.status));
    await store.setListMode('archived');
    expect(api.patch).toHaveBeenCalledWith(note().id, expect.objectContaining({ body: 'Нове значення' }));
    expect(store.snapshot.draftBody).toBe('Текст');
    expect(new Set(selections)).toEqual(new Set(['active/active', 'archived/archived']));
    await store.setListMode('active');
    expect(store.snapshot.draftBody).toBe('Нове значення');
  });

  it('preserves the current draft and tab when a save fails', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const store = new NotesStore(createApi({ patch: vi.fn().mockRejectedValue(new Error('offline')) }));
      await store.initialize();
      store.updateDraft({ body: 'Чернетка' });
      await store.setListMode('archived');
      expect(store.snapshot).toMatchObject({
        listMode: 'active', saveState: 'error', draftBody: 'Чернетка', currentNote: { id: note().id },
      });
    } finally {
      error.mockRestore();
    }
  });

  it('honors the last tab click while a save is in flight', async () => {
    const store = new NotesStore(createApi());
    await store.initialize();
    store.updateDraft({ body: 'Чернетка' });
    await Promise.all([store.setListMode('archived'), store.setListMode('active')]);
    expect(store.snapshot.listMode).toBe('active');
    expect(store.snapshot.draftBody).toBe('Чернетка');
  });

  it('keeps an empty tab empty after deletion, restore and initial load', async () => {
    const store = new NotesStore(createApi());
    await store.initialize();
    await store.deleteCurrentNote();
    expect(store.snapshot.currentNote).toBeNull();
    await store.setListMode('archived');
    expect(store.snapshot.currentNote?.status).toBe('archived');

    const api = createApi({
      list: vi.fn(async ({status}) => page(status === 'archived' ? [note({status})] : [])),
      unarchive: vi.fn(async () => note()),
    });
    const onlyArchived = new NotesStore(api);
    await onlyArchived.initialize();
    expect(onlyArchived.snapshot.currentNote).toBeNull();
    await onlyArchived.setListMode('archived');
    await onlyArchived.toggleArchive();
    expect(onlyArchived.snapshot.currentNote).toBeNull();
    expect(onlyArchived.snapshot.draftBody).toBe('');
    await onlyArchived.createNote();
    expect(onlyArchived.snapshot.listMode).toBe('active');
    expect(onlyArchived.snapshot.currentNote?.status).toBe('active');
  });
});
