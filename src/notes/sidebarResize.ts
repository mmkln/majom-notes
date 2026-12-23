const WIDTH_KEY = 'majom-notes:sidebar-width:v1';
const DEFAULT_WIDTH = 300;
const MIN_WIDTH = 240;
const MAX_WIDTH = 420;

function readWidth(): number {
  try {
    const width = Number(localStorage.getItem(WIDTH_KEY));
    if (width >= MIN_WIDTH && width <= MAX_WIDTH) return width;
  } catch { /* Optional browser preference. */ }
  return DEFAULT_WIDTH;
}

export function bindSidebarResize(shell: HTMLElement, handle: HTMLElement): () => void {
  let preferred = readWidth();
  let width = preferred;
  let max = MAX_WIDTH;
  let drag: { id: number; x: number; width: number } | null = null;

  function apply(value: number): void {
    width = Math.min(max, Math.max(MIN_WIDTH, Math.round(value)));
    shell.style.setProperty('--sidebar-width', width + 'px');
    handle.setAttribute('aria-valuenow', String(width));
    handle.setAttribute('aria-valuetext', width + ' px');
  }

  function fit(): void {
    // Constrain the current layout without overwriting the user's desktop preference.
    max = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.floor(shell.clientWidth * 0.42)));
    handle.setAttribute('aria-valuemax', String(max));
    apply(preferred);
  }

  function commit(value: number): void {
    apply(value);
    preferred = width;
    try {
      if (preferred === DEFAULT_WIDTH) localStorage.removeItem(WIDTH_KEY);
      else localStorage.setItem(WIDTH_KEY, String(preferred));
    } catch { /* Resizing also works without storage. */ }
  }

  handle.setAttribute('aria-valuemin', String(MIN_WIDTH));
  fit();
  const observer = window.ResizeObserver && new ResizeObserver(fit);
  observer?.observe(shell);

  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    drag = { id: event.pointerId, x: event.clientX, width };
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove', event => {
    if (drag?.id === event.pointerId) apply(drag.width + event.clientX - drag.x);
  });
  handle.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    if (drag.width !== width) commit(width);
    drag = null;
  });
  handle.addEventListener('lostpointercapture', event => {
    if (drag?.id !== event.pointerId) return;
    drag = null;
    apply(preferred);
  });
  handle.addEventListener('dblclick', () => commit(DEFAULT_WIDTH));
  handle.addEventListener('keydown', event => {
    switch (event.key) {
      case 'ArrowLeft': commit(width - 10); break;
      case 'ArrowRight': commit(width + 10); break;
      case 'Home': commit(MIN_WIDTH); break;
      case 'End': commit(max); break;
      case 'Enter': commit(DEFAULT_WIDTH); break;
      default: return;
    }
    event.preventDefault();
  });
  return () => observer?.disconnect();
}
