import { createIcon } from './icons.ts';

const STORAGE_KEY = 'majom-notes:theme:v1';

const choices = [
  ['system', 'Системна', 'monitor'],
  ['light', 'Світла', 'sun'],
  ['dark', 'Темна', 'moon'],
] as const;

type Appearance = typeof choices[number][0];

function syncBrowserColor(): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = getComputedStyle(document.documentElement).backgroundColor;
}

export function initBrowserColor(): void {
  syncBrowserColor();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncBrowserColor);
}

function setAppearance(value: Appearance): void {
  const root = document.documentElement;
  if (value === 'system') delete root.dataset.theme;
  else root.dataset.theme = value;
  syncBrowserColor();

  try {
    if (value === 'system') localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Keep the choice for this page even if the browser blocks storage.
  }
}

export function createAppearancePicker(): HTMLFieldSetElement {
  const picker = document.createElement('fieldset');
  picker.className = 'appearance';
  const legend = document.createElement('legend');
  legend.textContent = 'Оформлення';
  picker.append(legend);

  const current = document.documentElement.dataset.theme ?? 'system';
  for (const [value, title, icon] of choices) {
    const label = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'appearance';
    radio.value = value;
    radio.checked = value === current;
    radio.addEventListener('change', () => setAppearance(value));
    label.append(radio, createIcon(icon), title, createIcon('check', 16));
    picker.append(label);
  }
  return picker;
}
