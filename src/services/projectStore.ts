import type { AppData } from '@/types/appData';
import type { TemplateLayout } from './templates';
import {
  createEmptyAppData,
  defaultRepository,
  type DataRepository,
  type EventMeta,
} from './DataRepository';

const SAVE_DEBOUNCE_MS = 300;
export const HISTORY_LIMIT = 50;
/** Updates closer together than this share one undo step (a drag emits one per pointermove). */
export const COALESCE_MS = 400;

export interface ProjectSnapshot {
  data: AppData;
  /** Bumps whenever memory is replaced from storage (cross-tab write, import). */
  reloads: number;
  /** Last save wrote nothing (quota, size cap, blocked storage). Memory is ahead of disk. */
  saveFailed: boolean;
  /** Load fell back and the raw stored text was kept under APP_DATA_BACKUP_KEY. */
  backedUp: boolean;
  canUndo: boolean;
  canRedo: boolean;
  events: EventMeta[];
  activeEventId: string;
}

/**
 * Owns the in-memory AppData document and is the only thing that writes it to
 * storage. Edits are debounced; `flush()` writes immediately. `reload()`
 * replaces memory from storage and drops any pending edit, so a stale save
 * can't clobber what another tab or an import just wrote.
 */
export const createProjectStore = (repo: DataRepository = defaultRepository) => {
  let snapshot: ProjectSnapshot = {
    data: repo.loadAppData(),
    reloads: 0,
    saveFailed: false,
    backedUp: repo.backedUpOnLoad,
    canUndo: false,
    canRedo: false,
    events: repo.listEvents(),
    activeEventId: repo.getActiveEventId(),
  };
  let past: AppData[] = [];
  let future: AppData[] = [];
  let lastUpdateAt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();

  const set = (next: ProjectSnapshot) => {
    snapshot = next;
    listeners.forEach((l) => l());
  };
  const cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  /** The loaded event was deleted by another tab. */
  const vanished = () => !repo.listEvents().some((e) => e.id === snapshot.activeEventId);
  const flush = () => {
    if (!timer) return;
    cancel();
    if (vanished()) return reload();
    const saveFailed = !repo.saveAppData(snapshot.data);
    if (saveFailed !== snapshot.saveFailed) set({ ...snapshot, saveFailed });
  };
  const reload = () => {
    cancel();
    past = [];
    future = [];
    set({
      data: repo.loadAppData(),
      reloads: snapshot.reloads + 1,
      saveFailed: false,
      backedUp: repo.backedUpOnLoad || snapshot.backedUp,
      canUndo: false,
      canRedo: false,
      events: repo.listEvents(),
      activeEventId: repo.getActiveEventId(),
    });
  };
  const refreshEvents = () =>
    set({ ...snapshot, events: repo.listEvents(), activeEventId: repo.getActiveEventId() });
  const schedule = () => {
    cancel();
    timer = setTimeout(flush, SAVE_DEBOUNCE_MS);
  };
  // Swap memory with the top of one stack, pushing the current data onto the other.
  const travel = (from: AppData[], to: AppData[]) => {
    const data = from.pop();
    if (!data) return;
    to.push(snapshot.data);
    lastUpdateAt = 0;
    set({ ...snapshot, data, canUndo: past.length > 0, canRedo: future.length > 0 });
    schedule();
  };

  const update = (fn: (data: AppData) => AppData) => {
    const next = fn(snapshot.data);
    // No-op (e.g. a blocked capacity change): no undo step, keep redo.
    if (next === snapshot.data) return;
    const now = Date.now();
    if (now - lastUpdateAt >= COALESCE_MS || past.length === 0) {
      past.push(snapshot.data);
      if (past.length > HISTORY_LIMIT) past.shift();
    }
    lastUpdateAt = now;
    future = [];
    set({ ...snapshot, data: next, canUndo: true, canRedo: false });
    schedule();
  };

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update,
    flush,
    reload,
    /** Another tab changed the event list. */
    syncEvents: () => (vanished() ? reload() : refreshEvents()),
    undo: () => travel(past, future),
    redo: () => travel(future, past),
    /** Drop the pending edit. Call before wiping storage wholesale. */
    discard: cancel,
    /** Save the current event, then load another. Undo history resets (reload). */
    switchEvent: (id: string) => {
      if (id === snapshot.activeEventId) return;
      flush();
      repo.setActiveEvent(id);
      reload();
    },
    /** New event (empty, or seeded with `data`), made active. */
    createEvent: (name: string, data: AppData = createEmptyAppData()) => {
      flush();
      const id = repo.createEvent(name, data);
      if (!id) return false;
      repo.setActiveEvent(id);
      reload();
      return true;
    },
    renameEvent: (id: string, name: string) => {
      const ok = repo.renameEvent(id, name);
      refreshEvents();
      return ok;
    },
    /** Deletes any event but the last. Deleting the active one drops its pending edit and loads another. */
    deleteEvent: (id: string) => {
      if (snapshot.events.length <= 1) return false;
      const wasActive = id === snapshot.activeEventId;
      if (wasActive) cancel();
      else flush();
      if (!repo.deleteEvent(id)) return false;
      if (wasActive) reload();
      else refreshEvents();
      return true;
    },
    /** Lay out a template. Only on a project with no tables/assets, so seated guests are never dropped. */
    applyTemplate: (layout: TemplateLayout) =>
      update((d) =>
        d.tables.length > 0 || d.assets.length > 0
          ? d
          : { ...d, tables: layout.tables, assets: layout.assets },
      ),
    /** Replace the active event's contents with a blank project (undoable). */
    resetProject: () => update(createEmptyAppData),
    exportJson: () => {
      flush();
      // In-memory data, not a storage re-read: still correct when the save failed.
      return repo.exportConfiguration(snapshot.data);
    },
    importJson: (json: string) => {
      flush();
      const result = repo.importConfiguration(json);
      if (result.success) reload();
      return result;
    },
  };
};

export type ProjectStore = ReturnType<typeof createProjectStore>;
