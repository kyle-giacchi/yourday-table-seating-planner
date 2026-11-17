import { safeJSONParse } from '@/lib/security';

/** What a drag carries. `sourceTableId` is set when it started from a seat at that table. */
export type DragData =
  | { type: 'guest'; guestId: string; partyName?: string; sourceTableId?: string }
  | { type: 'party'; partyName: string; partySize?: number; sourceTableId?: string };

/** Single encoder; pair with `parseDragData`. */
export const encodeDragData = (data: DragData): string => JSON.stringify(data);

/** Party being dragged within `tableId` (reorder), or undefined for any other drop. */
export const reorderPartyName = (data: DragData | null, tableId: string): string | undefined =>
  data?.sourceTableId === tableId ? data.partyName : undefined;

const parseGuestPayload = (data: Record<string, unknown>): DragData | null => {
  if (typeof data.guestId !== 'string' || data.guestId.length === 0) return null;
  const result: Extract<DragData, { type: 'guest' }> = { type: 'guest', guestId: data.guestId };
  if (typeof data.partyName === 'string' && data.partyName.length > 0) {
    result.partyName = data.partyName;
  }
  return result;
};

const parsePartyPayload = (data: Record<string, unknown>): DragData | null => {
  if (typeof data.partyName !== 'string' || data.partyName.length === 0) return null;
  const result: Extract<DragData, { type: 'party' }> = {
    type: 'party',
    partyName: data.partyName,
  };
  if (typeof data.partySize === 'number' && data.partySize > 0) {
    result.partySize = data.partySize;
  }
  return result;
};

// Type guard that validates and parses drag-and-drop JSON data.
// Returns a validated DragData object or null if invalid.
export const parseDragData = (jsonString: string): DragData | null => {
  const data = safeJSONParse<Record<string, unknown>>(jsonString);
  if (!data || typeof data !== 'object') return null;

  const result =
    data.type === 'guest'
      ? parseGuestPayload(data)
      : data.type === 'party'
        ? parsePartyPayload(data)
        : null;
  if (!result) return null;

  if (typeof data.sourceTableId === 'string' && data.sourceTableId.length > 0) {
    result.sourceTableId = data.sourceTableId;
  }
  return result;
};
