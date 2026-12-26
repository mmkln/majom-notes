import { syntaxTree } from '@codemirror/language';
import { type EditorState, type Range, StateEffect, StateField, type Text } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, WidgetType } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';

const inlineTags: Record<string, string> = {
  StrongEmphasis: 'strong',
  Emphasis: 'em',
  Strikethrough: 'del',
  InlineCode: 'code',
};

// Only build known elements. Literal HTML in a note must stay text.
function appendInline(parent: HTMLElement, node: SyntaxNode, doc: Text, from = node.from, to = node.to): void {
  let pos = from;
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.from < from || child.to > to) continue;
    parent.append(doc.sliceString(pos, child.from));
    const tag = inlineTags[child.name];
    const start = child.firstChild?.to;
    const end = child.lastChild?.from;
    if (tag && start !== undefined && end !== undefined && start <= end) {
      const element = document.createElement(tag);
      if (tag === 'code') {
        element.className = 'cm-inline-code';
        element.textContent = doc.sliceString(start, end).replaceAll('\\|', '|');
      } else {
        appendInline(element, child, doc, start, end);
      }
      parent.append(element);
    } else if (child.name === 'Link' && child.getChild('URL') && child.getChildren('LinkMark').length >= 4) {
      const marks = child.getChildren('LinkMark');
      const url = child.getChild('URL')!;
      const href = doc.sliceString(url.from, url.to);
      const link = document.createElement('span');
      link.className = 'cm-note-link';
      if (/^https?:\/\//i.test(href)) link.dataset.url = href;
      appendInline(link, child, doc, marks[0].to, marks[1].from);
      parent.append(link);
    } else {
      const start = child.name === 'Escape' ? child.from + 1 : child.from;
      parent.append(doc.sliceString(start, child.to));
    }
    pos = child.to;
  }
  parent.append(doc.sliceString(pos, to));
}

// Lezer omits empty TableCell nodes. Delimiter positions preserve their columns
// and distinguish real boundaries from escaped pipes inside a cell.
function appendRow(row: SyntaxNode, target: HTMLTableRowElement, doc: Text, base: number, align: string[]): void {
  const header = row.name === 'TableHeader';
  let column = 0;
  let start = row.from;
  let content: SyntaxNode | null = null;
  function addCell(): void {
    const cell = document.createElement(header ? 'th' : 'td');
    if (header) cell.scope = 'col';
    if (align[column]) cell.style.textAlign = align[column];
    cell.dataset.offset = String((content?.from ?? start) - base);
    if (content) appendInline(cell, content, doc);
    target.append(cell);
    column++;
    content = null;
  }
  for (let child = row.firstChild; child; child = child.nextSibling) {
    if (child.name === 'TableCell') content = child;
    if (child.name !== 'TableDelimiter') continue;
    if (child.from !== row.from) addCell();
    start = child.to;
  }
  if (content) addCell();
  while (column < align.length) {
    start = row.to;
    addCell();
  }
}

class TableWidget extends WidgetType {
  constructor(readonly node: SyntaxNode, readonly source: Text) { super(); }

  eq(other: TableWidget): boolean {
    return this.source.eq(other.source);
  }

  toDOM(view: EditorView): HTMLElement {
    const { doc } = view.state;
    const base = doc.lineAt(this.node.from).from;
    const divider = this.node.getChild('TableDelimiter')!;
    const align = (doc.sliceString(divider.from, divider.to).match(/:?-+:?/g) ?? []).map(token =>
      token.endsWith(':') ? token.startsWith(':') ? 'center' : 'right' : 'start');
    const box = document.createElement('div');
    box.className = 'cm-table-preview';
    const table = document.createElement('table');
    box.append(table);
    const head = table.createTHead();
    const body = table.createTBody();
    appendRow(this.node.getChild('TableHeader')!, head.insertRow(), doc, base, align);
    for (const row of this.node.getChildren('TableRow')) {
      appendRow(row, body.insertRow(), doc, base, align);
    }
    box.addEventListener('mousedown', event => {
      if (event.button === 0) event.preventDefault();
    });
    box.addEventListener('click', event => {
      const target = event.target as Element;
      const link = target.closest<HTMLElement>('.cm-note-link[data-url]');
      if ((event.ctrlKey || event.metaKey) && link?.dataset.url) {
        window.open(link.dataset.url, '_blank', 'noopener,noreferrer');
        return;
      }
      const cell = target.closest<HTMLElement>('[data-offset]');
      if (!cell) return;
      const anchor = view.posAtDOM(box) + Number(cell.dataset.offset);
      view.focus();
      view.dispatch({ selection: { anchor }, effects: focus.of(true), scrollIntoView: true });
    });
    return box;
  }
}

const focus = StateEffect.define<boolean>();
type Preview = { focused: boolean; tables: Range<Decoration>[]; decorations: DecorationSet };

function tablesIn(state: EditorState): Range<Decoration>[] {
  return syntaxTree(state).topNode.getChildren('Table').map(node => {
    const from = state.doc.lineAt(node.from).from;
    const widget = new TableWidget(node, state.doc.slice(from, node.to));
    return Decoration.replace({ block: true, widget }).range(from, node.to);
  });
}

function preview(state: EditorState, focused: boolean, tables: Range<Decoration>[]): Preview {
  const visible = focused ? tables.filter(table => !state.selection.ranges.some(
    range => range.from <= table.to && range.to >= table.from,
  )) : tables;
  return { focused, tables, decorations: Decoration.set(visible) };
}

// Multiline replacements must be provided directly, before viewport layout.
const tableField = StateField.define<Preview>({
  create: state => preview(state, false, tablesIn(state)),
  update(previous, tr) {
    let focused = previous.focused;
    for (const effect of tr.effects) if (effect.is(focus)) focused = effect.value;
    const parsed = tr.docChanged || syntaxTree(tr.startState) !== syntaxTree(tr.state);
    if (!parsed && !tr.selection && focused === previous.focused) return previous;
    return preview(tr.state, focused, parsed ? tablesIn(tr.state) : previous.tables);
  },
  provide: field => EditorView.decorations.from(field, state => state.decorations),
});

export const tablePreview = [
  tableField,
  EditorView.focusChangeEffect.of((_, focused) => focus.of(focused)),
];
