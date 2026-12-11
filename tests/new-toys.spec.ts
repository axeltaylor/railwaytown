import { expect, type Page } from '@playwright/test';
import { test } from './classic-fixture';
import { enterTown, reloadTown } from './start-town';
import { routesOf } from '../src/world/layout';
import { rotateScenery } from '../src/world/placement';

const storageKey = 'railwaytown.playroom.v1';

async function openTown(page: Page, start = { x: -210, z: 0, heading: 0 }) {
  const town = {
    version: 1,
    start,
    segments: Array.from({ length: 3 }, () => ({ kind: 'straight', variant: 'classic' })),
    scenery: [{ kind: 'station', x: 55, z: -140 }],
  };
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(
    ({ key, layout }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify({ current: layout, past: [] }));
    },
    { key: storageKey, layout: town },
  );
  await page.goto('/');
  await enterTown(page);
  await expect(page.getByRole('button', { name: 'Track pieces' })).toBeVisible();
}

function saved(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), storageKey);
}

async function downloadToy(page: Page, name: string) {
  await page.getByRole('button', { name: 'Piece options' }).click();
  await page.getByRole('button', { name: '3D print', exact: true }).click();
  await expect(page.locator('.toy-print-preview')).toHaveJSProperty('complete', true);
  expect(
    await page.locator('.toy-print-preview').evaluate((img: HTMLImageElement) => img.naturalWidth),
  ).toBeGreaterThan(0);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download STL' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`railwaytown-${name}-mm.stl`);
  expect(await download.failure()).toBeNull();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Piece options' }).click();
}

async function selectFromStart(page: Page, count: number) {
  await page.keyboard.press('Escape');
  await page.locator('#railway-canvas').focus();
  for (let i = 0; i < count; i++) await page.keyboard.press(']');
}

test('places and prints the duck pond, sheep pasture and water tower', async ({
  page,
  isMobile,
}, testInfo) => {
  await openTown(page);
  await page.getByRole('button', { name: 'From above' }).click();
  const viewport = page.viewportSize()!;
  const toys = [
    { name: 'Duck pond', recipe: 'pond', x: 0.24 },
    { name: 'Sheep pasture', recipe: 'pasture', x: 0.5 },
    { name: 'Water tower', recipe: 'water-tower', x: 0.76 },
  ];
  for (const [i, toy] of toys.entries()) {
    await page.getByRole('button', { name: 'Scenery', exact: true }).click();
    const choice = page.getByRole('button', { name: toy.name, exact: true });
    const bounds = (await choice.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
    if (i === 0) await page.screenshot({ path: testInfo.outputPath('scenery-tray.png') });
    await choice.click();
    const place = page.getByRole('button', {
      name: 'Place ' + toy.name.toLowerCase(),
      exact: true,
    });
    for (const y of [0.61, 0.49, 0.38, 0.71, 0.26]) {
      const px = Math.round(viewport.width * toy.x);
      const py = Math.round(viewport.height * y);
      if (isMobile) await page.touchscreen.tap(px, py);
      else await page.mouse.move(px, py);
      await page.waitForTimeout(100);
      if (await place.isEnabled()) break;
    }
    await expect(place).toBeEnabled();
    await place.click();
  }
  expect((await saved(page)).current.scenery.map(({ kind }: { kind: string }) => kind)).toEqual([
    'station',
    'pond',
    'pasture',
    'water-tower',
  ]);
  await reloadTown(page);
  for (const [i, toy] of toys.entries()) {
    await selectFromStart(page, i + 5);
    await expect(page.getByText(toy.name, { exact: true })).toBeVisible();
    await downloadToy(page, toy.recipe);
  }
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Show my town' }).click();
  await page.screenshot({ path: testInfo.outputPath('scenery-town.png') });
  await page.getByRole('button', { name: 'Undo last action' }).click();
  expect((await saved(page)).current.scenery).toHaveLength(3);
});

test('places, turns, reloads and prints the village cottage', async ({
  page,
  isMobile,
}, testInfo) => {
  await openTown(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Scenery').click();
  const cottage = button('Village cottage');
  await expect(cottage).toBeInViewport({ ratio: 1 });
  const choices = page.locator('.is-scenery-picker .toy-choice');
  await expect(choices).toHaveCount(11);
  const rows = await choices.evaluateAll(
    (buttons) =>
      new Set(buttons.map((button) => Math.round(button.getBoundingClientRect().top))).size,
  );
  expect(rows).toBe(isMobile ? 4 : 2);
  await expect(cottage.locator('img')).toHaveJSProperty('complete', true);
  expect(
    await cottage.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth),
  ).toBeGreaterThan(0);
  await page.screenshot({ path: testInfo.outputPath('cottage-tray.png') });
  await button('From above').click();
  await cottage.click();
  const place = button('Place village cottage');
  const { width, height } = page.viewportSize()!;
  // A fitted portrait view maps screen positions differently. Find a spot with
  // room for both the initial footprint and the following 45° rotation.
  let placed: Awaited<ReturnType<typeof saved>> | undefined;
  for (const [x, y] of [
    [0.16, 0.22],
    [0.82, 0.22],
    [0.16, 0.74],
    [0.82, 0.74],
    [0.33, 0.35],
  ]) {
    if (isMobile) await page.touchscreen.tap(width * x, height * y);
    else await page.mouse.move(width * x, height * y);
    if (!(await place.isEnabled())) continue;
    await place.click();
    const candidate = await saved(page);
    const layout = candidate.current;
    if (rotateScenery(layout, routesOf(layout), layout.scenery.length - 1) !== layout) {
      placed = candidate;
      break;
    }
    await button('Undo last action').click();
    await button('Scenery').click();
    await cottage.click();
  }
  expect(placed).toBeDefined();
  expect(placed.current.scenery.at(-1)).toMatchObject({ kind: 'cottage' });
  await button('From above').click();
  await button('Show my town').click();
  await page.screenshot({ path: testInfo.outputPath('cottage-town.png') });
  await selectFromStart(page, 5);
  await button('Rotate village cottage').click();
  const turned = await saved(page);
  expect(turned.current.scenery.at(-1)).toMatchObject({ kind: 'cottage', heading: Math.PI / 4 });
  await reloadTown(page);
  expect(await saved(page)).toEqual(turned);
  await selectFromStart(page, 5);
  await downloadToy(page, 'cottage');
  await page.keyboard.press('Escape');
  await button('Undo last action').click();
  expect(await saved(page)).toEqual(placed);
});

test('places, saves and prints all Christmas toys and styles outside the festivities', async ({
  page,
  isMobile,
}, testInfo) => {
  test.slow();
  await page.clock.setFixedTime(new Date('2027-07-15T12:00:00Z'));
  await openTown(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const toys = [
    { name: 'Christmas tree', recipe: 'christmas-tree', x: 0.22, y: 0.32 },
    { name: 'Christmas presents', recipe: 'christmas-presents', x: 0.5, y: 0.65 },
    { name: 'Snowman', recipe: 'snowman', x: 0.78, y: 0.3 },
    { name: 'Gingerbread cottage', recipe: 'gingerbread-cottage', x: 0.78, y: 0.67 },
    { name: 'Christmas station', recipe: 'christmas-station', x: 0.5, y: 0.25 },
  ];
  await button('From above').click();
  const { width, height } = page.viewportSize()!;
  for (const [i, toy] of toys.entries()) {
    await button('Scenery').click();
    const choice = button(toy.name);
    await expect(choice).toBeInViewport({ ratio: 1 });
    await expect
      .poll(() => choice.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
    if (i === 0) await page.screenshot({ path: testInfo.outputPath('christmas-toy-tray.png') });
    await choice.click();
    const place = button('Place ' + toy.name.toLowerCase());
    const candidates = [
      [toy.x, toy.y],
      [0.2, 0.26],
      [0.5, 0.26],
      [0.8, 0.26],
      [0.2, 0.4],
      [0.5, 0.4],
      [0.8, 0.4],
      [0.2, 0.62],
      [0.5, 0.62],
      [0.8, 0.62],
      [0.2, 0.72],
      [0.5, 0.72],
      [0.8, 0.72],
    ];
    for (const [x, y] of candidates) {
      if (isMobile) await page.touchscreen.tap(width * x, height * y);
      else await page.mouse.move(width * x, height * y);
      await page.waitForTimeout(120);
      if (await place.isEnabled()) break;
    }
    await expect(place).toBeEnabled();
    await place.click();
  }

  await button('Track pieces').click();
  await page.getByRole('button', { name: /^Build style/ }).click();
  await button('Christmas').click();
  await expect(button('Build style · Christmas')).toBeVisible();
  await selectFromStart(page, 1);
  await page.getByRole('button', { name: /^Style · / }).click();
  const styles = page.getByRole('group', { name: 'Choose a style' });
  for (const style of await styles.getByRole('button').all())
    await expect(style).toBeInViewport({ ratio: 1 });
  await button('Christmas').click();
  await page.keyboard.press('Escape');
  const placed = await saved(page);
  expect(placed.current.scenery.slice(1).map(({ kind }: { kind: string }) => kind)).toEqual(
    toys.map((toy) => toy.recipe),
  );
  expect(placed.current.segments[0].variant).toBe('christmas');
  await reloadTown(page);
  expect(await saved(page)).toEqual(placed);
  await selectFromStart(page, 1);
  await downloadToy(page, 'christmas-straight');
  for (const [i, toy] of toys.entries()) {
    await selectFromStart(page, i + 5);
    await expect(page.getByText(toy.name, { exact: true })).toBeVisible();
    await downloadToy(page, toy.recipe);
  }
  await page.keyboard.press('Escape');
  await button('Show my town').click();
  await page.screenshot({ path: testInfo.outputPath('christmas-playroom.png') });
});

test('snaps a tunnel and road crossing onto straights and runs the bus without editing the layout', async ({
  page,
  isMobile,
}, testInfo) => {
  await openTown(page);

  async function fitFeature(index: number, name: string) {
    await selectFromStart(page, index + 1);
    const above = page.getByRole('button', { name: 'From above' });
    if ((await above.getAttribute('aria-pressed')) === 'true') await above.click();
    await above.click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Track pieces' }).click();
    await page.getByRole('button', { name, exact: true }).click();
    const place = page.getByRole('button', { name: 'Place ' + name.toLowerCase(), exact: true });
    const { width, height } = page.viewportSize()!;
    if (isMobile) await page.touchscreen.tap(width / 2, height / 2);
    else await page.mouse.move(width / 2, height / 2);
    await expect(place).toBeEnabled();
    await place.click();
    await expect(page.getByText(name, { exact: true })).toBeVisible();
  }

  await fitFeature(1, 'Tunnel');
  await downloadToy(page, 'tunnel');
  await fitFeature(0, 'Road crossing');
  await expect(page.getByRole('button', { name: 'Let bus cross' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove road crossing' })).toBeHidden();
  await expect(page.getByRole('button', { name: '3D print', exact: true })).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath('crossing-actions.png') });
  await downloadToy(page, 'classic-crossing');
  const crossing = await saved(page);
  expect(crossing.current.segments.map(({ feature }: { feature?: string }) => feature)).toEqual([
    'crossing',
    'tunnel',
    undefined,
  ]);

  const cross = page.getByRole('button', { name: 'Let bus cross' });
  await cross.click();
  await expect(page.getByRole('button', { name: 'Bus crossing' })).toBeVisible();
  await expect(cross).toBeEnabled();
  // The overhead view is centered on the straight. Tap the gate 33 mm off its centerline.
  const { width, height } = page.viewportSize()!;
  const x = width / 2 - (isMobile ? 32 : 3);
  const y = height / 2 + (isMobile ? 12 : 107);
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await expect(page.getByRole('button', { name: 'Bus crossing' })).toBeVisible();
  await expect(cross).toBeEnabled();
  expect(await saved(page)).toEqual(crossing);
  await page.getByRole('button', { name: 'From above' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Show my town' }).click();
  await page.screenshot({ path: testInfo.outputPath('tunnel-and-crossing.png') });

  await reloadTown(page);
  await selectFromStart(page, 2);
  await expect(page.getByText('Bus', { exact: true })).toBeVisible();
  await downloadToy(page, 'bus');
  await selectFromStart(page, 1);
  await page.getByRole('button', { name: 'Piece options' }).click();
  await page.getByRole('button', { name: 'Remove road crossing' }).click();
  expect((await saved(page)).current.segments[0].feature).toBeUndefined();
  await page.getByRole('button', { name: 'Undo last action' }).click();
  expect(await saved(page)).toEqual(crossing);
});

test('drives, saves, switches and prints Santa’s sleigh outside Christmas', async ({
  page,
}, testInfo) => {
  await page.clock.setFixedTime(new Date('2027-07-15T12:00:00Z'));
  await openTown(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Train').click();
  await button('Use freight wagon').click();
  await expect(button('Use coach')).toBeVisible();
  const swap = button("Use Santa's sleigh");
  await expect(swap).toBeInViewport({ ratio: 1 });
  await expect(swap.locator('img')).toHaveJSProperty('complete', true);
  await swap.click();
  await expect(button('Use locomotive')).toBeVisible();
  await expect(button('Use coach')).toBeHidden();
  await expect(button('Load milk')).toBeHidden();
  const santa = await saved(page);
  expect(santa.current.engine).toBe('santa-sleigh');
  expect(santa.current.freight.car).toBe('wagon');
  await page.screenshot({ path: testInfo.outputPath('santa-train-controls.png') });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await button('Play train').click();
  const canvas = page.locator('#railway-canvas');
  const first = await canvas.screenshot();
  await page.waitForTimeout(500);
  expect((await canvas.screenshot()).equals(first)).toBe(false);
  await button('Pause train').click();
  expect(await saved(page)).toEqual(santa);
  await reloadTown(page);
  await selectFromStart(page, 5);
  await expect(page.getByText("Santa's sleigh", { exact: true })).toBeVisible();
  await downloadToy(page, 'santa-sleigh');
  await page.keyboard.press('Escape');
  await button('Train').click();
  await button('Use locomotive').click();
  expect((await saved(page)).current.engine).toBeUndefined();
  await expect(button('Use coach')).toBeVisible();
  await expect(button('Load milk')).toBeVisible();
  await button('Undo last action').click();
  expect((await saved(page)).current.engine).toBe('santa-sleigh');
});

test('uses the freight wagon to carry milk and saves cargo separately from driving', async ({
  page,
  isMobile,
}, testInfo) => {
  await openTown(page);
  const train = page.getByRole('button', { name: 'Train', exact: true });
  await train.click();
  await page.getByRole('button', { name: 'Use freight wagon' }).click();
  await page.getByRole('button', { name: 'Load milk' }).click();
  expect((await saved(page)).current.freight).toEqual({ car: 'wagon', milk: 'wagon' });
  await selectFromStart(page, 6);
  await expect(page.getByText('Freight wagon', { exact: true })).toBeVisible();
  await downloadToy(page, 'loaded-wagon');
  await page.screenshot({ path: testInfo.outputPath('loaded-wagon.png') });

  const loaded = await saved(page);
  const above = page.getByRole('button', { name: 'From above' });
  await above.click();
  const { width, height } = page.viewportSize()!;
  const tapChurn = (x: number, y: number) =>
    isMobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
  // From above centers the selected wagon, including the churn in its bed.
  await tapChurn(width / 2, height / 2);
  expect((await saved(page)).current.freight.milk).toBe('station');
  await page.getByRole('button', { name: 'Undo last action' }).click();
  expect(await saved(page)).toEqual(loaded);

  await selectFromStart(page, 5);
  await page.getByRole('button', { name: 'Play train' }).click();
  await expect(page.getByRole('button', { name: 'Pause train' })).toBeVisible();
  await page.getByRole('button', { name: 'Pause train' }).click();
  expect(await saved(page)).toEqual(loaded);
  await selectFromStart(page, 6);
  await page.getByRole('button', { name: 'Unload milk' }).click();
  await reloadTown(page);
  await train.click();
  await expect(page.getByRole('button', { name: 'Load milk' })).toBeVisible();
  const delivered = await saved(page);
  expect(delivered.current.freight).toEqual({ car: 'wagon', milk: 'station' });
  await selectFromStart(page, 4);
  await above.click();
  // The churn sits on the front station steps in these overhead views.
  await tapChurn(width / 2 + (isMobile ? -24 : 29), height / 2 + (isMobile ? 21 : 89));
  expect((await saved(page)).current.freight.milk).toBe('wagon');
  await page.getByRole('button', { name: 'Undo last action' }).click();
  expect(await saved(page)).toEqual(delivered);
  await page.getByRole('button', { name: 'Undo last action' }).click();
  expect((await saved(page)).current.freight).toEqual({ car: 'wagon', milk: 'wagon' });
});

for (const [kind, name] of [
  ['viaduct', 'Wooden viaduct'],
  ['hill-bridge', 'Grassy hill tunnel'],
] as const) {
  test(`builds, drives and prints a ${name} over an existing line`, async ({
    page,
    isMobile,
  }, testInfo) => {
    await openTown(page, { x: 0, z: -210, heading: Math.PI / 2 });
    await selectFromStart(page, 2);
    await page.getByRole('button', { name: 'From above' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Track pieces' }).click();
    await page.getByRole('button', { name: /^Build style/ }).click();
    await page.getByRole('button', { name: 'Winter', exact: true }).click();
    const bridge = page.getByRole('button', { name, exact: true });
    await expect(bridge).toBeInViewport();
    await bridge.click();
    const { width, height } = page.viewportSize()!;
    if (isMobile) await page.touchscreen.tap(width / 2, height / 2);
    else await page.mouse.move(width / 2, height / 2);
    await page.getByRole('button', { name: 'Place track', exact: true }).click();
    await expect(page.getByText(name, { exact: true })).toBeVisible();
    await downloadToy(page, 'winter-' + kind);
    await page.getByRole('button', { name: 'Add both ramps' }).click();
    const pieces = ['ramp-up', kind, 'ramp-down'];
    expect(
      (await saved(page)).current.tracks[0].segments.map((s: { kind: string }) => s.kind),
    ).toEqual(pieces);
    expect(
      (await saved(page)).current.tracks[0].segments.map((s: { variant: string }) => s.variant),
    ).toEqual(['winter', 'winter', 'winter']);
    await page.getByRole('button', { name: 'Undo last action' }).click();
    expect((await saved(page)).current.tracks[0].segments).toHaveLength(1);
    await selectFromStart(page, 4);
    await page.getByRole('button', { name: 'Add both ramps' }).click();
    await reloadTown(page);
    await selectFromStart(page, 5);
    await page.getByRole('button', { name: 'Piece options' }).click();
    await page.getByRole('button', { name: 'Put train here' }).click();
    expect((await saved(page)).current.segments.map((s: { kind: string }) => s.kind)).toEqual(
      pieces,
    );
    await page.getByRole('button', { name: 'Show my town' }).click();
    await page.getByRole('button', { name: 'Train', exact: true }).click();
    await page.getByRole('button', { name: 'Play train' }).click();
    await expect(page.getByRole('button', { name: 'Pause train' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.screenshot({ path: testInfo.outputPath(kind + '.png') });
  });
}
