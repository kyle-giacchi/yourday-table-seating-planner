import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { LocalStorageRepository } from '@/services/DataRepository';
import { createProjectStore, COALESCE_MS, HISTORY_LIMIT } from '@/services/projectStore';
import type { Guest } from '@/types/seating';

const guest = (id: string): Guest =>
  ({ id, fullName: id, firstName: id, lastName: '', party: '', mealSelection: '' }) as Guest;

describe('projectStore', () => {
  const repo = new LocalStorageRepository();

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('debounces saves and flush() writes immediately', () => {
    const store = createProjectStore(repo);
    store.update((d) => ({ ...d, guests: [guest('a')] }));
    expect(repo.loadAppData().guests).toHaveLength(0);
    store.flush();
    expect(repo.loadAppData().guests).toHaveLength(1);
  });

  it('exportJson includes an edit made inside the debounce window', () => {
    const store = createProjectStore(repo);
    store.update((d) => ({ ...d, guests: [guest('fresh')] }));
    expect(JSON.parse(store.exportJson()).guests[0].id).toBe('fresh');
  });

  it('a pending save cannot overwrite an import', () => {
    const store = createProjectStore(repo);
    const imported = { ...repo.loadAppData(), guests: [guest('imported')] };
    store.update((d) => ({ ...d, guests: [guest('stale')] }));

    expect(store.importJson(JSON.stringify(imported)).success).toBe(true);
    vi.runAllTimers();
    store.flush();

    expect(repo.loadAppData().guests.map((g) => g.id)).toEqual(['imported']);
    expect(store.getSnapshot().data.guests.map((g) => g.id)).toEqual(['imported']);
    expect(store.getSnapshot().reloads).toBe(1);
  });

  it('reload() drops the pending edit', () => {
    const store = createProjectStore(repo);
    store.update((d) => ({ ...d, guests: [guest('stale')] }));
    store.reload();
    vi.runAllTimers();
    expect(repo.loadAppData().guests).toHaveLength(0);
  });

  it('a failed save sets saveFailed, and export still has the in-memory data', () => {
    const store = createProjectStore(repo);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    store.update((d) => ({ ...d, guests: [guest('unsaved')] }));
    expect(JSON.parse(store.exportJson()).guests[0].id).toBe('unsaved');
    expect(store.getSnapshot().saveFailed).toBe(true);

    spy.mockRestore();
    store.update((d) => ({ ...d, guests: [guest('unsaved'), guest('next')] }));
    store.flush();
    expect(store.getSnapshot().saveFailed).toBe(false);
  });
  describe('undo/redo', () => {
    const ids = (store: ReturnType<typeof createProjectStore>) =>
      store.getSnapshot().data.guests.map((g) => g.id);
    const edit = (store: ReturnType<typeof createProjectStore>, id: string) => {
      vi.advanceTimersByTime(COALESCE_MS);
      store.update((d) => ({ ...d, guests: [...d.guests, guest(id)] }));
    };

    it('round-trips and persists the result', () => {
      const store = createProjectStore(repo);
      edit(store, 'a');
      edit(store, 'b');
      store.undo();
      expect(ids(store)).toEqual(['a']);
      expect(store.getSnapshot()).toMatchObject({ canUndo: true, canRedo: true });
      store.redo();
      expect(ids(store)).toEqual(['a', 'b']);
      store.undo();
      store.flush();
      expect(repo.loadAppData().guests).toHaveLength(1);
    });

    it('a no-op update adds no undo step and keeps redo', () => {
      const store = createProjectStore(repo);
      edit(store, 'a');
      store.undo();
      store.update((d) => d);
      expect(store.getSnapshot()).toMatchObject({ canUndo: false, canRedo: true });
    });

    it('a new update clears redo', () => {
      const store = createProjectStore(repo);
      edit(store, 'a');
      store.undo();
      edit(store, 'b');
      expect(store.getSnapshot().canRedo).toBe(false);
      store.redo();
      expect(ids(store)).toEqual(['b']);
    });

    it('caps history', () => {
      const store = createProjectStore(repo);
      for (let i = 0; i < HISTORY_LIMIT + 10; i++) edit(store, `g${i}`);
      let steps = 0;
      while (store.getSnapshot().canUndo) {
        store.undo();
        steps++;
      }
      expect(steps).toBe(HISTORY_LIMIT);
    });

    it('rapid updates (a drag) coalesce into one step', () => {
      const store = createProjectStore(repo);
      edit(store, 'a');
      for (let i = 0; i < 20; i++) {
        vi.advanceTimersByTime(16);
        store.update((d) => ({ ...d, guests: [guest(`m${i}`)] }));
      }
      store.undo();
      expect(ids(store)).toEqual([]);
    });

    it('import and reload clear history', () => {
      const store = createProjectStore(repo);
      edit(store, 'a');
      expect(store.importJson(JSON.stringify(repo.loadAppData())).success).toBe(true);
      expect(store.getSnapshot()).toMatchObject({ canUndo: false, canRedo: false });
      edit(store, 'b');
      store.reload();
      expect(store.getSnapshot().canUndo).toBe(false);
    });
  });
});
