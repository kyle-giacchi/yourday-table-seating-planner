import { occupancyState, type OccupancyState } from '@/lib/capacityChecker';

const LABELS = {
  overMax: { status: 'Over Maximum', color: 'destructive' },
  full: { status: 'Full', color: 'destructive' },
  overDefault: { status: 'Over Default', color: 'secondary' },
  atDefault: { status: 'Occupied', color: 'default' },
  open: { status: 'Occupied', color: 'default' },
  empty: { status: 'Available', color: 'outline' },
} as const satisfies Record<OccupancyState, { status: string; color: string }>;

export const getCapacityStatus = (
  currentGuests: number,
  defaultChairs: number,
  maxChairs: number,
) => LABELS[occupancyState(currentGuests, defaultChairs, maxChairs)];
