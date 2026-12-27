import { describe, expect, it } from 'vitest';
import { cursorFor } from '../cursor';

const plain = { tool: 'pen', reach: 14 };

describe('el cursor dice qué va a hacer el ratón', () => {
  it.each([['pen', 'crosshair'], ['line', 'crosshair'], ['plane', 'crosshair'], ['select', 'default'], ['hand', 'grab'], ['text', 'text']])('con %s es %s', (tool, cursor) => {
    expect(cursorFor({ ...plain, tool })).toBe(cursor);
  });
  it('la goma es un círculo de lo que alcanza, con el centro en la punta', () => {
    const [, picture, center] = /^url\("data:image\/svg\+xml,(.+)"\) (.+), crosshair$/.exec(cursorFor({ ...plain, tool: 'eraser' }))!;
    expect(decodeURIComponent(picture!)).toContain('r="14"');
    expect(center).toBe('16 16');
  });
  it('sobre lo seleccionado se mueve, y cada esquina tira en su diagonal', () => {
    const over = (over: Parameters<typeof cursorFor>[0]['over']) => cursorFor({ ...plain, tool: 'select', over });
    expect([over('picked'), over('thing'), over({ point: 1 })]).toEqual(['move', 'pointer', 'move']);
    expect([0, 1, 2, 3].map((corner) => over({ corner }))).toEqual(['nwse-resize', 'nesw-resize', 'nwse-resize', 'nesw-resize']);
  });
  it('al mover el papel es una mano, se use lo que se use', () => {
    expect(cursorFor({ ...plain, grip: 'ready' })).toBe('grab');
    expect(cursorFor({ ...plain, tool: 'select', over: 'picked', grip: 'moving' })).toBe('grabbing');
  });
});
