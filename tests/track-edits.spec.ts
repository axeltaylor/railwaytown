import { expect, type Page } from '@playwright/test';
import { test } from './classic-fixture';
import { enterTown, reloadTown } from './start-town';

const key = 'railwaytown.playroom.v1';
const straightaway = Array(5).fill('straight');
const pieces = [...straightaway, 'left', 'left', ...straightaway, 'left', 'left'];
async function selectPiece(page: Page, index: number) {
  await page.keyboard.press('Escape');
  await page.locator('#railway-canvas').focus();
  for (let i = 0; i <= index; i++) await page.keyboard.press(']');
}
const record = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), key);

async function openLoop(page: Page) {
  const town = {
    version: 1,
    start: { x: -350, z: 110, heading: 0 },
    segments: pieces.map((kind, index) => ({ kind, variant: index === 2 ? 'meadow' : 'classic' })),
    scenery: [],
  };
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(
    ({ key, town }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify({ current: town, past: [] }));
    },
    { key, town },
  );
  await page.goto('/');
  await enterTown(page);
  return town;
}

test('previews, raises, swaps and lowers track inside a running loop', async ({
  page,
  isMobile,
}, testInfo) => {
  test.slow();
  const town = await openLoop(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await selectPiece(page, 2);
  await button('Raise').click();
  await expect(button('Build hill')).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('hill-preview.png') });
  await button('Cancel').click();
  expect((await record(page)).past).toHaveLength(0);
  await page.locator('#railway-canvas').press('Space');
  await button('From above').click();
  await button('Raise').click();
  const { width, height } = page.viewportSize()!;
  if (isMobile) await page.touchscreen.tap(width / 2, height / 2);
  else await page.mouse.click(width / 2, height / 2);
  expect((await record(page)).current.segments[2]).toEqual({ kind: 'viaduct', variant: 'meadow' });
  await button('Swap piece').click();
  await expect(button('Grassy hill tunnel')).toBeInViewport();
  await button('Grassy hill tunnel').click();
  const raised = await record(page);
  expect(raised.current.segments[2]).toEqual({ kind: 'hill-bridge', variant: 'meadow' });
  expect(raised.past).toHaveLength(2);
  await page.keyboard.press('Escape');
  await button('Train').click();
  await expect(button('Pause train')).toBeVisible();
  await reloadTown(page);
  await selectPiece(page, 2);
  await button('Lower').click();
  await button('Flatten hill').click();
  expect((await record(page)).current).toEqual(town);
  await button('Undo last action').click();
  expect(await record(page)).toEqual(raised);
});

test('swaps a straight, tunnel and crossing in place', async ({ page }) => {
  const town = await openLoop(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await selectPiece(page, 2);
  await button('Swap piece').click();
  await button('Tunnel').click();
  await button('Swap piece').click();
  await button('Road crossing').click();
  await expect(button('Let bus cross')).toBeVisible();
  await button('Swap piece').click();
  await button('Straight').click();
  expect((await record(page)).current).toEqual(town);
  await button('Undo last action').click();
  expect((await record(page)).current.segments[2]).toEqual({
    kind: 'straight',
    variant: 'meadow',
    feature: 'crossing',
  });
});

test('raises the free curve and straight in the starter town with one tap each', async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await enterTown(page);
  const original = await record(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  for (const [index, kind] of [
    [0, 'left-down'],
    [4, 'straight-up'],
  ] as const) {
    if (index === 0) {
      await selectPiece(page, index);
      await button('From above').click();
      await page.keyboard.press('Escape');
      const { width, height } = page.viewportSize()!;
      if (isMobile) await page.touchscreen.tap(width / 2, height / 2);
      else await page.mouse.click(width / 2, height / 2);
      await button('Raise').click();
    } else {
      await button('Show my town').click();
      await button('Add track piece at end').click();
      await button('Raise this end').click();
    }
    let saved = await record(page);
    expect(saved.current.segments[index].kind).toBe(kind);
    expect(saved.past).toHaveLength(1);
    await button('Lower').click();
    saved = await record(page);
    expect(saved.current).toEqual(original.current);
    await button('Undo last action').click();
    await button('Undo last action').click();
  }
});

test('raises a middle curve with just two approaches and reloads the same bend', async ({
  page,
}, testInfo) => {
  await page.goto('/');
  await enterTown(page);
  const original = await record(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await selectPiece(page, 2);
  await button('Raise').click();
  expect((await record(page)).current).toEqual(original.current);
  await button('Build hill').click();
  const raised = await record(page);
  expect(raised.current.segments.map((s: { kind: string }) => s.kind)).toEqual([
    'left',
    'straight-up',
    'left-raised',
    'left-down',
    'straight',
  ]);
  await page.screenshot({ path: testInfo.outputPath('raised-starter-curve.png') });
  await reloadTown(page);
  expect(await record(page)).toEqual(raised);
  await selectPiece(page, 2);
  await button('Lower').click();
  await button('Flatten hill').click();
  expect((await record(page)).current).toEqual(original.current);
});
