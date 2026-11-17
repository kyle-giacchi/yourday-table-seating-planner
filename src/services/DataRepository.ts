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
import { APP_DATA_KEY, COLOR_THEME_KEY, MEAL_OPTIONS_KEY } from '@/lib/storageKeys';

// Re-export MealOptionItem so contexts can import it from here
export interface MealOptionItem {
  value: string;
  label: string;
}

// --- Repository Interface ---

export interface DataRepository {
  // App data (tables, guests, settings)
  loadAppData(): AppData;
  saveAppData(data: AppData): void;

  // Color theme
  loadTheme(): ColorTheme | null;
  saveTheme(theme: ColorTheme): void;

  // Meal options
  loadMealOptions(): MealOptionItem[] | null;
  saveMealOptions(options: MealOptionItem[]): void;

  // Config import/export (serialized JSON strings)
  exportConfiguration(): string;
  importConfiguration(jsonString: string): { success: boolean; error?: string };
}

// --- Constants ---

// Re-exported under the legacy `STORAGE_KEY` alias for existing consumers/tests.
export { APP_DATA_KEY as STORAGE_KEY, COLOR_THEME_KEY, MEAL_OPTIONS_KEY } from '@/lib/storageKeys';

const STORAGE_KEY = APP_DATA_KEY;

export const DEFAULT_MEAL_OPTIONS: MealOptionItem[] = [
  { value: 'No Meal Selected', label: 'No Meal Selected' },
  { value: 'Chicken', label: 'Chicken' },
  { value: 'Beef', label: 'Beef' },
  { value: 'Vegetarian', label: 'Vegetarian' },
  { value: 'Vegan', label: 'Vegan' },
  { value: 'Fish', label: 'Fish' },
];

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
const validateAppDataSlices = (data: AppData): AppData => {
  const tableCheck = TableSchema.array().safeParse(data.tables);
  const guestCheck = GuestSchema.array().safeParse(data.guests);
  const assetCheck = RoomAssetSchema.array().safeParse(data.assets ?? []);

  const result: AppData = { ...data };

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
const normalizeAppData = (data: AppData): AppData => {
  const settings =
    data.settings && validateAppSettings(data.settings) ? data.settings : DEFAULT_DATA.settings;
  return validateAppDataSlices({
    ...data,
    settings,
    assets: Array.isArray(data.assets) ? data.assets : [],
  });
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

export class LocalStorageRepository implements DataRepository {
  // -- App Data --

  loadAppData(): AppData {
    try {
      const stored = safeLocalStorage.getItem(STORAGE_KEY);
      if (!stored) return DEFAULT_DATA;

      const data = safeJSONParse<AppData>(stored);

      if (!data) {
        console.error('Failed to parse stored app data -- returning defaults');
        return DEFAULT_DATA;
      }

      if (!validateStorageData(data)) {
        return DEFAULT_DATA;
      }

      // Run incremental migrations if the version is not current
      if (data.version !== CURRENT_VERSION) {
        const migrated = migrateData(data);

        if (!migrated) {
          // Unknown version with no migration path -- fall back to defaults
          return DEFAULT_DATA;
        }

        const normalized = normalizeAppData(migrated);
        // Persist migrated data so we don't re-run migrations on every load
        this.saveAppData(normalized);
        return normalized;
      }

      return normalizeAppData(data);
    } catch (error) {
      console.error('Failed to load app data:', error);
      return DEFAULT_DATA;
    }
  }

  saveAppData(data: AppData): void {
    try {
      if (!validateStorageData(data)) {
        console.error('Data validation failed, cannot save');
        return;
      }

      const dataToSave = {
        ...data,
        lastModified: Date.now(),
      };

      const success = safeLocalStorage.setItem(STORAGE_KEY, JSON.stringify(dataToSave));
      if (!success) {
        console.error('Failed to save app data');
      }
    } catch (error) {
      // Save failure (quota, serialization, etc.) — surfaced to console.
      // localStorage is a best-effort cache; data remains in memory and the
      // user can retry on the next interaction that triggers a save.
      console.error('Failed to save app data:', error);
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

  exportConfiguration(): string {
    const appData = this.loadAppData();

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
        guests: (appData.guests ?? []).map(sanitizeImportedGuest),
        tables: (appData.tables ?? []).map((t) => ({
          ...t,
          guests: (t.guests ?? []).map(sanitizeImportedGuest),
        })),
      };

      this.saveAppData(cleanedAppData as AppData);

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
