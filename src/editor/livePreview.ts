import { syntaxTree } from '@codemirror/language';
import type { Range } from '@codemirror/state';
import {
  Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType,
} from '@codemirror/view';

class TaskCheckbox extends WidgetType {
  constructor(readonly checked: boolean, readonly offset: number) {
    super();
  }

  eq(other: TaskCheckbox): boolean {
    return this.checked === other.checked && this.offset === other.offset;
  }

  toDOM(view: EditorView): HTMLElement {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'cm-task-box';
    input.checked = this.checked;
    input.setAttribute('aria-label', this.checked ? 'Відкрити завдання' : 'Виконати завдання');
    input.addEventListener('mousedown', event => event.preventDefault());
    input.addEventListener('change', () => {
      // The widget may have moved as text was inserted above it.
      const from = view.posAtDOM(input) + this.offset + 1;
      view.dispatch({
        changes: { from, to: from + 1, insert: input.checked ? 'x' : ' ' },
        userEvent: 'input.task',
      });
      view.focus();
    });
    return input;
  }
}

const inline: Record<string, string> = {
  StrongEmphasis: 'cm-strong',
  Emphasis: 'cm-emphasis',
  Strikethrough: 'cm-strike',
  InlineCode: 'cm-inline-code',
};
const hidden = Decoration.replace({});
const syntax = Decoration.mark({ class: 'cm-syntax' });

function preview(view: EditorView): DecorationSet {
  const { state, hasFocus } = view;
  const { doc, selection } = state;
  const decorations: Range<Decoration>[] = [];
  const tree = syntaxTree(state);
  const editing = (from: number, to: number) => hasFocus &&
    selection.ranges.some(range => range.from <= to && range.to >= from);
  function mark(from: number, to: number, className: string): void {
    if (from < to) decorations.push(Decoration.mark({ class: className }).range(from, to));
  }
  function line(at: number, className: string): void {
    decorations.push(Decoration.line({ class: className }).range(doc.lineAt(at).from));
  }
  function delimiter(from: number, to: number, reveal: boolean): void {
    if (from < to) decorations.push((reveal ? syntax : hidden).range(from, to));
  }

  for (const range of view.visibleRanges) {
    tree.iterate({
      from: range.from,
      to: range.to,
      enter(ref) {
        const { name, from, to } = ref;
        if (name === 'Table' && ref.node.parent?.name === 'Document') return false;
        if (inline[name]) {
          mark(from, to, inline[name]);
          const { firstChild, lastChild } = ref.node;
          if (firstChild && lastChild && firstChild.from !== lastChild.from) {
            const reveal = editing(from, to);
            delimiter(firstChild.from, firstChild.to, reveal);
            delimiter(lastChild.from, lastChild.to, reveal);
          }
          return;
        }
        if (name.startsWith('ATXHeading')) {
          line(from, 'cm-heading cm-heading-' + name.slice(-1));
          return;
        }
        if (name === 'HeaderMark' || name === 'QuoteMark') {
          const row = doc.lineAt(from);
          if (name === 'QuoteMark') line(from, 'cm-quote');
          const space = doc.sliceString(to, to + 1) === ' ' ? 1 : 0;
          delimiter(from, to + space, editing(row.from, row.to));
          return;
        }
        if (name === 'Link') {
          const marks = ref.node.getChildren('LinkMark');
          const url = ref.node.getChild('URL');
          // Leave multiline destinations and reference links fully editable.
          if (!url || marks.length < 4 || doc.lineAt(from).to < to || marks[1].from === from + 1) return;
          const reveal = editing(from, to);
          delimiter(from, marks[0].to, reveal);
          delimiter(marks[1].from, to, reveal);
          const href = doc.sliceString(url.from, url.to);
          const attributes = /^https?:\/\//i.test(href)
            ? { 'data-url': href, title: 'Ctrl / ⌘ + клік — відкрити посилання' }
            : undefined;
          decorations.push(Decoration.mark({ class: 'cm-note-link', attributes })
            .range(marks[0].to, marks[1].from));
          return;
        }
        if (name === 'TaskMarker') {
          line(from, 'cm-task-line');
          const task = ref.node.parent!;
          const bullet = task.prevSibling;
          const start = bullet?.name === 'ListMark' && doc.lineAt(from).from <= bullet.from
            ? bullet.from : from;
          const checked = doc.sliceString(from + 1, from + 2).toLowerCase() === 'x';
          if (editing(start, to)) {
            mark(start, to, 'cm-syntax');
          } else {
            const widget = new TaskCheckbox(checked, from - start);
            decorations.push(Decoration.replace({ widget }).range(start, to));
          }
          if (checked) mark(to, task.to, 'cm-task-completed');
          return;
        }
        if (name === 'ListMark' && ref.node.nextSibling?.name !== 'Task') {
          mark(from, to, 'cm-list-marker');
          return;
        }
        if (name === 'FencedCode' || name === 'CodeBlock') {
          const end = Math.min(range.to, to);
          let pos = Math.max(range.from, from);
          while (pos <= end) {
            const row = doc.lineAt(pos);
            const first = row.from <= from;
            const last = row.to >= to;
            line(pos, 'cm-code-line' + (first ? ' cm-code-first' : '') + (last ? ' cm-code-last' : ''));
            pos = row.to + 1;
          }
          if (name === 'FencedCode') {
            const info = ref.node.getChild('CodeInfo');
            if (info) mark(info.from, info.to, 'cm-code-info');
            for (const fence of ref.node.getChildren('CodeMark')) {
              delimiter(fence.from, fence.to, editing(from, to));
            }
          }
          return false;
        }
      },
    });
  }
  return Decoration.set(decorations, true);
}

export const livePreview = ViewPlugin.fromClass(class {
  decorations: DecorationSet;

  constructor(view: EditorView) {
    this.decorations = preview(view);
  }

  update(update: ViewUpdate): void {
    if (update.docChanged || update.viewportChanged || update.selectionSet || update.focusChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state)) {
      this.decorations = preview(update.view);
    }
  }
}, {
  decorations: plugin => plugin.decorations,
  eventHandlers: {
    mousedown(event) {
      if (!(event.metaKey || event.ctrlKey) || event.button !== 0) return false;
      const link = (event.target as Element).closest<HTMLElement>('.cm-note-link[data-url]');
      if (!link?.dataset.url) return false;
      event.preventDefault();
      window.open(link.dataset.url, '_blank', 'noopener,noreferrer');
      return true;
    },
  },
});
