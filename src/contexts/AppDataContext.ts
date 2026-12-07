import { createContext, useContext } from 'react';
import type { AppData, AppSettings } from '@/types/appData';
import type { Table, Guest, RoomAsset } from '@/types/seating';
import type { EventMeta } from '@/services/DataRepository';
import type { StartingTemplate } from '@/services/templates';

export interface AppDataContextType {
  /** Current seating data and assets (read by SeatingDataProvider). */
  tables: Table[];
  guests: Guest[];
  assets: RoomAsset[];
  /** Current settings slice (consumed by RoomProvider) */
  settings: AppSettings;
  /** Full AppData version string */
  version: string;
  /** Last save did not reach storage; edits exist only in memory. */
  saveFailed: boolean;
  /** Stored data couldn't be (fully) loaded; the original text was kept in a backup key. */
  backedUp: boolean;

  canUndo: boolean;
  canRedo: boolean;
  /** Step the whole project back/forward (rapid edits like a drag count as one step). */
  undo: () => void;
  redo: () => void;

  /** Applies `fn` to the latest project data and schedules a debounced save. */
  updateData: (fn: (data: AppData) => AppData) => void;

  /** Called by RoomProvider to change settings; schedules a debounced save. */
  updateSettings: (fn: (settings: AppSettings) => AppSettings) => void;

  /** Flushes pending edits, then serializes the whole project (plus color theme). */
  exportJson: () => string;

  /** Flushes pending edits, imports, and on success reloads memory from storage. */
  importJson: (json: string) => { success: boolean; error?: string };

  /** Drops the pending save. Call before wiping localStorage wholesale. */
  discardPending: () => void;

  /** All events and the one currently loaded. */
  events: EventMeta[];
  activeEventId: string;
  /** Saves the current event, loads another; undo history resets. */
  switchEvent: (id: string) => void;
  /** Creates a new event (blank, or laid out from a template) and switches to it. */
  createEvent: (name: string, template?: StartingTemplate) => boolean;
  renameEvent: (id: string, name: string) => boolean;
  /** False when refused (the last event can't be deleted). */
  deleteEvent: (id: string) => boolean;
  /** Lays out a template on the active event; ignored unless it has no tables or assets. */
  applyTemplate: (template: StartingTemplate) => void;
  /** Blanks the active event only (undoable); other events are untouched. */
  resetProject: () => void;
}

export const AppDataContext = createContext<AppDataContextType | undefined>(undefined);

export const useAppData = () => {
  const context = useContext(AppDataContext);
  if (!context) {
    throw new Error('useAppData must be used within an AppDataProvider');
  }
  return context;
};
