const SVG_NS = 'http://www.w3.org/2000/svg';

const ICON_PATHS = {
  archive: ['path:M21 8v13H3V8', 'path:M1 3h22v5H1z', 'path:M10 12h4'],
  back: ['path:m15 18-6-6 6-6'],
  bookmark: ['path:M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z'],
  check: ['path:m20 6-11 11-5-5'],
  chevron: ['path:m6 9 6 6 6-6'],
  sidebar: ['path:M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z', 'path:M9 4v16'],
  compose: ['path:M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7', 'path:m17.5 3.5 3 3M9 15l.7-3L19 2.7a1.6 1.6 0 0 1 2.3 2.3L12 14.3z'],
  monitor: ['path:M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM12 17v4M8 21h8'],
  sun: ['path:M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42'],
  moon: ['path:M20.9 13A9 9 0 0 1 11 3.1a9 9 0 1 0 9.9 9.9Z'],
  pin: ['path:m14 3 7 7-2 1-4 3-.8 4.5-8.7-8.7 4.5-.8 3-4z', 'path:m10 14-7 7'],
  task: ['path:M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z', 'path:m7 12 3.5 3.5L17 9'],
  link: ['path:M10 13.5a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.6 1.6', 'path:M14 10.5A5 5 0 0 0 6.5 10l-3 3a5 5 0 0 0 7 7l1.6-1.6'],
  bold: ['path:M7 4h6a4 4 0 0 1 0 8H7zm0 8h7a4 4 0 0 1 0 8H7z'],
  italic: ['path:M11 4h8M5 20h8M15 4 9 20'],
  document: [
    'path:M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z',
    'path:M14 2v6h6',
    'path:M8 13h8',
    'path:M8 17h6',
  ],
  menu: ['circle:4,12,1.8', 'circle:12,12,1.8', 'circle:20,12,1.8'],
  search: ['path:M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Z', 'path:m15 15 6 6'],
  trash: [
    'path:M3 6h18',
    'path:M8 6V4h8v2',
    'path:M19 6l-1 14H6L5 6',
    'path:M10 11v5',
    'path:M14 11v5',
  ],
  unarchive: ['path:M21 8v13H3V8', 'path:M1 3h22v5H1z', 'path:m9 15 3-3 3 3', 'path:M12 12v6'],
} as const;

export type IconName = keyof typeof ICON_PATHS;

export function createIcon(name: IconName, size = 18): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', name === 'bold' ? '3' : '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  ICON_PATHS[name].forEach((definition) => {
    const [kind, value] = definition.split(':', 2);
    if (kind === 'circle') {
      const [cx, cy, r] = value.split(',');
      const circle = document.createElementNS(SVG_NS, 'circle');
      circle.setAttribute('cx', cx);
      circle.setAttribute('cy', cy);
      circle.setAttribute('r', r);
      circle.setAttribute('fill', 'currentColor');
      circle.setAttribute('stroke', 'none');
      svg.appendChild(circle);
      return;
    }
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', value);
    svg.appendChild(path);
  });
  return svg;
}

export function setButtonIcon(
  button: HTMLButtonElement,
  icon: IconName,
  label: string,
): void {
  button.replaceChildren(createIcon(icon));
  button.setAttribute('aria-label', label);
  button.title = label;
}
