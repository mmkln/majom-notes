const route = /^#note\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const pendingKey = 'majom-notes:pending-note:v1';

export function parseNoteRoute(hash: string): string | null {
  return route.exec(hash)?.[1]?.toLowerCase() ?? null;
}

// SSO replaces the fragment. Only a callback in this tab may resume the link.
export function rememberNoteForLogin(): void {
  const id = parseNoteRoute(location.hash);
  try {
    if (id) sessionStorage.setItem(pendingKey, id);
    else sessionStorage.removeItem(pendingKey);
  } catch { /* Storage restrictions must not prevent login. */ }
}

export function takeNoteRoute(): string | null {
  const hash = location.hash;
  const callback = new URLSearchParams(hash.slice(1));
  let pending: string | null = null;
  try {
    pending = sessionStorage.getItem(pendingKey);
    sessionStorage.removeItem(pendingKey);
  } catch { /* Direct links still work with an active session. */ }
  if (pending && callback.get('sso_code') && !callback.has('sso_error')) {
    return parseNoteRoute('#note/' + pending);
  }
  return parseNoteRoute(hash);
}
