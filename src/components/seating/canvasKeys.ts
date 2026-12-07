import type React from 'react';

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export const NUDGE_PX = 2;
export const NUDGE_PX_SHIFT = 20;
/** Offset applied to a duplicated table/asset so the copy is visible. */
export const DUPLICATE_OFFSET = 24;

export type CanvasKeyAction =
  { type: 'delete' } | { type: 'duplicate' } | { type: 'nudge'; dx: number; dy: number };

/**
 * Maps a keydown on a focused canvas item to an edit action. Returns null when the
 * event came from a descendant (pill inputs/buttons) so typing is never hijacked.
 */
export const getCanvasKeyAction = (e: React.KeyboardEvent): CanvasKeyAction | null => {
  if (e.target !== e.currentTarget) return null;
  if (e.key === 'Delete' || e.key === 'Backspace') return { type: 'delete' };
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') return { type: 'duplicate' };
  const dir = ARROWS[e.key];
  if (!dir) return null;
  const step = e.shiftKey ? NUDGE_PX_SHIFT : NUDGE_PX;
  return { type: 'nudge', dx: dir[0] * step, dy: dir[1] * step };
};

export const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), Math.max(max, 0));
