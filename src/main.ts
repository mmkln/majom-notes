import './styles/workspace.css';
import './styles/sidebar.css';
import './styles/editor.css';

import { App } from './app/App.ts';
import { AuthClient } from './auth/AuthClient.ts';
import { appConfig } from './config.ts';
import { NotesApiClient } from './notes/NotesApiClient.ts';
import { initBrowserColor } from './ui/appearance.ts';

initBrowserColor();

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('Application root is missing.');

const auth = new AuthClient(appConfig.apiUrl, appConfig.appUrl);
const notesApi = new NotesApiClient(auth);
const app = new App(root, auth, notesApi);

void app.start();
