import { expect, type Page } from '@playwright/test';
import { test } from './classic-fixture';
import { enterTown, reloadTown } from './start-town';
import { starterLayout } from '../src/world/layout';
import { trainOf, withTrain, type Train } from '../src/world/train';

const key = 'railwaytown.playroom.v1';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const saved = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), key);

async function builder(page: Page) {
  await button(page, 'Train').click();
  await button(page, 'Build train').click();
  return page.getByRole('group', { name: 'Build train', exact: true });
}
async function add(page: Page, kind: string) {
  await button(page, 'Add wagon').click();
  await button(page, kind).click();
}
async function selectCard(page: Page, name: string) {
  await button(page, name).click();
  await expect(button(page, 'Piece options')).toBeVisible();
}
async function fixture(page: Page, train: Train, trackPieces = 3) {
  const town = withTrain(
    {
      ...starterLayout(),
      start: { x: -210, z: 0, heading: 0 },
      segments: Array.from({ length: trackPieces }, () => ({
        kind: 'straight',
        variant: 'classic',
      })),
      tracks: [
        {
          start: { x: 20, z: 170, heading: 0 },
          segments: [{ kind: 'straight', variant: 'classic' }],
        },
      ],
      scenery: [
        { kind: 'station', x: 85, z: -82 },
        { kind: 'tree', x: 85, z: 75 },
      ],
    },
    train,
  );
  await page.addInitScript(
    ({ key, town }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify({ current: town, past: [] }));
    },
    { key, town },
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await enterTown(page);
}

test('builds, recolors, reorders, saves, prints and removes multiple wagons', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await button(page, 'New town').click();
  await button(page, 'Slot 1 Empty').click();
  const panel = await builder(page);
  await button(page, 'Add wagon').click();
  await page.screenshot({ path: testInfo.outputPath('wagon-collection.png') });
  await button(page, 'Timber wagon').click();
  await add(page, 'Presents wagon');
  await add(page, 'Coach');
  await expect(panel.locator('.toy-consist-car')).toHaveCount(4);
  await page.screenshot({ path: testInfo.outputPath('train-builder.png') });
  expect((await saved(page)).current.train.wagons.map((car: { kind: string }) => car.kind)).toEqual(
    ['coach', 'timber-wagon', 'gift-wagon', 'coach'],
  );
  await selectCard(page, 'Wagon 2: Timber wagon');
  await button(page, 'Piece options').click();
  await button(page, 'Color: Original').click();
  await expect(button(page, 'Color: Red')).toBeVisible();
  await button(page, 'Move toward engine').click();
  expect((await saved(page)).current.train.wagons[0]).toMatchObject({
    kind: 'timber-wagon',
    color: 'red',
    loaded: true,
  });
  await button(page, '3D print').click();
  const preview = page.locator('.toy-print-preview');
  await expect(preview).toHaveJSProperty('complete', true);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    button(page, 'Download STL').click(),
  ]);
  expect(download.suggestedFilename()).toBe('railwaytown-loaded-timber-wagon-red-mm.stl');
  expect(await download.failure()).toBeNull();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await button(page, 'Remove piece').click();
  expect((await saved(page)).current.train.wagons).toHaveLength(3);
  await button(page, 'Undo last action').click();
  expect((await saved(page)).current.train.wagons).toHaveLength(4);
  const before = (await saved(page)).current.train;
  await reloadTown(page);
  const rebuilt = await builder(page);
  await expect(rebuilt.locator('.toy-consist-car')).toHaveCount(4);
  await button(page, 'Back').click();
  await button(page, "Use Santa's sleigh").click();
  await expect(button(page, 'Build train')).toBeHidden();
  await button(page, 'Use locomotive').click();
  expect((await saved(page)).current.train).toEqual(before);
  await button(page, 'Driving controls').click();
  await button(page, 'Fast').click();
  await expect(button(page, 'Fast')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Reverse train').click();
  await expect(button(page, 'Reverse train')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Turn sound on').click();
  await expect(button(page, 'Turn sound off')).toBeVisible();
  await button(page, 'Whistle').click();
  await button(page, 'Turn sound off').click();
  await button(page, 'Back').click();
  const driveStart = await saved(page);
  await button(page, 'Play train').click();
  await page.waitForTimeout(300);
  await button(page, 'Pause train').click();
  expect(await saved(page)).toEqual(driveStart);
});

test('delivers and collects cargo near scenery, and protects wagons on a short line', async ({
  page,
}) => {
  const train = trainOf(starterLayout());
  train.wagons = [
    { id: 'logs-1', kind: 'timber-wagon', loaded: true },
    { id: 'coach-2', kind: 'coach' },
    { id: 'mail-3', kind: 'mail-wagon' },
  ];
  await fixture(page, train);
  await builder(page);
  await selectCard(page, 'Wagon 1: Timber wagon');
  await button(page, 'Unload logs').click();
  expect((await saved(page)).current.train.wagons[0].loaded).toBe(false);
  await button(page, 'Load logs').click();
  expect((await saved(page)).current.train.wagons[0].loaded).toBe(true);
  await page.keyboard.press('Escape');
  await page.locator('#railway-canvas').focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press(']');
  await button(page, 'Piece options').click();
  await button(page, 'Put train here').click();
  const panel = await builder(page);
  await expect(panel.locator('.is-parked')).toHaveCount(2);
  await expect(button(page, 'Add wagon')).toBeDisabled();
  expect((await saved(page)).current.train.wagons).toHaveLength(3);
  await button(page, 'Undo last action').click();
  await expect(panel.locator('.is-parked')).toHaveCount(0);
});

test('attaches a wagon directly at the selected train tail', async ({ page }) => {
  await fixture(page, trainOf(starterLayout()));
  await builder(page);
  await selectCard(page, 'Wagon 1: Coach');
  await button(page, 'From above').click();
  const plus = page.getByRole('button', { name: 'Add wagon', exact: true });
  await expect(plus).toBeVisible();
  await plus.click();
  await expect(page.getByRole('group', { name: 'Choose a wagon' })).toBeVisible();
  await button(page, 'Animal wagon').click();
  expect((await saved(page)).current.train.wagons.map((car: { kind: string }) => car.kind)).toEqual(
    ['coach', 'animal-wagon'],
  );
});

test('keeps the add action in view with a long train and reveals each new wagon', async ({
  page,
  isMobile,
}, testInfo) => {
  const train = trainOf(starterLayout());
  train.wagons = Array.from({ length: 7 }, (_, index) => ({
    id: `car-${index + 1}`,
    kind: 'coach',
  }));
  await fixture(page, train, 6);
  if (isMobile) await page.setViewportSize({ width: 320, height: 700 });
  const panel = await builder(page);
  const row = panel.locator('.toy-consist');
  const addControl = button(page, 'Add wagon');
  await expect(panel.getByText('7 wagons', { exact: true })).toBeVisible();
  await expect(button(page, 'Train')).toBeHidden();
  expect(await row.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await expect(addControl).toBeInViewport({ ratio: 1 });
  const addPosition = await addControl.boundingBox();
  if (!isMobile) {
    await row.hover();
    await page.mouse.wheel(0, 200);
    await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  }
  await row.evaluate((el) => (el.scrollLeft = el.scrollWidth));
  expect(await addControl.boundingBox()).toEqual(addPosition);

  await addControl.click();
  const gallery = page.getByRole('group', { name: 'Choose a wagon', exact: true });
  await expect(gallery).toBeInViewport({ ratio: 1 });
  const cards = gallery.locator('.toy-wagon-choice');
  await expect(cards).toHaveCount(6);
  for (const card of await cards.all()) await expect(card).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(addControl).toBeFocused();
  await expect(row.locator('.toy-consist-car').last()).toBeInViewport({ ratio: 1 });

  for (const kind of ['Timber wagon', 'Presents wagon', 'Mail wagon']) {
    await add(page, kind);
    await expect(row.locator('.toy-consist-car').last()).toBeInViewport({ ratio: 1 });
    expect(
      await row.evaluate((el) => el.scrollWidth - el.clientWidth - el.scrollLeft),
    ).toBeLessThan(2);
  }
  await expect(panel.getByText('10 wagons', { exact: true })).toBeVisible();
  await expect(addControl).toBeDisabled();
  await expect(panel.getByText('Your train has all ten wagons!')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('long-train-shelf.png') });
  await button(page, 'Back').click();
  await expect(button(page, 'Train')).toBeVisible();
  await expect(button(page, 'Build train')).toBeFocused();
});
