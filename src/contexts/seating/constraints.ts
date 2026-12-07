import type { Guest, GuestRule, Table } from '@/types/seating';
import type { SeatingModel } from '@/utils/seatingModel';

export interface ConstraintViolation {
  type: GuestRule['type'];
  guestIds: [string, string];
  message: string;
}

/**
 * Per-table violations. Rules are stored on one guest and read symmetrically.
 * apart: both at the same table. together: both seated, at different tables;
 * an unassigned guest does NOT count (they just haven't been placed yet).
 * A "together" violation is reported on both tables involved.
 */
export const findConstraintViolations = (
  unassigned: Guest[],
  tables: Table[],
): Map<string, ConstraintViolation[]> => {
  const seat = new Map<string, { tableId: string; guest: Guest }>();
  for (const t of tables) for (const g of t.guests) seat.set(g.id, { tableId: t.id, guest: g });
  const all = [...unassigned, ...tables.flatMap((t) => t.guests)];
  const out = new Map<string, ConstraintViolation[]>();
  const add = (tableId: string, v: ConstraintViolation) =>
    out.set(tableId, [...(out.get(tableId) ?? []), v]);

  for (const g of all) {
    const a = seat.get(g.id);
    if (!a) continue;
    for (const r of g.rules ?? []) {
      const b = seat.get(r.guestId);
      if (!b) continue;
      const same = a.tableId === b.tableId;
      if (r.type === 'apart' && same) {
        add(a.tableId, {
          type: 'apart',
          guestIds: [g.id, r.guestId],
          message: `${g.fullName} and ${b.guest.fullName} should be kept apart`,
        });
      } else if (r.type === 'together' && !same) {
        const v: ConstraintViolation = {
          type: 'together',
          guestIds: [g.id, r.guestId],
          message: `${g.fullName} and ${b.guest.fullName} should sit together`,
        };
        add(a.tableId, v);
        add(b.tableId, v);
      }
    }
  }
  return out;
};

const stripRulesTo = (g: Guest, otherId: string): Guest =>
  g.rules?.some((r) => r.guestId === otherId)
    ? { ...g, rules: g.rules.filter((r) => r.guestId !== otherId) }
    : g;

const mapAll = (m: SeatingModel, fn: (g: Guest) => Guest): SeatingModel => ({
  tables: m.tables.map((t) => ({ ...t, guests: t.guests.map(fn) })),
  unassignedGuests: m.unassignedGuests.map(fn),
});

/** Remove any rule between the two guests, in either direction. */
export const removeRule = (m: SeatingModel, a: string, b: string): SeatingModel =>
  mapAll(m, (g) => (g.id === a ? stripRulesTo(g, b) : g.id === b ? stripRulesTo(g, a) : g));

/** Set the rule between two guests (replacing any existing one). Self-rules are ignored. */
export const setRule = (
  m: SeatingModel,
  a: string,
  b: string,
  type: GuestRule['type'],
): SeatingModel => {
  if (a === b) return m;
  const cleaned = removeRule(m, a, b);
  return mapAll(cleaned, (g) =>
    g.id === a ? { ...g, rules: [...(g.rules ?? []), { type, guestId: b }] } : g,
  );
};

/** Drop every rule that points at a deleted guest. */
export const dropRulesTo = (m: SeatingModel, id: string): SeatingModel =>
  mapAll(m, (g) => stripRulesTo(g, id));
