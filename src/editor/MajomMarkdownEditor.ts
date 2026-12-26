import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { bracketMatching } from '@codemirror/language';
import { Annotation, EditorState, Transaction } from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';

import {
  executeMarkdownCommand,
  listKeyCommands,
  runOptionalMarkdownCommand,
} from './markdownCommands.ts';
import { livePreview } from './livePreview.ts';
import { tablePreview } from './tablePreview.ts';
import type { MarkdownCommand, NotesEditorHandle } from './types.ts';

const externalUpdate = Annotation.define<boolean>();

export function createMajomMarkdownEditor(options: {
  value: string;
  onChange(value: string): void;
}): NotesEditorHandle {
  const element = document.createElement('div');
  element.className = 'notes-body-editor-host';
  let view: EditorView | null = null;

  const commands = keymap.of([
    {
      key: 'Enter',
      run: (editor) => runOptionalMarkdownCommand(editor, listKeyCommands.enter),
    },
    {
      key: 'Backspace',
      run: (editor) => runOptionalMarkdownCommand(editor, listKeyCommands.backspace),
    },
    {
      key: 'Tab',
      run: (editor) => runOptionalMarkdownCommand(editor, listKeyCommands.indent),
    },
    {
      key: 'Shift-Tab',
      run: (editor) => runOptionalMarkdownCommand(editor, listKeyCommands.outdent),
    },
    {
      key: 'Mod-b',
      run: (editor) => {
        executeMarkdownCommand(editor, { type: 'bold' });
        return true;
      },
    },
    {
      key: 'Mod-i',
      run: (editor) => {
        executeMarkdownCommand(editor, { type: 'italic' });
        return true;
      },
    },
    {
      key: 'Mod-k',
      run: (editor) => {
        executeMarkdownCommand(editor, { type: 'link' });
        return true;
      },
    },
  ]);

  return {
    element,

    mount(host) {
      host.replaceChildren(element);
      view = new EditorView({
        parent: element,
        state: EditorState.create({
          doc: options.value,
          extensions: [
            history(),
            closeBrackets(),
            markdown({ base: markdownLanguage }),
            bracketMatching(),
            tablePreview,
            livePreview,
            EditorView.contentAttributes.of({ 'aria-label': 'Текст нотатки' }),
            EditorView.lineWrapping,
            placeholder('Занотуйте деталі, контекст або наступну думку…'),
            commands,
            keymap.of([
              ...closeBracketsKeymap,
              ...historyKeymap,
              ...defaultKeymap,
              indentWithTab,
            ]),
            EditorView.updateListener.of((update) => {
              const isExternal = update.transactions.some((transaction) =>
                transaction.annotation(externalUpdate),
              );
              if (update.docChanged && !isExternal) {
                options.onChange(update.state.doc.toString());
              }
            }),
          ],
        }),
      });
    },

    destroy() {
      view?.destroy();
      view = null;
    },

    focus() {
      view?.focus();
    },

    getValue() {
      return view?.state.doc.toString() ?? '';
    },

    setValue(value) {
      if (!view || view.state.doc.toString() === value) return;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
        annotations: [externalUpdate.of(true), Transaction.addToHistory.of(false)],
      });
    },

    executeCommand(command: MarkdownCommand) {
      if (!view) return;
      executeMarkdownCommand(view, command);
      view.focus();
    },
  };
}
