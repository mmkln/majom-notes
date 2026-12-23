import {
  handleBackspaceInList,
  handleEnterInList,
  indentListLine,
  outdentListLine,
  toggleLinePrefix,
  wrapSelectionAsLink,
  wrapSelectionInCodeFence,
  wrapSelectionWithToken,
} from '@majom/inkstone';
import type { EditorView } from '@codemirror/view';

import type { MarkdownCommand } from './types.ts';

type CommandResult = {
  value: string;
  selection: { start: number; end: number };
};

type OptionalCommand = (
  value: string,
  start: number,
  end: number,
) => CommandResult | null;

function applyResult(view: EditorView, result: CommandResult): void {
  const current = view.state.doc.toString();
  const next = result.value;
  let from = 0;

  while (from < current.length && current[from] === next[from]) from += 1;

  let currentTo = current.length;
  let nextTo = next.length;
  while (
    currentTo > from &&
    nextTo > from &&
    current[currentTo - 1] === next[nextTo - 1]
  ) {
    currentTo -= 1;
    nextTo -= 1;
  }

  view.dispatch({
    changes: { from, to: currentTo, insert: next.slice(from, nextTo) },
    selection: { anchor: result.selection.start, head: result.selection.end },
    scrollIntoView: true,
    userEvent: 'input',
  });
}

export function runOptionalMarkdownCommand(
  view: EditorView,
  command: OptionalCommand,
): boolean {
  const { from, to } = view.state.selection.main;
  const result = command(view.state.doc.toString(), from, to);
  if (!result) return false;
  applyResult(view, result);
  return true;
}

export function executeMarkdownCommand(
  view: EditorView,
  command: MarkdownCommand,
): void {
  const { from, to } = view.state.selection.main;
  const value = view.state.doc.toString();

  switch (command.type) {
    case 'bold':
      applyResult(view, wrapSelectionWithToken(value, from, to, '**'));
      return;
    case 'italic':
      applyResult(view, wrapSelectionWithToken(value, from, to, '_'));
      return;
    case 'inline-code':
      applyResult(view, wrapSelectionWithToken(value, from, to, '`'));
      return;
    case 'heading':
      applyResult(view, toggleLinePrefix(value, from, to, `${'#'.repeat(command.level)} `));
      return;
    case 'bullet-list':
      applyResult(view, toggleLinePrefix(value, from, to, '- '));
      return;
    case 'ordered-list':
      applyResult(view, toggleLinePrefix(value, from, to, '1. '));
      return;
    case 'task-list':
      applyResult(view, toggleLinePrefix(value, from, to, '- [ ] '));
      return;
    case 'blockquote':
      applyResult(view, toggleLinePrefix(value, from, to, '> '));
      return;
    case 'code-block':
      applyResult(view, wrapSelectionInCodeFence(value, from, to, command.language));
      return;
    case 'link':
      applyResult(view, wrapSelectionAsLink(value, from, to, command.href));
      return;
  }
}

export const listKeyCommands = {
  backspace: handleBackspaceInList,
  enter: handleEnterInList,
  indent: indentListLine,
  outdent: outdentListLine,
};
