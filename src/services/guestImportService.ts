import type { AllergyFlag, Guest, RsvpStatus, Table } from '@/types/seating';
import type { ParsedGuestData } from '@/lib/fileUtils';
import { sanitizeGuestData } from '@/lib/security';
import { AllergyFlagSchema, ImportedGuestRowSchema, RsvpStatusSchema } from '@/schemas/appData';
import { generateId } from '@/lib/idGenerator';
import { seatsFree } from '@/lib/capacityChecker';
import { partyKey } from '@/utils/partyUtils';

/**
 * Strip CSV formula injection prefixes from imported values.
 * Excel/Calc treat cells starting with =, +, -, @, TAB, or CR as formulas.
 * We strip these leading characters so stored values can be safely re-exported.
 */
const stripFormulaPrefix = (value: string | undefined): string => {
  if (typeof value !== 'string') return '';
  return value.replace(/^[=+\-@\t\r]+/, '');
};

/** The whole change an import makes; apply it with `importGuests`. */
export interface GuestImportPlan {
  newGuests: Guest[];
  updates: { id: string; patch: Partial<Guest> }[];
  /** Only guests whose table changes. */
  seats: { guestId: string; tableId: string }[];
}

export interface GuestImportResult extends GuestImportPlan {
  newMealTypes: string[];
  duplicateCount: number;
  errors: string[];
  /** Rows whose Table column named no existing table. */
  unmatchedTableCount: number;
  /** Rows not seated because their table was already full. */
  overCapacityCount: number;
}

/** The one matching rule: full name + party, case-insensitive. */
const guestKey = (fullName: string, party: string): string =>
  `${fullName.trim().toLowerCase()}|${partyKey(party)}`;

interface NormalizedRow {
  firstName: string;
  lastName: string;
  party: string;
  mealSelection: string;
  allergyFlags?: AllergyFlag[];
  dietaryNotes?: string;
  rsvpStatus?: RsvpStatus;
}

type RowOutcome =
  | { kind: 'ok'; row: NormalizedRow }
  | { kind: 'skip'; error: string }
  | { kind: 'invalid'; error: string };

// Unknown allergy tokens / RSVP values are dropped rather than failing the row.
const parseAllergies = (raw: string | undefined): AllergyFlag[] | undefined => {
  const flags = (raw ?? '')
    .split(/[;,|]/)
    .map((t) => AllergyFlagSchema.safeParse(t.trim().toLowerCase()))
    .flatMap((r) => (r.success ? [r.data] : []));
  return flags.length > 0 ? [...new Set(flags)] : undefined;
};

const parseRsvp = (raw: string | undefined): RsvpStatus | undefined => {
  const r = RsvpStatusSchema.safeParse((raw ?? '').trim().toLowerCase());
  return r.success ? r.data : undefined;
};

const stripControl = (v: string): string => v.replace(/\p{Cc}/gu, ' ');

interface Entry {
  guest: Guest;
  isNew: boolean;
  patch: Partial<Guest>;
  tableId: string | null;
  startTableId: string | null;
}

/**
 * Match by name; "Unassigned" is the export's marker, not a miss. Moving takes a
 * seat at the new table and frees the old one.
 * shortcut: rows apply in order, so a swap between two full tables is reported full.
 */
const placeInTable = (
  name: string | undefined,
  entry: Entry,
  tableByName: Map<string, Table>,
  free: Map<string, number>,
): 'unmatched' | 'full' | null => {
  const key = (name ?? '').trim().toLowerCase();
  if (!key || key === 'unassigned') return null;
  const table = tableByName.get(key);
  if (!table) return 'unmatched';
  if (table.id === entry.tableId) return null;
  const left = free.get(table.id) ?? 0;
  if (left <= 0) return 'full';
  free.set(table.id, left - 1);
  if (entry.tableId) free.set(entry.tableId, (free.get(entry.tableId) ?? 0) + 1);
  entry.tableId = table.id;
  return null;
};

const normalizeAndValidateRow = (raw: ParsedGuestData, rowNumber: number): RowOutcome => {
  const sanitized = sanitizeGuestData({
    firstName: stripFormulaPrefix(raw.firstName),
    lastName: stripFormulaPrefix(raw.lastName),
    party: stripFormulaPrefix(raw.partyName),
    mealSelection: stripFormulaPrefix(raw.mealSelection),
  });

  const firstName = sanitized.firstName ?? '';
  const lastName = sanitized.lastName ?? '';
  const party = sanitized.party ?? '';
  const mealSelection = sanitized.mealSelection || 'No Meal Selected';

  if (!firstName && !lastName) {
    return { kind: 'skip', error: `Skipped guest with empty name (party: "${party}")` };
  }

  const check = ImportedGuestRowSchema.safeParse({ firstName, lastName, party, mealSelection });
  if (!check.success) {
    const issue = check.error.issues[0];
    const path = issue?.path.join('.') || 'row';
    return {
      kind: 'invalid',
      error: `Row ${rowNumber}: ${path} ${issue?.message ?? 'invalid'}`,
    };
  }

  const dietaryNotes = stripControl(stripFormulaPrefix(raw.dietaryNotes)).trim().slice(0, 500);
  return {
    kind: 'ok',
    row: {
      firstName,
      lastName,
      party,
      mealSelection,
      allergyFlags: parseAllergies(raw.allergies),
      dietaryNotes: dietaryNotes || undefined,
      rsvpStatus: parseRsvp(raw.rsvp),
    },
  };
};

/**
 * Turn parsed file rows into the full change to the roster.
 *
 * Responsibilities:
 *  - Sanitize every field using sanitizeGuestData
 *  - Match rows against the roster and each other (one guest per name + party)
 *  - Decide add vs update, party casing and seating
 *  - Collect meal types that are not yet present in existingMealOptions
 *
 * This function is pure: it does not touch any context or side-effecting API.
 * The caller is responsible for persisting the plan.
 */
export const processGuestImport = (
  parsedData: ParsedGuestData[],
  existingGuests: Guest[],
  existingMealOptions: string[],
  tables: Table[] = [],
): GuestImportResult => {
  let unmatchedTableCount = 0;
  let overCapacityCount = 0;
  const tableByName = new Map<string, Table>();
  const free = new Map<string, number>();
  const seatOf = new Map<string, string>();
  for (const t of tables) {
    const k = t.name.trim().toLowerCase();
    if (!tableByName.has(k)) tableByName.set(k, t);
    free.set(t.id, seatsFree(t));
    for (const guest of t.guests) seatOf.set(guest.id, t.id);
  }

  const newMealTypesSet = new Set<string>();
  const errors: string[] = [];
  let duplicateCount = 0;

  const entries = new Map<string, Entry>();
  // New imports adopt the casing already in use, so "Smith Family" and
  // "smith family" don't fragment into two UI groups.
  const partyCasingMap = new Map<string, string>();
  for (const guest of existingGuests) {
    const tableId = seatOf.get(guest.id) ?? null;
    entries.set(guestKey(guest.fullName, guest.party), {
      guest,
      isNew: false,
      patch: {},
      tableId,
      startTableId: tableId,
    });
    const key = partyKey(guest.party);
    if (key && !partyCasingMap.has(key)) partyCasingMap.set(key, guest.party);
  }
  const touched = new Set<Entry>();

  parsedData.forEach((raw, index) => {
    const outcome = normalizeAndValidateRow(raw, index + 1);
    if (outcome.kind !== 'ok') {
      errors.push(outcome.error);
      return;
    }

    const { firstName, lastName, party, mealSelection } = outcome.row;
    const key = partyKey(party);
    const canonicalParty = partyCasingMap.get(key) ?? party;
    if (key && !partyCasingMap.has(key)) partyCasingMap.set(key, canonicalParty);

    const fields = {
      fullName: `${firstName} ${lastName}`.trim(),
      party: canonicalParty,
      mealSelection,
      ...(outcome.row.allergyFlags && { allergyFlags: outcome.row.allergyFlags }),
      ...(outcome.row.dietaryNotes && { dietaryNotes: outcome.row.dietaryNotes }),
      ...(outcome.row.rsvpStatus && { rsvpStatus: outcome.row.rsvpStatus }),
    };

    const match = guestKey(fields.fullName, canonicalParty);
    let entry = entries.get(match);
    if (entry) {
      duplicateCount++;
      Object.assign(entry.isNew ? entry.guest : entry.patch, fields);
    } else {
      entry = {
        guest: { id: generateId('guest'), firstName, lastName, ...fields },
        isNew: true,
        patch: {},
        tableId: null,
        startTableId: null,
      };
      entries.set(match, entry);
    }
    touched.add(entry);

    const problem = placeInTable(raw.table, entry, tableByName, free);
    if (problem === 'unmatched') unmatchedTableCount++;
    if (problem === 'full') overCapacityCount++;

    if (mealSelection !== 'No Meal Selected' && !existingMealOptions.includes(mealSelection)) {
      newMealTypesSet.add(mealSelection);
    }
  });

  const planned = [...touched];
  return {
    newGuests: planned.filter((e) => e.isNew).map((e) => e.guest),
    updates: planned.filter((e) => !e.isNew).map((e) => ({ id: e.guest.id, patch: e.patch })),
    seats: planned.flatMap((e) =>
      e.tableId && e.tableId !== e.startTableId
        ? [{ guestId: e.guest.id, tableId: e.tableId }]
        : [],
    ),
    newMealTypes: Array.from(newMealTypesSet),
    duplicateCount,
    errors,
    unmatchedTableCount,
    overCapacityCount,
  };
};
