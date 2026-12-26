// @vitest-environment jsdom

import { undo } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createAppearancePicker } from '../ui/appearance.ts';
import { NotesSidebar } from './NotesSidebar.ts';
import { bindSidebarResize } from './sidebarResize.ts';
import type { NotesStore } from './NotesStore.ts';
import { NotesWorkspace } from './NotesWorkspace.ts';
import type { Note, NotesState } from './types.ts';

afterEach(() => {
  window.localStorage.clear();
});

function note(): Note {
  return {
    id: '2db3cd30-5d10-4f74-8fe2-6680fa8605a2',
    title: 'Toolbar test',
    body: 'Text',
    status: 'active',
    is_pinned: false,
    meta: {},
    created_at: '2026-09-03T08:00:00Z',
    updated_at: '2026-09-03T09:00:00Z',
  };
}

function createStore(updateDraft: ReturnType<typeof vi.fn>): NotesStore {
  const currentNote = note();
  const state: NotesState = {
    activeNotes: [currentNote],
    archivedNotes: [],
    currentNote,
    draftTitle: currentNote.title,
    draftBody: currentNote.body,
    listMode: 'active',
    search: '',
    loading: false,
    creating: false,
    actionPending: false,
    saveState: 'idle',
    loadError: null,
    mutationError: null,
  };

  return {
    snapshot: state,
    subscribe: vi.fn((listener: (value: Readonly<NotesState>) => void) => {
      listener(state);
      return () => undefined;
    }),
    initialize: vi.fn(async () => undefined),
    visibleNotes: vi.fn(() => state.activeNotes),
    updateDraft,
    setSearch: vi.fn(),
    setListMode: vi.fn(),
    selectNote: vi.fn(async () => true),
    createNote: vi.fn(async () => null),
    togglePin: vi.fn(async () => undefined),
    toggleArchive: vi.fn(async () => undefined),
    deleteCurrentNote: vi.fn(async () => false),
    clearMutationError: vi.fn(),
    reload: vi.fn(async () => undefined),
    flush: vi.fn(async () => true),
  } as unknown as NotesStore;
}

describe('Notes sidebar', () => {
  function fixture() {
    const root = document.createElement('aside');
    const store = createStore(vi.fn());
    const sidebar = new NotesSidebar(root, store, { onCreate: vi.fn(), onSelect: vi.fn() });
    return { root, store, sidebar };
  }

  it('shows compact pins and temporarily expands matching pins during search', () => {
    window.localStorage.setItem('majom-notes:pinned-collapsed:v1', 'true');
    const { root, store, sidebar } = fixture();
    const pin = { ...note(), id: 'pin', title: 'План', body: 'Січень', is_pinned: true };
    const state = { ...store.snapshot, activeNotes: [pin, note()] };
    sidebar.render(state, null);
    const pins = root.querySelector<HTMLUListElement>('#pinned-notes')!;
    const toggle = root.querySelector<HTMLButtonElement>('.pins-toggle')!;
    const row = pins.querySelector('button')!;
    expect(pins.hidden).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(row.textContent).toBe('План');
    expect(row.querySelector('svg')).not.toBeNull();
    expect(row.querySelector('time')?.hidden).toBe(true);
    const results = { ...state, search: 'Січень', activeNotes: [pin] };
    sidebar.render(results, state);
    expect(pins.hidden).toBe(false);
    expect(toggle.hidden).toBe(true);
    expect(row.querySelector('.note-row__preview')?.textContent).toBe('Січень');
    sidebar.render(state, results);
    expect(pins.hidden).toBe(true);
    expect(pins.querySelector('button')).toBe(row);
    expect(row.querySelector('.note-row__preview')).toBeNull();
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(pins.hidden).toBe(false);
    expect(localStorage.getItem('majom-notes:pinned-collapsed:v1')).toBe('false');
  });

  it('moves a row between pins and dated notes without duplicating it or changing selection', () => {
    const { root, store, sidebar } = fixture();
    const state = store.snapshot;
    sidebar.render(state, null);
    const row = root.querySelector<HTMLElement>('.note-row')!;
    expect(row.getAttribute('aria-current')).toBe('true');
    expect(row.querySelector('strong')).toBeNull();
    expect(row.querySelector('.note-row__title')?.textContent).toBe(state.draftTitle);
    expect(row.querySelector('time')?.hidden).toBe(false);
    const pin = { ...note(), is_pinned: true };
    const pinned = { ...state, activeNotes: [pin], currentNote: pin };
    sidebar.render(pinned, state);
    expect(root.querySelector('#pinned-notes button')).toBe(row);
    expect(row.querySelectorAll('svg')).toHaveLength(1);
    expect(row.querySelector('time')?.hidden).toBe(true);
    sidebar.render(state, pinned);
    expect(root.querySelector('.note-row')).toBe(row);
    expect(row.querySelector('svg')).toBeNull();
    expect(row.querySelector('time')?.hidden).toBe(false);
    expect(row.getAttribute('aria-current')).toBe('true');
  });

  it('uses the same row for search previews and ordinary titles', () => {
    const { root, store, sidebar } = fixture();
    const state = store.snapshot;
    sidebar.render(state, null);
    const row = root.querySelector('.note-row')!;
    const search = { ...state, search: 'Text' };
    sidebar.render(search, state);
    expect(row.querySelector('.note-row__preview')?.textContent).toBe('Text');
    const changed = { ...search, draftBody: '**Text** змінено' };
    sidebar.render(changed, search);
    expect(row.querySelector('.note-row__preview')?.textContent).toContain('змінено');
    sidebar.render({ ...changed, search: '  ' }, changed);
    expect(root.querySelector('.note-row')).toBe(row);
    expect(row.querySelector('.note-row__preview')).toBeNull();
  });

  it('distinguishes untitled notes by their first Markdown content without renaming them', () => {
    const { root, store, sidebar } = fixture();
    const first = { ...note(), title: '', body: '\n---\n\n## Перша **ідея**\nДеталі' };
    const second = { ...note(), id: 'b', title: 'Нотатка без назви', body: 'Друга ідея' };
    const third = { ...note(), id: 'c', title: '  ', body: 'Третя ідея' };
    const state = {
      ...store.snapshot, activeNotes: [first, second, third], currentNote: first,
      draftTitle: first.title, draftBody: first.body,
    };
    sidebar.render(state, null);
    const titles = () => Array.from(root.querySelectorAll('.note-row__title'), el => el.textContent);
    expect(titles()).toEqual(['Перша ідея', 'Друга ідея', 'Третя ідея']);
    const changed = { ...state, draftBody: '**Оновлено**\nДеталі' };
    sidebar.render(changed, state);
    expect(titles()[0]).toBe('Оновлено');
    const empty = { ...changed, draftBody: '  \n' };
    sidebar.render(empty, changed);
    expect(titles()[0]).toBe('Нотатка без назви');
    const named = { ...changed, draftTitle: 'Власна назва' };
    sidebar.render(named, empty);
    expect(titles()[0]).toBe('Власна назва');
    expect(first.title).toBe('');
    expect(second.title).toBe('Нотатка без назви');
    expect(store.updateDraft).not.toHaveBeenCalled();
  });

  it('omits the inferred title from search previews and responds to title changes', () => {
    const { root, store, sidebar } = fixture();
    const state = { ...store.snapshot, search: 'тема', draftTitle: '', draftBody: '# Тема\nДеталі' };
    sidebar.render(state, null);
    const preview = () => root.querySelector('.note-row__preview')?.textContent;
    expect(preview()).toBe('Деталі');
    const named = { ...state, draftTitle: 'Назва' };
    sidebar.render(named, state);
    expect(preview()).toBe('Тема · Деталі');
    sidebar.render({ ...state, draftBody: 'Тема' }, named);
    expect(preview()).toBeUndefined();
  });

  it('reveals a newly created row once without scrolling on every edit', () => {
    const { root, store, sidebar } = fixture();
    const creating = { ...store.snapshot, creating: true };
    const created = { ...note(), id: 'new' };
    const state = { ...store.snapshot, currentNote: created, activeNotes: [created, note()] };
    const reveal = vi.fn();
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = reveal;
    try {
      sidebar.render(creating, null);
      sidebar.render(state, creating);
      const current = root.querySelector('[aria-current="true"]');
      expect(reveal.mock.contexts[0]).toBe(current);
      expect(reveal).toHaveBeenCalledWith({ block: 'nearest' });
      sidebar.render({ ...state, draftTitle: 'Редагую' }, state);
      expect(reveal).toHaveBeenCalledTimes(1);
    } finally {
      HTMLElement.prototype.scrollIntoView = original;
    }
  });

  it('switches archive navigation and restores the list scroll position', () => {
    const { root, store, sidebar } = fixture();
    const state = store.snapshot;
    sidebar.render(state, null);
    const list = root.querySelector<HTMLElement>('.notes-list')!;
    list.scrollTop = 218;
    expect(root.querySelector('.note-tabs')).toBeNull();
    root.querySelector<HTMLButtonElement>('.sidebar-archive')!.click();
    expect(store.setListMode).toHaveBeenCalledWith('archived');
    const archive = { ...state, listMode: 'archived' as const, currentNote: null };
    sidebar.render(archive, state);
    expect(root.querySelector('footer')?.hidden).toBe(true);
    expect(root.querySelector('input')?.placeholder).toBe('Пошук в архіві');
    expect(root.querySelector('.list-status')?.textContent).toBe('Архів порожній');
    expect(list.scrollTop).toBe(0);
    root.querySelector<HTMLButtonElement>('.sidebar-back')!.click();
    expect(store.setListMode).toHaveBeenLastCalledWith('active');
    sidebar.render(state, archive);
    expect(list.scrollTop).toBe(218);
    expect(root.querySelector('footer')?.hidden).toBe(false);
  });

  it('resizes with the keyboard, constrains narrow layouts and resets the stored width', () => {
    function layout(width: number) {
      const shell = document.createElement('div');
      Object.defineProperty(shell, 'clientWidth', { value: width });
      const handle = document.createElement('div');
      const dispose = bindSidebarResize(shell, handle);
      const press = (key: string) => handle.dispatchEvent(new KeyboardEvent('keydown', { key }));
      return { handle, press, dispose };
    }
    const desktop = layout(1280);
    desktop.press('Home');
    expect(desktop.handle.getAttribute('aria-valuenow')).toBe('240');
    desktop.press('End');
    desktop.press('ArrowLeft');
    expect(desktop.handle.getAttribute('aria-valuenow')).toBe('410');
    desktop.dispose();
    const narrow = layout(900);
    expect(narrow.handle.getAttribute('aria-valuenow')).toBe('378');
    narrow.dispose();
    const restored = layout(1280);
    expect(restored.handle.getAttribute('aria-valuenow')).toBe('410');
    restored.handle.dispatchEvent(new MouseEvent('dblclick'));
    expect(restored.handle.getAttribute('aria-valuenow')).toBe('300');
    expect(localStorage.getItem('majom-notes:sidebar-width:v1')).toBeNull();
    restored.dispose();
  });
});

describe('NotesWorkspace Markdown toolbar', () => {
  it('collapses the desktop sidebar and restores the preference', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const workspace = new NotesWorkspace(root, createStore(vi.fn()), {
      user: {
        id: 'user-1',
        email: 'user@example.test',
        username: 'user',
      },
      onLogout: vi.fn(async () => undefined),
      onSwitchAccount: vi.fn(),
    });

    workspace.mount();
    const shell = root.querySelector<HTMLElement>('.notes-shell');
    const toggle = root.querySelector<HTMLButtonElement>('[data-sidebar-toggle]');

    expect(root.querySelector('.sidebar-brand [data-sidebar-toggle]')).toBeNull();
    expect(
      root.querySelector('.editor-toolbar__meta [data-sidebar-toggle]'),
    ).not.toBeNull();
    expect(shell?.dataset.sidebarCollapsed).toBe('false');
    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
    toggle?.click();
    expect(shell?.dataset.sidebarCollapsed).toBe('true');
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(toggle?.getAttribute('aria-label')).toBe('Розгорнути бічну панель');
    expect(
      window.localStorage.getItem('majom-notes:sidebar-collapsed:v1'),
    ).toBe('true');

    workspace.destroy();
    root.remove();

    const restoredRoot = document.createElement('div');
    document.body.appendChild(restoredRoot);
    const restoredWorkspace = new NotesWorkspace(
      restoredRoot,
      createStore(vi.fn()),
      {
        user: {
          id: 'user-1',
          email: 'user@example.test',
          username: 'user',
        },
        onLogout: vi.fn(async () => undefined),
        onSwitchAccount: vi.fn(),
      },
    );
    restoredWorkspace.mount();

    expect(
      restoredRoot.querySelector<HTMLElement>('.notes-shell')?.dataset
        .sidebarCollapsed,
    ).toBe('true');

    restoredWorkspace.destroy();
    restoredRoot.remove();
  });

  it('renders the redesigned workspace around the existing note state', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const workspace = new NotesWorkspace(root, createStore(vi.fn()), {
      user: {
        id: 'user-1',
        email: 'user@example.test',
        username: 'user',
      },
      onLogout: vi.fn(async () => undefined),
      onSwitchAccount: vi.fn(),
    });

    workspace.mount();

    expect(root.querySelector('.sidebar-brand')).not.toBeNull();
    expect(root.querySelector('.note-stage')).not.toBeNull();
    expect(root.querySelector('.editor-document')).not.toBeNull();
    expect(root.querySelector('.topbar')).toBeNull();
    expect(
      root.querySelector('.sidebar-create')?.getAttribute('aria-label'),
    ).toBe('Створити нотатку');
    expect(root.querySelector('.note-actions__trigger')).not.toBeNull();
    expect(root.querySelector('.note-actions__menu')).not.toBeNull();
    expect(root.querySelector('[data-note-status]')).toBeNull();
    expect(root.querySelector('.note-row__marker')).toBeNull();
    expect(root.querySelector('.note-row__date')).not.toBeNull();

    workspace.destroy();
    root.remove();
  });

  it('keeps note actions behind the overflow menu', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const workspace = new NotesWorkspace(root, createStore(vi.fn()), {
      user: {
        id: 'user-1',
        email: 'user@example.test',
        username: 'user',
      },
      onLogout: vi.fn(async () => undefined),
      onSwitchAccount: vi.fn(),
    });

    workspace.mount();
    const trigger = root.querySelector<HTMLButtonElement>('.note-actions__trigger');
    const menu = root.querySelector<HTMLElement>('.note-actions__menu');

    expect(menu?.hidden).toBe(true);
    trigger?.click();
    expect(trigger?.getAttribute('aria-expanded')).toBe('true');
    expect(menu?.hidden).toBe(false);
    expect(menu?.textContent).toContain('Закріпити');
    expect(menu?.textContent).toContain('Архівувати');
    expect(menu?.textContent).toContain('Видалити нотатку');

    document.body.click();
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
    expect(menu?.hidden).toBe(true);

    workspace.destroy();
    root.remove();
  });

  it('reuses rows on draft changes and filters without remounting the editor', () => {
    const store = createStore(vi.fn());
    const root = document.createElement('div');
    document.body.appendChild(root);
    const workspace = new NotesWorkspace(root, store, {
      user: { id: 'user-1', email: 'user@example.test', username: 'user' },
      onLogout: vi.fn(), onSwitchAccount: vi.fn(),
    });
    let render!: (state: Readonly<NotesState>) => void;
    let state = store.snapshot;
    vi.mocked(store.subscribe).mockImplementation(listener => {
      render = listener;
      render(state);
      return () => {};
    });
    vi.mocked(store.visibleNotes).mockImplementation(() => state.activeNotes);
    workspace.mount();
    const row = root.querySelector('.note-row');
    const editor = root.querySelector('.cm-content');
    state = { ...state, draftTitle: 'Нова назва', draftBody: 'Чернетка' };
    render(state);
    expect(root.querySelector('.note-row')).toBe(row);
    expect(row?.textContent).not.toContain('Чернетка');
    expect(editor?.textContent).toContain('Чернетка');
    expect(row?.textContent).toContain('Нова назва');
    state = { ...state, search: 'фільтр', loading: true };
    render(state);
    expect(root.querySelector<HTMLElement>('.notes-list')!.hidden).toBe(true);
    state = { ...state, loading: false, activeNotes: [] };
    render(state);
    expect(root.querySelector<HTMLElement>('.notes-list')!.hidden).toBe(false);
    expect(root.querySelector('.note-row')).toBeNull();
    expect(root.querySelector('.updated-label')?.textContent).toContain('Поза результатами пошуку');
    expect(root.querySelector('.cm-content')).toBe(editor);
    workspace.destroy();
    root.remove();
  });

  it('mounts a single CodeMirror editing surface', () => {
    const updateDraft = vi.fn();
    const root = document.createElement('div');
    document.body.appendChild(root);
    const workspace = new NotesWorkspace(root, createStore(updateDraft), {
      user: {
        id: 'user-1',
        email: 'user@example.test',
        username: 'user',
      },
      onLogout: vi.fn(async () => undefined),
      onSwitchAccount: vi.fn(),
    });
    workspace.mount();
    const editor = root.querySelector<HTMLElement>('.cm-editor');
    const content = root.querySelector<HTMLElement>('.cm-content');
    const boldButton = root.querySelector<HTMLButtonElement>(
      '[data-md-command="bold"]',
    );
    expect(editor).not.toBeNull();
    expect(content?.textContent).toBe('Text');
    expect(root.querySelector('[data-inkstone-role="input"]')).toBeNull();
    expect(boldButton).not.toBeNull();
    expect(boldButton?.closest('.editor-toolbar')).not.toBeNull();
    expect(root.querySelector('.editor-document .markdown-toolbar')).toBeNull();
    const view = EditorView.findFromDOM(content!)!;
    view.dispatch({ selection: { anchor: 0, head: 4 } });
    boldButton!.click();
    expect(updateDraft).toHaveBeenLastCalledWith({ body: '**Text**' });
    expect(undo(view)).toBe(true);
    expect(updateDraft).toHaveBeenLastCalledWith({ body: 'Text' });

    const title = root.querySelector<HTMLTextAreaElement>('textarea.title-input')!;
    title.value = 'Один\nдва';
    title.dispatchEvent(new Event('input'));
    expect(updateDraft).toHaveBeenLastCalledWith({ title: 'Один два' });
    title.focus();
    title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(document.activeElement).toBe(content);
    root.querySelector<HTMLButtonElement>('.format-trigger')?.click();
    expect(root.querySelector<HTMLElement>('.format-menu')?.hidden).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(root.querySelector<HTMLElement>('.format-menu')?.hidden).toBe(true);

    workspace.destroy();
    root.remove();
  });
});

describe('Account appearance', () => {
  afterEach(() => {
    delete document.documentElement.dataset.theme;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shares one appearance picker between the mobile list, editor and desktop', async () => {
    const layout = Object.assign(new EventTarget(), { matches: true });
    vi.stubGlobal('matchMedia', () => layout);
    const root = document.createElement('div');
    document.body.appendChild(root);
    const workspace = new NotesWorkspace(root, createStore(vi.fn()), {
      user: { id: 'user-1', email: 'user@example.test', username: 'user' },
      onLogout: vi.fn(), onSwitchAccount: vi.fn(),
    });
    workspace.mount();
    try {
      const account = root.querySelector<HTMLElement>('.sidebar-brand .account')!;
      account.querySelector<HTMLButtonElement>('.account__trigger')!.click();
      const dark = account.querySelector<HTMLInputElement>('[value="dark"]')!;
      dark.click();
      root.querySelector<HTMLButtonElement>('.note-row')!.click();
      await Promise.resolve();
      expect(root.querySelector('.editor-toolbar .account')).toBe(account);
      expect(account.querySelector<HTMLElement>('.account__popover')!.hidden).toBe(true);
      root.querySelector<HTMLButtonElement>('.mobile-back')!.click();
      await Promise.resolve();
      expect(root.querySelector('.sidebar-brand .account')).toBe(account);
      layout.matches = false;
      layout.dispatchEvent(new Event('change'));
      expect(root.querySelector('.editor-toolbar .account')).toBe(account);
      expect(root.querySelectorAll('.appearance')).toHaveLength(1);
      expect(dark.checked).toBe(true);
    } finally {
      workspace.destroy();
      root.remove();
    }
  });

  it('switches in place and preserves the note, selection and undo history', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const updateDraft = vi.fn();
    const workspace = new NotesWorkspace(root, createStore(updateDraft), {
      user: { id: 'user-1', email: 'user@example.test', username: 'user' },
      onLogout: vi.fn(), onSwitchAccount: vi.fn(),
    });
    workspace.mount();
    try {
      const content = root.querySelector<HTMLElement>('.cm-content')!;
      const view = EditorView.findFromDOM(content)!;
      view.dispatch({ changes: { from: 4, insert: '!' }, selection: { anchor: 2 } });
      const trigger = root.querySelector<HTMLButtonElement>('.account__trigger')!;
      const menu = root.querySelector<HTMLElement>('.account__popover')!;
      const radio = (mode: string) => menu.querySelector<HTMLInputElement>('input[value="' + mode + '"]')!;
      trigger.click();
      expect(radio('system').checked).toBe(true);
      for (const mode of ['dark', 'light']) {
        radio(mode).closest('label')!.click();
        expect(menu.hidden).toBe(false);
        expect(document.documentElement.dataset.theme).toBe(mode);
        expect(localStorage.getItem('majom-notes:theme:v1')).toBe(mode);
      }
      radio('system').click();
      expect(document.documentElement.dataset.theme).toBeUndefined();
      expect(localStorage.getItem('majom-notes:theme:v1')).toBeNull();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(menu.hidden).toBe(true);
      expect(document.activeElement).toBe(trigger);
      expect(root.querySelector('.cm-content')).toBe(content);
      expect(view.state.doc.toString()).toBe('Text!');
      expect(view.state.selection.main.head).toBe(2);
      expect(updateDraft).toHaveBeenCalledOnce();
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('Text');
    } finally {
      workspace.destroy();
      root.remove();
    }
  });

  it('uses the initial selection and permits changes with storage disabled', () => {
    document.documentElement.dataset.theme = 'dark';
    const picker = createAppearancePicker();
    document.body.appendChild(picker);
    try {
      expect(picker.querySelector<HTMLInputElement>(':checked')?.value).toBe('dark');
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Blocked'); });
      picker.querySelector<HTMLInputElement>('[value="light"]')!.click();
      expect(document.documentElement.dataset.theme).toBe('light');
    } finally {
      picker.remove();
    }
  });
});
