/**
 * Real-browser drag checks for same-table reorder (invariant 9: jsdom can't cover native DnD).
 * Run alone with `npm run test:e2e:drag`.
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures/app-fixture';
import { buildAppData, createGuest, createTable, resetIdCounter } from '../fixtures/test-data';

const removeLabels = (page: Page) =>
  page
    .getByRole('button', { name: /^Remove .* from table$/ })
    .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));

const seed = () => {
  resetIdCounter();
  const table = createTable();
  table.guests = [
    createGuest({ fullName: 'Ann Adams', party: 'Adams' }),
    createGuest({ fullName: 'Al Adams', party: 'Adams' }),
    createGuest({ fullName: 'Bo Brown', party: 'Brown' }),
  ];
  return buildAppData({ tables: [table] });
};

test.describe('Same-table drag reorder', () => {
  test('By Party: dropping a party on another moves it ahead, and Ctrl+Z undoes it', async ({
    app,
  }) => {
    await app.seedAndGoto(seed(), '/seat-assignments');
    const { page } = app;
    const removeButtons = page.getByRole('button', { name: /^Remove .* from table$/ });
    const partyRow = (name: string) =>
      page.locator('[draggable="true"]', { has: page.getByLabel(`Remove ${name} from table`) });

    await expect(removeButtons.first()).toHaveAccessibleName('Remove Adams from table');

    await partyRow('Brown').dragTo(partyRow('Adams'));
    await expect(removeButtons.first()).toHaveAccessibleName('Remove Brown from table');

    await page.locator('body').click({ position: { x: 1, y: 1 } });
    await page.keyboard.press('Control+z');
    await expect(removeButtons.first()).toHaveAccessibleName('Remove Adams from table');
  });

  test('By Guest: dropping into the middle of a party asks before splitting it, then reorders on confirm', async ({
    app,
  }) => {
    await app.seedAndGoto(seed(), '/seat-assignments');
    const { page } = app;
    await page.getByRole('button', { name: /by guest/i }).click();
    const seatRow = (name: string) =>
      page.locator('[draggable="true"]', { has: page.getByLabel(`Remove ${name} from table`) });

    await seatRow('Bo Brown').dragTo(seatRow('Al Adams'));
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('Splitting up the Adams?');

    await dialog.getByRole('button', { name: /seating chart villain/i }).click();
    await expect(dialog).toBeHidden();
    await expect
      .poll(() => removeLabels(page))
      .toEqual([
        'Remove Ann Adams from table',
        'Remove Bo Brown from table',
        'Remove Al Adams from table',
      ]);
  });
});
