import { indentWithTab } from '@codemirror/commands';
import { python } from '@codemirror/lang-python';
import { indentUnit } from '@codemirror/language';
import type { Extension } from '@codemirror/state';
import { keymap } from '@codemirror/view';

/**
 * Python for the editor (coding questions, Phase 52.5): highlighting, indentation by four spaces
 * and Tab to indent, which Python needs (Esc still leaves the editor). Loaded on its own, only when
 * a coding question opens, so the game's first download does not carry it.
 */
export const pythonEditing: Extension = [
  python(),
  indentUnit.of('    '),
  keymap.of([indentWithTab]),
];
