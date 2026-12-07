import { createContext, useContext } from 'react';
import type { DragData } from '@/types/dragDrop';

export interface TableAssignmentContextType {
  /**
   * The one way to put a guest or party on a table. Applies capacity rules,
   * asks for confirmation over the default seat count, toasts with an Undo action.
   * Resolves true when guests actually moved.
   */
  assign: (data: DragData, tableId: string) => Promise<boolean>;
  /** Read the drag payload off a drop event and `assign` it. */
  dropOnTable: (e: React.DragEvent, tableId: string) => Promise<boolean>;
}

export const TableAssignmentContext = createContext<TableAssignmentContextType | undefined>(
  undefined,
);

export const useTableAssignment = (): TableAssignmentContextType => {
  const ctx = useContext(TableAssignmentContext);
  if (!ctx) throw new Error('useTableAssignment must be used within an AssignmentProvider');
  return ctx;
};
