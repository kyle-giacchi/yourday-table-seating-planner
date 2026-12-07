import { describe, it, expect } from 'vitest';
import { createMockGuest, createMockTable } from '@/test/helpers';
import { findConstraintViolations, setRule, removeRule, dropRulesTo } from '../constraints';

const g = (id: string, extra = {}) => createMockGuest({ id, fullName: id, ...extra });

describe('findConstraintViolations', () => {
  it('flags apart guests at the same table only', () => {
    const t1 = createMockTable({
      id: 't1',
      guests: [g('a', { rules: [{ type: 'apart', guestId: 'b' }] }), g('b')],
    });
    const t2 = createMockTable({ id: 't2', guests: [g('c')] });
    const v = findConstraintViolations([], [t1, t2]);
    expect(v.get('t1')).toHaveLength(1);
    expect(v.has('t2')).toBe(false);
  });

  it('flags together guests at different tables on both, ignores unassigned', () => {
    const t1 = createMockTable({
      id: 't1',
      guests: [
        g('a', {
          rules: [
            { type: 'together', guestId: 'b' },
            { type: 'together', guestId: 'u' },
          ],
        }),
      ],
    });
    const t2 = createMockTable({ id: 't2', guests: [g('b')] });
    const v = findConstraintViolations([g('u')], [t1, t2]);
    expect(v.get('t1')).toHaveLength(1);
    expect(v.get('t2')).toHaveLength(1);
  });
});

describe('rule ops', () => {
  const model = { tables: [], unassignedGuests: [g('a'), g('b')] };
  it('sets, replaces, removes and drops', () => {
    const m1 = setRule(model, 'a', 'b', 'apart');
    expect(m1.unassignedGuests[0].rules).toEqual([{ type: 'apart', guestId: 'b' }]);
    const m2 = setRule(m1, 'b', 'a', 'together');
    expect(m2.unassignedGuests[0].rules).toEqual([]);
    expect(m2.unassignedGuests[1].rules).toEqual([{ type: 'together', guestId: 'a' }]);
    expect(removeRule(m2, 'a', 'b').unassignedGuests[1].rules).toEqual([]);
    expect(dropRulesTo(m1, 'b').unassignedGuests[0].rules).toEqual([]);
    expect(setRule(model, 'a', 'a', 'apart')).toBe(model);
  });
});
