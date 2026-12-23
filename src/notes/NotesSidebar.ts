import { createIcon } from '../ui/icons.ts';
import { createNotesSnippet } from './createNotesBodyEditor.ts';
import { groupLabels, groupNotes, type NoteGroup } from './groupNotes.ts';
import { formatNoteDate } from './noteDate.ts';
import type { NotesStore } from './NotesStore.ts';
import type { Note, NoteListMode, NotesState } from './types.ts';

const PINNED_KEY = 'majom-notes:pinned-collapsed:v1';

type SidebarActions = {
  onCreate: () => void;
  onSelect: () => void;
};

type NoteRow = {
  item: HTMLLIElement;
  button: HTMLButtonElement;
  title: HTMLElement;
  meta: HTMLElement;
  date: HTMLTimeElement;
  preview: HTMLElement;
  body?: string;
  group?: NoteGroup;
};

function createRow(id: string): NoteRow {
  const item = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'note-row';
  button.dataset.noteId = id;
  const title = document.createElement('strong');
  const meta = document.createElement('span');
  meta.className = 'note-row__meta';
  const date = document.createElement('time');
  date.className = 'note-row__date';
  const preview = document.createElement('span');
  preview.className = 'note-row__preview';
  meta.append(date, preview);
  button.append(title, meta);
  item.append(button);
  return { item, button, title, meta, date, preview };
}

function updateRow(row: NoteRow, note: Note, draft: Readonly<NotesState> | null): void {
  if (row.button.getAttribute('aria-current') !== String(!!draft)) {
    row.button.setAttribute('aria-current', String(!!draft));
  }
  const title = (draft?.draftTitle ?? note.title).trim() || 'Нотатка без назви';
  if (row.title.textContent !== title) row.title.textContent = title;
  if (row.meta.hidden !== note.is_pinned) row.meta.hidden = note.is_pinned;
  const body = draft?.draftBody ?? note.body;
  if (!note.is_pinned && body !== row.body) {
    row.preview.textContent = createNotesSnippet(body) || 'Порожня нотатка';
    row.body = body;
  }
}

function createGroup(key: NoteGroup) {
  const pinned = key === 'pinned';
  const section = document.createElement(pinned ? 'details' : 'section');
  section.dataset.group = key;
  const heading = document.createElement(pinned ? 'summary' : 'h2');
  heading.textContent = groupLabels[key];
  if (pinned) {
    heading.prepend(createIcon('pin', 16));
    heading.append(createIcon('chevron', 15));
  }
  const list = document.createElement('ul');
  section.append(heading, list);
  return { section, list };
}

export class NotesSidebar {
  private readonly rows = new Map<string, NoteRow>();
  private readonly groups = {
    pinned: createGroup('pinned'),
    today: createGroup('today'),
    yesterday: createGroup('yesterday'),
    earlier: createGroup('earlier'),
  };
  private readonly pinned = this.groups.pinned.section as HTMLDetailsElement;
  private readonly scrollTop = { active: 0, archived: 0 };
  private readonly list: HTMLElement;
  private readonly status: HTMLElement;
  private readonly search: HTMLInputElement;
  private readonly brand: HTMLElement;
  private readonly createButton: HTMLButtonElement;
  private readonly back: HTMLButtonElement;
  private readonly footer: HTMLElement;
  private readonly archive: HTMLButtonElement;
  private revealCreated = false;
  private pinsCollapsed = false;
  private searching = false;

  constructor(root: HTMLElement, store: NotesStore, actions: SidebarActions) {
    root.innerHTML = `
      <header class="sidebar-header">
        <div class="sidebar-brand">
          <span class="sidebar-brand__title"><span class="brand__mark" aria-hidden="true"></span>Majom Notes</span>
          <button type="button" class="quiet-control sidebar-create" aria-label="Створити нотатку" title="Створити нотатку"></button>
          <button type="button" class="quiet-control sidebar-back" aria-label="Назад до нотаток" hidden>Архів</button>
        </div>
        <label class="search-field">
          <input type="search" placeholder="Пошук" aria-label="Пошук нотаток" autocomplete="off" />
        </label>
      </header>
      <div class="list-status" role="status"></div>
      <div class="notes-list"></div>
      <footer class="sidebar-footer">
        <button type="button" class="quiet-control sidebar-archive">Архів</button>
      </footer>
    `;
    this.brand = root.querySelector('.sidebar-brand__title')!;
    this.createButton = root.querySelector('.sidebar-create')!;
    this.back = root.querySelector('.sidebar-back')!;
    this.footer = root.querySelector('.sidebar-footer')!;
    this.archive = root.querySelector('.sidebar-archive')!;
    this.search = root.querySelector('input')!;
    this.status = root.querySelector('.list-status')!;
    this.list = root.querySelector('.notes-list')!;
    this.createButton.append(createIcon('compose', 21));
    this.back.prepend(createIcon('back', 22));
    this.archive.prepend(createIcon('archive', 18));
    root.querySelector('.search-field')!.prepend(createIcon('search', 18));
    this.list.append(...Object.values(this.groups).map(group => group.section));

    try {
      this.pinsCollapsed = localStorage.getItem(PINNED_KEY) === 'true';
    } catch { /* Optional browser preference. */ }
    this.pinned.open = !this.pinsCollapsed;
    this.pinned.addEventListener('toggle', () => {
      if (this.searching || this.pinned.open === !this.pinsCollapsed) return;
      this.pinsCollapsed = !this.pinned.open;
      try {
        localStorage.setItem(PINNED_KEY, String(this.pinsCollapsed));
      } catch { /* Keep the preference for this session. */ }
    });
    this.search.addEventListener('input', () => store.setSearch(this.search.value));
    this.createButton.addEventListener('click', actions.onCreate);
    this.archive.addEventListener('click', () => void store.setListMode('archived'));
    this.back.addEventListener('click', () => void store.setListMode('active'));
    this.list.addEventListener('click', async event => {
      const row = (event.target as Element).closest<HTMLElement>('[data-note-id]');
      if (row?.dataset.noteId && await store.selectNote(row.dataset.noteId)) actions.onSelect();
    });
  }

  public hasNote(id: string): boolean {
    return this.rows.has(id);
  }

  private showMode(mode: NoteListMode): void {
    const archived = mode === 'archived';
    const focusBack = document.activeElement === this.archive;
    const focusArchive = document.activeElement === this.back;
    this.brand.hidden = archived;
    this.createButton.hidden = archived;
    this.footer.hidden = archived;
    this.back.hidden = !archived;
    this.search.placeholder = archived ? 'Пошук в архіві' : 'Пошук';
    this.search.setAttribute('aria-label', archived ? 'Пошук в архіві' : 'Пошук нотаток');
    if (focusBack) this.back.focus();
    if (focusArchive) this.archive.focus();
  }

  public render(state: Readonly<NotesState>, prev: Readonly<NotesState> | null): void {
    const mode = state.listMode;
    const modeChanged = mode !== prev?.listMode;
    const notes = mode === 'active' ? state.activeNotes : state.archivedNotes;
    const oldNotes = mode === 'active' ? prev?.activeNotes : prev?.archivedNotes;
    if (modeChanged) {
      if (prev && !prev.loading) this.scrollTop[prev.listMode] = this.list.scrollTop;
      this.showMode(mode);
    } else if (state.search !== prev.search) {
      this.scrollTop[mode] = 0;
    }
    if (this.search.value !== state.search) this.search.value = state.search;
    if (prev?.creating !== state.creating || prev?.actionPending !== state.actionPending) {
      const busy = state.creating || state.actionPending;
      this.createButton.disabled = busy;
      this.archive.disabled = busy;
      this.back.disabled = busy;
    }
    if (prev?.creating && !state.creating && !state.mutationError) {
      this.revealCreated = true;
    }
    if (state.loading) {
      if (!prev?.loading) {
        this.list.hidden = true;
        this.status.textContent = 'Завантажуємо нотатки…';
      }
      return;
    }
    if (modeChanged || prev.loading || notes !== oldNotes || prev.loadError !== state.loadError) {
      this.list.hidden = false;
      this.status.textContent = notes.length ? '' : state.loadError || (state.search.trim()
        ? 'За цим пошуком нотаток не знайдено.'
        : mode === 'active' ? 'Нотаток поки немає.' : 'Архів порожній');
      this.searching = !!state.search.trim();
      this.pinned.open = this.searching || !this.pinsCollapsed;
      this.renderGroups(notes, state);
      if (modeChanged || prev.loading) this.list.scrollTop = this.scrollTop[mode];
      if (this.revealCreated && state.currentNote) {
        this.rows.get(state.currentNote.id)?.button.scrollIntoView({ block: 'nearest' });
        this.revealCreated = false;
      }
      return;
    }
    const selected = state.currentNote;
    const previous = prev.currentNote;
    if (previous && previous.id !== selected?.id) {
      const row = this.rows.get(previous.id);
      if (row) updateRow(row, previous, null);
    }
    const draftChanged = prev.draftTitle !== state.draftTitle || prev.draftBody !== state.draftBody;
    if (selected && (previous !== selected || draftChanged)) {
      const row = this.rows.get(selected.id);
      if (row) updateRow(row, selected, state);
    }
  }

  private renderGroups(notes: Note[], state: Readonly<NotesState>): void {
    const groups = groupNotes(notes);
    const ids = new Set(notes.map(note => note.id));
    for (const [id, row] of this.rows) {
      if (!ids.has(id)) {
        row.item.remove();
        this.rows.delete(id);
      }
    }
    for (const key of Object.keys(groups) as NoteGroup[]) {
      const { section, list } = this.groups[key];
      section.hidden = !groups[key].length;
      for (const [index, note] of groups[key].entries()) {
        let row = this.rows.get(note.id);
        if (!row) {
          row = createRow(note.id);
          this.rows.set(note.id, row);
        }
        updateRow(row, note, state.currentNote?.id === note.id ? state : null);
        if (row.group !== key || row.date.dateTime !== note.updated_at) {
          row.group = key;
          const date = formatNoteDate(note.updated_at, key);
          row.date.hidden = !date;
          row.date.dateTime = note.updated_at;
          row.date.textContent = date;
        }
        const before = list.children.item(index);
        if (row.item !== before) list.insertBefore(row.item, before);
      }
    }
  }
}
