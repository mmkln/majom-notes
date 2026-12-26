import type { AuthUser } from '../auth/types.ts';
import type { MarkdownCommand, NotesEditorHandle } from '../editor/types.ts';
import { createAppearancePicker } from '../ui/appearance.ts';
import { ConfirmDialog } from '../ui/ConfirmDialog.ts';
import { createIcon, setButtonIcon, type IconName } from '../ui/icons.ts';
import { createNotesBodyEditor } from './createNotesBodyEditor.ts';
import { NotesSidebar } from './NotesSidebar.ts';
import { parseNoteRoute } from './NoteRoute.ts';
import { formatUpdatedAt } from './noteDate.ts';
import { bindSidebarResize } from './sidebarResize.ts';
import type { NotesStore } from './NotesStore.ts';
import type { NotesState } from './types.ts';

type NotesWorkspaceOptions = {
  user: AuthUser;
  onLogout: () => Promise<void>;
  onSwitchAccount: () => void;
};

const SIDEBAR_COLLAPSED_KEY = 'majom-notes:sidebar-collapsed:v1';

function restoreSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export class NotesWorkspace {
  private readonly confirmDialog = new ConfirmDialog();
  private disposeStore: (() => void) | null = null;
  private bodyEditor: NotesEditorHandle | null = null;
  private renderedNoteId: string | null = null;
  private readonly mobileLayout = window.matchMedia?.('(max-width: 800px)');
  private mobileView: 'list' | 'editor' = 'list';
  private sidebarCollapsed = restoreSidebarCollapsed();
  private accountMenuOpen = false;
  private noteActionsOpen = false;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private lastToastMessage: string | null = null;

  private shell!: HTMLElement;
  private sidebar!: NotesSidebar;
  private disposeResize?: () => void;
  private titleObserver?: ResizeObserver;
  private mobileBackButton!: HTMLButtonElement;
  private sidebarToggle!: HTMLButtonElement;
  private editorContent!: HTMLElement;
  private editorEmpty!: HTMLElement;
  private titleInput!: HTMLTextAreaElement;
  private formatTrigger!: HTMLButtonElement;
  private formatMenu!: HTMLElement;
  private previous: Readonly<NotesState> | null = null;
  private markdownToolbar!: HTMLElement;
  private bodyHost!: HTMLElement;
  private updatedLabel!: HTMLElement;
  private saveLabel!: HTMLElement;
  private pinButton!: HTMLButtonElement;
  private archiveButton!: HTMLButtonElement;
  private deleteButton!: HTMLButtonElement;
  private noteActionsTrigger!: HTMLButtonElement;
  private noteActionsMenu!: HTMLElement;
  private retryButton!: HTMLButtonElement;
  private accountTrigger!: HTMLButtonElement;
  private accountPopover!: HTMLElement;
  private toast!: HTMLElement;

  constructor(
    private readonly root: HTMLElement,
    private readonly store: NotesStore,
    private readonly options: NotesWorkspaceOptions,
  ) {}

  private initialNoteId: string | null = null;

  public mount(noteId: string | null = null): void {
    this.initialNoteId = noteId;
    this.root.innerHTML = `
      <div class="notes-shell" data-mobile-view="list">
        <aside class="sidebar" id="notes-sidebar" aria-label="Список нотаток"></aside>
        <div class="sidebar-resizer" role="separator" aria-controls="notes-sidebar"
          aria-label="Ширина бічної панелі" aria-orientation="vertical" tabindex="0"
          title="Перетягніть, щоб змінити ширину. Подвійний клік повертає стандартну ширину"></div>

        <section class="note-stage">
          <header class="editor-toolbar">
            <div class="editor-toolbar__meta">
              <button class="quiet-control sidebar-toggle" type="button" data-sidebar-toggle aria-controls="notes-sidebar"></button>
              <button class="quiet-control mobile-back" type="button" aria-label="Назад до списку"></button>
              <div class="markdown-toolbar" data-markdown-toolbar role="group" aria-label="Форматування Markdown" hidden>
                <div class="format-picker">
                  <button class="quiet-control format-trigger" type="button" aria-label="Формат тексту" title="Формат тексту" aria-controls="format-menu" aria-expanded="false">Aa</button>
                  <div class="popover format-menu" id="format-menu" hidden>
                    <button type="button" data-md-command="heading" data-level="1">Заголовок 1</button>
                    <button type="button" data-md-command="heading" data-level="2">Заголовок 2</button>
                    <button type="button" data-md-command="heading" data-level="3">Заголовок 3</button>
                    <hr />
                    <button type="button" data-md-command="bullet-list">Маркований список</button>
                    <button type="button" data-md-command="ordered-list">Нумерований список</button>
                    <button type="button" data-md-command="blockquote">Цитата</button>
                    <button type="button" data-md-command="inline-code">Код у рядку</button>
                    <button type="button" data-md-command="code-block">Блок коду</button>
                  </div>
                </div>
                <button class="quiet-control" type="button" data-md-command="bold" aria-label="Жирний текст" title="Жирний текст (Ctrl+B)"></button>
                <button class="quiet-control" type="button" data-md-command="italic" aria-label="Курсив" title="Курсив (Ctrl+I)"></button>
                <button class="quiet-control" type="button" data-md-command="task-list" aria-label="Список завдань" title="Список завдань"></button>
                <button class="quiet-control" type="button" data-md-command="link" aria-label="Посилання" title="Посилання (Ctrl+K)"></button>
              </div>
            </div>

            <div class="editor-toolbar__actions">
              <span class="save-label" role="status" aria-live="polite"><span></span></span>
              <div class="note-actions">
                <button class="quiet-control note-actions__trigger" type="button" aria-label="Дії нотатки" aria-haspopup="menu" aria-expanded="false"></button>
                <div class="popover note-actions__menu" role="menu" hidden>
                  <button class="note-actions__item pin-button" type="button" role="menuitem"></button>
                  <button class="note-actions__item archive-button" type="button" role="menuitem"></button>
                  <hr />
                  <button class="note-actions__item note-actions__item--danger delete-button" type="button" role="menuitem">Видалити нотатку</button>
                </div>
              </div>

              <div class="account">
                <button class="quiet-control quiet-control--avatar account__trigger" type="button" aria-label="Меню акаунта" aria-controls="account-panel" aria-expanded="false">
                  <span class="account__avatar"></span>
                </button>
                <div class="popover account__popover" id="account-panel" hidden>
                  <div class="account__identity">
                    <span class="account__avatar account__avatar--large"></span>
                    <span><strong></strong><small>Majom ID</small></span>
                  </div>
                  <hr />
                  <button type="button" data-switch-account>Змінити акаунт</button>
                  <button class="account__logout" type="button" data-logout>Вийти</button>
                </div>
              </div>
            </div>
          </header>

          <main class="editor-pane">
            <div class="editor-empty">
              <span class="editor-empty__icon" data-empty-icon></span>
              <h2>Оберіть нотатку</h2>
              <p>Виберіть нотатку зі списку або створіть нову.</p>
              <button class="button button--primary" type="button" data-empty-create>Нова нотатка</button>
            </div>

            <div class="editor-content" hidden>
              <article class="editor-document">
                <div class="updated-label"></div>
                <textarea class="title-input" rows="1" maxlength="200" aria-label="Назва нотатки" placeholder="Назва нотатки"></textarea>
                <div class="body-host"></div>
              </article>
            </div>
          </main>
        </section>

        <button class="retry-button" type="button" hidden>Повторити завантаження</button>
        <div class="toast" role="status" aria-live="polite" hidden></div>
      </div>
    `;

    this.captureElements();
    this.sidebar = new NotesSidebar(this.required('.sidebar'), this.store, {
      onCreate: () => void this.createNote(),
      onSelect: () => this.showEditor(),
    });
    this.disposeResize = bindSidebarResize(this.shell, this.required('.sidebar-resizer'));
    this.decorateStaticElements();
    this.placeAccountMenu();
    this.bindEvents();
    this.disposeStore = this.store.subscribe((state) => this.render(state));
    void this.store.initialize(noteId);
  }

  private showEditor(): void {
    this.mobileView = 'editor';
    this.syncMobileView();
  }

  public destroy(): void {
    this.disposeStore?.();
    this.disposeStore = null;
    this.bodyEditor?.destroy();
    this.bodyEditor = null;
    this.confirmDialog.destroy();
    this.titleObserver?.disconnect();
    this.previous = null;
    this.disposeResize?.();
    this.renderedNoteId = null;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.mobileLayout?.removeEventListener('change', this.placeAccountMenu);
    document.removeEventListener('click', this.handleDocumentClick);
    document.removeEventListener('keydown', this.handleKeyDown);
    document.removeEventListener(
      'visibilitychange',
      this.handleVisibilityChange,
    );
  }

  private captureElements(): void {
    this.shell = this.required('.notes-shell');
    this.formatTrigger = this.required('.format-trigger');
    this.formatMenu = this.required('.format-menu');
    this.mobileBackButton = this.required('.mobile-back');
    this.sidebarToggle = this.required('[data-sidebar-toggle]');
    this.editorContent = this.required('.editor-content');
    this.editorEmpty = this.required('.editor-empty');
    this.titleInput = this.required('.title-input');
    this.markdownToolbar = this.required('[data-markdown-toolbar]');
    this.bodyHost = this.required('.body-host');
    this.updatedLabel = this.required('.updated-label');
    this.saveLabel = this.required('.save-label');
    this.pinButton = this.required('.pin-button');
    this.archiveButton = this.required('.archive-button');
    this.deleteButton = this.required('.delete-button');
    this.noteActionsTrigger = this.required('.note-actions__trigger');
    this.noteActionsMenu = this.required('.note-actions__menu');
    this.retryButton = this.required('.retry-button');
    this.accountTrigger = this.required('.account__trigger');
    this.accountPopover = this.required('.account__popover');
    this.toast = this.required('.toast');
  }

  private decorateStaticElements(): void {
    this.required('[data-switch-account]').before(createAppearancePicker(), document.createElement('hr'));
    this.formatTrigger.append(createIcon('chevron', 14));
    this.saveLabel.prepend(createIcon('check', 16));
    this.required('[data-md-command="bold"]').append(createIcon('bold', 18));
    this.required('[data-md-command="italic"]').append(createIcon('italic', 18));
    this.required('[data-md-command="task-list"]').append(createIcon('task', 18));
    this.required('[data-md-command="link"]').append(createIcon('link', 18));
    this.required('[data-empty-icon]').appendChild(createIcon('document', 24));
    setButtonIcon(this.mobileBackButton, 'back', 'Назад до списку');
    setButtonIcon(this.noteActionsTrigger, 'menu', 'Дії нотатки');
    this.setNoteAction(this.deleteButton, 'trash', 'Видалити нотатку');
    this.syncSidebarState(false);

    const initial = this.options.user.email.trim().charAt(0).toUpperCase() || 'M';
    this.root.querySelectorAll<HTMLElement>('.account__avatar').forEach((avatar) => {
      avatar.textContent = initial;
    });
    this.required('.account__identity strong').textContent = this.options.user.email;
  }

  private bindEvents(): void {
    this.mobileLayout?.addEventListener('change', this.placeAccountMenu);
    this.sidebarToggle.addEventListener('click', () => {
      this.sidebarCollapsed = !this.sidebarCollapsed;
      this.syncSidebarState();
    });
    this.required<HTMLButtonElement>('[data-empty-create]').addEventListener(
      'click',
      () => void this.createNote(),
    );
    this.mobileBackButton.addEventListener('click', async () => {
      if (!(await this.store.flush())) return;
      this.mobileView = 'list';
      this.syncMobileView();
    });
    if (!window.CSS?.supports('field-sizing', 'content') && window.ResizeObserver) {
      let width = 0;
      this.titleObserver = new ResizeObserver(([entry]) => {
        if (entry.contentRect.width === width) return;
        width = entry.contentRect.width;
        this.resizeTitle();
      });
      this.titleObserver.observe(this.titleInput);
    }
    this.titleInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      this.bodyEditor?.focus();
    });
    this.titleInput.addEventListener('input', () => {
      const field = this.titleInput;
      if (field.value.includes('\n')) {
        const caret = field.selectionStart;
        field.value = field.value.replace(/\n/g, ' ');
        field.setSelectionRange(caret, caret);
      }
      this.resizeTitle();
      this.store.updateDraft({ title: this.titleInput.value });
    });
    this.formatTrigger.addEventListener('click', (event) => {
      event.stopPropagation();
      this.setNoteActionsOpen(false);
      this.setAccountMenuOpen(false);
      this.setFormatOpen(this.formatMenu.hidden);
    });
    this.markdownToolbar.addEventListener('mousedown', (event) => {
      if ((event.target as Element).closest('[data-md-command]')) event.preventDefault();
    });
    this.markdownToolbar.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>(
        '[data-md-command]',
      );
      if (!button || !this.bodyEditor) return;
      const command = this.getToolbarCommand(button);
      if (command) this.bodyEditor.executeCommand(command);
    });
    this.noteActionsTrigger.addEventListener('click', (event) => {
      event.stopPropagation();
      this.setFormatOpen(false);
      this.setAccountMenuOpen(false);
      this.setNoteActionsOpen(!this.noteActionsOpen);
    });
    this.pinButton.addEventListener('click', () => void this.store.togglePin());
    this.archiveButton.addEventListener('click', async () => {
      const current = this.store.snapshot.currentNote;
      await this.store.toggleArchive();
      if (current?.id !== this.store.snapshot.currentNote?.id) {
        this.mobileView = 'list';
        this.syncMobileView();
      }
    });
    this.deleteButton.addEventListener('click', () => void this.deleteCurrent());
    this.retryButton.addEventListener('click', () => void this.store.reload(this.initialNoteId));

    this.accountTrigger.addEventListener('click', (event) => {
      event.stopPropagation();
      this.setFormatOpen(false);
      this.setNoteActionsOpen(false);
      this.setAccountMenuOpen(!this.accountMenuOpen);
    });
    this.required<HTMLButtonElement>('[data-switch-account]').addEventListener(
      'click',
      () => this.options.onSwitchAccount(),
    );
    this.required<HTMLButtonElement>('[data-logout]').addEventListener(
      'click',
      () => void this.options.onLogout(),
    );
    document.addEventListener('click', this.handleDocumentClick);
    document.addEventListener('keydown', this.handleKeyDown);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private render(state: Readonly<NotesState>): void {
    this.sidebar.render(state, this.previous);
    this.renderEditor(state);
    this.renderErrors(state);
    if (this.initialNoteId && this.previous?.loading && !state.loading && !state.loadError) {
      const id = this.initialNoteId;
      this.initialNoteId = null;
      if (parseNoteRoute(location.hash) === id) {
        history.replaceState(history.state, '', location.pathname + location.search);
      }
      if (state.currentNote?.id === id) {
        this.sidebar.revealNote(id);
        this.showEditor();
      } else if (!state.currentNote && !state.search) {
        this.showToast('Нотатка недоступна.');
      }
    }
    this.previous = state;
  }

  private renderEditor(state: Readonly<NotesState>): void {
    const note = state.currentNote;
    const prev = this.previous;
    const changed = this.renderedNoteId !== (note?.id ?? null);
    if (prev?.creating !== state.creating || prev?.actionPending !== state.actionPending) {
      const busy = state.actionPending || state.creating;
      this.required<HTMLButtonElement>('[data-empty-create]').disabled = busy;
      this.editorContent.inert = busy;
      this.noteActionsTrigger.disabled = busy;
      this.markdownToolbar.inert = busy;
    }
    if (!prev || changed) {
      this.editorEmpty.hidden = !!note;
      this.editorContent.hidden = !note;
      this.markdownToolbar.hidden = !note;
      this.saveLabel.hidden = !note;
      this.noteActionsTrigger.hidden = !note;
      this.setNoteActionsOpen(false);
      this.setFormatOpen(false);
      this.destroyBodyEditor();
      this.editorContent.scrollTop = 0;
    }
    if (!note) {
      this.editorEmpty.hidden = state.loading;
      const emptyArchive = state.listMode === 'archived' && !state.search.trim();
      this.editorEmpty.querySelector('h2')!.textContent = emptyArchive ? 'Архів порожній' : 'Оберіть нотатку';
      this.editorEmpty.querySelector('p')!.textContent = emptyArchive
        ? 'Тут з’являться архівовані нотатки.'
        : state.listMode === 'archived' ? 'Змініть запит або поверніться до нотаток.'
          : 'Виберіть нотатку зі списку або створіть нову.';
      this.required('[data-empty-create]').hidden = state.listMode === 'archived';
      this.mobileView = 'list';
      this.syncMobileView();
      return;
    }
    if (this.titleInput.value !== state.draftTitle) {
      this.titleInput.value = state.draftTitle;
      this.resizeTitle();
    }
    if (changed || prev?.currentNote !== note || prev?.search !== state.search || prev?.loading !== state.loading) {
      const outsideSearch = state.search.trim() && !state.loading && !this.sidebar.hasNote(note.id);
      const context = outsideSearch ? 'Поза результатами пошуку' : note.status === 'archived' ? 'Архів' : '';
      this.updatedLabel.textContent = [context, formatUpdatedAt(note.updated_at)].filter(Boolean).join(' · ');
    }
    if (changed || prev?.currentNote !== note) {
      this.setNoteAction(this.pinButton, 'pin', note.is_pinned ? 'Відкріпити' : 'Закріпити');
      this.setNoteAction(this.archiveButton, note.status === 'archived' ? 'unarchive' : 'archive',
        note.status === 'archived' ? 'Повернути з архіву' : 'Архівувати');
    }
    if (changed || state.saveState !== prev?.saveState) {
      const label = this.saveStateLabel(state.saveState);
      this.saveLabel.querySelector('span')!.textContent = label;
      this.saveLabel.title = label;
      this.saveLabel.dataset.state = state.saveState;
    }

    if (!this.bodyEditor) {
      this.renderedNoteId = note.id;
      this.bodyEditor = createNotesBodyEditor({
        value: state.draftBody,
        onChange: (body) => this.store.updateDraft({ body }),
      });
      this.bodyEditor.mount(this.bodyHost);
    } else if (state.draftBody !== prev?.draftBody && this.bodyEditor.getValue() !== state.draftBody) {
      this.bodyEditor.setValue(state.draftBody);
    }
  }

  private renderErrors(state: Readonly<NotesState>): void {
    this.retryButton.hidden = !state.loadError;
    const message = state.mutationError;
    if (message) this.showToast(message);
  }

  private showToast(message: string): void {
    if (message === this.lastToastMessage) return;
    this.lastToastMessage = message;
    this.toast.textContent = message;
    this.toast.hidden = false;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toast.hidden = true;
      this.lastToastMessage = null;
      this.store.clearMutationError();
    }, 4200);
  }

  private async createNote(): Promise<void> {
    const note = await this.store.createNote();
    if (!note) return;
    this.mobileView = 'editor';
    this.syncMobileView();
    requestAnimationFrame(() => {
      this.titleInput.focus();
      this.titleInput.select();
    });
  }

  private async deleteCurrent(): Promise<void> {
    const state = this.store.snapshot;
    if (!state.currentNote) return;
    const confirmed = await this.confirmDialog.open(
      state.draftTitle.trim() || 'Нотатка без назви',
    );
    if (!confirmed) return;
    const deleted = await this.store.deleteCurrentNote();
    if (deleted && !this.store.snapshot.currentNote) {
      this.mobileView = 'list';
      this.syncMobileView();
    }
  }

  private saveStateLabel(state: NotesState['saveState']): string {
    switch (state) {
      case 'queued':
      case 'saving':
        return 'Зберігаємо…';
      case 'idle':
      case 'saved':
        return 'Збережено';
      case 'error':
        return 'Не збережено';
    }
  }

  private destroyBodyEditor(): void {
    this.bodyEditor?.destroy();
    this.bodyEditor = null;
    this.renderedNoteId = null;
    this.bodyHost?.replaceChildren();
  }

  private getToolbarCommand(button: HTMLButtonElement): MarkdownCommand | null {
    const type = button.dataset.mdCommand;
    switch (type) {
      case 'heading': {
        const level = Number(button.dataset.level);
        return level === 1 || level === 2 || level === 3
          ? { type, level }
          : null;
      }
      case 'bold':
      case 'italic':
      case 'inline-code':
      case 'bullet-list':
      case 'ordered-list':
      case 'task-list':
      case 'blockquote':
      case 'code-block':
      case 'link':
        return { type };
      default:
        return null;
    }
  }

  private setNoteAction(
    button: HTMLButtonElement,
    icon: IconName,
    label: string,
  ): void {
    button.replaceChildren(createIcon(icon, 16), document.createTextNode(label));
    button.setAttribute('aria-label', label);
  }

  private syncMobileView(): void {
    this.shell.dataset.mobileView = this.mobileView;
    this.placeAccountMenu();
  }

  private readonly placeAccountMenu = (): void => {
    const inList = this.mobileLayout?.matches && this.mobileView === 'list';
    const host = this.required(inList ? '.sidebar-brand' : '.editor-toolbar__actions');
    const account = this.required('.account');
    if (account.parentElement === host) return;
    this.setAccountMenuOpen(false);
    host.append(account);
  };

  private syncSidebarState(persist = true): void {
    this.shell.dataset.sidebarCollapsed = String(this.sidebarCollapsed);
    this.sidebarToggle.setAttribute(
      'aria-expanded',
      String(!this.sidebarCollapsed),
    );
    setButtonIcon(
      this.sidebarToggle,
      'sidebar',
      this.sidebarCollapsed
        ? 'Розгорнути бічну панель'
        : 'Згорнути бічну панель',
    );
    if (!persist) return;
    try {
      window.localStorage.setItem(
        SIDEBAR_COLLAPSED_KEY,
        String(this.sidebarCollapsed),
      );
    } catch {
      // The layout remains usable when browser storage is unavailable.
    }
  }

  private resizeTitle(): void {
    if (!this.titleObserver || !this.titleInput.clientWidth) return;
    this.titleInput.style.height = 'auto';
    this.titleInput.style.height = this.titleInput.scrollHeight + 'px';
  }

  private setFormatOpen(open: boolean): void {
    this.formatMenu.hidden = !open;
    this.formatTrigger.setAttribute('aria-expanded', String(open));
  }

  private setAccountMenuOpen(open: boolean): void {
    this.accountMenuOpen = open;
    this.accountPopover.hidden = !open;
    this.accountTrigger.setAttribute('aria-expanded', String(open));
  }

  private setNoteActionsOpen(open: boolean): void {
    this.noteActionsOpen = open;
    this.noteActionsMenu.hidden = !open;
    this.noteActionsTrigger.setAttribute('aria-expanded', String(open));
  }

  private readonly handleDocumentClick = (event: MouseEvent): void => {
    if (!this.formatMenu.hidden) this.setFormatOpen(false);
    if (this.accountMenuOpen && !event.composedPath().includes(this.accountPopover)) {
      this.setAccountMenuOpen(false);
    }
    if (this.noteActionsOpen) this.setNoteActionsOpen(false);
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && !this.formatMenu.hidden) {
      this.setFormatOpen(false);
      this.formatTrigger.focus();
      return;
    }
    if (event.key === 'Escape' && this.noteActionsOpen) {
      this.setNoteActionsOpen(false);
      this.noteActionsTrigger.focus();
      return;
    }
    if (event.key === 'Escape' && this.accountMenuOpen) {
      this.setAccountMenuOpen(false);
      this.accountTrigger.focus();
      return;
    }
    if (!(event.ctrlKey || event.metaKey)) return;
    if (event.key.toLowerCase() === 'n') {
      event.preventDefault();
      void this.createNote();
    }
    if (event.key.toLowerCase() === 's') {
      event.preventDefault();
      void this.store.flush();
    }
  };

  private readonly handleVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') void this.store.flush();
  };

  private required<T extends HTMLElement = HTMLElement>(selector: string): T {
    const element = this.root.querySelector<T>(selector);
    if (!element) throw new Error(`Missing workspace element: ${selector}`);
    return element;
  }
}
