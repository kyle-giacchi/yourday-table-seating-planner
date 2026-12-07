import { useContext } from 'react';
import { AlertTriangle } from 'lucide-react';
import { SeatingDataContext } from '@/contexts/SeatingDataContext';
import { findConstraintViolations } from '@/contexts/seating/constraints';

/** Warning badge for a table that breaks a seating rule. */
export const ConstraintBadge = ({ tableId }: { tableId: string }) => {
  const data = useContext(SeatingDataContext)?.seatingData;
  if (!data) return null;
  const violations = findConstraintViolations(data.unassignedGuests, data.tables).get(tableId);
  if (!violations?.length) return null;
  const label = violations.map((v) => v.message).join('; ');
  return (
    <span
      title={label}
      aria-label={`Seating rule broken: ${label}`}
      role="img"
      className="text-warning inline-flex"
    >
      <AlertTriangle className="h-3.5 w-3.5" />
    </span>
  );
};
