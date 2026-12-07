import { describe, it, expect, vi } from 'vitest';
import { render, renderHook, act, screen, fireEvent } from '@testing-library/react';
import { usePartyReorder } from '@/hooks/usePartyReorder';
import { createMockGuest, createMockTable } from '@/test/helpers';

const reorderPartyInTable = vi.fn();
vi.mock('@/hooks/useSeating', () => ({
  useSeating: () => ({ isDraggingGuest: false, reorderPartyInTable }),
}));

const guests = [
  createMockGuest({ id: 'a1', party: 'A' }),
  createMockGuest({ id: 'a2', party: 'A' }),
  createMockGuest({ id: 'b1', party: 'B' }),
  createMockGuest({ id: 'b2', party: 'B' }),
  createMockGuest({ id: 'c1', party: 'C' }),
];
const table = createMockTable({ id: 't1', guests });

describe('usePartyReorder', () => {
  it('reorders immediately when no party is split', () => {
    const { result } = renderHook(() => usePartyReorder(table));
    act(() => result.current.tryReorderToIndex('C', 2));
    expect(reorderPartyInTable).toHaveBeenCalledWith('t1', 'C', 2);
    expect(result.current.splitModal).toBeFalsy();
  });

  it('asks to confirm before splitting a party, then reorders on confirm', () => {
    reorderPartyInTable.mockClear();
    const { result } = renderHook(() => usePartyReorder(table));
    act(() => result.current.tryReorderToIndex('C', 1)); // lands inside A
    expect(reorderPartyInTable).not.toHaveBeenCalled();
    expect(result.current.splitModal).toBeTruthy();
    render(<>{result.current.splitModal}</>);
    fireEvent.click(screen.getByRole('button', { name: /split|confirm|yes/i }));
    expect(reorderPartyInTable).toHaveBeenCalledWith('t1', 'C', 1);
  });
});
