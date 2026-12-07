# Critical Invariants

One scannable page of non-obvious rules that will quietly break things if violated. Read before touching any area you don't already know.

Each item has a pointer to the authoritative file or doc where the real detail lives. If you change behavior in one of these areas, update this page.

---

## 1. Context provider order

```
TooltipProvider
  AppDataProvider          — loads from localStorage; single source of truth
    ColorThemeProvider
      MealOptionsProvider
        SeatingDataProvider  — tables, guests, ASSETS (slice updaters push up)
          AssignmentProvider — the one capacity-confirm modal; assign toast carries Undo
            UIStateProvider  — selection, zoom/pan (single-selection invariant)
              RoomProvider   — outline, border, reference scale (slice updater)
```

- `AppDataProvider` **must** wrap `SeatingDataProvider` and `RoomProvider` — both read the store snapshot and write via `updateData(fn)` / `updateSettings(fn)`.
- `SeatingDataProvider` must wrap `UIStateProvider` (selection needs table/asset IDs it references).
- Don't shuffle without reading the store wiring in `AppDataProvider.tsx`.

→ [architecture.md](architecture.md)

## 2. Single-selection invariant

`UIStateContext.selectedTableId` and `selectedAssetId` are **mutually exclusive**.

- `selectTable(id)` auto-clears `selectedAssetId`.
- `selectAsset(id)` auto-clears `selectedTableId`.
- Renderers rely on this to decide which set of handles/pills to show.

→ [room-assets.md](room-assets.md) §Selection invariant

## 3. Coordinate systems (pixel vs percent)

Two systems live side by side on the seating canvas:

| Data                                           | Coordinate system             |
| ---------------------------------------------- | ----------------------------- |
| `table.x`, `table.y`, `asset.x`, `asset.y`     | canvas-space **pixels**       |
| `roomOutline.x/y/width/height`, `roomBorder.*` | **percent** of canvas (0–100) |

Mouse events go through `screenToCanvas(clientX, clientY, canvasRect)` in `src/components/seating/utils/coordinates.ts` — always use it instead of computing offsets off a layer wrapper.

`useRescaleTablesOnResize` in `SeatingCanvas.tsx` scales table pixel coords when the canvas box changes. Any new layer that stores pixel coords needs a parallel rescale or it drifts after resize.

→ [seating-canvas.md](seating-canvas.md) Rule 3 · Rule 5

## 4. Canvas layer structure

Every child of the transform div must be `absolute inset-0` — **never** `relative h-full`. Two `relative h-full` siblings silently stack in block flow and disappear below the visible area.

Layer wrappers are `pointer-events-none`; interactive children re-enable with `pointer-events-auto`. Without this, the topmost wrapper eats clicks meant for layers below.

→ [seating-canvas.md](seating-canvas.md) Rules 1–5

## 5. Single-write-path persistence

The project store (`src/services/projectStore.ts`, owned by `AppDataProvider`) is the **only** writer to localStorage for `AppData`. `SeatingDataProvider` keeps no copy: it reads tables/guests/assets from the store and every operation is `updateData(data => ...)` over the pure `seatingModel` functions, so each op sees the latest data (two ops in one tick compose; a CSV import's `addGuest` loop merges `Smith`/`smith`). `RoomProvider` reads `settings` straight from the store and writes via `updateSettings(fn)`. A 300 ms debounce coalesces writes; `pagehide` / tab-hidden flushes it.

- Export and import go through `useAppData().exportJson()` / `importJson()`: both flush first, and a successful import reloads memory so a stale pending save can't overwrite it.
- Anything that wipes localStorage wholesale must call `discardPending()` first, or the unload flush writes the old project back. Prefer `resetProject()` (blanks only the active event, undoable) — a wholesale clear deletes every event.
- **Multiple events.** Each event's `AppData` lives under its own key; the index lists them. The active event id is held per repository instance (per tab) and stays bound until a load, so another tab switching or deleting can't redirect this tab's saves: `saveAppData` refuses an event that is no longer in the index, and the store reloads (dropping that event's pending edit). Event and import writes return success; surface a failure. `switchEvent` / `createEvent` flush first, then `reload()` (undo history resets); deleting the active event drops its pending edit. The last event can't be deleted. Templates (`src/services/templates.ts`) apply only to a project with no tables/assets.
- Color theme and meal options are per-device preferences under their own keys (`COLOR_THEME_KEY`, `MEAL_OPTIONS_KEY`); their providers write them directly via `defaultRepository`, outside the project store. Import restores the theme only.
- Load and import share `normalizeAppData` in `DataRepository.ts`; demo fixtures live in `src/services/demoData.ts`.
- `saveAppData` returns success; the store exposes it as `saveFailed` (StorageBanner warns) and exports its **in-memory** data, never a storage re-read. Any load fallback (parse, version, size, or a slice reset) first copies the raw text to the active event's backup key (`eventBackupKey(id)`, write-once per event: an existing backup is kept) before the next save can overwrite it.
- Never call `defaultRepository.saveAppData` / `importConfiguration` from components (lint-enforced).
- Components and pages write seating data through the `useSeatingData()` operations, never raw `updateData` (lint-enforced): the ops carry party-name merging, capacity blocks and table-delete safety.

→ [architecture.md](architecture.md) §Data Flow · `src/contexts/AppDataProvider.tsx`

## 6. Storage keys are centralized

All `localStorage` keys live in `src/lib/storageKeys.ts`. Don't inline new keys in components — collisions are silent, and a central registry is the only way to audit what gets persisted.

Project data: `yourday-events` (index `{ activeId, events }`; absent = one implicit `main` event), `yourday-event-{id}` and `yourday-event-{id}-backup`. `LocalStorageRepository.loadAppData` migrates the pre-events `lovable-seating-app-data` (+ `-backup`) to the `main` event once, removing the old key only after the copy reads back identical, and never overwrites an existing new key.

Always read/write through `safeLocalStorage` (in `src/lib/safeStorage.ts`), never raw `localStorage` (lint-enforced). The wrapper guards against SSR + quota errors.

## 7. safeLocalStorage + JSON primitives

`safeLocalStorage.setItem` enforces the 5 MB cap **only on JSON objects**. Primitives (`"true"`, `"1"`, `"false"`, plain strings) bypass size validation so single-flag writes don't get rejected by `validateStorageData`.

If you change `setItem`, the two pathways to preserve:

1. Non-JSON strings pass through (caught by `JSON.parse` throw).
2. JSON primitives pass through (explicit `typeof parsed === 'object'` check).

Only objects hit `validateStorageData`. Break this and coach-mark / first-run flags silently fail to save.

→ `src/lib/safeStorage.ts`

## 8. Party name matching is case-insensitive

Parties group on a normalized key. **Never compare `guest.party` with `===` directly** — use `samePartyName(a, b)` / `partyKey(name)` from `src/utils/partyUtils.ts`. Raw equality treats `"Smith Family"` and `"smith family"` as different parties and splits them across the UI.

All downstream party utilities (`getPartyAssignmentStatus`, `getEnhancedPartiesFromGuests`) already route through `samePartyName`. Assign / unassign / reorder / drop-preview transitions live in the pure `src/utils/seatingModel.ts`; `addGuest` and `updateGuest` canonicalize `party` to the casing already in use via `canonicalPartyName`. Add new party logic there, not in components.

→ `src/utils/partyUtils.ts` · `src/utils/seatingModel.ts`

## 9. Drag-and-drop data contract

Drag payloads go through a typed `DragData` union in `src/types/dragDrop.ts` (`encodeDragData` / `parseDragData` / `reorderPartyName` live beside it):

```typescript
{ type: 'guest', guestId, sourceTableId?, partyName? }
{ type: 'party', partyName, partySize?, sourceTableId? }
```

Always start drags via the helpers in `src/utils/dragUtils.ts` (`startGuestDrag`, `startPartyDrag`). Never set `dataTransfer.setData` directly (lint-enforced) — the drop handler reads only `application/json` and can't validate an ad-hoc payload. (`text/plain` is still set, for browsers that refuse a drag without it; nothing reads it.)

Changes to `dragDrop.ts`, `dragUtils.ts`, `TableCard` or `TableVisualCard` need a real-browser drag check (jsdom can't cover it): run `npm run test:e2e:drag` and extend `tests/e2e/functional/drag-reorder.spec.ts` when you add a drag path.

`parseDragData(jsonString)` returns the typed value or `null`; handlers should check for `null` before using it.

Every drop onto a table and every "assign to table" menu goes through `useTableAssignment()` — `dropOnTable(e, tableId)` or `assign(data, tableId)` — backed by `AssignmentProvider`. It owns capacity rules, the single `CapacityModal`, the success toast and undo. Don't render a second `CapacityModal` or call `moveGuests` directly for a user-initiated assign.

## 10. Demo data replaces state

`loadDemoData()` in `SeatingDataContext` **overwrites** tables and guests with the `DEMO_*` fixtures in `demoData.ts`. Assets are **not** reset — they survive the load. There is no confirmation and no merge, but it goes through `updateData`, so Ctrl/Cmd+Z undoes it. Only call it from the homepage's "Try it with Demo Data" entry point — wiring it to any other button will silently wipe real projects.

Undo/redo is app-wide and lives in the project store: a 50-deep stack of previous `AppData` snapshots, pushed by every `update`. Updates within 400 ms of each other share one step (a drag emits one update per pointermove). `reload()` (import, event switch, cross-tab write to the active event) clears the history. Undo/Redo buttons live in `TopNavbar` (every page). Per-device prefs (theme, meal options) are outside the store and not undoable. Keyboard handler: `AppDataProvider`.

## 11. Guest import is pure

`src/services/guestImportService.ts` has **no side effects** — `processGuestImport` returns the whole change (`newGuests`, `updates`, `seats`: matching by name + party, in-file duplicates, party casing, seating), and the caller applies it once with `importGuests`. Don't re-match or re-decide in the modal. Don't add a save inside the service; the test suite relies on its purity and the import flow elsewhere assumes the service is safe to re-run.

Columns are **positional** (`src/lib/fileUtils.ts`): First, Last, Party, Meal, Table, Allergies, Dietary Notes, RSVP — the same order `guestExportUtils.ts` writes, so export → import round-trips. A header row is detected and skipped, not used for mapping. `processGuestImport` takes the current tables as read-only input to resolve the `Table` column (case-insensitive, trimmed); unmatched names and full tables (at `maxChairs`) leave the guest where they were and are counted in the result.

Declined guests (`rsvpStatus === 'declined'`) stay visible (greyed) but are excluded from totals, meal counts and the unassigned list — filter with `withoutDeclined` / `seatingTotals` from `utils/seatingModel.ts`. `planAssignment` never newly seats a declined guest; unassigning a party still carries them.

**Seat counts** come from `lib/capacityChecker.ts`: `seatsToDraw` (default chairs, plus one per extra guest), `seatsFree` (up to `maxChairs`), `occupancyState`. Don't compare against `table.capacity`; it is a stored field that nothing in the UI changes.

## 12. React Compiler + manual memoization

The project uses React 19's compiler. Manual `useCallback` / `useMemo` can **fight** auto-memoization when deps reference refs (e.g. `wasDragged.current`). The compiler emits "Compilation Skipped" warnings when it detects a mismatch and silently opts that component out of optimization.

Rule of thumb: if a handler only uses a stable ref and a few simple values, drop the manual `useCallback` and let the compiler do it. The current baseline is **0 warnings** — any new "Compilation Skipped" warning means you've accidentally re-introduced the conflict.

→ `eslint.config.js` · `src/components/seating/table/SeatingTable.tsx` (onMouseUp, for the pattern)

## 13. Complexity cap has scoped overrides

`complexity: ['warn', { max: 15 }]` globally, bumped to `25` for `src/pages/**` and `src/components/common/UnifiedAssignmentPanel.tsx` via `eslint.config.js` override. Page-level containers with stage/mode branching legitimately exceed 15; leaf functions must not. Refactor before adding new paths into the override list.

## 14. Console hygiene

Production (via `oxc.pure`) strips `console.log`, `console.debug`, `console.info`, `console.warn`. Only `console.error` survives. ESLint's `no-console` enforces the same: only `error` and `warn` are allowed in source. Don't rely on `console.log` for anything user-observable in production.

## 15. TypeScript is pinned to 6.x

`typescript-eslint` doesn't support TypeScript 7, so a major bump breaks `npm run lint`. Keep `typescript` on `^6` until it does; run `npm run check` after any dependency update.

## 16. Test harness quirks

- jsdom has no `ResizeObserver` — tests that mount the canvas or room-setup wizard must stub it (see `RoomAssetFlow.test.tsx` `beforeAll`).
- The async `dragUtils.test.ts` emits a harmless jsdom `NotFoundError` during teardown; known noise, not a regression.
- Playwright visual snapshots are platform-stamped (`chromium-win32.png`) — running on macOS / Linux will produce diffs. Regenerate via `npm run test:e2e -- --update-snapshots` on your target CI platform before merging.

---

## Updating this doc

If you change one of the behaviors above, update the matching section here **in the same commit**. Prefer linking to authoritative files over duplicating explanations — this page is an index, not a source of truth.
