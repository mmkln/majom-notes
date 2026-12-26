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

describe('Markdown table preview', () => {
  const example = [
    '| Метрика | Що вона допомагає зрозуміти |',
    '|---|---|',
    '| Обсяг операцій | Скільки одиниць роботи проходить через процес |',
    '| Lead time | Скільки часу проходить від запиту до результату |',
    '| Час активної роботи | Скільки людського часу фактично витрачається |',
    '| Собівартість операції | Скільки коштує один завершений результат |',
    '| Пропускна здатність | Скільки результатів команда може створити за певний час |',
    '| Частка виконання з першого разу | Як часто процес завершується без виправлень |',
    '| Частка винятків | Як часто стандартний сценарій перестає працювати |',
    '| Якість результату | Чи отримує клієнт те, що йому потрібно |',
  ].join('\n');

  it('renders the two-column Questions example without touching source or draft', () => {
    const value = '### Крок 3. Порахувати економіку процесу\n\n' + example + '\n\nПісля таблиці.';
    const { editor, view, onChange } = mount(value);
    const table = view.contentDOM.querySelector('table')!;
    expect(table.querySelectorAll('th')).toHaveLength(2);
    expect(table.querySelectorAll('tbody tr')).toHaveLength(8);
    expect(table.querySelector('td')?.textContent).toBe('Обсяг операцій');
    expect(table.rows[8].cells[1].textContent).toBe('Чи отримує клієнт те, що йому потрібно');
    expect(view.contentDOM.textContent).toContain('Після таблиці.');
    expect(editor.getValue()).toBe(value);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('opens the selected cell after an earlier edit and restores the updated table on exit', () => {
    const { editor, view, onChange } = mount(example);
    const prefix = 'Перед таблицею\n\n';
    view.dispatch({ changes: { from: 0, insert: prefix } });
    const text = prefix + example;
    const pos = text.indexOf('Скільки часу');
    const cell = view.contentDOM.querySelector('table')!.rows[2].cells[1];
    cell.click();
    expect(view.state.selection.main.head).toBe(pos);
    expect(view.contentDOM.querySelector('table')).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
    view.dispatch({ changes: { from: pos, insert: 'Тест ' }, userEvent: 'input.type' });
    view.dispatch({ selection: { anchor: 0 } });
    expect(view.contentDOM.querySelector('table')!.rows[2].cells[1].textContent).toMatch(/^Тест Скільки/);
    undo(view);
    expect(editor.getValue()).toBe(text);
    redo(view);
    expect(editor.getValue()).toBe(text.replace('Скільки часу', 'Тест Скільки часу'));
  });

  it('supports empty cells, escaped pipes, inline formatting, links, literal HTML and alignment', () => {
    const src = 'A | B | C\n:---|:---:|---:\n| **Жирний** || a \\| b |\n| <img src=x> | _text_ | [URL](https://example.org) |\n| [bad](javascript:bad) | ' + String.fromCharCode(96) + 'x' + String.fromCharCode(96) + ' | z |';
    const { view } = mount(src);
    const table = view.contentDOM.querySelector('table')!;
    expect(table.rows[1].cells[0].querySelector('strong')?.textContent).toBe('Жирний');
    expect(table.rows[1].cells[1].textContent).toBe('');
    expect(table.rows[1].cells[2].textContent).toBe('a | b');
    expect(table.rows[1].cells[1].style.textAlign).toBe('center');
    expect(table.rows[1].cells[2].style.textAlign).toBe('right');
    expect(table.querySelector('img')).toBeNull();
    expect(table.querySelector('em')?.textContent).toBe('text');
    expect(table.querySelector('code')?.textContent).toBe('x');
    expect(table.querySelectorAll('[data-url]')).toHaveLength(1);
    expect(table.querySelector('[data-url]')?.getAttribute('data-url')).toBe('https://example.org');
  });

  it('keeps fenced examples and ordinary pipes as text', () => {
    const { view } = mount('a | b\n\n~~~md\n' + example + '\n~~~\n\n| x | y |\n|---|');
    expect(view.contentDOM.querySelector('table')).toBeNull();
    expect(view.contentDOM.textContent).toContain('|---|---|');
  });

  it('shows only the active table as source and restores it on blur', () => {
    vi.useFakeTimers();
    try {
      const { view } = mount(example + '\n\nДалі\n\n' + example);
      expect(view.contentDOM.querySelectorAll('table')).toHaveLength(2);
      view.contentDOM.querySelector('td')!.click();
      expect(view.contentDOM.querySelectorAll('table')).toHaveLength(1);
      expect(view.hasFocus).toBe(true);
      view.contentDOM.blur();
      // Flush CodeMirror's deferred focus transaction before layout runs.
      vi.advanceTimersByTime(12);
      expect(view.contentDOM.querySelectorAll('table')).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
