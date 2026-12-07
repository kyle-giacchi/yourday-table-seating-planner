# Coding standards (review)

Judgement calls a reviewer checks on every diff. Mechanical rules live in `eslint.config.js`; brittle integrations live in [docs/invariants.md](docs/invariants.md).

## Store updaters are pure

A function passed to `updateData(fn)` / `updateSettings(fn)` / `store.update(fn)`:

- returns the **same reference** when nothing changes, so the store records no undo step and keeps redo;
- has **no side effects** (toasts, selection changes, navigation). Decide inside, act outside: return the data, then fire the toast from the caller.

## Recovery is in-app

Every user-facing error or warning names an action the user can take inside the app (a button, a menu item, a page). Browser consoles, devtools and storage inspectors are not recovery paths.
