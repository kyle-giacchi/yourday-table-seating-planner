import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useSummaryData } from '@/hooks/useSummaryData';
import type { Guest, Table } from '@/types/seating';

const g = (id: string, rsvpStatus?: Guest['rsvpStatus'], meal = 'Chicken'): Guest => ({
  id,
  fullName: id,
  mealSelection: meal,
  party: 'P',
  rsvpStatus,
});

describe('useSummaryData RSVP', () => {
  it('excludes declined guests from totals and meals; counts pending', () => {
    const tables = [{ id: 't', guests: [g('a', 'declined'), g('b', 'attending')] }] as Table[];
    const { result } = renderHook(() =>
      useSummaryData([g('c', 'pending', 'Fish'), g('d', 'declined')], tables),
    );
    expect(result.current.totalGuests).toBe(2);
    expect(result.current.assignedGuests).toBe(1);
    expect(result.current.unassignedGuests).toBe(1);
    expect(result.current.mealStats).toEqual({ Chicken: 1, Fish: 1 });
    expect(result.current.pendingRsvps).toBe(1);
    expect(result.current.declinedGuests).toBe(2);
  });
});
