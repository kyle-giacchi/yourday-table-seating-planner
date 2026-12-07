import type React from 'react';
import type { Guest } from '@/types/seating';
import { useSeating } from '@/hooks/useSeating';
import { startGuestDrag, startPartyDrag } from '@/utils/dragUtils';

/** Drag source for guests/parties already seated at a table: sets the seating drag state, then the payload. */
export const useSeatedDrag = (tableId: string) => {
  const { setIsDraggingGuest, setIsDraggingSeated, setSeatDragInfo } = useSeating();
  const begin = (partyName: string) => {
    setIsDraggingGuest(true);
    setIsDraggingSeated(true);
    setSeatDragInfo({ partyName, sourceTableId: tableId });
  };
  return {
    dragGuest: (e: React.DragEvent, guest: Guest) => {
      begin(guest.party);
      startGuestDrag(e, guest, tableId);
    },
    dragParty: (e: React.DragEvent, partyName: string, size: number) => {
      begin(partyName);
      startPartyDrag(e, partyName, size, tableId);
    },
    endDrag: () => {
      setIsDraggingGuest(false);
      setIsDraggingSeated(false);
      setSeatDragInfo(null);
    },
  };
};
