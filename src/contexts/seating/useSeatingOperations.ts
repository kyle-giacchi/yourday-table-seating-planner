import { useMemo } from 'react';
import type { AppData } from '@/types/appData';
import type { Table, Guest, RoomAsset } from '@/types/seating';
import { getNextTableNumber } from '@/utils/tableNumberUtils';
import { DEMO_TABLES, DEMO_UNASSIGNED_GUESTS } from '@/services/demoData';
import {
  canonicalPartyName,
  moveGuests as moveGuestsInModel,
  reorderPartyBlock,
  type SeatingModel,
} from '@/utils/seatingModel';
import { samePartyName } from '@/utils/partyUtils';
import type { GuestImportPlan } from '@/services/guestImportService';
import { generateId } from '@/lib/idGenerator';
import { dropRulesTo, removeRule, setRule } from './constraints';
import { toast } from '@/hooks/use-toast';

type NewTable = Omit<Table, 'id' | 'name' | 'tableNumber'>;
type Update = (fn: (data: AppData) => AppData) => void;

const buildNewTable = (input: NewTable, tables: Table[]): Table => {
  const tableNumber = getNextTableNumber(tables);
  return {
    ...input,
    id: generateId('table'),
    name: `Table ${tableNumber}`,
    tableNumber,
    tableSize: input.tableSize || '60" diameter',
    commonUse: input.commonUse || 'General use',
    defaultChairs: input.defaultChairs || input.capacity,
    maxChairs: input.maxChairs || input.capacity + 2,
  };
};

const capacityBlock = (current: Table, patch: Partial<Table>): string | null => {
  const n = current.guests.length;
  const who = `This table has ${n} guest${n === 1 ? '' : 's'}.`;
  if (typeof patch.maxChairs === 'number' && patch.maxChairs < n) {
    return `${who} Unassign some before setting max below ${n}.`;
  }
  if (typeof patch.defaultChairs === 'number' && patch.defaultChairs < n) {
    return `${who} Unassign some before setting default below ${n}.`;
  }
  return null;
};

/**
 * Every operation is one `update(data => ...)` against the project store, so it
 * always reads the latest data: two ops in the same tick compose.
 */
export const useSeatingOperations = (update: Update) =>
  useMemo(() => {
    // Run a pure model transition; unchanged model (same reference) is a no-op.
    const mutate = (fn: (model: SeatingModel) => SeatingModel) =>
      update((d) => {
        const model: SeatingModel = { tables: d.tables, unassignedGuests: d.guests };
        const next = fn(model);
        return next === model ? d : { ...d, tables: next.tables, guests: next.unassignedGuests };
      });
    const mapTable = (id: string, fn: (t: Table) => Table) =>
      mutate((m) => ({ ...m, tables: m.tables.map((t) => (t.id === id ? fn(t) : t)) }));
    const mapGuests =
      (fn: (g: Guest) => Guest | null) =>
      (m: SeatingModel): SeatingModel => ({
        tables: m.tables.map((t) => ({ ...t, guests: t.guests.flatMap((g) => fn(g) ?? []) })),
        unassignedGuests: m.unassignedGuests.flatMap((g) => fn(g) ?? []),
      });

    const moveGuests = (guestIds: string[], toTableId: string | null) =>
      mutate((m) => moveGuestsInModel(m, guestIds, toTableId));

    return {
      addTable: (input: NewTable) =>
        mutate((m) => ({ ...m, tables: [...m.tables, buildNewTable(input, m.tables)] })),
      addTables: (inputs: NewTable[]) =>
        mutate((m) => {
          if (inputs.length === 0) return m;
          const tables = [...m.tables];
          for (const t of inputs) tables.push(buildNewTable(t, tables));
          return { ...m, tables };
        }),
      updateTable: (id: string, updates: Partial<Table> | ((table: Table) => Partial<Table>)) => {
        let blocked = null as string | null; // cast: assigned inside the closure
        mutate((m) => {
          const current = m.tables.find((t) => t.id === id);
          if (!current) return m;
          const patch = typeof updates === 'function' ? updates(current) : updates;
          // Capacity below occupant count breaks SeatDots math.
          blocked = capacityBlock(current, patch);
          if (blocked) return m;
          return { ...m, tables: m.tables.map((t) => (t.id === id ? { ...t, ...patch } : t)) };
        });
        // Updaters stay pure (CODING_STANDARDS.md); update runs fn synchronously.
        if (blocked) {
          toast({ title: "Can't reduce capacity", description: blocked, variant: 'destructive' });
        }
      },
      // Seated guests go back to Unassigned so nobody vanishes from the roster.
      removeTable: (id: string) => {
        let n = 0;
        mutate((m) => {
          const table = m.tables.find((t) => t.id === id);
          if (!table) return m;
          n = table.guests.length;
          return {
            tables: m.tables.filter((t) => t.id !== id),
            unassignedGuests: [...m.unassignedGuests, ...table.guests],
          };
        });
        if (n > 0) {
          toast({
            title: 'Table deleted',
            description: `${n} guest${n === 1 ? ' was' : 's were'} moved to Unassigned.`,
          });
        }
      },
      addGuest: (guest: Omit<Guest, 'id'> | Guest) =>
        mutate((m) => {
          const base: Guest = 'id' in guest ? guest : { ...guest, id: generateId('guest') };
          const party = canonicalPartyName(base.party, m);
          return { ...m, unassignedGuests: [...m.unassignedGuests, { ...base, party }] };
        }),
      // One update for the whole file: one undo step.
      importGuests: ({ newGuests, updates, seats }: GuestImportPlan) =>
        mutate((m) => {
          if (newGuests.length === 0 && updates.length === 0) return m;
          const patches = new Map(updates.map((u) => [u.id, u.patch]));
          const patched = mapGuests((g) => ({ ...g, ...patches.get(g.id) }))(m);
          return seats.reduce((next, s) => moveGuestsInModel(next, [s.guestId], s.tableId), {
            ...patched,
            unassignedGuests: [...patched.unassignedGuests, ...newGuests],
          });
        }),
      removeGuest: (id: string) =>
        mutate((m) => dropRulesTo(mapGuests((g) => (g.id === id ? null : g))(m), id)),
      setGuestRule: (a: string, b: string, type: 'apart' | 'together') =>
        mutate((m) => setRule(m, a, b, type)),
      removeGuestRule: (a: string, b: string) => mutate((m) => removeRule(m, a, b)),
      updateGuest: (id: string, patch: Partial<Guest>) =>
        mutate((m) => {
          // Canonicalize against everyone else, so renaming a sole member keeps its new casing.
          const others = mapGuests((g) => (g.id === id ? null : g))(m);
          const updates =
            patch.party === undefined
              ? patch
              : { ...patch, party: canonicalPartyName(patch.party, others) };
          return mapGuests((g) => (g.id === id ? { ...g, ...updates } : g))(m);
        }),
      moveGuests,
      removeGuestFromTable: (id: string) => moveGuests([id], null),
      removePartyFromTable: (partyName: string, tableId: string) =>
        mutate((m) => {
          const ids = (m.tables.find((t) => t.id === tableId)?.guests ?? [])
            .filter((g) => samePartyName(g.party, partyName))
            .map((g) => g.id);
          return moveGuestsInModel(m, ids, null);
        }),
      reorderGuestInTable: (tableId: string, guestId: string, newIndex: number) =>
        mapTable(tableId, (t) => {
          const from = t.guests.findIndex((g) => g.id === guestId);
          if (from === -1 || from === newIndex) return t;
          const guests = [...t.guests];
          guests.splice(newIndex, 0, ...guests.splice(from, 1));
          return { ...t, guests };
        }),
      reorderPartyInTable: (tableId: string, partyName: string, targetIndex: number) =>
        mapTable(tableId, (t) => ({
          ...t,
          guests: reorderPartyBlock(t.guests, partyName, targetIndex),
        })),
      loadDemoData: () =>
        update((d) => ({
          ...d,
          tables: DEMO_TABLES.map((t) => ({ ...t, guests: t.guests.map((g) => ({ ...g })) })),
          guests: DEMO_UNASSIGNED_GUESTS.map((g) => ({ ...g })),
        })),
      addAsset: (asset: Omit<RoomAsset, 'id'>) =>
        update((d) => ({ ...d, assets: [...d.assets, { ...asset, id: generateId('asset') }] })),
      updateAsset: (id: string, updates: Partial<RoomAsset>) =>
        update((d) => ({
          ...d,
          assets: d.assets.map((a) => (a.id === id ? { ...a, ...updates } : a)),
        })),
      removeAsset: (id: string) =>
        update((d) => ({ ...d, assets: d.assets.filter((a) => a.id !== id) })),
    };
  }, [update]);
