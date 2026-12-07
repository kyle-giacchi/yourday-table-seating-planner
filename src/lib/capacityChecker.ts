export enum CapacityStatus {
  WITHIN_DEFAULT = 'within_default',
  EXCEEDS_DEFAULT = 'exceeds_default',
  EXCEEDS_MAXIMUM = 'exceeds_maximum',
}

export interface CapacityCheckResult {
  status: CapacityStatus;
  currentCount: number;
  newCount: number;
  defaultCapacity: number;
  maxCapacity: number;
  assignmentSize: number;
}

export const checkCapacityStatus = (
  table: { guests: { id: string }[]; defaultChairs: number; maxChairs: number },
  assignmentSize: number,
): CapacityCheckResult => {
  const currentCount = table.guests.length;
  const newCount = currentCount + assignmentSize;
  const defaultCapacity = table.defaultChairs;
  const maxCapacity = table.maxChairs;

  let status: CapacityStatus;

  if (newCount <= defaultCapacity) {
    status = CapacityStatus.WITHIN_DEFAULT;
  } else if (newCount <= maxCapacity) {
    status = CapacityStatus.EXCEEDS_DEFAULT;
  } else {
    status = CapacityStatus.EXCEEDS_MAXIMUM;
  }

  return {
    status,
    currentCount,
    newCount,
    defaultCapacity,
    maxCapacity,
    assignmentSize,
  };
};

type Seats = { guests: unknown[]; defaultChairs: number; maxChairs: number };

/** Chairs set at a table: the default, plus one for every guest beyond it. */
export const seatsToDraw = (t: Pick<Seats, 'guests' | 'defaultChairs'>): number =>
  Math.max(t.defaultChairs, t.guests.length);

/** How many more guests are allowed. */
export const seatsFree = (t: Pick<Seats, 'guests' | 'maxChairs'>): number =>
  Math.max(0, t.maxChairs - t.guests.length);

export type OccupancyState = 'empty' | 'open' | 'atDefault' | 'overDefault' | 'full' | 'overMax';

export const occupancyState = (
  count: number,
  defaultChairs: number,
  maxChairs: number,
): OccupancyState => {
  if (count === 0) return 'empty';
  if (count > maxChairs) return 'overMax';
  if (count === maxChairs) return 'full';
  if (count > defaultChairs) return 'overDefault';
  return count === defaultChairs ? 'atDefault' : 'open';
};
