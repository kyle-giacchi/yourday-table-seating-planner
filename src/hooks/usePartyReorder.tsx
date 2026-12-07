import { useState } from 'react';
import type { Table } from '@/types/seating';
import { useSeating } from '@/hooks/useSeating';
import { previewPartyBlock } from '@/utils/seatingModel';
import { SplitPartyModal } from '@/components/common/SplitPartyModal';

interface PendingReorder {
  partyName: string;
  targetIndex: number;
  splitPartyName: string;
}

/** Reorder a party within a table (confirming before it splits another party) + the card's drop-highlight state. */
export const usePartyReorder = (table: Table) => {
  const { isDraggingGuest, reorderPartyInTable } = useSeating();
  const [dragDepth, setDragDepth] = useState(0);
  const [pending, setPending] = useState<PendingReorder | null>(null);

  const tryReorderToIndex = (partyName: string, rawTargetIdx: number) => {
    const preview = previewPartyBlock(table.guests, partyName, rawTargetIdx);
    if (!preview) return;
    if (preview.splitPartyName) {
      setPending({
        partyName,
        targetIndex: preview.target,
        splitPartyName: preview.splitPartyName,
      });
      return;
    }
    reorderPartyInTable(table.id, partyName, preview.target);
  };

  const isOver = dragDepth > 0;
  return {
    tryReorderToIndex,
    isOver,
    resetDragDepth: () => setDragDepth(0),
    dragEnterLeave: {
      onDragEnter: () => setDragDepth((d) => d + 1),
      onDragLeave: () => setDragDepth((d) => Math.max(0, d - 1)),
    },
    dragRing: isOver
      ? 'ring-2 ring-primary ring-offset-2 ring-offset-background'
      : isDraggingGuest
        ? 'ring-2 ring-primary/30'
        : '',
    splitModal: pending && (
      <SplitPartyModal
        isOpen={true}
        onClose={() => setPending(null)}
        onConfirm={() => {
          reorderPartyInTable(table.id, pending.partyName, pending.targetIndex);
          setPending(null);
        }}
        splitPartyName={pending.splitPartyName}
        movingPartyName={pending.partyName}
      />
    ),
  };
};
