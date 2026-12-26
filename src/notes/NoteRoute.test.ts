// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { parseNoteRoute, rememberNoteForLogin, takeNoteRoute } from './NoteRoute.ts';

const id = '65839c4f-f27f-48f8-90df-795cfe1fb0ae';
afterEach(() => {
  history.replaceState(null, '', '/');
  sessionStorage.clear();
});

it('accepts only note links with a UUID', () => {
  expect(parseNoteRoute('#note/' + id.toUpperCase())).toBe(id);
  for (const hash of ['', '#sso_code=test', '#note/abc', '#note/' + id + '/edit']) {
    expect(parseNoteRoute(hash)).toBeNull();
  }
});

it('resumes once after SSO', () => {
  location.hash = '#note/' + id;
  rememberNoteForLogin();
  location.hash = '#sso_code=test';
  expect(takeNoteRoute()).toBe(id);
  expect(takeNoteRoute()).toBeNull();
});

it.each(['', '#sso_error=access_denied'])('discards a stale link on %s', hash => {
  location.hash = '#note/' + id;
  rememberNoteForLogin();
  location.hash = hash;
  expect(takeNoteRoute()).toBeNull();
  location.hash = '#sso_code=other';
  expect(takeNoteRoute()).toBeNull();
});
