/**
 * Centralized localStorage key registry.
 *
 * All localStorage reads/writes in the app should go through a key defined
 * here. Keeping keys in one place makes collisions obvious, aids grep-ability,
 * and gives us a single chokepoint for future namespacing / migration.
 */

/** Events index: `{ activeId, events: [{ id, name }] }`. Absent = single implicit event. */
export const EVENTS_INDEX_KEY = 'yourday-events';

/** The first event (the pre-events project migrates here). */
export const DEFAULT_EVENT_ID = 'main';

/** Full `AppData` payload for one event (tables, guests, assets, settings, version). */
export const eventDataKey = (id: string) => `yourday-event-${id}`;

/** Raw copy of an event's data text kept when a load had to fall back; write-once per event. */
export const eventBackupKey = (id: string) => `yourday-event-${id}-backup`;

/** Data / backup keys of the default event. */
export const APP_DATA_KEY = eventDataKey(DEFAULT_EVENT_ID);
export const APP_DATA_BACKUP_KEY = eventBackupKey(DEFAULT_EVENT_ID);

/** Pre-events single-project keys; copied to the default event once, then removed. */
export const LEGACY_APP_DATA_KEY = 'lovable-seating-app-data';
export const LEGACY_APP_DATA_BACKUP_KEY = 'lovable-seating-app-data-backup';

/** Selected color theme (persisted `ColorTheme` object). */
export const COLOR_THEME_KEY = 'selected-color-theme';

/** User-defined meal option labels. */
export const MEAL_OPTIONS_KEY = 'meal-options';

/** Whether the user has revealed the Banquet Team Summary demo tab. */
export const DEMO_SUMMARY_UNLOCKED_KEY = 'demo_summary_unlocked';

/** First-run welcome notice acknowledged. */
export const FIRST_RUN_NOTICE_KEY = 'first-run-notice-shown';

/** Drag-to-assign coach mark dismissed. */
export const COACHMARK_DRAG_ASSIGN_KEY = 'coachmark-drag-assign-dismissed';
