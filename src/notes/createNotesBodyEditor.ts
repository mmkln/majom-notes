import { createMajomMarkdownEditor } from '../editor/MajomMarkdownEditor.ts';
import type { NotesEditorHandle } from '../editor/types.ts';

export function createNotesBodyEditor(options: {
  value: string;
  onChange: (value: string) => void;
}): NotesEditorHandle {
  return createMajomMarkdownEditor(options);
}
