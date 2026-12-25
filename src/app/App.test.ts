// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import page from '../../index.html?raw';
import { AuthClient } from '../auth/AuthClient.ts';
import { NotesApiClient } from '../notes/NotesApiClient.ts';
import { App } from './App.ts';

function fixture() {
  const root = new DOMParser().parseFromString(page, 'text/html').getElementById('app')!;
  const auth = new AuthClient('https://api.example.test', 'https://notes.example.test/');
  return { root, auth, app: new App(root, auth, new NotesApiClient(auth)) };
}

afterEach(() => vi.restoreAllMocks());

describe('Notes startup', () => {
  it('keeps the initial logo while restoring and offers one Majom ID action to guests', async () => {
    const { root, auth, app } = fixture();
    const logo = root.querySelector('[aria-busy="true"] .brand__mark');
    expect(logo).not.toBeNull();

    vi.spyOn(auth, 'restore').mockResolvedValue(false);
    const login = vi.spyOn(auth, 'startLogin').mockImplementation(() => {});
    const startup = app.start();
    expect(root.querySelector('.brand__mark')).toBe(logo);
    expect(root.querySelector('button')).toBeNull();

    await startup;
    expect(root.querySelector('[aria-busy]')).toBeNull();
    expect(root.querySelector('h1')?.textContent?.trim()).toBe('Нотатки');
    expect(root.querySelectorAll('button')).toHaveLength(1);
    expect(root.querySelector<HTMLElement>('[role="alert"]')?.hidden).toBe(true);
    root.querySelector('button')!.click();
    expect(login).toHaveBeenCalledOnce();
  });

  it('keeps the login button available after a session error', async () => {
    const { root, auth, app } = fixture();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(auth, 'restore').mockRejectedValue(new Error('Unavailable'));
    await app.start();
    const alert = root.querySelector<HTMLElement>('[role="alert"]');
    expect(alert?.hidden).toBe(false);
    expect(alert?.textContent).toContain('Спробуйте ще раз');
    expect(root.querySelector('button')?.disabled).toBe(false);
  });
});
