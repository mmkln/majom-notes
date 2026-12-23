// @vitest-environment jsdom
import { redo, undo } from '@codemirror/commands';
import { forceParsing } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMajomMarkdownEditor } from './MajomMarkdownEditor.ts';

function mount(value: string) {
  const onChange = vi.fn();
  const editor = createMajomMarkdownEditor({ value, onChange });
  editor.mount(document.body);
  const view = EditorView.findFromDOM(document.querySelector<HTMLElement>('.cm-content')!)!;
  // CodeMirror may defer part of the initial parse to an idle callback.
  expect(forceParsing(view, view.state.doc.length, 1000)).toBe(true);
  return { view, editor, onChange };
}

afterEach(() => {
  const content = document.querySelector<HTMLElement>('.cm-content');
  if (content) EditorView.findFromDOM(content)?.destroy();
  document.body.replaceChildren();
});

describe('Markdown live preview', () => {
  it('decorates Markdown without changing its source or interpreting HTML', () => {
    const value = '## Тема\n> **Цитата** і _курсив_\n\n[Текст](https://example.org)\n\n<img src=x>';
    const { editor, onChange, view } = mount(value);
    const dom = view.contentDOM;
    expect(dom.querySelector('.cm-heading-2')?.textContent).toBe('Тема');
    expect(dom.querySelector('.cm-quote')?.textContent).toBe('Цитата і курсив');
    expect(dom.querySelector('.cm-emphasis')?.textContent).toBe('курсив');
    expect(dom.querySelector('.cm-note-link')?.getAttribute('data-url')).toBe('https://example.org');
    expect(dom.querySelector('img[src]')).toBeNull();
    expect(dom.textContent).toContain('<img src=x>');
    expect(editor.getValue()).toBe(value);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('reveals just the edited token and leaves literal Markdown in code intact', () => {
    const value = '**текст** і _слово_\n\n~~~md\n- [ ] **raw**\n~~~';
    const { view } = mount(value);
    view.focus();
    view.dispatch({ selection: { anchor: 4 } });
    expect(view.contentDOM.textContent).toContain('**текст** і слово');
    expect(view.contentDOM.textContent).toContain('- [ ] **raw**');
    expect(view.contentDOM.querySelector('input')).toBeNull();
    view.dispatch({ selection: { anchor: 15 } });
    expect(view.contentDOM.textContent).toContain('текст і _слово_');
  });

  it('toggles a nested task at its updated offset, then undoes and redoes the edit', () => {
    const { editor, view, onChange } = mount('- [x] One\n  - [ ] Two');
    view.dispatch({ changes: { from: 0, insert: 'Текст\n\n' } });
    const boxes = view.contentDOM.querySelectorAll<HTMLInputElement>('.cm-task-box');
    expect(boxes).toHaveLength(2);
    boxes[1].click();
    expect(editor.getValue()).toBe('Текст\n\n- [x] One\n  - [x] Two');
    expect(onChange).toHaveBeenCalledTimes(2);
    undo(view);
    expect(editor.getValue()).toBe('Текст\n\n- [x] One\n  - [ ] Two');
    redo(view);
    expect(editor.getValue()).toContain('  - [x] Two');
  });

  it('keeps replacement data out of history and does not echo it into a draft', () => {
    const { editor, view, onChange } = mount('old');
    editor.setValue('new');
    expect(undo(view)).toBe(false);
    expect(editor.getValue()).toBe('new');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('never gives non-web links a navigation target', () => {
    const { view } = mount('[Текст](javascript:alert(1))');
    expect(view.contentDOM.querySelector('[data-url]')).toBeNull();
  });
});
