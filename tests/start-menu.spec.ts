import { expect } from '@playwright/test';
import { test } from './classic-fixture';

const storageKey = 'railwaytown.playroom.v1';

test('shows Railway Town and opens the original maker icon link in a new tab', async ({
  page,
  context,
  hasTouch,
}, testInfo) => {
  test.slow(); // This test captures several WebGL frames on software-rendered CI runners.
  await context.route('https://taylor.cat/', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Maker site</title>' }),
  );
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Railway Town' })).toBeVisible();
  await expect(page.locator('#railway-canvas')).toHaveCount(0);
  const start = page.getByRole('button', { name: 'New town', exact: true });
  const load = page.getByRole('button', { name: 'Load town', exact: true });
  const maker = page.getByRole('link', { name: 'taylor.cat (opens in a new tab)' });
  const makerImage = maker.locator('img');
  await expect(start).toBeInViewport({ ratio: 1 });
  await expect(load).toBeInViewport({ ratio: 1 });
  await expect(load).toBeDisabled();
  await expect(maker).toBeInViewport({ ratio: 1 });
  const iconBounds = await makerImage.boundingBox();
  expect(iconBounds).toMatchObject({ width: 40, height: 40 });
  expect(
    Math.abs(iconBounds!.x + iconBounds!.width / 2 - page.viewportSize()!.width / 2),
  ).toBeLessThan(1);
  await expect(maker).toHaveText('');
  await expect(makerImage).toHaveAttribute('src', '/start-menu/taylor-cat.svg');
  if (!hasTouch) {
    await maker.hover();
    await expect(makerImage).toHaveCSS('animation-name', 'maker-wiggle');
    await expect(maker).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await page.mouse.move(0, 0);
  }
  for (const img of await page.locator('#start-menu img').all())
    await expect
      .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(0);
  const demo = page.locator('#town-demo');
  await expect(demo).toBeVisible();
  expect(await demo.evaluate((canvas: HTMLCanvasElement) => !!canvas.getContext('webgl2'))).toBe(
    true,
  );
  const clip = await demo.boundingBox();
  if (!clip) throw new Error('The visible demo canvas has no bounds');
  const captureDemo = () => page.screenshot({ clip, scale: 'css' });
  const frame = await captureDemo();
  await expect.poll(async () => frame.equals(await captureDemo())).toBe(false);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  if (!hasTouch) {
    await maker.hover();
    await expect(makerImage).toHaveCSS('animation-name', 'none');
    await page.mouse.move(0, 0);
  }
  const still = await captureDemo();
  expect(still.equals(await captureDemo())).toBe(true);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  await page.screenshot({ path: testInfo.outputPath('start-menu.png') });

  const [popup] = await Promise.all([page.waitForEvent('popup'), maker.click()]);
  await expect(popup).toHaveURL('https://taylor.cat/');
  await expect(page.getByRole('heading', { name: 'Railway Town' })).toBeVisible();
  await popup.close();

  await start.click();
  await page.getByRole('button', { name: 'Slot 1 Empty' }).click();
  await expect(demo).toHaveCount(0);
  await expect(page.locator('#railway-canvas')).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Railway Town' })).toBeHidden();
});

test('copies a town and undo history, switches autosave, and protects other slots', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const previous = {
    version: 1,
    start: { x: -70, z: 0, heading: 0 },
    segments: [{ kind: 'straight', variant: 'classic' }],
    scenery: [],
  };
  const current = { ...previous, segments: [{ kind: 'straight', variant: 'winter' }] };
  const original = { current, past: [previous] };
  await page.goto('/');
  await page.evaluate(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), {
    key: storageKey,
    save: original,
  });
  await page.reload();
  const button = (name: string | RegExp) =>
    page.getByRole('button', { name, exact: typeof name === 'string' });
  const slot = (number: number) => button(new RegExp('^Slot ' + number + ' '));
  const read = (key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), key);

  await button('Load town').click();
  await expect(slot(2)).toBeDisabled();
  await slot(1).click();
  await button('From above').click();
  await button('Main menu').click();
  await expect(page.locator('#railway-canvas')).toBeHidden();
  await page.keyboard.press('Control+z');
  expect(await read(storageKey)).toEqual(original);
  await expect(page.locator('#town-demo')).toBeVisible();
  await button('Save to another slot').click();
  await expect(slot(1)).toBeDisabled();
  await slot(2).click();
  expect(await read(storageKey + '.slot2')).toEqual(original);
  await button('Continue town · Slot 2').click();
  await expect(button('From above')).toHaveAttribute('aria-pressed', 'true');
  await button('Undo last action').click();
  expect(await read(storageKey + '.slot2')).toEqual({ current: previous, past: [] });
  expect(await read(storageKey)).toEqual(original);

  await page.reload();
  await button('New town').click();
  await slot(2).click();
  await expect(page.getByRole('heading', { name: 'Replace Slot 2?' })).toBeVisible();
  await button('Cancel').click();
  expect(await read(storageKey + '.slot2')).toEqual({ current: previous, past: [] });
  await button('New town').click();
  await slot(3).click();
  await expect(button('Undo last action')).toBeDisabled();
  await button('Main menu').click();
  await button('Save to another slot').click();
  await page.screenshot({ path: testInfo.outputPath('slots.png') });
  await slot(2).click();
  await button('Replace town').click();
  await expect(button('Continue town · Slot 2')).toBeVisible();
  expect(await read(storageKey + '.slot2')).toEqual(await read(storageKey + '.slot3'));
  expect(await read(storageKey)).toEqual(original);
});
