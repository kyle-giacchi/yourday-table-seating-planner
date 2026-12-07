import {
  validateStorageData,
  safeJSONParse,
  validateColorTheme,
  validateAppSettings,
  sanitizeGuestData,
} from '@/lib/security';
import { safeLocalStorage } from '@/lib/safeStorage';
import type { AppData, ColorTheme } from '@/types/appData';
import { CURRENT_VERSION, migrateData } from '@/utils/migrations';
import {
  ConfigImportSchema,
  GuestSchema,
  TableSchema,
  RoomAssetSchema,
  type ParsedConfigImport,
} from '@/schemas/appData';
import {
  APP_DATA_KEY,
  APP_DATA_BACKUP_KEY,
  COLOR_THEME_KEY,
  MEAL_OPTIONS_KEY,
  DEFAULT_EVENT_ID,
  EVENTS_INDEX_KEY,
  LEGACY_APP_DATA_KEY,
  LEGACY_APP_DATA_BACKUP_KEY,
  eventBackupKey,
  eventDataKey,
} from '@/lib/storageKeys';
import { generateId } from '@/lib/idGenerator';

export interface EventMeta {
  id: string;
  name: string;
}

interface EventsIndex {
  activeId: string;
  events: EventMeta[];
}

export const DEFAULT_EVENT_NAME = 'My Event';

// Re-export MealOptionItem so contexts can import it from here
export interface MealOptionItem {
  value: string;
  label: string;
}

// --- Repository Interface ---

export interface DataRepository {
  // App data (tables, guests, settings)
  loadAppData(): AppData;
  /** Returns false when nothing was written (validation, quota, size cap). */
  saveAppData(data: AppData): boolean;
  /** True when the last loadAppData fell back (fully or partly) and kept the raw text under APP_DATA_BACKUP_KEY. */
  readonly backedUpOnLoad: boolean;

  // Events: each has its own data + backup key. Active event is per instance (per tab).
  listEvents(): EventMeta[];
  getActiveEventId(): string;
  /** Storage key holding the active event's backup text. */
  activeBackupKey(): string;
  setActiveEvent(id: string): void;
  /** Creates (does not activate) an event; `data` seeds it. Returns the new id, or null if not written. */
  createEvent(name: string, data?: AppData): string | null;
  renameEvent(id: string, name: string): boolean;
  /** Removes an event and its stored data. False if it is the last one or nothing was written. */
  deleteEvent(id: string): boolean;

  // Color theme
  loadTheme(): ColorTheme | null;
  saveTheme(theme: ColorTheme): void;

  // Meal options
  loadMealOptions(): MealOptionItem[] | null;
  saveMealOptions(options: MealOptionItem[]): void;

  // Config import/export (serialized JSON strings)
  exportConfiguration(appData: AppData): string;
  importConfiguration(jsonString: string): { success: boolean; error?: string };
}

// --- Constants ---

// Re-exported under the legacy `STORAGE_KEY` alias for existing consumers/tests.
export { APP_DATA_KEY as STORAGE_KEY, COLOR_THEME_KEY, MEAL_OPTIONS_KEY } from '@/lib/storageKeys';

export const DEFAULT_MEAL_OPTIONS: MealOptionItem[] = [
  { value: 'No Meal Selected', label: 'No Meal Selected' },
  { value: 'Chicken', label: 'Chicken' },
  { value: 'Beef', label: 'Beef' },
  { value: 'Vegetarian', label: 'Vegetarian' },
  { value: 'Vegan', label: 'Vegan' },
  { value: 'Fish', label: 'Fish' },
];

export const createEmptyAppData = (): AppData => ({ ...DEFAULT_DATA, lastModified: Date.now() });

const DEFAULT_DATA: AppData = {
  version: CURRENT_VERSION,
  lastModified: Date.now(),
  tables: [],
  guests: [],
  assets: [],
  settings: {
    roomOutline: {
      x: 25,
      y: 20,
      width: 50,
      height: 50,
      realWorldWidth: 20,
      realWorldHeight: 20,
      isVisible: true,
    },
    roomBorder: {
      x: 20,
      y: 15,
      width: 60,
      height: 60,
      realWorldWidth: 20,
      realWorldHeight: 20,
      isVisible: false,
    },
    backgroundImage: {
      backgroundImage: null,
      imageOpacity: 0.3,
    },
    isReferenceLocked: false,
  },
};

/**
 * Validate each slice of an AppData payload individually. Corrupt slices are
 * replaced with an empty array (or defaults for settings) so that unrelated
 * data isn't wiped by a single bad entry. Logs to console so we can spot
 * migrations / corruption in the wild.
 */
const validateAppDataSlices = (data: AppData, onReset?: () => void): AppData => {
  const tableCheck = TableSchema.array().safeParse(data.tables);
  const guestCheck = GuestSchema.array().safeParse(data.guests);
  const assetCheck = RoomAssetSchema.array().safeParse(data.assets ?? []);

  const result: AppData = { ...data };
  if (!tableCheck.success || !guestCheck.success || !assetCheck.success) onReset?.();

  if (!tableCheck.success) {
    console.error(
      'Invalid tables slice in storage — resetting tables:',
      tableCheck.error.issues[0],
    );
    result.tables = [];
  }
  if (!guestCheck.success) {
    console.error(
      'Invalid guests slice in storage — resetting guests:',
      guestCheck.error.issues[0],
    );
    result.guests = [];
  }
  if (!assetCheck.success) {
    console.error(
      'Invalid assets slice in storage — resetting assets:',
      assetCheck.error.issues[0],
    );
    result.assets = [];
  }

  return result;
};

/** Shared tail of load and import: settings fallback, legacy assets, per-slice validation. */
const normalizeAppData = (data: AppData, onReset?: () => void): AppData => {
  const settings =
    data.settings && validateAppSettings(data.settings) ? data.settings : DEFAULT_DATA.settings;
  return validateAppDataSlices(
    {
      ...data,
      settings,
      assets: Array.isArray(data.assets) ? data.assets : [],
    },
    onReset,
  );
};

type ImportedGuest = ParsedConfigImport['guests'][number];

/** Sanitize user-controlled strings so XSS payloads in exported JSON can't round-trip back in. */
const sanitizeImportedGuest = <G extends ImportedGuest>(g: G): G => ({
  ...g,
  ...sanitizeGuestData({
    firstName: g.firstName,
    lastName: g.lastName,
    fullName: g.fullName,
    party: g.party,
    mealSelection: g.mealSelection,
  }),
});

// --- localStorage Implementation ---

const sanitizeImportedGuests = (guests: Parameters<typeof sanitizeImportedGuest>[0][] = []) =>
  guests.map(sanitizeImportedGuest);

export class LocalStorageRepository implements DataRepository {
  // -- App Data --

  backedUpOnLoad = false;

  // -- Events --

  /** Active id for this instance (tab). Not re-read from storage, so another tab switching can't redirect our saves. */
  private activeId: string | null = null;

  /** Copy the pre-events keys to the default event once; remove the old key only after a verified copy. */
  private migrateLegacy(): void {
    for (const [from, to] of [
      [LEGACY_APP_DATA_KEY, APP_DATA_KEY],
      [LEGACY_APP_DATA_BACKUP_KEY, APP_DATA_BACKUP_KEY],
    ] as const) {
      const raw = safeLocalStorage.getItem(from);
      if (raw === null || safeLocalStorage.getItem(to) !== null) continue;
      if (safeLocalStorage.setItem(to, raw) && safeLocalStorage.getItem(to) === raw) {
        safeLocalStorage.removeItem(from);
      }
    }
  }

  private readIndex(): EventsIndex {
    const fallback: EventsIndex = {
      activeId: DEFAULT_EVENT_ID,
      events: [{ id: DEFAULT_EVENT_ID, name: DEFAULT_EVENT_NAME }],
    };
    const raw = safeLocalStorage.getItem(EVENTS_INDEX_KEY);
    const parsed = raw ? safeJSONParse<Partial<EventsIndex>>(raw) : null;
    const events = Array.isArray(parsed?.events)
      ? parsed.events.filter((e) => e && typeof e.id === 'string' && typeof e.name === 'string')
      : [];
    if (events.length === 0) return fallback;
    const activeId = events.some((e) => e.id === parsed?.activeId)
      ? parsed!.activeId!
      : events[0].id;
    return { activeId, events };
  }

  private writeIndex(index: EventsIndex): boolean {
    return safeLocalStorage.setItem(EVENTS_INDEX_KEY, JSON.stringify(index));
  }

  listEvents(): EventMeta[] {
    return this.readIndex().events;
  }

  /** Stays bound once resolved, even if the event is deleted elsewhere; only a load rebinds. */
  getActiveEventId(): string {
    return (this.activeId ??= this.readIndex().activeId);
  }

  private exists(id: string): boolean {
    return this.listEvents().some((e) => e.id === id);
  }

  activeBackupKey(): string {
    return eventBackupKey(this.getActiveEventId());
  }

  setActiveEvent(id: string): void {
    const index = this.readIndex();
    if (!index.events.some((e) => e.id === id)) return;
    this.activeId = id;
    this.writeIndex({ ...index, activeId: id });
  }

  createEvent(name: string, data?: AppData): string | null {
    const index = this.readIndex();
    const id = generateId('event');
    const seeded =
      !data ||
      safeLocalStorage.setItem(
        eventDataKey(id),
        JSON.stringify({ ...data, lastModified: Date.now() }),
      );
    if (seeded && this.writeIndex({ ...index, events: [...index.events, { id, name }] })) return id;
    safeLocalStorage.removeItem(eventDataKey(id));
    return null;
  }

  renameEvent(id: string, name: string): boolean {
    const index = this.readIndex();
    return this.writeIndex({
      ...index,
      events: index.events.map((e) => (e.id === id ? { ...e, name } : e)),
    });
  }

  deleteEvent(id: string): boolean {
    const index = this.readIndex();
    if (index.events.length <= 1 || !index.events.some((e) => e.id === id)) return false;
    const events = index.events.filter((e) => e.id !== id);
    const active = this.getActiveEventId();
    const next = active === id ? events[0].id : active;
    if (!this.writeIndex({ activeId: next, events })) return false;
    this.activeId = next;
    safeLocalStorage.removeItem(eventDataKey(id));
    safeLocalStorage.removeItem(eventBackupKey(id));
    return true;
  }

  /**
   * Keep the original text before a fallback lets the next save overwrite it.
   * Only writes when the backup key is empty, so the first (earliest) backup
   * survives repeated failures; shortcut: no rotation, clear it by hand once recovered.
   */
  private backup(raw: string): void {
    const key = this.activeBackupKey();
    if (safeLocalStorage.getItem(key) !== null) {
      this.backedUpOnLoad = true;
      return;
    }
    if (safeLocalStorage.setItem(key, raw)) this.backedUpOnLoad = true;
  }

  loadAppData(): AppData {
    this.backedUpOnLoad = false;
    this.migrateLegacy();
    if (this.activeId && !this.exists(this.activeId)) this.activeId = null;
    const stored = safeLocalStorage.getItem(eventDataKey(this.getActiveEventId()));
    try {
      if (!stored) return DEFAULT_DATA;

      const data = safeJSONParse<AppData>(stored);

      if (!data) {
        console.error('Failed to parse stored app data -- returning defaults');
        this.backup(stored);
        return DEFAULT_DATA;
      }

      if (!validateStorageData(data)) {
        this.backup(stored);
        return DEFAULT_DATA;
      }

      // Run incremental migrations if the version is not current
      if (data.version !== CURRENT_VERSION) {
        const migrated = migrateData(data);

        if (!migrated) {
          // Unknown version with no migration path -- fall back to defaults
          this.backup(stored);
          return DEFAULT_DATA;
        }

        const normalized = normalizeAppData(migrated, () => this.backup(stored));
        // Persist migrated data so we don't re-run migrations on every load
        this.saveAppData(normalized);
        return normalized;
      }

      return normalizeAppData(data, () => this.backup(stored));
    } catch (error) {
      console.error('Failed to load app data:', error);
      if (stored) this.backup(stored);
      return DEFAULT_DATA;
    }
  }

  saveAppData(data: AppData): boolean {
    try {
      if (!validateStorageData(data)) {
        console.error('Data validation failed, cannot save');
        return false;
      }

      const id = this.getActiveEventId();
      if (!this.exists(id)) return false; // deleted in another tab

      const dataToSave = {
        ...data,
        lastModified: Date.now(),
      };

      const success = safeLocalStorage.setItem(eventDataKey(id), JSON.stringify(dataToSave));
      if (!success) {
        console.error('Failed to save app data');
      }
      return success;
    } catch (error) {
      // Save failure (quota, serialization, etc.) — surfaced to console.
      // localStorage is a best-effort cache; data remains in memory and the
      // user can retry on the next interaction that triggers a save.
      console.error('Failed to save app data:', error);
      return false;
    }
  }

  // -- Color Theme --

  loadTheme(): ColorTheme | null {
    try {
      const saved = safeLocalStorage.getItem(COLOR_THEME_KEY);
      if (!saved) return null;

      const parsed = safeJSONParse<ColorTheme>(saved);
      if (parsed !== null && validateColorTheme(parsed)) {
        return parsed;
      }

      // Invalid theme data -- clean up
      if (parsed !== null) {
        safeLocalStorage.removeItem(COLOR_THEME_KEY);
      }
      return null;
    } catch {
      return null;
    }
  }

  saveTheme(theme: ColorTheme): void {
    try {
      if (!validateColorTheme(theme)) {
        return;
      }
      safeLocalStorage.setItem(COLOR_THEME_KEY, JSON.stringify(theme));
    } catch {
      // Non-critical -- ignore
    }
  }

  // -- Meal Options --

  loadMealOptions(): MealOptionItem[] | null {
    const saved = safeLocalStorage.getItem(MEAL_OPTIONS_KEY);
    if (!saved) return null;

    try {
      const parsed = safeJSONParse<MealOptionItem[]>(saved);
      if (!parsed || !Array.isArray(parsed)) return null;

      const validSaved = parsed.filter(
        (item) => item && typeof item.value === 'string' && typeof item.label === 'string',
      );

      if (validSaved.length === 0) return null;
      return validSaved;
    } catch {
      return null;
    }
  }

  saveMealOptions(options: MealOptionItem[]): void {
    safeLocalStorage.setItem(MEAL_OPTIONS_KEY, JSON.stringify(options));
  }

  // -- Config Import/Export --

  exportConfiguration(appData: AppData): string {
    let colorTheme: ColorTheme | null = null;
    try {
      colorTheme = this.loadTheme();
    } catch {
      // Non-critical
    }

    const completeConfig = {
      ...appData,
      colorTheme,
      exportDate: new Date().toISOString(),
      lastModified: Date.now(),
    };

    return JSON.stringify(completeConfig, null, 2);
  }

  importConfiguration(jsonString: string): { success: boolean; error?: string } {
    try {
      const raw = safeJSONParse<unknown>(jsonString);
      if (!raw) {
        return { success: false, error: 'Failed to parse configuration file' };
      }

      // Migrate before the schema check — older exports lack fields the current schema requires.
      const migrated = migrateData(raw);
      if (!migrated) {
        return { success: false, error: 'Unsupported configuration file version' };
      }

      const parsed = ConfigImportSchema.safeParse(migrated);
      if (!parsed.success) {
        const first = parsed.error.issues[0];
        const path = first?.path.join('.') || 'root';
        return {
          success: false,
          error: `Invalid configuration file structure (${path}: ${first?.message ?? 'unknown'})`,
        };
      }

      const { colorTheme, exportDate: _exportDate, ...appData } = parsed.data;

      if (!validateStorageData(appData)) {
        return { success: false, error: 'Configuration data failed validation' };
      }

      if (!validateAppSettings(appData.settings)) {
        return {
          success: false,
          error: 'Configuration settings failed validation (invalid room or background data)',
        };
      }

      // Sanitize user-controlled strings on every guest/table in the import
      // so XSS payloads in exported JSON can't round-trip back into the app.
      const cleanedAppData = {
        ...appData,
        guests: sanitizeImportedGuests(appData.guests),
        tables: (appData.tables ?? []).map((t) => ({
          ...t,
          guests: sanitizeImportedGuests(t.guests),
        })),
      };

      if (!this.saveAppData(cleanedAppData as AppData)) {
        return { success: false, error: 'Could not save (browser storage is full or blocked)' };
      }

      if (colorTheme && validateColorTheme(colorTheme)) {
        this.saveTheme(colorTheme as ColorTheme);
      }

      return { success: true };
    } catch {
      return { success: false, error: 'Failed to parse configuration file' };
    }
  }
}

// Singleton default instance for backward compatibility
export const defaultRepository = new LocalStorageRepository();
