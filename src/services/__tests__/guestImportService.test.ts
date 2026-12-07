import { describe, it, expect } from 'vitest';
import { processGuestImport } from '@/services/guestImportService';
import type { ParsedGuestData } from '@/lib/fileUtils';
import type { Guest, Table } from '@/types/seating';

const makeParsed = (overrides: Partial<ParsedGuestData> = {}): ParsedGuestData => ({
  firstName: 'John',
  lastName: 'Smith',
  partyName: 'Smith Family',
  mealSelection: 'Chicken',
  ...overrides,
});

const makeGuest = (overrides: Partial<Guest> = {}): Guest => ({
  id: 'g1',
  fullName: 'John Smith',
  firstName: 'John',
  lastName: 'Smith',
  mealSelection: 'Chicken',
  party: 'Smith Family',
  ...overrides,
});

describe('processGuestImport', () => {
  it('parses basic guest data', () => {
    const result = processGuestImport([makeParsed()], [], ['Chicken']);

    expect(result.newGuests).toHaveLength(1);
    expect(result.newGuests[0].fullName).toBe('John Smith');
    expect(result.newGuests[0].party).toBe('Smith Family');
    expect(result.newGuests[0].mealSelection).toBe('Chicken');
    expect(result.errors).toHaveLength(0);
  });

  it('skips empty-name rows with error', () => {
    const result = processGuestImport([makeParsed({ firstName: '', lastName: '' })], [], []);

    expect(result.newGuests).toHaveLength(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('empty name');
  });

  it('detects duplicates (case-insensitive)', () => {
    const existing = [makeGuest()];
    const result = processGuestImport(
      [makeParsed({ firstName: 'JOHN', lastName: 'SMITH' })],
      existing,
      ['Chicken'],
    );

    expect(result.duplicateCount).toBe(1);
    // A match updates the existing guest instead of adding one
    expect(result.newGuests).toHaveLength(0);
    expect(result.updates.map((u) => u.id)).toEqual(['g1']);
  });

  it('detects new meal types', () => {
    const result = processGuestImport(
      [makeParsed({ mealSelection: 'Vegan' })],
      [],
      ['Chicken', 'Beef'],
    );

    expect(result.newMealTypes).toContain('Vegan');
  });

  it('does NOT count "No Meal Selected" as new', () => {
    const result = processGuestImport(
      [makeParsed({ mealSelection: 'No Meal Selected' })],
      [],
      ['Chicken'],
    );

    expect(result.newMealTypes).toHaveLength(0);
  });

  it('defaults empty meal to "No Meal Selected"', () => {
    const result = processGuestImport([makeParsed({ mealSelection: '' })], [], []);

    expect(result.newGuests[0].mealSelection).toBe('No Meal Selected');
  });

  it('strips CSV formula prefixes (=+\\-@\\t\\r)', () => {
    const result = processGuestImport(
      [
        makeParsed({
          firstName: '=CMD("bad")',
          lastName: '+Smith',
          partyName: '-Party',
          mealSelection: '@Vegan',
        }),
      ],
      [],
      [],
    );

    const guest = result.newGuests[0];
    expect(guest.firstName).not.toMatch(/^[=+\-@\t\r]/);
    expect(guest.lastName).not.toMatch(/^[=+\-@\t\r]/);
    expect(guest.party).not.toMatch(/^[=+\-@\t\r]/);
    expect(guest.mealSelection).not.toMatch(/^[=+\-@\t\r]/);
  });

  it('handles multiple guests from same party', () => {
    const result = processGuestImport(
      [
        makeParsed({ firstName: 'Alice', lastName: 'Brown', partyName: 'Brown Family' }),
        makeParsed({ firstName: 'Bob', lastName: 'Brown', partyName: 'Brown Family' }),
        makeParsed({ firstName: 'Charlie', lastName: 'Brown', partyName: 'Brown Family' }),
      ],
      [],
      ['Chicken'],
    );

    expect(result.newGuests).toHaveLength(3);
    expect(result.newGuests.every((g) => g.party === 'Brown Family')).toBe(true);
  });

  it('processes mixed valid/invalid rows', () => {
    const result = processGuestImport(
      [
        makeParsed({ firstName: 'Alice', lastName: 'Green' }),
        makeParsed({ firstName: '', lastName: '' }), // invalid
        makeParsed({ firstName: 'Bob', lastName: 'Green' }),
      ],
      [],
      ['Chicken'],
    );

    expect(result.newGuests).toHaveLength(2);
    expect(result.errors).toHaveLength(1);
  });

  it('returns empty results for empty input', () => {
    const result = processGuestImport([], [], []);

    expect(result.newGuests).toHaveLength(0);
    expect(result.newMealTypes).toHaveLength(0);
    expect(result.duplicateCount).toBe(0);
    expect(result.errors).toHaveLength(0);
  });

  describe('canonical party casing (C8)', () => {
    it('adopts the casing of an existing guest with a same-key party', () => {
      const existing = [makeGuest({ id: 'g1', party: 'Smith Family' })];
      const result = processGuestImport(
        [makeParsed({ firstName: 'Jane', lastName: 'Smith', partyName: 'smith family' })],
        existing,
        ['Chicken'],
      );

      expect(result.newGuests[0].party).toBe('Smith Family');
    });

    it('first-seen import casing wins when no existing guest anchors the party', () => {
      const result = processGuestImport(
        [
          makeParsed({ firstName: 'Alice', lastName: 'A', partyName: 'Smith Family' }),
          makeParsed({ firstName: 'Bob', lastName: 'B', partyName: 'SMITH FAMILY' }),
          makeParsed({ firstName: 'Carol', lastName: 'C', partyName: 'smith family' }),
        ],
        [],
        ['Chicken'],
      );

      expect(result.newGuests.every((g) => g.party === 'Smith Family')).toBe(true);
    });

    it('duplicates are detected across casing', () => {
      const existing = [makeGuest({ id: 'g1', fullName: 'John Smith', party: 'Smith Family' })];
      const result = processGuestImport(
        [makeParsed({ firstName: 'john', lastName: 'smith', partyName: 'SMITH FAMILY' })],
        existing,
        ['Chicken'],
      );

      expect(result.duplicateCount).toBe(1);
    });
  });

  describe('extra columns and tables', () => {
    const table = { id: 't1', name: 'Table 1', maxChairs: 1, guests: [] } as unknown as Table;

    it('parses allergies, notes and RSVP; unknown RSVP is left unset', () => {
      const ok = processGuestImport(
        [
          makeParsed({
            allergies: 'Nut; gluten; bogus',
            dietaryNotes: 'No onion',
            rsvp: 'Declined',
          }),
        ],
        [],
        [],
      ).newGuests[0];
      expect(ok.allergyFlags).toEqual(['nut', 'gluten']);
      expect(ok.dietaryNotes).toBe('No onion');
      expect(ok.rsvpStatus).toBe('declined');
      const bad = processGuestImport([makeParsed({ rsvp: 'maybe' })], [], []).newGuests[0];
      expect(bad.rsvpStatus).toBeUndefined();
    });

    it('matches tables by name, reports unmatched and full tables', () => {
      const r = processGuestImport(
        [
          makeParsed({ table: ' table 1 ' }),
          makeParsed({ firstName: 'Ann', table: 'Table 1' }),
          makeParsed({ firstName: 'Bob', table: 'Nope' }),
          makeParsed({ firstName: 'Cy', table: 'Unassigned' }),
        ],
        [],
        [],
        [table],
      );
      expect(r.seats).toEqual([{ guestId: r.newGuests[0].id, tableId: 't1' }]);
      expect(r.overCapacityCount).toBe(1);
      expect(r.unmatchedTableCount).toBe(1);
    });
  });
});
