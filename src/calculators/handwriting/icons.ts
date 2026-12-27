/** Los dibujos de las figuras y del lápiz, en un cuadro de 24: los llevan sus botones y también el cursor. */
export const PENCIL = 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3';
export const DRAWINGS = {
  text: 'M5 6V4h14v2M12 4v16M9 20h6',
  arrow: 'M5 19 19 5M10 5h9v9',
  line: 'M5 19 19 5',
  box: 'M4 6h16v12H4z',
  ellipse: 'M3 12a9 7 0 1 0 18 0 9 7 0 1 0-18 0',
  diamond: 'M12 3l9 9-9 9-9-9z',
  bubble: 'M4 4h16v12h-9l-5 4v-4H4z',
  triangle: 'M12 4 21 19H3z',
  angle: 'M19 5 4 19h16M10 13.5a8 8 0 0 1 2 5.5',
  plane: 'M12 21V3M9 6l3-3 3 3M3 12h18M18 9l3 3-3 3M7 11v2M16 11v2M11 7.5h2M11 16.5h2',
  vector: 'M5 20 19 8M13.5 8H19v5.5M5 6h7M10 4l2 2-2 2',
} as const;
