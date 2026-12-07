import { describe, it, expect, beforeEach, vi } from 'vitest';
import { LocalStorageRepository } from '@/services/DataRepository';
import { createProjectStore } from '@/services/projectStore';
import { STARTING_TEMPLATES } from '@/services/templates';
import {
  APP_DATA_BACKUP_KEY,
  APP_DATA_KEY,
  EVENTS_INDEX_KEY,
  LEGACY_APP_DATA_BACKUP_KEY,
  LEGACY_APP_DATA_KEY,
  eventDataKey,
} from '@/lib/storageKeys';
import { CURRENT_VERSION } from '@/utils/migrations';
import type { Guest } from '@/types/seating';

const guest = (id: string): Guest =>
  ({ id, fullName: id, firstName: id, lastName: '', party: '', mealSelection: '' }) as Guest;
const legacy = (id: string) =>
  JSON.stringify({
    version: CURRENT_VERSION,
    lastModified: 0,
    tables: [],
    guests: [guest(id)],
    assets: [],
  });

describe('legacy key migration', () => {
  beforeEach(() => localStorage.clear());

  it('copies the old project and backup keys to the default event, then removes them', () => {
    localStorage.setItem(LEGACY_APP_DATA_KEY, legacy('old'));
    localStorage.setItem(LEGACY_APP_DATA_BACKUP_KEY, 'raw-backup');
    const data = new LocalStorageRepository().loadAppData();
    expect(data.guests[0].id).toBe('old');
    expect(localStorage.getItem(APP_DATA_KEY)).toBe(legacy('old'));
    expect(localStorage.getItem(APP_DATA_BACKUP_KEY)).toBe('raw-backup');
    expect(localStorage.getItem(LEGACY_APP_DATA_KEY)).toBeNull();
    expect(localStorage.getItem(LEGACY_APP_DATA_BACKUP_KEY)).toBeNull();
  });

  it('never overwrites an existing new key', () => {
    localStorage.setItem(APP_DATA_KEY, legacy('new'));
    localStorage.setItem(LEGACY_APP_DATA_KEY, legacy('old'));
    expect(new LocalStorageRepository().loadAppData().guests[0].id).toBe('new');
    expect(localStorage.getItem(LEGACY_APP_DATA_KEY)).toBe(legacy('old'));
  });

  it('keeps the old key when the copy cannot be written', () => {
    localStorage.setItem(LEGACY_APP_DATA_KEY, legacy('old'));
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    new LocalStorageRepository().loadAppData();
    spy.mockRestore();
    expect(localStorage.getItem(LEGACY_APP_DATA_KEY)).toBe(legacy('old'));
  });
});

describe('events', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });

  it('starts with one implicit "My Event"', () => {
    const store = createProjectStore(new LocalStorageRepository());
    expect(store.getSnapshot().events).toEqual([{ id: 'main', name: 'My Event' }]);
  });

  it('switch flushes pending edits, loads the other event, resets undo', () => {
    const repo = new LocalStorageRepository();
    const store = createProjectStore(repo);
    store.update((d) => ({ ...d, guests: [guest('a')] }));
    store.createEvent('Second');
    const second = store.getSnapshot().activeEventId;
    expect(second).not.toBe('main');
    expect(store.getSnapshot().data.guests).toHaveLength(0);
    expect(store.getSnapshot().canUndo).toBe(false);
    // 'a' was flushed to the first event before the switch
    expect(JSON.parse(localStorage.getItem(APP_DATA_KEY)!).guests[0].id).toBe('a');

    store.update((d) => ({ ...d, guests: [guest('b')] }));
    store.switchEvent('main');
    expect(store.getSnapshot().data.guests.map((g) => g.id)).toEqual(['a']);
    expect(JSON.parse(localStorage.getItem(eventDataKey(second))!).guests[0].id).toBe('b');
    // active event survives a restart
    expect(new LocalStorageRepository().getActiveEventId()).toBe('main');
  });

  it('rename and delete; the last event cannot be deleted', () => {
    const store = createProjectStore(new LocalStorageRepository());
    expect(store.deleteEvent('main')).toBe(false);
    store.createEvent('Two');
    const two = store.getSnapshot().activeEventId;
    store.renameEvent(two, 'Gala');
    expect(store.getSnapshot().events.map((e) => e.name)).toEqual(['My Event', 'Gala']);
    expect(store.deleteEvent(two)).toBe(true);
    expect(store.getSnapshot().activeEventId).toBe('main');
    expect(localStorage.getItem(eventDataKey(two))).toBeNull();
    expect(JSON.parse(localStorage.getItem(EVENTS_INDEX_KEY)!).events).toHaveLength(1);
    expect(store.deleteEvent('main')).toBe(false);
  });

  it('deleting a non-active event keeps pending edits on the active one', () => {
    const store = createProjectStore(new LocalStorageRepository());
    store.createEvent('Two');
    const two = store.getSnapshot().activeEventId;
    store.switchEvent('main');
    store.update((d) => ({ ...d, guests: [guest('keep')] }));
    store.deleteEvent(two);
    expect(store.getSnapshot().data.guests).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(APP_DATA_KEY)!).guests[0].id).toBe('keep');
  });

  it('each event has its own write-once backup', () => {
    localStorage.setItem(APP_DATA_KEY, '{bad');
    const repo = new LocalStorageRepository();
    repo.loadAppData();
    expect(localStorage.getItem(APP_DATA_BACKUP_KEY)).toBe('{bad');
    const id = repo.createEvent('B')!;
    repo.setActiveEvent(id);
    localStorage.setItem(eventDataKey(id), '{worse');
    repo.loadAppData();
    expect(localStorage.getItem(repo.activeBackupKey())).toBe('{worse');
    expect(localStorage.getItem(APP_DATA_BACKUP_KEY)).toBe('{bad');
  });

  it('exportJson/importJson act on the active event', () => {
    const store = createProjectStore(new LocalStorageRepository());
    store.update((d) => ({ ...d, guests: [guest('m')] }));
    const json = store.exportJson();
    store.createEvent('Two');
    expect(store.importJson(json).success).toBe(true);
    expect(store.getSnapshot().data.guests[0].id).toBe('m');
    store.switchEvent('main');
    expect(store.getSnapshot().data.guests[0].id).toBe('m');
  });
});

describe('templates', () => {
  beforeEach(() => localStorage.clear());

  it.each(STARTING_TEMPLATES.map((t) => [t.name, t] as const))(
    '%s survives a save/load round trip',
    (_n, t) => {
      const repo = new LocalStorageRepository();
      const store = createProjectStore(repo);
      store.applyTemplate(t.build());
      store.flush();
      const loaded = repo.loadAppData();
      expect(loaded.tables.length).toBeGreaterThan(0);
      expect(loaded.tables.every((x) => x.guests.length === 0)).toBe(true);
      expect(loaded.assets.length).toBeGreaterThan(0);
    },
  );

  it('applyTemplate is ignored on a project that already has tables', () => {
    const store = createProjectStore(new LocalStorageRepository());
    store.applyTemplate(STARTING_TEMPLATES[0].build());
    const before = store.getSnapshot().data;
    store.applyTemplate(STARTING_TEMPLATES[1].build());
    expect(store.getSnapshot().data).toBe(before);
  });
});
