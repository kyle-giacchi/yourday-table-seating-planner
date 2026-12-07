import { describe, it, expect } from 'vitest';
import type React from 'react';
import { getCanvasKeyAction, clamp, NUDGE_PX, NUDGE_PX_SHIFT } from '../canvasKeys';

const ev = (key: string, extra: Partial<React.KeyboardEvent> = {}) => {
  const el = {};
  return { key, target: el, currentTarget: el, ...extra } as unknown as React.KeyboardEvent;
};

describe('getCanvasKeyAction', () => {
  it('maps delete, duplicate and nudges', () => {
    expect(getCanvasKeyAction(ev('Delete'))).toEqual({ type: 'delete' });
    expect(getCanvasKeyAction(ev('Backspace'))).toEqual({ type: 'delete' });
    expect(getCanvasKeyAction(ev('d', { ctrlKey: true }))).toEqual({ type: 'duplicate' });
    expect(getCanvasKeyAction(ev('d'))).toBeNull();
    expect(getCanvasKeyAction(ev('ArrowLeft'))).toEqual({ type: 'nudge', dx: -NUDGE_PX, dy: 0 });
    expect(getCanvasKeyAction(ev('ArrowDown', { shiftKey: true }))).toEqual({
      type: 'nudge',
      dx: 0,
      dy: NUDGE_PX_SHIFT,
    });
  });

  it('ignores events from descendants', () => {
    expect(
      getCanvasKeyAction({
        key: 'Delete',
        target: {},
        currentTarget: {},
      } as unknown as React.KeyboardEvent),
    ).toBeNull();
  });

  it('clamps to bounds', () => {
    expect(clamp(-5, 100)).toBe(0);
    expect(clamp(150, 100)).toBe(100);
  });
});
