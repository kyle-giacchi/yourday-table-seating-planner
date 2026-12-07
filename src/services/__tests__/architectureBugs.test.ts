import { describe, it, expect, beforeEach, vi } from 'vitest';
import { LocalStorageRepository } from '@/services/DataRepository';
import { createProjectStore } from '@/services/projectStore';
import { processGuestImport } from '@/services/guestImportService';
import { planAssignment, seatingTotals } from '@/utils/seatingModel';
import { buildSummaryViewModel } from '@/utils/summaryViewModel';
import { occupancyState, seatsFree, seatsToDraw } from '@/lib/capacityChecker';
import { eventDataKey } from '@/lib/storageKeys';
import type { Guest, Table } from '@/types/seating';

const guest = (id: string, extra: Partial<Guest> = {}): Guest => ({
  id,
  fullName: id,
  firstName: id,
  lastName: '',
  party: 'P',
  mealSelection: 'Chicken',
  ...extra,
});
const table = (guests: Guest[], extra: Partial<Table> = {}) =>
  ({
    id: 't1',
    name: 'Table 1',
    capacity: 8,
    defaultChairs: 8,
    maxChairs: 10,
    guests,
    ...extra,
  }) as Table;
const row = (firstName: string, extra = {}) => ({
  firstName,
  lastName: 'Lee',
  partyName: 'P',
  mealSelection: 'Chicken',
  ...extra,
});
const failWrites = () =>
  vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
    throw new Error('quota');
  });

describe('event persistence', () => {
  beforeEach(() => localStorage.clear());

  const twoStores = () => {
    const a = createProjectStore(new LocalStorageRepository());
    a.createEvent('X');
    const x = a.getSnapshot().activeEventId;
    const b = createProjectStore(new LocalStorageRepository());
    return { a, b, x };
  };

  it('never writes a deleted event into another one', () => {
    const { a, b, x } = twoStores();
    a.update((d) => ({ ...d, guests: [guest('from-x')] }));
    b.deleteEvent(x);
    a.flush();
    expect(localStorage.getItem(eventDataKey('main')) ?? '').not.toContain('from-x');
    expect(localStorage.getItem(eventDataKey(x))).toBeNull();
    expect(a.getSnapshot().activeEventId).toBe('main');
  });

  it('syncEvents moves off a vanished event', () => {
    const { a, b, x } = twoStores();
    b.deleteEvent(x);
    a.syncEvents();
    expect(a.getSnapshot().activeEventId).toBe('main');
    expect(a.getSnapshot().events).toHaveLength(1);
  });

  it('reports a failed import and a failed create', () => {
    const store = createProjectStore(new LocalStorageRepository());
    const json = store.exportJson();
    const spy = failWrites();
    expect(store.importJson(json).success).toBe(false);
    expect(store.createEvent('Y')).toBe(false);
    expect(store.getSnapshot().events).toHaveLength(1);
    spy.mockRestore();
  });
});

describe('seat rules', () => {
  const nine = Array.from({ length: 9 }, (_, i) => guest(`g${i}`));

  it.each([
    [0, 'empty'],
    [7, 'open'],
    [8, 'atDefault'],
    [9, 'overDefault'],
    [10, 'full'],
    [11, 'overMax'],
  ])('%i guests at an 8/10 table is %s', (count, state) => {
    const guests = Array.from({ length: count }, (_, i) => guest(`n${i}`));
    expect(occupancyState(count, 8, 10)).toBe(state);
    expect(seatsToDraw(table(guests))).toBe(Math.max(8, count));
    expect(seatsFree(table(guests))).toBe(Math.max(0, 10 - count));
  });

  it('imports up to maxChairs, not capacity', () => {
    const r = processGuestImport([row('Ann', { table: 'Table 1' })], [], [], [table(nine)]);
    expect(r.seats).toHaveLength(1);
  });

  it('does not flag a permitted table as over capacity', () => {
    const vm = buildSummaryViewModel([table(nine)], []);
    expect(vm.summary.totalChairs).toBe(9);
    expect(JSON.stringify(vm.alerts)).not.toMatch(/over capacity/i);
  });
});

describe('declined guests', () => {
  const declined = guest('no', { rsvpStatus: 'declined' });

  it('are not seated with their party and not counted', () => {
    const model = { tables: [table([])], unassignedGuests: [guest('yes'), declined] };
    expect(planAssignment(model, { type: 'party', partyName: 'P' }, 't1')?.guestIds).toEqual([
      'yes',
    ]);
    expect(seatingTotals(model.tables, model.unassignedGuests)).toEqual({ assigned: 0, total: 1 });
  });
});

describe('guest import plan', () => {
  it('merges identical rows into one guest', () => {
    const r = processGuestImport([row('Ann'), row('Ann')], [], []);
    expect(r.newGuests).toHaveLength(1);
    expect(r.duplicateCount).toBe(1);
  });

  it('re-importing over a full table leaves nobody out', () => {
    const ann = guest('a', { fullName: 'Ann Lee' });
    const full = table([ann], { maxChairs: 1 });
    const r = processGuestImport([row('Ann', { table: 'Table 1' })], [ann], [], [full]);
    expect(r.overCapacityCount).toBe(0);
    expect(r.updates).toHaveLength(1);
    expect(r.seats).toHaveLength(0);
  });
});
