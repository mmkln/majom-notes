import { createInkstoneMarkdownEngine, type InkstoneMarkdownSnippet } from '@majom/inkstone';

import { createIcon } from '../ui/icons.ts';
import { groupLabels, groupNotes, type NoteGroup } from './groupNotes.ts';
import { formatNoteDate } from './noteDate.ts';
import type { NotesStore } from './NotesStore.ts';
import type { Note, NoteListMode, NotesState } from './types.ts';

const PINNED_KEY = 'majom-notes:pinned-collapsed:v1';
const UNTITLED = 'Нотатка без назви';
const snippetEngine = createInkstoneMarkdownEngine({ normalizeLineEndings: true });

type SidebarActions = {
  onCreate: () => void;
  onSelect: () => void;
};

type NoteRow = {
  item: HTMLLIElement;
  button: HTMLButtonElement;
  title: HTMLElement;
  date: HTMLTimeElement;
  pin?: SVGSVGElement;
  preview?: HTMLElement;
  snippet?: { source: string; value: InkstoneMarkdownSnippet };
  group?: NoteGroup;
};

function createRow(id: string): NoteRow {
  const item = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'note-row';
  button.dataset.noteId = id;
  const title = document.createElement('span');
  title.className = 'note-row__title';
  const date = document.createElement('time');
  date.className = 'note-row__date';
  button.append(title, date);
  item.append(button);
  return { item, button, title, date };
}

function needsBodyTitle(title: string): boolean {
  return !title || title === UNTITLED;
}

function rowSnippet(row: NoteRow, body: string): InkstoneMarkdownSnippet {
  // Inkstone parses its entire input before truncating a snippet.
  const source = body.trimStart().slice(0, 1024);
  if (row.snippet?.source !== source) {
    const value = snippetEngine.createSnippet(source, { maxLength: 135, maxItems: 3 });
    row.snippet = { source, value };
  }
  return row.snippet.value;
}

function updateRow(
  row: NoteRow,
  note: Note,
  draft: Readonly<NotesState> | null,
  searching: boolean,
): void {
  if (row.button.getAttribute('aria-current') !== String(!!draft)) {
    row.button.setAttribute('aria-current', String(!!draft));
  }
  const name = (draft?.draftTitle ?? note.title).trim();
  const inferTitle = needsBodyTitle(name);
  const snippet = inferTitle || searching ? rowSnippet(row, draft?.draftBody ?? note.body) : null;
  if (!snippet) row.snippet = undefined;
  const title = inferTitle ? snippet?.items[0]?.text || UNTITLED : name;
  if (row.title.textContent !== title) row.title.textContent = title;
  let preview = '';
  if (searching && snippet) {
    preview = inferTitle
      ? snippet.items.slice(1).map(item => item.text).join(' · ')
      : snippet.text || 'Порожня нотатка';
  }
  if (!preview) {
    row.preview?.remove();
    row.preview = undefined;
    return;
  }
  if (!row.preview) {
    row.preview = document.createElement('span');
    row.preview.className = 'note-row__preview';
    row.button.append(row.preview);
  }
  if (row.preview.textContent !== preview) row.preview.textContent = preview;
}

function updateRowMetadata(row: NoteRow, note: Note, group: NoteGroup): void {
  if (group === 'pinned' && !row.pin) {
    row.pin = createIcon('pin', 16);
    row.button.prepend(row.pin);
  } else if (group !== 'pinned' && row.pin) {
    row.pin.remove();
    row.pin = undefined;
  }
  row.group = group;
  const date = formatNoteDate(note.updated_at, group);
  row.date.hidden = !date;
  row.date.dateTime = note.updated_at;
  row.date.textContent = date;
}

function createGroup(key: NoteGroup) {
  const section = document.createElement('section');
  section.dataset.group = key;
  const list = document.createElement('ul');
  if (key === 'pinned') {
    list.id = 'pinned-notes';
    list.setAttribute('aria-label', groupLabels.pinned);
  } else {
    const heading = document.createElement('h2');
    heading.textContent = groupLabels[key];
    section.append(heading);
  }
  section.append(list);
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
  private readonly pinsToggle = document.createElement('button');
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
          <span class="sidebar-brand__title"><span class="brand__mark" aria-hidden="true"></span>Нотатки</span>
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
    this.pinsToggle.type = 'button';
    this.pinsToggle.className = 'pins-toggle';
    this.pinsToggle.setAttribute('aria-controls', this.groups.pinned.list.id);
    const label = document.createElement('span');
    label.textContent = groupLabels.pinned;
    this.pinsToggle.append(label, createIcon('chevron', 14));
    this.groups.pinned.section.append(this.pinsToggle);
    this.pinsToggle.addEventListener('click', event => {
      this.pinsCollapsed = !this.pinsCollapsed;
      this.syncPins();
      // The expanded list precedes its toggle in the tab order.
      if (!this.pinsCollapsed && event.detail === 0) {
        this.groups.pinned.list.querySelector('button')?.focus();
      }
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

  private syncPins(): void {
    const collapsed = this.pinsCollapsed && !this.searching;
    this.groups.pinned.list.hidden = collapsed;
    this.pinsToggle.hidden = this.searching;
    this.pinsToggle.setAttribute('aria-expanded', String(!collapsed));
    const action = collapsed ? 'Розгорнути закріплені нотатки' : 'Згорнути закріплені нотатки';
    this.pinsToggle.setAttribute('aria-label', action);
    this.pinsToggle.title = action;
  }

  public hasNote(id: string): boolean {
    return this.rows.has(id);
  }

  public revealNote(id: string): void {
    const button = this.rows.get(id)?.button;
    if (!button) return;
    if (this.pinsCollapsed && this.groups.pinned.list.contains(button)) {
      this.pinsCollapsed = false;
      this.syncPins();
    }
    button.scrollIntoView({ block: 'nearest' });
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
    const searching = !!state.search.trim();
    const listChanged = modeChanged || notes !== oldNotes || this.searching !== searching;
    if (listChanged || prev?.loading || prev?.loadError !== state.loadError) {
      this.list.hidden = false;
      this.status.textContent = notes.length ? '' : state.loadError || (searching
        ? 'За цим пошуком нотаток не знайдено.'
        : mode === 'active' ? 'Нотаток поки немає.' : 'Архів порожній');
      this.searching = searching;
      this.syncPins();
      this.renderGroups(notes, state);
      if (modeChanged || prev.loading) this.list.scrollTop = this.scrollTop[mode];
      if (this.revealCreated && state.currentNote) {
        this.revealNote(state.currentNote.id);
        this.revealCreated = false;
      }
      return;
    }
    const selected = state.currentNote;
    const previous = prev.currentNote;
    if (previous && previous.id !== selected?.id) {
      const row = this.rows.get(previous.id);
      if (row) updateRow(row, previous, null, this.searching);
    }
    const draftChanged = prev.draftTitle !== state.draftTitle ||
      (prev.draftBody !== state.draftBody && (this.searching || needsBodyTitle(state.draftTitle.trim())));
    if (selected && (previous !== selected || draftChanged)) {
      const row = this.rows.get(selected.id);
      if (row) updateRow(row, selected, state, this.searching);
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
        updateRow(row, note, state.currentNote?.id === note.id ? state : null, this.searching);
        if (row.group !== key || row.date.dateTime !== note.updated_at) {
          updateRowMetadata(row, note, key);
        }
        const before = list.children.item(index);
        if (row.item !== before) list.insertBefore(row.item, before);
      }
    }
  }
}
