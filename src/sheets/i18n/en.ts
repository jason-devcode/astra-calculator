import type es from './es';

export default {
  untitled: 'Untitled sheet',
  title: 'Sheet name',
  all: 'See all sheets',
  sheets: 'Sheets',
  create: 'New sheet',
  close: 'Close',
  removeSheet: 'Delete sheet',
  write: 'Write a note',
  note: 'Note',
  'note.add': 'Add a note…',
  remove: 'Delete from sheet',
  empty: 'Save calculations from the history with the button next to each one, then add notes to them.',
  'count.none': 'Empty',
  removed: 'Deleted',
  undo: 'Undo',
  full: 'This sheet is full. Create another one to continue.',
  unsaved: 'Unable to save: no space left.',
  added: 'Saved to “{title}”',
  annotate: 'Add note',
  open: 'Open',
} satisfies Record<keyof typeof es, string>;
