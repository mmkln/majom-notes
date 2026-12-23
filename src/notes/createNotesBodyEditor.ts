import {
  createInkstoneMarkdownEngine,
} from '@majom/inkstone';

import { createMajomMarkdownEditor } from '../editor/MajomMarkdownEditor.ts';
import type { NotesEditorHandle } from '../editor/types.ts';

const snippetEngine = createInkstoneMarkdownEngine({ normalizeLineEndings: true });

export function createNotesSnippet(value: string): string {
  return snippetEngine.createSnippet(value, {
    maxLength: 135,
    maxItems: 3,
  }).text;
}

export function createNotesBodyEditor(options: {
  value: string;
  onChange: (value: string) => void;
}): NotesEditorHandle {
  return createMajomMarkdownEditor(options);
}
