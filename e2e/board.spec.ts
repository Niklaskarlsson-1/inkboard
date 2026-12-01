import { expect, test, type Page } from '@playwright/test';

/** Elements on the board, read from the autosave so tests check real state, not pixels. */
async function boardElements(page: Page) {
  await page.waitForTimeout(400); // autosave runs 300 ms after the last change
  return page.evaluate(() => JSON.parse(localStorage.getItem('inkboard:board') ?? '{"elements":[]}').elements as { type: string; label?: string; text?: string; startBinding?: string; endBinding?: string; id: string }[]);
}

async function drag(page: Page, from: [number, number], to: [number, number]) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
  await page.mouse.move(...to, { steps: 4 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('draws a small diagram with shapes, an attached arrow and a label', async ({ page }) => {
  await page.keyboard.press('r');
  await drag(page, [300, 300], [460, 400]);
  await page.keyboard.press('o');
  await drag(page, [700, 290], [880, 410]);
  await page.keyboard.press('a');
  await drag(page, [380, 350], [790, 350]);

  // Label the ellipse by double-clicking it.
  await page.mouse.dblclick(790, 350);
  await page.keyboard.type('Database');
  await page.keyboard.press('Escape');

  const els = await boardElements(page);
  expect(els.map((e) => e.type)).toEqual(['rectangle', 'ellipse', 'arrow']);
  expect(els[2].startBinding).toBe(els[0].id);
  expect(els[2].endBinding).toBe(els[1].id);
  expect(els[1].label).toBe('Database');
  await expect(page.getByRole('img', { name: 'Board with 3 elements' })).toBeVisible();
});

test('undoes and redoes, and keeps the board after a reload', async ({ page }) => {
  await page.keyboard.press('r');
  await drag(page, [300, 300], [400, 400]);
  await page.keyboard.press('d');
  await drag(page, [500, 300], [600, 400]);
  expect(await boardElements(page)).toHaveLength(2);

  await page.keyboard.press('Control+z');
  expect(await boardElements(page)).toHaveLength(1);
  await page.keyboard.press('Control+Shift+z');
  expect(await boardElements(page)).toHaveLength(2);

  await page.reload();
  await expect(page.getByRole('img', { name: 'Board with 2 elements' })).toBeVisible();
});

test('shares a board by link and opens it in a fresh browser', async ({ page, browser, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.keyboard.press('t');
  await page.mouse.click(400, 400);
  await page.keyboard.type('Shared note');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Share' }).click();
  const link = await page.getByRole('textbox', { name: 'Share link' }).inputValue();
  expect(link).toContain('#board=');

  // A brand new browser context has no saved board, so everything must come from the link.
  const other = await browser.newContext();
  const fresh = await other.newPage();
  await fresh.goto(link.replace(/^https?:\/\/[^/]+/, 'http://localhost:4173'));
  await expect(fresh.getByRole('status').filter({ hasText: 'Opened a shared board' })).toBeVisible();
  expect((await boardElements(fresh))[0]).toMatchObject({ type: 'text', text: 'Shared note' });
  await other.close();
});

test('exports a PNG image', async ({ page }) => {
  await page.keyboard.press('r');
  await drag(page, [300, 300], [500, 420]);
  await page.getByRole('button', { name: 'Menu' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: /Export PNG/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^inkboard-.*\.png$/);
});

test('is usable from the keyboard alone', async ({ page }) => {
  await page.keyboard.press('Shift+/');
  await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeHidden();

  await page.keyboard.press('p');
  await expect(page.getByRole('button', { name: 'Pen (P)' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Select (V)' })).toHaveAttribute('aria-pressed', 'true');
});

test('works offline after the first visit', async ({ page, context }) => {
  // Wait for the service worker to take control, then cut the network.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('toolbar', { name: 'Tools' })).toBeVisible();
  await context.setOffline(false);
});
