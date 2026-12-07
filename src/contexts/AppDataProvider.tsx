import type { ReactNode } from 'react';
import { useState, useCallback, useMemo, useEffect, useSyncExternalStore } from 'react';
import { eventDataKey, EVENTS_INDEX_KEY } from '@/lib/storageKeys';
import type { StartingTemplate } from '@/services/templates';
import { createProjectStore } from '@/services/projectStore';
import { createEmptyAppData } from '@/services/DataRepository';
import type { AppSettings } from '@/types/appData';
import { AppDataContext, type AppDataContextType } from './AppDataContext';

interface AppDataProviderProps {
  children: ReactNode;
}

export const AppDataProvider = ({ children }: AppDataProviderProps) => {
  const [store] = useState(() => createProjectStore());
  const {
    data: appData,
    saveFailed,
    backedUp,
    canUndo,
    canRedo,
    events,
    activeEventId,
  } = useSyncExternalStore(store.subscribe, store.getSnapshot);

  // Cross-tab writes reload memory (the store snapshot changes, so every provider
  // re-reads). Hiding/closing the tab flushes the debounced save.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === EVENTS_INDEX_KEY) store.syncEvents();
      else if (e.key === eventDataKey(store.getSnapshot().activeEventId) && e.newValue !== null) {
        store.reload();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') store.flush();
    };
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (k === 'z') (e.shiftKey ? store.redo : store.undo)();
      else if (k === 'y') store.redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('storage', onStorage);
    window.addEventListener('pagehide', store.flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pagehide', store.flush);
      document.removeEventListener('visibilitychange', onVisibility);
      store.flush();
    };
  }, [store]);

  const updateSettings = useCallback(
    (fn: (settings: AppSettings) => AppSettings) =>
      store.update((d) => ({ ...d, settings: fn(d.settings) })),
    [store],
  );

  const createEvent = useCallback(
    (name: string, template?: StartingTemplate) =>
      store.createEvent(name, template && { ...createEmptyAppData(), ...template.build() }),
    [store],
  );
  const applyTemplate = useCallback(
    (template: StartingTemplate) => store.applyTemplate(template.build()),
    [store],
  );

  const contextValue = useMemo<AppDataContextType>(
    () => ({
      tables: appData.tables,
      guests: appData.guests,
      assets: appData.assets,
      settings: appData.settings,
      version: appData.version,
      saveFailed,
      backedUp,
      canUndo,
      canRedo,
      undo: store.undo,
      redo: store.redo,
      updateData: store.update,
      updateSettings,
      exportJson: store.exportJson,
      importJson: store.importJson,
      discardPending: store.discard,
      events,
      activeEventId,
      switchEvent: store.switchEvent,
      createEvent,
      renameEvent: store.renameEvent,
      deleteEvent: store.deleteEvent,
      applyTemplate,
      resetProject: store.resetProject,
    }),
    [
      appData.tables,
      appData.guests,
      appData.assets,
      appData.settings,
      appData.version,
      saveFailed,
      backedUp,
      canUndo,
      canRedo,
      events,
      activeEventId,
      createEvent,
      applyTemplate,
      updateSettings,
      store,
    ],
  );

  return <AppDataContext.Provider value={contextValue}>{children}</AppDataContext.Provider>;
};
