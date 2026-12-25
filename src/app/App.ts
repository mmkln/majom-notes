import type { AuthClient } from '../auth/AuthClient.ts';
import type { NotesApiClient } from '../notes/NotesApiClient.ts';
import { NotesStore } from '../notes/NotesStore.ts';
import { NotesWorkspace } from '../notes/NotesWorkspace.ts';

export class App {
  private store: NotesStore | null = null;
  private workspace: NotesWorkspace | null = null;

  constructor(
    private readonly root: HTMLElement,
    private readonly auth: AuthClient,
    private readonly notesApi: NotesApiClient,
  ) {}

  public async start(): Promise<void> {
    try {
      const authenticated = await this.auth.restore();
      if (authenticated && this.auth.currentUser) {
        this.mountWorkspace();
      } else {
        this.renderSignIn();
      }
    } catch (error) {
      console.error('Failed to restore Majom ID session.', error);
      this.renderSignIn('Не вдалося завершити вхід. Спробуйте ще раз.');
    }
  }

  private mountWorkspace(): void {
    const user = this.auth.currentUser;
    if (!user) {
      this.renderSignIn();
      return;
    }
    this.disposeWorkspace();
    this.store = new NotesStore(this.notesApi);
    this.workspace = new NotesWorkspace(this.root, this.store, {
      user,
      onLogout: async () => {
        await this.store?.flush();
        await this.auth.logout();
        this.disposeWorkspace();
        this.renderSignIn();
      },
      onSwitchAccount: () => {
        void this.store?.flush().then(() => this.auth.startLogin(true));
      },
    });
    this.workspace.mount();
  }

  private disposeWorkspace(): void {
    this.workspace?.destroy();
    this.workspace = null;
    this.store?.destroy();
    this.store = null;
  }

  private renderSignIn(errorMessage?: string): void {
    this.root.innerHTML = `
      <main class="auth-screen">
        <div class="sign-in">
          <h1 class="sign-in__title">
            <span class="brand__mark" aria-hidden="true"></span>Нотатки
          </h1>
          <p class="sign-in__error" role="alert" hidden></p>
          <button class="sign-in__button" type="button">Увійти через Majom ID</button>
        </div>
      </main>
    `;

    if (errorMessage) {
      const error = this.root.querySelector<HTMLElement>('.sign-in__error')!;
      error.textContent = errorMessage;
      error.hidden = false;
    }

    this.root.querySelector('.sign-in__button')!.addEventListener('click', () => {
      this.auth.startLogin();
    });
  }
}
