import type es from './es';

export default {
  canvas: 'Page for writing by hand',
  hint: 'Write a formula here',
  camera: 'Take a photo',
  photo: 'Load a photo',
  'photo.reading': 'Reading the photo…',
  'photo.empty': 'Nothing written can be seen in the photo',
  'photo.failed': 'Could not open the image',
  formula: 'Formula as read: tap a symbol to correct it',
  choices: 'Other readings of this symbol',
  dismiss: 'Leave it as it is',
  undo: 'Undo',
  clear: 'Clear all',
  copy: 'Copy LaTeX',
  copied: 'LaTeX copied',
  'copy.failed': 'Could not copy',
  loading: 'Getting the reader ready…',
  'load.failed': 'Could not load the reader. Open the app again.',
} satisfies Record<keyof typeof es, string>;
